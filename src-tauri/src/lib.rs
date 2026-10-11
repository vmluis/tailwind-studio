// Tailwind Studio — native backend commands.
//
// All privileged filesystem access is funnelled through this module.
// Every path is validated and confined to allowed roots before use.

#![allow(clippy::too_many_arguments)]

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Component, Path, PathBuf};
use tauri::{AppHandle, Emitter, Runtime};

#[derive(Default)]
pub struct AppState;

/// A file to be written during export.
#[derive(Debug, Deserialize)]
pub struct ExportFile {
    /// Relative path inside the destination directory (posix separators).
    pub path: String,
    /// Base64-encoded file contents.
    pub data_base64: String,
}

#[derive(Debug, Serialize)]
pub struct ExportResult {
    pub written: Vec<String>,
    pub total_bytes: usize,
}

/// Errors surfaced to the frontend as plain strings (never leak internals).
fn err(msg: impl std::fmt::Display) -> String {
    format!("{msg}")
}

/// Directories we allow the app to read/write. Projects may live in the user's
/// home directory, on mounted volumes, or in the temp dir.
fn is_path_allowed(path: &Path) -> bool {
    let home = dirs::home_dir();
    let roots: Vec<PathBuf> = vec![
        home.unwrap_or_default(),
        PathBuf::from("/Volumes"),
        PathBuf::from("/tmp"),
        PathBuf::from("/private/tmp"),
        PathBuf::from("/Users/Shared"),
    ];
    let canon_roots: Vec<PathBuf> = roots
        .iter()
        .filter_map(|r| r.canonicalize().ok())
        .collect();
    let canon = match path.canonicalize() {
        Ok(c) => c,
        // The final component may not exist yet (save-as, export dest).
        Err(_) => match (path.parent().and_then(|p| p.canonicalize().ok()), path.file_name()) {
            (Some(parent), Some(name)) => parent.join(name),
            _ => return false,
        },
    };
    canon_roots.iter().any(|root| canon.starts_with(root))
}

fn validate_scoped_path(path: &str, must_exist: bool) -> Result<PathBuf, String> {
    if path.trim().is_empty() {
        return Err("Path is empty".into());
    }
    let p = PathBuf::from(path);
    if !p.is_absolute() {
        return Err("Only absolute paths are allowed".into());
    }
    for comp in p.components() {
        if matches!(comp, Component::ParentDir) {
            return Err("Path traversal is not allowed".into());
        }
    }
    if must_exist && !p.exists() {
        return Err(format!("Path does not exist: {path}"));
    }
    if !is_path_allowed(&p) {
        return Err("Path is outside of the allowed directories (home, /Volumes, /tmp)".into());
    }
    Ok(p)
}

/// Reject export entries that try to escape the destination directory.
fn validate_export_entry(dest: &Path, rel: &str) -> Result<PathBuf, String> {
    if rel.trim().is_empty() {
        return Err("Empty export path".into());
    }
    let rel_path = Path::new(rel);
    if rel_path.is_absolute() {
        return Err("Export paths must be relative".into());
    }
    for comp in rel_path.components() {
        match comp {
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(format!("Unsafe export path: {rel}"));
            }
            _ => {}
        }
    }
    let target = dest.join(rel_path);
    // Canonical check when the destination already exists.
    if let (Ok(dest_canon), Ok(target_canon)) = (dest.canonicalize(), target.canonicalize()) {
        if !target_canon.starts_with(&dest_canon) {
            return Err(format!("Export path escapes destination: {rel}"));
        }
    }
    Ok(target)
}

fn mime_for(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "css" => "text/css",
        "js" | "mjs" => "text/javascript",
        "json" => "application/json",
        "html" | "htm" => "text/html",
        _ => "application/octet-stream",
    }
}

