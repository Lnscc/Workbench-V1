// No build step: the browser loads these modules straight from the server.
import { React, h, createRoot, CaptureUpdateAction, Excalidraw, MainMenu, WelcomeScreen } from "./deps.mjs";
import { params, RENDERER, MAC, KEY_PAGES, KEY_PRESENT, KEY_EXPORT, S } from "./state.mjs";
import { baseName, folderOf, shortFolder } from "/lib/names.mjs";
import { EXCALIDRAW_FONTS } from "/lib/fonts.mjs";
import { getJSON, connectEvents } from "./server-link.mjs";
import { editor, flushSync, onChange } from "./sync.mjs";
import { listedPages, openPage } from "./pages.mjs";
import { editorDefaults, inkDefaults, rememberSettings } from "./preferences.mjs";
import { presenting, setPresent, stepFrame, togglePresent } from "./present.mjs";
import { linkForSelection, onLinkOpen } from "./links.mjs";
import { loadLibraries } from "./render.mjs";
import { installTestHooks } from "./test-hooks.mjs";
import { zoomWithWheel } from "./wheel.mjs";
import { Connectors } from "./ui/connectors.mjs";
import { Minimap } from "./ui/minimap.mjs";
import { themedEditor } from "./theme-ink.mjs";
import { BlueprintPalette, blueprintDefaults, styleBlueprintGrid } from "./ui/blueprint.mjs";
import { loadFonts, registerFonts } from "./fonts.mjs";
import { PagePicker } from "./ui/page-picker.mjs";
import { RenameDialog } from "./ui/rename.mjs";
import { ExportDialog } from "./ui/export-dialog.mjs";
import { PresentControls } from "./ui/present-controls.mjs";
import { AboutDialog } from "./ui/about.mjs";
import { dialogs, openDialog, closeDialog } from "./ui/dialogs.mjs";
import { NewPageDialog } from "./ui/new-page.mjs";
import { WaitBanner, waitsOn } from "./ui/wait-banner.mjs";

// Keys: Cmd+O / Ctrl+O opens the page picker; Shift+Alt+P starts or stops
// presenting (Excalidraw uses neither); while presenting, arrows step and Esc stops.
const typing = (ev) => ev.target.closest?.("input, textarea, [contenteditable]");
const modalOpen = () => Boolean(document.querySelector(".xl-backdrop"));
document.addEventListener("keydown", (ev) => {
  if (RENDERER || modalOpen()) return;
  const mod = MAC ? ev.metaKey : ev.ctrlKey;
  if (mod && ev.shiftKey && !ev.altKey && ev.code === "KeyE") {
    ev.preventDefault();
    ev.stopPropagation();
    if (!document.body.classList.contains("doc-open")) S.openExport(); // a doc has nothing to export
    return;
  }
  if (mod && !ev.shiftKey && !ev.altKey && ev.code === "KeyO") {
    ev.preventDefault();
    ev.stopPropagation();
    S.openPicker();
    return;
  }
  if (ev.code === "KeyP" && ev.shiftKey && ev.altKey && !ev.ctrlKey && !ev.metaKey && !typing(ev)) {
    ev.preventDefault();
    ev.stopPropagation();
    togglePresent();
    return;
  }
  if (!presenting() || typing(ev)) return;
  if (ev.key === "Escape") {
    ev.preventDefault();
    ev.stopPropagation();
    setPresent(false);
    return;
  }
  const delta = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Home: -Infinity, End: Infinity }[ev.key];
  if (delta === undefined) return;
  ev.preventDefault();
  ev.stopPropagation();
  stepFrame(delta);
}, true);

// Blueprint uses Excalidraw's light ink rendering. Keep the grid local to the UI.
const THEME_KEY = "workbench.theme";
const savedTheme = RENDERER ? "light" : localStorage.getItem(THEME_KEY);
const themes = ["light", "dark", "blueprint"];
let themeNow = themes.includes(savedTheme) ? savedTheme : "light";
const editorTheme = () => themeNow === "blueprint" ? "light" : themeNow;
document.body.classList.toggle("blueprint", themeNow === "blueprint");
let regularColors = { currentItemStrokeColor: "#1e1e1e", currentItemBackgroundColor: "transparent" };

