/**
 * Files panel — the project browser: assets, pages and components.
 */

import { useState } from "react";
import { useStore } from "../state/store";
import { assetThumb, preloadAssets } from "../state/assets";
import { IconButton, EmptyState } from "./controls";
import { dragBus } from "../state/dragBus";
import { Icons } from "./icons";
import { open } from "@tauri-apps/plugin-dialog";
import { BUILTIN_COMPONENTS, groupedLibrary } from "../core/components";
import { summarize, checkProject } from "../core/issues";

export function FilesPanel() {
  const project = useStore((s) => s.project);

  if (!project) return <EmptyState title="No project" />;

  return (
    <div className="tw-panel-twists">
      <PagesSection />
      <AssetsSection />
      <ComponentsSection />
      <IssuesSection />
    </div>
  );
}

// ---------------------------------------------------------------------------

function PagesSection() {
  const project = useStore((s) => s.project)!;
  const activePageId = useStore((s) => s.activePageId);
  return (
    <section className="tw-files-section">
      <header className="tw-files-header">
        <h3>Pages</h3>
        <IconButton title="New page from template" onClick={() => useStore.getState().setDialog("pageTemplate", true)}>
          <Icons.Plus />
        </IconButton>
      </header>
      <ul className="tw-files-list">
        {project.pages.map((page) => (
          <li
            key={page.id}
            className={`tw-files-row${page.id === activePageId ? " is-active" : ""}`}
            onClick={() => useStore.getState().setActivePage(page.id)}
          >
            <span className="tw-files-name" title={page.fileName}>
              {page.name}
              {page.id === project.homepageId ? <span className="tw-badge">home</span> : null}
              {page.hidden ? <span className="tw-badge is-warn">hidden</span> : null}
            </span>
            <span className="tw-files-actions">
              <IconButton
                title="Set as homepage"
                onClick={() => useStore.getState().setHomepage(page.id)}
                disabled={page.id === project.homepageId}
              >
                <Icons.Eye />
              </IconButton>
              <IconButton title="Duplicate page" onClick={() => useStore.getState().duplicatePage(page.id)}>
                <Icons.Copy />
              </IconButton>
              <IconButton
                title="Delete page"
                onClick={() => {
                  useStore.getState().requestConfirm({
                    title: `Delete page “${page.name}”?`,
                    message: "This cannot be undone except via undo.",
                    confirmLabel: "Delete",
                    danger: true,
                    onConfirm: () => useStore.getState().deletePage(page.id),
                  });
                }}
              >
                <Icons.Trash />
              </IconButton>
            </span>
          </li>
        ))}
      </ul>
      <button
        className="tw-button tw-button-ghost tw-files-more"
        onClick={() => useStore.getState().setDialog("settings", true)}
      >
        Manage pages & export in Settings…
      </button>
    </section>
  );
}

// ---------------------------------------------------------------------------