// ---------------------------------------------------------------------------
// Project file commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    let p = validate_scoped_path(&path, true)?;
    fs::read_to_string(&p).map_err(err)
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<usize, String> {
    let p = validate_scoped_path(&path, false)?;
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    // Atomic write: write to a sibling temp file, then rename over the target.
    let tmp = p.with_extension(format!(
        "tmp{}",
        std::process::id()
    ));
    fs::write(&tmp, contents.as_bytes()).map_err(err)?;
    fs::rename(&tmp, &p).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        err(e)
    })?;
    Ok(contents.len())
}

#[tauri::command]
fn file_exists(path: String) -> bool {
    validate_scoped_path(&path, false)
        .map(|p| p.exists())
        .unwrap_or(false)
}

/// Keeps one rolling backup of the previous save (project.json.bak) so an
/// interrupted write never destroys the only copy of user work.
#[tauri::command]
fn save_with_backup(path: String, contents: String) -> Result<usize, String> {
    let p = validate_scoped_path(&path, false)?;
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    if p.exists() {
        let bak = p.with_extension("bak");
        if bak.exists() {
            let _ = fs::remove_file(&bak);
        }
        fs::copy(&p, &bak).map_err(err)?;
    }
    let tmp = p.with_extension(format!("tmp{}", std::process::id()));
    fs::write(&tmp, contents.as_bytes()).map_err(err)?;
    fs::rename(&tmp, &p).map_err(err)?;
    Ok(contents.len())
}

// ---------------------------------------------------------------------------
// Asset commands
// ---------------------------------------------------------------------------

/// Copies a file from anywhere the user picked (via the native dialog) into the
/// project's assets directory under a de-duplicated name.
#[tauri::command]
fn import_asset(src_path: String, dest_dir: String) -> Result<String, String> {
    let src = PathBuf::from(&src_path);
    if !src.is_file() {
        return Err(format!("Not a file: {src_path}"));
    }
    let dir = validate_scoped_path(&dest_dir, false)?;
    fs::create_dir_all(&dir).map_err(err)?;

    let original = src
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("Invalid source file name")?;
    let sanitized = sanitize_filename(original);

    // De-duplicate: name.png -> name-1.png -> name-2.png ...
    let (stem, ext) = match sanitized.rfind('.') {
        Some(idx) if idx > 0 => (&sanitized[..idx], &sanitized[idx..]),
        _ => (sanitized.as_str(), ""),
    };
    let mut candidate = sanitized.clone();
    let mut counter = 1;
    while dir.join(&candidate).exists() {
        candidate = format!("{stem}-{counter}{ext}");
        counter += 1;
        if counter > 10_000 {
            return Err("Too many files with the same name".into());
        }
    }
    fs::copy(&src, dir.join(&candidate)).map_err(err)?;
    Ok(candidate)
}

fn sanitize_filename(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| match c {
            'a'..='z' | 'A'..='Z' | '0'..='9' | '.' | '-' | '_' => c,
            _ => '-',
        })
        .collect();
    let cleaned = cleaned.trim_matches(['-', '.']).to_string();
    if cleaned.is_empty() {
        "asset".to_string()
    } else {
        cleaned
    }
}

/// Reads an asset and returns it as a data URL (used for canvas rendering and
/// previews; assets stay inside the project directory).
#[tauri::command]
fn read_asset_data_url(project_dir: String, file_name: String) -> Result<String, String> {
    // Reject traversal in the asset name itself.
    let rel = Path::new(&file_name);
    for comp in rel.components() {
        if !matches!(comp, Component::Normal(_)) {
            return Err("Invalid asset path".into());
        }
    }
    let base = validate_scoped_path(&project_dir, true)?;
    let full = base.join("assets").join(&file_name);
    let bytes = fs::read(&full).map_err(|e| format!("Cannot read asset {file_name}: {e}"))?;
    let mime = mime_for(Path::new(&file_name));
    Ok(format!(
        "data:{mime};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(&bytes)
    ))
}