function selectTheme(theme) {
  if (theme === themeNow || RENDERER) return;
  const previous = themeNow;
  themeNow = theme;
  localStorage.setItem(THEME_KEY, theme);
  document.body.classList.toggle("blueprint", theme === "blueprint");
  const state = S.api.getAppState();
  const appState = { theme: editorTheme() };
  if (theme === "blueprint") {
    regularColors = { currentItemStrokeColor: state.currentItemStrokeColor, currentItemBackgroundColor: state.currentItemBackgroundColor };
    Object.assign(appState, blueprintDefaults, inkDefaults(true));
    S.pageBackground = state.viewBackgroundColor;
    appState.viewBackgroundColor = "transparent";
  } else if (previous === "blueprint") {
    Object.assign(appState, regularColors, inkDefaults(false));
    appState.viewBackgroundColor = S.pageBackground;
  }
  if (state.theme !== appState.theme || appState.viewBackgroundColor !== undefined) {
    S.api.updateScene({ elements: S.api.getSceneElementsIncludingDeleted(), appState, captureUpdate: CaptureUpdateAction.NEVER });
  }
  S.setUi((s) => ({ ...s }));
}

// Present is greyed out on a page without frames; its tooltip says why.
let hasFramesNow = false;
function onEditorChange(elements, appState) {
  const has = elements.some((e) => e.type === "frame" && !e.isDeleted);
  if (has !== hasFramesNow) {
    hasFramesNow = has;
    S.setUi((s) => ({ ...s, hasFrames: has }));
  }
  if (appState?.theme && appState.theme !== editorTheme()) selectTheme(appState.theme);
  if (!RENDERER && S.currentPage && editor.state === "person" && !presenting() && !appState.viewModeEnabled) {
    rememberSettings(appState, S.currentPage, themeNow === "blueprint", S.pageBackground);
  }
  onChange();
}

// On an empty page: Excalidraw's own welcome screen, filled with ours. It goes
// away once something is drawn (Excalidraw's behaviour).
const welcome = (page) =>
  h(WelcomeScreen, null,
    h(WelcomeScreen.Center, null,
      h(WelcomeScreen.Center.Logo, null,
        h("span", { className: "xl-welcome-logo", "data-testid": "welcome" },
          h("img", { src: "/page/logo.svg", alt: "", "aria-hidden": true }), "Workbench")),
      h(WelcomeScreen.Center.Heading, null,
        h("span", null, h("b", null, page ?? "This page"), " is empty. Draw here, or ask your agent:"),
        h("span", { className: "xl-welcome-ask", "data-testid": "welcome-ask" }, `"sketch our signup flow on ${page ?? "this page"}"`)),
      h(WelcomeScreen.Center.Menu, null,
        h(WelcomeScreen.Center.MenuItem, { onSelect: () => S.newPage(), "data-testid": "welcome-new-page" }, "New page…"),
        h(WelcomeScreen.Center.MenuItem, { onSelect: () => S.openPicker(), shortcut: KEY_PAGES, "data-testid": "welcome-pages" }, "Open page…"))));

// The page pill: the page on screen, the page count, and pages an agent waits on.
// A long name in deep folders: the folders shrink to one character each
// ("p / r / interviews") before the page name is cut; the tooltip has it whole.
function Pill({ page, n, waiting, isMobile }) {
  const [shortFor, setShortFor] = React.useState(null);
  const nameRef = React.useRef(null);
  const short = shortFor === page;
  React.useLayoutEffect(() => {
    const b = nameRef.current;
    if (!short && b && page && folderOf(page) && b.scrollWidth > b.clientWidth) setShortFor(page);
  });
  const folder = page && folderOf(page) ? (short ? shortFolder(page) : folderOf(page)) : "";
  return h("button", { className: "xl-pill", onClick: S.openPicker, "data-testid": "page-pill", title: `${page ? page + " · " : ""}Open page (${KEY_PAGES})` },
    h("img", { className: "xl-mark", src: "/page/logo.svg", alt: "", "aria-hidden": true, "data-testid": "pill-mark" }),
    // A page in a folder: "project-a / overview", the folder muted.
    folder ? h("span", { className: "xl-muted", "data-testid": "pill-folder" }, `${folder.split("/").join(" / ")} / `) : null,
    h("b", { ref: nameRef, "data-testid": "pill-name" }, page ? baseName(page) : "…"),
    isMobile ? null : h("span", { className: "xl-muted" }, `· ${n} page${n === 1 ? "" : "s"}`),
    // Pages an agent waits on (workbench wait): counted here, marked in the picker; nothing louder, so the person keeps their focus.
    waiting ? h("span", { className: "xl-pill-waiting", "data-testid": "pill-waiting", title: "Your agent is waiting for you: open the page list" }, `(${waiting} waiting)`) : null,
    h("span", { className: "xl-muted", "aria-hidden": true }, "▾"));
}

