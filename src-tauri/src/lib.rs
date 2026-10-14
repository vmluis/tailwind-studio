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
        // macOS per-user temp root (std::env::temp_dir()).
        PathBuf::from("/var/folders"),
        PathBuf::from("/private/var/folders"),
    ];
    let canon_roots: Vec<PathBuf> = roots
        .iter()
        .filter_map(|r| r.canonicalize().ok())
        .collect();
    if canon_roots.is_empty() {
        return false;
    }
    // The path may not exist yet (save-as destinations, new projects). Walk up
    // to the nearest existing ancestor, canonicalize that, and re-append the
    // remainder so symlink components cannot escape the allowlist.
    let canon = match path.canonicalize() {
        Ok(c) => c,
        Err(_) => {
            let mut ancestor = path.parent();
            let mut suffix: Vec<std::ffi::OsString> = Vec::new();
            loop {
                match ancestor {
                    Some(dir) if dir.exists() => {
                        match dir.canonicalize() {
                            Ok(base) => {
                                let mut full = base;
                                for part in suffix.iter().rev() {
                                    full.push(part);
                                }
                                break full;
                            }
                            Err(_) => return false,
                        }
                    }
                    Some(dir) => {
                        if let Some(name) = dir.file_name() {
                            suffix.push(name.to_os_string());
                        }
                        ancestor = dir.parent();
                    }
                    None => return false,
                }
            }
        }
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
fn rename_asset(project_dir: String, old_name: String, new_name: String) -> Result<(), String> {
    for name in [&old_name, &new_name] {
        let rel = Path::new(name);
        if rel
            .components()
            .any(|c| !matches!(c, Component::Normal(_)))
        {
            return Err("Invalid asset name".into());
        }
    }
    let base = validate_scoped_path(&project_dir, true)?;
    let dir = base.join("assets");
    let from = dir.join(&old_name);
    let to = dir.join(&new_name);
    if !from.exists() {
        return Err(format!("Asset not found: {old_name}"));
    }
    if to.exists() {
        return Err(format!("Target already exists: {new_name}"));
    }
    fs::rename(&from, &to).map_err(err)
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
    let dest_canon = dest.canonicalize().map_err(err)?;
    for file in &files {
        let target = validate_export_entry(&dest, &file.path)?;
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(err)?;
            // Verificación anti-enlaces-simbólicos: si dentro del destino hay
            // un symlink (p. ej. assets → /etc) el archivo destino aún no
            // existe, así que la comprobación canónica de validate_export_entry
            // no se aplica; tras crear los directorios comprobamos el padre.
            let parent_canon = parent.canonicalize().map_err(err)?;
            if !parent_canon.starts_with(&dest_canon) {
                return Err(format!("Export path escapes destination: {}", file.path));
            }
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
    let dest = rec_dir.join(safe);
    // Escritura atómica: una instantánea de recuperación truncada por un corte
    // a medio escribir sería inservible; escribimos a un temporal y renombramos.
    let tmp = dest.with_extension(format!("tmp{}", std::process::id()));
    fs::write(&tmp, contents.as_bytes()).map_err(err)?;
    fs::rename(&tmp, &dest).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        err(e)
    })?;
    Ok(())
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
// Live preview server (serves the generated preview directory over HTTP)
// ---------------------------------------------------------------------------

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

static PREVIEW_STOP: Mutex<Option<HashMap<u16, std::sync::Arc<AtomicBool>>>> = Mutex::new(None);

/// Bumped whenever preview files are rebuilt; the live-reload script polls it.
static PREVIEW_VERSION: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);