#[tauri::command]
fn delete_asset(project_dir: String, file_name: String) -> Result<(), String> {
    let rel = Path::new(&file_name);
    for comp in rel.components() {
        if !matches!(comp, Component::Normal(_)) {
            return Err("Invalid asset path".into());
        }
    }
    let base = validate_scoped_path(&project_dir, true)?;
    let full = base.join("assets").join(&file_name);
    fs::remove_file(&full).map_err(err)
}

#[tauri::command]
fn read_dir_entries(dir: String) -> Result<Vec<String>, String> {
    let base = validate_scoped_path(&dir, true)?;
    let mut out = Vec::new();
    let entries = fs::read_dir(&base).map_err(err)?;
    for entry in entries {
        let entry = entry.map_err(err)?;
        if let Some(name) = entry.file_name().to_str() {
            out.push(name.to_string());
        }
    }
    out.sort();
    Ok(out)
}

// ---------------------------------------------------------------------------
// Export command
// ---------------------------------------------------------------------------

#[tauri::command]
fn write_export_files(
    dest_dir: String,
    files: Vec<ExportFile>,
) -> Result<ExportResult, String> {
    let dest = validate_scoped_path(&dest_dir, false)?;
    fs::create_dir_all(&dest).map_err(err)?;

    let mut written = Vec::new();
    let mut total_bytes = 0usize;
    for file in &files {
        let target = validate_export_entry(&dest, &file.path)?;
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(err)?;
        }
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(&file.data_base64)
            .map_err(|e| format!("Corrupt export payload for {}: {e}", file.path))?;
        let tmp = target.with_extension(format!(
            "tmp{}",
            {
                let mut h = DefaultHasher::new();
                file.path.hash(&mut h);
                h.finish()
            }
        ));
        fs::write(&tmp, &bytes).map_err(|e| format!("Cannot write {}: {e}", file.path))?;
        fs::rename(&tmp, &target)
            .map_err(|e| format!("Cannot finalize {}: {e}", file.path))?;
        total_bytes += bytes.len();
        written.push(file.path.clone());
    }
    Ok(ExportResult {
        written,
        total_bytes,
    })
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

#[tauri::command]
fn reveal_in_finder(path: String) -> Result<(), String> {
    let p = validate_scoped_path(&path, true)?;
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("-R")
            .arg(&p)
            .spawn()
            .map_err(err)?;
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = p;
    }
    Ok(())
}

#[tauri::command]
fn is_macos() -> bool {
    cfg!(target_os = "macos")
}

#[tauri::command]
fn save_recovery(project_dir: String, name: String, contents: String) -> Result<(), String> {
    let base = validate_scoped_path(&project_dir, true)?;
    let rec_dir = base.join(".recovery");
    fs::create_dir_all(&rec_dir).map_err(err)?;
    let safe = sanitize_filename(&name);
    fs::write(rec_dir.join(safe), contents.as_bytes()).map_err(err)
}

#[tauri::command]
fn list_recovery(project_dir: String) -> Result<Vec<String>, String> {
    let base = validate_scoped_path(&project_dir, true)?;
    let rec_dir = base.join(".recovery");
    if !rec_dir.exists() {
        return Ok(vec![]);
    }
    let mut out = Vec::new();
    for entry in fs::read_dir(&rec_dir).map_err(err)? {
        let entry = entry.map_err(err)?;
        if let Some(name) = entry.file_name().to_str() {
            out.push(name.to_string());
        }
    }
    out.sort();
    Ok(out)
}

#[tauri::command]
fn read_recovery(project_dir: String, name: String) -> Result<String, String> {
    let base = validate_scoped_path(&project_dir, true)?;
    let safe = sanitize_filename(&name);
    fs::read_to_string(base.join(".recovery").join(safe)).map_err(err)
}

#[tauri::command]
fn delete_recovery(project_dir: String, name: String) -> Result<(), String> {
    let base = validate_scoped_path(&project_dir, true)?;
    let safe = sanitize_filename(&name);
    let _ = fs::remove_file(base.join(".recovery").join(safe));
    Ok(())
}