function App() {
  const [defaults] = React.useState(() => ({ ...editorDefaults(), ...inkDefaults(themeNow === "blueprint") }));
  const themeMenu = h(MainMenu.Group, { title: "Theme" },
    themes.map((theme) => h(MainMenu.Item, {
      key: theme, onSelect: () => selectTheme(theme), "data-testid": "menu-" + theme,
      icon: h("span", { className: "xl-swatch " + theme, "aria-hidden": true }),
      shortcut: themeNow === theme ? "✓" : undefined,
    }, theme === "blueprint" ? "Blueprint" : theme === "dark" ? "Dark mode" : "Light mode")));
  const [ui, set] = React.useState({ pages: [], docs: [], skipped: [], page: null, present: false, presentPos: null, hasFrames: false, waits: [] });
  const [dialog, setDialog] = React.useState(dialogs.state);
  React.useEffect(() => dialogs.subscribe(setDialog), []);
  S.setUi = set;
  S.openPicker = () => openDialog("PICKER");
  S.openExport = () => S.currentPage && openDialog("EXPORT");
  S.openAbout = () => openDialog("ABOUT");
  const aboutItem = h(MainMenu.Item, { onSelect: S.openAbout, icon: h("img", { className: "xl-menu-mark", src: "/page/logo.svg", alt: "" }), "data-testid": "menu-about" }, "About Workbench");
  // New page, starting in `folder` (the picker's + page here), else the page's own folder.
  const newPage = (S.newPage = (folder) => { set((s) => ({ ...s, newIn: folder ?? null })); openDialog("NEW"); });

  React.useEffect(() => {
    getJSON("/api/pages").then(({ pages, docs, skipped }) => set((s) => ({ ...s, pages, docs, skipped }))).catch(() => {});
  }, []);

  const n = listedPages(ui).length;
  const waiting = new Set(ui.waits.map((w) => w.page)).size;
  const pill = (isMobile) => ui.present || RENDERER ? null : h(Pill, { page: ui.page, n, waiting, isMobile });
  const present = () => ui.present || RENDERER ? null :
    h("span", { className: "xl-tipwrap" },
      h("button", { className: "xl-present" + (ui.hasFrames ? "" : " off"), onClick: togglePresent, "data-testid": "present-toggle", "aria-describedby": "xl-present-tip" }, "▶ Present"),
      h("div", { className: "xl-tip", role: "tooltip", id: "xl-present-tip" },
        h("b", null, "Present", h("kbd", null, KEY_PRESENT)),
        ui.hasFrames
          ? "Show one frame at a time, starting from the selected frame, with a laser pointer. ← → step through frames; click a linked shape to jump to its frame. Esc stops. Nothing on the page changes."
          : "This page has no frames yet. Present shows frames one at a time: add a frame (F), or ask your agent for slides."));

  return h(React.Fragment, null,
    h("div", { id: "canvas" },
      h(Excalidraw, {
        onInitialize: async (a) => {
          S.api = RENDERER ? a : themedEditor(a);
          if (!RENDERER) styleBlueprintGrid(a);
          try {
            await loadFonts(); // before the first page or patch measures any text
            const { pages } = await getJSON("/api/pages");
            const start = params.get("page") || pages[0]?.name;
            if (start) await openPage(start, params.get("element"), { heading: location.hash ? decodeURIComponent(location.hash.slice(1)) : undefined });
            connectEvents();
            loadLibraries();
          } catch (err) {
            console.error(err);
          }
        },
        initialData: { appState: {
          theme: editorTheme(),
          ...(themeNow === "blueprint" ? blueprintDefaults : {}),
          currentItemRoughness: 0,
          currentItemFontFamily: EXCALIDRAW_FONTS.Helvetica,
          currentItemFillStyle: "solid",
          ...defaults,
        } },
        onChange: onEditorChange,
        onLinkOpen,
        generateLinkForSelection: (id) => linkForSelection(id),
        viewModeEnabled: ui.present,
        validateEmbeddable: false,
        renderTopLeftUI: pill,
        renderTopRightUI: present,
        UIOptions: { canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: false } },
      },
        // On a markdown doc the menu is the doc's: new, open, rename, about.
        ui.page?.endsWith(".md")
          ? h(MainMenu, null,
            h(MainMenu.Group, { title: "Workbench" },
              h(MainMenu.Item, { onSelect: () => newPage(), "data-testid": "menu-new-page" }, "New page…"),
              h(MainMenu.Item, { onSelect: S.openPicker, shortcut: KEY_PAGES, "data-testid": "menu-pages" }, "Open page…"),
              h(MainMenu.Item, { onSelect: () => openDialog("RENAME"), "data-testid": "menu-rename" }, "Rename or move this doc…"),
            ),
            themeMenu,
            h(MainMenu.Separator),
            aboutItem)
          : h(MainMenu, null,
            h(MainMenu.Group, { title: "Workbench" },
              h(MainMenu.Item, { onSelect: () => newPage(), "data-testid": "menu-new-page" }, "New page…"),
              h(MainMenu.Item, { onSelect: S.openPicker, shortcut: KEY_PAGES, "data-testid": "menu-pages" }, "Open page…"),
              h(MainMenu.Item, { onSelect: () => openDialog("RENAME"), "data-testid": "menu-rename" }, "Rename or move this page…"),
              h(MainMenu.Separator),
              h(MainMenu.Item, { onSelect: S.openExport, shortcut: KEY_EXPORT, "data-testid": "menu-export" }, "Export…"),
              h(MainMenu.Item, { onSelect: togglePresent, shortcut: KEY_PRESENT, "data-testid": "menu-present" }, "Present")),
            h(MainMenu.Separator),
            h(MainMenu.DefaultItems.SearchMenu),
            h(MainMenu.DefaultItems.CommandPalette),
            h(MainMenu.DefaultItems.Help),
            aboutItem,
            h(MainMenu.DefaultItems.ClearCanvas),
            h(MainMenu.Separator),
            themeMenu,
            themeNow !== "blueprint" && h(MainMenu.DefaultItems.ChangeCanvasBackground)),
        RENDERER ? null : welcome(ui.page))),
    !RENDERER && S.api && ui.page && !ui.page.endsWith(".md") && !ui.present && dialog === "canvas"
      ? h(React.Fragment, { key: ui.page }, h(Connectors, { api: S.api }), h(Minimap, { api: S.api })) : null,
    themeNow === "blueprint" && S.api && !ui.present && !ui.page?.endsWith(".md") && dialog === "canvas"
      ? h(BlueprintPalette, { api: S.api }) : null,
    ui.present && ui.presentPos ? h(PresentControls, { pos: ui.presentPos }) : null,
    !RENDERER && !ui.present && ui.waits.some((w) => w.page === ui.page) ? h(WaitBanner, { waits: ui.waits.filter((w) => w.page === ui.page) }) : null,
    dialog === "picker" ? h(PagePicker, { pages: ui.pages, docs: ui.docs, skipped: ui.skipped, current: ui.page, waiting: new Set(ui.waits.map((w) => w.page)), onClose: closeDialog, onNew: (folder) => newPage(folder) }) : null,
    dialog === "new" ? h(NewPageDialog, { names: ui.pages.map((p) => p.name), folder: ui.newIn ?? folderOf(ui.page ?? ""), onClose: closeDialog }) : null,
    dialog === "rename" ? h(RenameDialog, { current: ui.page, names: ui.pages.map((p) => p.name), onClose: closeDialog }) : null,
    dialog === "export" ? h(ExportDialog, { page: ui.page, onClose: closeDialog }) : null,
    dialog === "about" ? h(AboutDialog, { onClose: closeDialog }) : null);
}

registerFonts(); // before Excalidraw mounts: its font menu reads the list once
const root = document.getElementById("root");
if (!RENDERER) root.addEventListener("wheel", zoomWithWheel, { capture: true, passive: false });
createRoot(root).render(h(App));
window.addEventListener("pagehide", () => flushSync({ keepalive: true }));
installTestHooks();