function AssetsSection() {
  const project = useStore((s) => s.project)!;
  const projectDir = useStore((s) => s.projectDir);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const onImport = async (): Promise<void> => {
    const picked = await open({
      multiple: true,
      filters: [{ name: "Assets", extensions: ["png", "jpg", "jpeg", "gif", "svg", "webp", "avif", "woff", "woff2", "ttf", "otf", "mp4", "webm", "css", "js"] }],
    });
    if (!picked) return;
    const paths = Array.isArray(picked) ? picked : [picked];
    await useStore.getState().importAssets(paths);
    if (projectDir) void preloadAssets(useStore.getState().project!, projectDir);
  };

  const commitRename = async (oldName: string): Promise<void> => {
    setRenaming(null);
    await useStore.getState().renameAsset(oldName, renameValue);
    if (projectDir) void preloadAssets(useStore.getState().project!, projectDir);
  };

  return (
    <section className="tw-files-section">
      <header className="tw-files-header">
        <h3>Assets</h3>
        <IconButton title="Import assets" onClick={onImport} disabled={!projectDir}>
          <Icons.Plus />
        </IconButton>
      </header>
      {!projectDir ? (
        <p className="tw-dialog-hint">Save the project to import assets.</p>
      ) : null}
      {project.assets.length === 0 ? (
        <EmptyState title="No assets yet" hint="Import images, fonts or other files." />
      ) : (
        <ul className="tw-assets-list">
          {project.assets.map((asset) => (
            <li key={asset.id} className="tw-asset-row" title={asset.name}>
              <div className="tw-asset-row-head">
                <img className="tw-asset-row-thumb" src={assetThumb(projectDir, asset.name, asset.kind)} alt="" />
                {renaming === asset.name ? (
                  <input
                    className="tw-input"
                    autoFocus
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onBlur={() => commitRename(asset.name)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === "Enter") void commitRename(asset.name);
                      if (e.key === "Escape") setRenaming(null);
                    }}
                  />
                ) : (
                  <span
                    className="tw-files-name"
                    onDoubleClick={() => {
                      setRenaming(asset.name);
                      setRenameValue(asset.name);
                    }}
                    title={`${asset.name} — double-click to rename`}
                  >
                    {asset.name}
                  </span>
                )}
              </div>
              {/* Opciones bajo la fila, visibles al hacer hover o foco por
                  teclado: así la lista puede crecer sin taps falsos. */}
              <span className="tw-asset-row-actions">
                {asset.kind === "image" ? (
                  <IconButton title="Optimize image" onClick={() => useStore.getState().openOptimize(asset.name)}>
                    <Icons.Image />
                  </IconButton>
                ) : null}
                <IconButton
                  title="Insert as image"
                  disabled={asset.kind !== "image" && asset.kind !== "svg"}
                  onClick={() => {
                    // Sin parentId: el store inserta en la selección actual
                    // (dentro del contenedor seleccionado o junto a él), no
                    // siempre al final del body.
                    // Tamaño por defecto visible: sin clases, una imagen
                    // pequeña queda invisible en el lienzo hasta que se
                    // redimensiona.
                    useStore.getState().insertHtml(
                      `<img src="${asset.name}" alt="" class="h-auto w-full max-w-md">`,
                    );
                  }}
                >
                  <Icons.Image />
                </IconButton>
                <IconButton
                  title="Rename"
                  onClick={() => {
                    setRenaming(asset.name);
                    setRenameValue(asset.name);
                  }}
                >
                  <Icons.Settings />
                </IconButton>
                <IconButton title="Delete asset" onClick={() => void useStore.getState().deleteAsset(asset.name)}>
                  <Icons.Trash />
                </IconButton>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------

function ComponentsSection() {
  const project = useStore((s) => s.project)!;
  return (
    <section className="tw-files-section">
      <header className="tw-files-header">
        <h3>Components</h3>
      </header>
      {project.components.length === 0 ? (
        <EmptyState title="No reusable components" hint="Select elements on the canvas and create one." />
      ) : (
        <ul className="tw-files-list">
          {project.components.map((def) => (
            <li key={def.id} className="tw-files-row">
              <span className="tw-files-name" title={`${def.props.length} propert${def.props.length === 1 ? "y" : "ies"}`}>
                {def.name}
                <span className="tw-badge">{def.props.length}p</span>
              </span>
              <span className="tw-files-actions">
                {/* Editor dedicado: abre una vista a pantalla completa con solo
                    este componente, editable y con guardado/cierre. */}
                <IconButton title="Edit component" onClick={() => useStore.getState().startComponentEdit(def.id)}>
                  <Icons.Pencil />
                </IconButton>
                <IconButton title="Update all instances" onClick={() => useStore.getState().syncComponentInstances(def.id)}>
                  <Icons.Redo />
                </IconButton>
                <IconButton title="Insert instance" onClick={() => useStore.getState().insertComponentInstance(def.id)}>
                  <Icons.Plus />
                </IconButton>
                <IconButton
                  title="Export this component (.twcomp)"
                  onClick={() => void useStore.getState().exportComponentFile([def.id])}
                >
                  <Icons.Export />
                </IconButton>
                <IconButton
                  title="Delete definition"
                  onClick={() => {
                    useStore.getState().requestConfirm({
                      title: `Delete component “${def.name}”?`,
                      message: "Existing instances stay as detached elements.",
                      confirmLabel: "Delete",
                      danger: true,
                      onConfirm: () => useStore.getState().deleteComponent(def.id),
                    });
                  }}
                >
                  <Icons.Trash />
                </IconButton>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------

function IssuesSection() {
  const project = useStore((s) => s.project)!;
  const summary = summarize(checkProject(project));
  const total = summary.errors + summary.warnings + summary.infos;
  return (
    <section className="tw-files-section">
      <button className="tw-files-issues" onClick={() => useStore.getState().setDialog("issues", true)}>
        <Icons.Cursor />
        <span>
          {total === 0
            ? "No issues found"
            : `${summary.errors} errors · ${summary.warnings} warnings · ${summary.infos} hints`}
        </span>
      </button>
    </section>
  );
}

/** Favorites group rendered inside the component library. */
export function LibraryFavorites() {
  const favorites = useStore((s) => s.favorites);
  const toggleFavorite = useStore.getState().toggleFavorite;
  const builtins = BUILTIN_COMPONENTS.filter((c) => favorites.includes(c.id));
  if (builtins.length === 0) return null;
  return (
    <div className="tw-library-group">
      <div className="tw-library-group-title is-static">★ Favorites</div>
      <div className="tw-library-group-body">
        {builtins.map((c) => (
          <ComponentCardRow key={c.id} id={c.id} name={c.name} favorite onToggleFavorite={() => toggleFavorite(c.id)} />
        ))}
      </div>
    </div>
  );
}

function ComponentCardRow({
  id,
  name,
  favorite,
  onToggleFavorite,
}: {
  id: string;
  name: string;
  favorite?: boolean;
  onToggleFavorite: () => void;
}) {
  return (
    <div className="tw-component-card">
      <button
        type="button"
        className="tw-component-main"
        title={`${name} — drag to canvas, or click to insert`}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const start = { x: e.clientX, y: e.clientY };
          let started = false;
          const onMove = (ev: PointerEvent): void => {
            if (!started && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 6) {
              started = true;
              dragBus.start(id);
              cleanup();
            }
          };
          const onUp = (): void => {
            if (!started) useStore.getState().insertLibraryComponent(id);
            cleanup();
          };
          const cleanup = (): void => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
          };
          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
        }}
      >
        <span className="tw-component-name">{name}</span>
      </button>
      <button
        type="button"
        className={`tw-fav${favorite ? " is-on" : ""}`}
        title={favorite ? "Remove from favorites" : "Add to favorites"}
        onClick={onToggleFavorite}
      >
        ★
      </button>
    </div>
  );
}

/** Full library with favorites (used by the library panel). */
export function useGroupedLibrary() {
  return groupedLibrary();
}