// ---------------------------------------------------------------------------
// Menu wiring
// ---------------------------------------------------------------------------

pub fn build_menu<R: Runtime>(handle: &AppHandle<R>) -> tauri::Result<tauri::menu::Menu<R>> {
    use tauri::menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder, PredefinedMenuItem};

    let menu = MenuBuilder::new(handle)
        // ---- App menu ----
        .items(&[
            &SubmenuBuilder::new(handle, "Tailwind Studio")
                .about(Some(tauri::menu::AboutMetadata {
                    name: Some("Tailwind Studio".into()),
                    version: Some(env!("CARGO_PKG_VERSION").into()),
                    copyright: Some("Tailwind Studio".into()),
                    ..Default::default()
                }))
                .separator()
                .services()
                .separator()
                .hide()
                .hide_others()
                .show_all()
                .separator()
                .quit()
                .build()?,
            // ---- File ----
            &SubmenuBuilder::new(handle, "File")
                .text("new-project", "New Project…")
                .text("open-project", "Open…")
                .text("save-project", "Save")
                .text("save-project-as", "Save As…")
                .separator()
                .text("import-html", "Import HTML Site…")
                .text("export-site", "Export Website…")
                .separator()
                .close_window()
                .build()?,
            // ---- Edit ----
            &SubmenuBuilder::new(handle, "Edit")
                .items(&[
                    &MenuItemBuilder::with_id("undo", "Undo")
                        .accelerator("CmdOrCtrl+Z")
                        .build(handle)?,
                    &MenuItemBuilder::with_id("redo", "Redo")
                        .accelerator("CmdOrCtrl+Shift+Z")
                        .build(handle)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::cut(handle, None)?,
                    &PredefinedMenuItem::copy(handle, None)?,
                    &PredefinedMenuItem::paste(handle, None)?,
                    &PredefinedMenuItem::select_all(handle, None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &MenuItemBuilder::with_id("duplicate", "Duplicate")
                        .accelerator("CmdOrCtrl+D")
                        .build(handle)?,
                    &MenuItemBuilder::with_id("delete", "Delete")
                        .build(handle)?,
                    &MenuItemBuilder::with_id("select-parent", "Select Parent")
                        .accelerator("Esc")
                        .build(handle)?,
                ])
                .build()?,
            // ---- View ----
            &SubmenuBuilder::new(handle, "View")
                .text("reload-canvas", "Reload Canvas")
                .separator()
                .text("toggle-left-panel", "Toggle Left Panel")
                .text("toggle-right-panel", "Toggle Right Panel")
                .text("toggle-code-panel", "Toggle Code Panel")
                .separator()
                .text("device-desktop", "Desktop Viewport")
                .text("device-tablet", "Tablet Viewport")
                .text("device-mobile", "Mobile Viewport")
                .separator()
                .text("zoom-in", "Zoom In")
                .text("zoom-out", "Zoom Out")
                .text("zoom-reset", "Actual Size")
                .separator()
                .text("toggle-dark-mode", "Toggle Appearance")
                .build()?,
            // ---- Window ----
            &SubmenuBuilder::new(handle, "Window")
                .minimize()
                .maximize()
                .separator()
                .close_window()
                .build()?,
            // ---- Help ----
            &SubmenuBuilder::new(handle, "Help")
                .text("open-docs", "Tailwind CSS Documentation")
                .build()?,
        ])
        .build()?;
    Ok(menu)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState)
        .setup(|app| {
            let menu = build_menu(app.handle())?;
            app.set_menu(menu)?;
            app.on_menu_event(move |app, event| {
                let _ = app.emit("menu-event", event.id().0.as_str());
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            read_text_file,
            write_text_file,
            file_exists,
            save_with_backup,
            import_asset,
            read_asset_data_url,
            delete_asset,
            read_dir_entries,
            write_export_files,
            reveal_in_finder,
            is_macos,
            save_recovery,
            list_recovery,
            read_recovery,
            delete_recovery,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