fn mime_for_preview(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase().as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "json" => "application/json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "txt" | "xml" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

/// Increments the preview version so live-reload clients refresh.
#[tauri::command]
fn bump_preview_version() -> u64 {
    PREVIEW_VERSION.fetch_add(1, Ordering::SeqCst) + 1
}

/// Starts a static file server for the preview directory on the given port.
#[tauri::command]
fn start_preview_server(dir: String, port: u16) -> Result<(), String> {
    let root = validate_scoped_path(&dir, true)?;
    if !root.is_dir() {
        return Err("Preview directory does not exist".into());
    }

    // Stop an existing server on this port first.
    let _ = stop_preview_server(port);

    let stop = std::sync::Arc::new(AtomicBool::new(false));
    {
        let mut guard = PREVIEW_STOP.lock().unwrap();
        let map = guard.get_or_insert_with(HashMap::new);
        map.insert(port, stop.clone());
    }

    let server = tiny_http::Server::http(format!("127.0.0.1:{port}"))
        .map_err(|e| format!("Cannot start preview server on port {port}: {e}"))?;
    let stop_for_thread = stop.clone();
    std::thread::spawn(move || {
        loop {
            if stop_for_thread.load(Ordering::SeqCst) {
                break;
            }
            let request = match server.recv_timeout(std::time::Duration::from_millis(250)) {
                Ok(Some(req)) => req,
                Ok(None) => continue,
                Err(_) => break,
            };
            let root = root.clone();
            let stop = stop_for_thread.clone();
            std::thread::spawn(move || {
                if stop.load(Ordering::SeqCst) {
                    return;
                }
                serve_request(request, &root);
            });
        }
    });
    Ok(())
}

/// Percent-decodes a URL path and resolves it safely inside the root.
fn resolve_preview_path(root: &Path, url_path: &str) -> Option<PathBuf> {
    let without_query = url_path.split(['?', '#']).next().unwrap_or("/");
    let decoded = percent_decode(without_query);
    let cleaned = decoded.trim_start_matches('/');
    // Comprobación por componentes: `..` como segmento es traversal, pero un
    // nombre legítimo como `mi..foto.html` debe seguir resolviéndose (la vieja
    // comprobación `contains("..")` devolvía 404 para esos archivos).
    if cleaned
        .split('/')
        .any(|seg| seg.is_empty() == false && (seg == "." || seg == ".."))
    {
        return None;
    }
    let candidate = root.join(cleaned);
    let canon_root = root.canonicalize().ok()?;
    let canon = candidate.canonicalize().ok()?;
    if !canon.starts_with(&canon_root) {
        return None;
    }
    if canon.is_dir() {
        let index = canon.join("index.html");
        if index.exists() {
            return Some(index);
        }
        return None;
    }
    Some(canon)
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok();
                if let Some(Ok(byte)) = hex.map(|h| u8::from_str_radix(h, 16)) {
                    out.push(byte);
                    i += 3;
                    continue;
                }
                out.push(bytes[i]);
                i += 1;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

fn serve_request(request: tiny_http::Request, root: &Path) {
    let url = request.url().to_string();
    // Live-reload version endpoint.
    if url.split(['?', '#']).next().unwrap_or("/") == "/__version" {
        let version = PREVIEW_VERSION.load(Ordering::SeqCst);
        let response = tiny_http::Response::from_data(version.to_string())
            .with_header(tiny_http::Header::from_bytes(&b"Content-Type"[..], b"text/plain").unwrap())
            .with_header(tiny_http::Header::from_bytes(&b"Cache-Control"[..], b"no-store").unwrap());
        let _ = request.respond(response);
        return;
    }
    // Sin caché en NINGÚN recurso: si el navegador cachea el CSS/HTML, la
    // recarga del live-reload muestra los estilos antiguos (regé reportada:
    // los cambios no se reflejaban en la previsualización).
    let no_store = tiny_http::Header::from_bytes(&b"Cache-Control"[..], b"no-store").unwrap();
    let resolved = resolve_preview_path(root, &url);
    let response = match resolved {
        Some(path) => match fs::read(&path) {
            Ok(bytes) => {
                let mime = mime_for_preview(&path);
                tiny_http::Response::from_data(bytes)
                    .with_header(
                        tiny_http::Header::from_bytes(&b"Content-Type"[..], mime.as_bytes()).unwrap(),
                    )
                    .with_header(no_store)
            }
            Err(_) => tiny_http::Response::from_data(b"500 Internal Server Error".to_vec())
                .with_status_code(500)
                .with_header(no_store),
        },
        None => tiny_http::Response::from_data(b"404 Not Found".to_vec())
            .with_status_code(404)
            .with_header(no_store),
    };
    let _ = request.respond(response);
}

#[tauri::command]
fn stop_preview_server(port: u16) -> Result<(), String> {
    if let Some(map) = PREVIEW_STOP.lock().unwrap().as_mut() {
        if let Some(stop) = map.remove(&port) {
            stop.store(true, Ordering::SeqCst);
        }
    }
    Ok(())
}

#[cfg(test)]
mod preview_tests {
    use super::*;

    #[test]
    fn percent_decodes_paths() {
        assert_eq!(percent_decode("/a%20b.html"), "/a b.html");
        assert_eq!(percent_decode("/assets/logo%2Epng"), "/assets/logo.png");
    }

    #[test]
    fn resolves_index_for_directories() {
        let dir = std::env::temp_dir().join(format!("tw-preview-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("index.html"), "<h1>hi</h1>").unwrap();
        let resolved = resolve_preview_path(&dir, "/");
        assert!(resolved.is_some());
        assert!(resolved.unwrap().ends_with("index.html"));
        // Directory without an index resolves to None.
        fs::create_dir_all(dir.join("sub")).unwrap();
        assert!(resolve_preview_path(&dir, "/sub").is_none());
        // Traversal is rejected.
        assert!(resolve_preview_path(&dir, "/../secret").is_none());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_encoded_traversal() {
        let dir = std::env::temp_dir().join(format!("tw-preview-enc-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("index.html"), "x").unwrap();
        assert!(resolve_preview_path(&dir, "/%2e%2e/secret").is_none());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn bumps_the_preview_version() {
        let first = bump_preview_version();
        let second = bump_preview_version();
        assert_eq!(second, first + 1);
    }

    #[test]
    fn keeps_legitimate_dotted_file_names() {
        // `mi..foto.html` contiene ".." pero no es traversal: debe resolverse.
        let dir = std::env::temp_dir().join(format!("tw-preview-dots-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("mi..foto.html"), "x").unwrap();
        assert!(resolve_preview_path(&dir, "/mi..foto.html").is_some());
        // Los segmentos . y .. siguen rechazándose.
        assert!(resolve_preview_path(&dir, "/./x.html").is_none());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn serves_assets_without_caching() {
        // Regresión: sin Cache-Control el navegador cacheaba el CSS del
        // preview y la recarga en vivo mostraba estilos antiguos.
        let dir = std::env::temp_dir().join(format!("tw-preview-cache-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("index.html"), "<h1>hi</h1>").unwrap();
        let port = 41999;
        start_preview_server(dir.to_str().unwrap().to_string(), port).unwrap();
        // Petición HTTP cruda (sin dependencias de cliente).
        use std::io::{Read, Write};
        let mut stream = std::net::TcpStream::connect(format!("127.0.0.1:{port}")).unwrap();
        stream
            .write_all(b"GET /index.html HTTP/1.0\r\nHost: localhost\r\n\r\n")
            .unwrap();
        let mut response = String::new();
        stream.read_to_string(&mut response).unwrap();
        assert!(response.to_lowercase().contains("cache-control: no-store"), "respuesta: {response}");
        assert!(response.contains("<h1>hi</h1>"));
        stop_preview_server(port).unwrap();
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn saves_recovery_atomically() {
        let dir = std::env::temp_dir().join(format!("tw-recovery-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        save_recovery(dir.to_str().unwrap().to_string(), "autosave.json".into(), "{}".into()).unwrap();
        assert_eq!(read_recovery(dir.to_str().unwrap().to_string(), "autosave.json".into()).unwrap(), "{}");
        // Sobrescribir deja el contenido nuevo completo (no un Temporal a medias).
        save_recovery(dir.to_str().unwrap().to_string(), "autosave.json".into(), "{\"a\":1}".into()).unwrap();
        assert_eq!(read_recovery(dir.to_str().unwrap().to_string(), "autosave.json".into()).unwrap(), "{\"a\":1}");
        let _ = fs::remove_dir_all(&dir);
    }

    fn serves_known_mime_types() {
        assert_eq!(mime_for_preview(Path::new("a.html")), "text/html; charset=utf-8");
        assert_eq!(mime_for_preview(Path::new("a.css")), "text/css; charset=utf-8");
        assert_eq!(mime_for_preview(Path::new("a.svg")), "image/svg+xml");
        assert_eq!(mime_for_preview(Path::new("a.unknownext")), "application/octet-stream");
    }
}

// ---------------------------------------------------------------------------
// Asset optimization (re-encode images in place or as WebP)
// ---------------------------------------------------------------------------

/// Optimizes an image asset: re-encodes with the given quality (1-100).
/// When `convert_webp` is true the file is written as .webp and the new
/// file name is returned.
#[tauri::command]
fn optimize_asset(
    project_dir: String,
    file_name: String,
    quality: u8,
    convert_webp: bool,
) -> Result<OptimizeResult, String> {
    let rel = Path::new(&file_name);
    if rel.components().any(|c| !matches!(c, Component::Normal(_))) {
        return Err("Invalid asset name".into());
    }
    let base = validate_scoped_path(&project_dir, true)?;
    let path = base.join("assets").join(&file_name);
    let original_bytes = fs::read(&path).map_err(|e| format!("Cannot read {file_name}: {e}"))?;
    let old_size = original_bytes.len();

    let img = image::load_from_memory(&original_bytes)
        .map_err(|e| format!("Cannot decode {file_name}: {e}"))?;

    let quality = quality.clamp(30, 95);
    let target_name = if convert_webp {
        format!(
            "{}.webp",
            file_name.rsplit_once('.').map(|(s, _)| s).unwrap_or(&file_name)
        )
    } else {
        file_name.clone()
    };
    let target_path = base.join("assets").join(&target_name);
    if target_path != path && target_path.exists() {
        return Err(format!("{target_name} already exists"));
    }

    let mut buffer = std::io::Cursor::new(Vec::new());
    match image::guess_format(&original_bytes) {
        Ok(image::ImageFormat::Png) => {
            use image::codecs::png::{CompressionType, PngEncoder};
            let encoder =
                PngEncoder::new_with_quality(&mut buffer, CompressionType::Best, image::codecs::png::FilterType::Adaptive);
            img.write_with_encoder(encoder)
                .map_err(|e| format!("PNG encode failed: {e}"))?;
        }
        Ok(image::ImageFormat::Jpeg) => {
            let encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buffer, quality);
            img.write_with_encoder(encoder)
                .map_err(|e| format!("JPEG encode failed: {e}"))?;
        }
        // GIF/WebP/AVIF/etc.: re-codificarlos in situ cambiaría el codec real
        // del archivo sin cambiar su extensión (un .gif acabaría conteniendo
        // bytes JPEG). Solo se permiten cuando el destino es WebP (archivo
        // nuevo con su propia extensión).
        Ok(_) if convert_webp => {
            let encoder = image::codecs::webp::WebPEncoder::new_lossless(&mut buffer);
            img.write_with_encoder(encoder)
                .map_err(|e| format!("WebP encode failed: {e}"))?;
        }
        Ok(_) => {
            return Err(
                "This format cannot be optimized in place; enable \u{201c}Convert to WebP\u{201d} instead."
                    .into(),
            );
        }
        Err(e) => return Err(format!("Cannot determine the image format of {file_name}: {e}")),
    }

    let new_bytes = buffer.into_inner();
    let new_size = new_bytes.len();
    if !convert_webp && new_size >= old_size {
        // Never make the file bigger.
        return Ok(OptimizeResult {
            new_file_name: None,
            old_size,
            new_size,
            saved: 0,
        });
    }

    fs::write(&target_path, &new_bytes).map_err(|e| format!("Cannot write optimized file: {e}"))?;
    if convert_webp && target_path != path {
        let _ = fs::remove_file(&path);
    }

    Ok(OptimizeResult {
        new_file_name: if target_path == path { None } else { Some(target_name) },
        old_size,
        new_size,
        saved: old_size.saturating_sub(new_size),
    })
}

#[derive(serde::Serialize)]
pub struct OptimizeResult {
    pub new_file_name: Option<String>,
    pub old_size: usize,
    pub new_size: usize,
    pub saved: usize,
}

#[cfg(test)]
mod optimize_tests {
    use super::*;

    fn write_png(dir: &Path, name: &str, w: u32, h: u32) -> usize {
        use image::{Rgb, RgbImage};
        use image::codecs::png::{CompressionType, PngEncoder};
        let mut img = RgbImage::new(w, h);
        for (x, y, pixel) in img.enumerate_pixels_mut() {
            *pixel = Rgb([(x % 256) as u8, (y % 256) as u8, 128]);
        }
        let path = dir.join(name);
        let file = std::fs::File::create(&path).unwrap();
        let encoder =
            PngEncoder::new_with_quality(file, CompressionType::Fast, image::codecs::png::FilterType::Adaptive);
        img.write_with_encoder(encoder).unwrap();
        fs::metadata(&path).unwrap().len() as usize
    }

    #[test]
    fn optimizes_a_png_and_keeps_it_decodable() {
        let dir = std::env::temp_dir().join(format!("tw-opt-{}", std::process::id()));
        fs::create_dir_all(dir.join("assets")).unwrap();
        write_png(&dir.join("assets"), "test.png", 64, 64);
        let result =
            optimize_asset(dir.to_str().unwrap().to_string(), "test.png".into(), 75, false).unwrap();
        assert!(result.old_size > 0);
        let bytes = fs::read(dir.join("assets/test.png")).unwrap();
        let img = image::load_from_memory(&bytes).unwrap();
        assert_eq!(img.width(), 64);
        assert_eq!(img.height(), 64);
    }

    #[test]
    fn converts_to_webp_and_renames() {
        let dir = std::env::temp_dir().join(format!("tw-opt-webp-{}", std::process::id()));
        fs::create_dir_all(dir.join("assets")).unwrap();
        write_png(&dir.join("assets"), "photo.png", 32, 32);
        let result =
            optimize_asset(dir.to_str().unwrap().to_string(), "photo.png".into(), 75, true).unwrap();
        assert_eq!(result.new_file_name.as_deref(), Some("photo.webp"));
        assert!(dir.join("assets/photo.webp").exists());
        assert!(!dir.join("assets/photo.png").exists());
    }

    #[test]
    fn rejects_asset_path_traversal() {
        let dir = std::env::temp_dir().join(format!("tw-opt-evil-{}", std::process::id()));
        fs::create_dir_all(dir.join("assets")).unwrap();
        let result = optimize_asset(dir.to_str().unwrap().to_string(), "../secret.png".into(), 75, false);
        assert!(result.is_err());
    }

    #[test]
    fn refuses_to_reencode_a_gif_in_place() {
        // Regresión: un GIF optimizado in situ se re-codificaba como JPEG pero
        // conservaba la extensión .gif (codec real distinto del declarado).
        use image::codecs::gif::GifEncoder;
        use image::{Rgba, RgbaImage};
        let dir = std::env::temp_dir().join(format!("tw-opt-gif-{}", std::process::id()));
        fs::create_dir_all(dir.join("assets")).unwrap();
        let mut img = RgbaImage::new(8, 8);
        for (_, _, pixel) in img.enumerate_pixels_mut() {
            *pixel = Rgba([10, 20, 30, 255]);
        }
        let file = std::fs::File::create(dir.join("assets/anim.gif")).unwrap();
        GifEncoder::new(file).encode(img.as_raw(), 8, 8, image::ExtendedColorType::Rgba8).unwrap();

        let result = optimize_asset(dir.to_str().unwrap().to_string(), "anim.gif".into(), 75, false);
        assert!(result.is_err(), "in-place GIF re-encode must be rejected");
        // El archivo original sigue intacto y siendo un GIF válido.
        let bytes = fs::read(dir.join("assets/anim.gif")).unwrap();
        assert_eq!(image::guess_format(&bytes).unwrap(), image::ImageFormat::Gif);

        // Convertir a WebP sí está permitido (archivo nuevo).
        let webp = optimize_asset(dir.to_str().unwrap().to_string(), "anim.gif".into(), 75, true).unwrap();
        assert_eq!(webp.new_file_name.as_deref(), Some("anim.webp"));
        let _ = fs::remove_dir_all(&dir);
    }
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
                .text("command-palette", "Command Palette…")
                .text("check-issues", "Check for Issues…")
                .text("find-replace", "Find & Replace…")
                .text("toggle-preview", "Toggle Preview Mode")
                .text("toggle-box-model", "Show Box Model")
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
                .text("show-shortcuts", "Keyboard Shortcuts")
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
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(if cfg!(debug_assertions) {
                    log::LevelFilter::Debug
                } else {
                    log::LevelFilter::Info
                })
                .target(tauri_plugin_log::Target::new(
                    tauri_plugin_log::TargetKind::Stderr,
                ))
                .build(),
        )
        .manage(AppState)
        .setup(|app| {
            log::info!("tailwind-studio started; plugins initialized");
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
            optimize_asset,
            bump_preview_version,
            start_preview_server,
            stop_preview_server,
            rename_asset,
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn sanitizes_dangerous_file_names() {
        assert_eq!(sanitize_filename("photo.png"), "photo.png");
        assert_eq!(sanitize_filename("../../etc/passwd"), "etc-passwd");
        assert_eq!(sanitize_filename("my file (1).png"), "my-file--1-.png");
        assert_eq!(sanitize_filename(".."), "asset");
        assert_eq!(sanitize_filename("..."), "asset");
        assert_eq!(sanitize_filename(""), "asset");
        assert_eq!(sanitize_filename(".htaccess"), "htaccess");
    }

    #[test]
    fn rejects_relative_and_traversal_paths() {
        assert!(validate_scoped_path("project.json", false).is_err());
        assert!(validate_scoped_path("../etc/passwd", false).is_err());
        assert!(validate_scoped_path("/Users/x/../../etc/passwd", false).is_err());
        // A valid home path is accepted (may or may not exist).
        let home = dirs::home_dir().unwrap();
        let project = home.join("site.tws/project.json");
        assert!(validate_scoped_path(project.to_str().unwrap(), false).is_ok());
    }

    #[test]
    fn rejects_paths_outside_allowed_roots() {
        let etc = Path::new("/etc/passwd");
        assert!(!is_path_allowed(etc));
        // /usr/bin is not under home, /Volumes, /tmp or /Users/Shared.
        assert!(!is_path_allowed(Path::new("/usr/bin/env")));
    }

    #[test]
    fn allows_tmp_and_volumes() {
        assert!(is_path_allowed(Path::new("/tmp/x/project.json")));
        assert!(is_path_allowed(Path::new("/Volumes/Backup/site.tws")));
    }

    #[test]
    fn rejects_unsafe_export_entries() {
        let dest = Path::new("/tmp/export-test");
        std::fs::create_dir_all(dest).unwrap();
        assert!(validate_export_entry(dest, "index.html").is_ok());
        assert!(validate_export_entry(dest, "assets/main.css").is_ok());
        assert!(validate_export_entry(dest, "../escape.html").is_err());
        assert!(validate_export_entry(dest, "/etc/passwd").is_err());
        assert!(validate_export_entry(dest, "assets/../../x").is_err());
        assert!(validate_export_entry(dest, "").is_err());
        let _ = std::fs::remove_dir_all(dest);
    }

    #[test]
    fn rejects_parent_dirs_in_export_even_when_dest_missing() {
        // Destination does not exist yet: the component check still applies.
        let dest = Path::new("/tmp/does-not-exist-yet-xyz");
        assert!(validate_export_entry(dest, "../../evil.html").is_err());
        assert!(validate_export_entry(dest, "sub/ok.txt").is_ok());
    }

    #[test]
    fn detects_mime_types() {
        assert_eq!(mime_for(Path::new("a.png")), "image/png");
        assert_eq!(mime_for(Path::new("a.JPG")), "image/jpeg");
        assert_eq!(mime_for(Path::new("a.svg")), "image/svg+xml");
        assert_eq!(mime_for(Path::new("a.woff2")), "font/woff2");
        assert_eq!(mime_for(Path::new("a.css")), "text/css");
        assert_eq!(mime_for(Path::new("a.mjs")), "text/javascript");
        assert_eq!(mime_for(Path::new("a.bin")), "application/octet-stream");
    }

    #[test]
    fn rejects_asset_names_with_traversal() {
        // Asset references must not traverse: no ParentDir/RootDir components.
        let escapes = Path::new("../secret.png")
            .components()
            .any(|c| !matches!(c, Component::Normal(_)));
        let rooted = Path::new("/etc/passwd")
            .components()
            .any(|c| !matches!(c, Component::Normal(_)));
        let subpath_ok = Path::new("sub/dir/x.png")
            .components()
            .all(|c| matches!(c, Component::Normal(_)));
        let normal_ok = Path::new("normal.png")
            .components()
            .all(|c| matches!(c, Component::Normal(_)));
        assert!(escapes);
        assert!(rooted);
        assert!(subpath_ok); // stays inside assets/
        assert!(normal_ok);
    }
}
