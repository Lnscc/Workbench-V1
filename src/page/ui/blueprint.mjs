import { React, h, CaptureUpdateAction, convertToExcalidrawElements } from "../deps.mjs";

import { light, dark, onLightFill } from "../theme-ink.mjs";

const names = ["White", "Cyan", "Mint", "Yellow", "Peach", "Pink"];
const darkNames = ["Navy", "Teal", "Forest", "Ochre", "Rust", "Berry"];
export const blueprintDefaults = { currentItemStrokeColor: light[0], currentItemBackgroundColor: "transparent" };

// Excalidraw 0.18 draws its grid directly on the static canvas and exposes no
// grid colors. Scope the adjustment to that canvas and its full-span grid paths.
// The editor still owns snapping, zoom, spacing and the Toggle Grid action.
export function styleBlueprintGrid(api) {
  const ctx = document.querySelector("#canvas canvas.excalidraw__canvas.static")?.getContext("2d");
  if (!ctx) return;
  const lineTo = ctx.lineTo;
  ctx.lineTo = function (x, y) {
    const major = this.strokeStyle === "#dddddd";
    if ((major || this.strokeStyle === "#e5e5e5") && document.body.classList.contains("blueprint")) {
      const { gridModeEnabled, gridSize } = api.getAppState();
      // Grid lines end up to two cells past the viewport, in unshifted coordinates.
      // It restores the context before drawing scene elements.
      const { a, e, f } = this.getTransform();
      const atEdge = (position, size) => position >= size / a - 1 && position <= size / a + 2 * gridSize + 1;
      if (gridModeEnabled && e === 0 && f === 0 && a > 0 &&
          (atEdge(x, this.canvas.width) || atEdge(y, this.canvas.height))) {
        this.strokeStyle = major ? "#20476e" : "#1a426b";
        this.setLineDash([]);
      }
    }
    return lineTo.call(this, x, y);
  };
}

function ink(color, onCard) {
  const index = Math.max(light.indexOf(color), dark.indexOf(color), 0);
  return (onCard ? dark : light)[index];
}

function changeColor(api, mode, color, ids) {
  const elements = [...api.getSceneElementsIncludingDeleted()];
  const selected = (e) => !e.isDeleted && !e.locked && ids[e.id];
  const targets = elements.filter(selected);
  const changes = new Map();
  const appState = {};
  if (!Object.keys(ids).length) {
    if (mode === "fill") appState.currentItemBackgroundColor = color;
    else appState.currentItemStrokeColor = color;
  }
  for (const e of targets) {
    if (["image", "frame", "embeddable"].includes(e.type)) continue;
    if (mode === "label" && e.type === "text" && !e.containerId) {
      const [box] = convertToExcalidrawElements([{
        type: "rectangle", x: e.x - 10, y: e.y - 5, width: e.width + 20, height: e.height + 10,
        angle: e.angle, backgroundColor: color, strokeColor: "transparent", roughness: 0, fillStyle: "solid",
      }]);
      changes.set(e.id, { containerId: box.id, strokeColor: ink(e.strokeColor, true), textAlign: "center", verticalAlign: "middle" });
      elements.splice(elements.indexOf(e), 0, { ...box, index: null, frameId: e.frameId, groupIds: e.groupIds, boundElements: [{ id: e.id, type: "text" }] });
      appState.selectedElementIds = { [box.id]: true };
    } else if (mode === "fill" && e.type !== "text") {
      changes.set(e.id, { backgroundColor: color, fillStyle: "solid" });
    } else if (mode === "stroke") {
      changes.set(e.id, { strokeColor: color });
    }
  }
  for (const e of elements) {
    if (e.isDeleted || e.locked || e.type !== "text" || !ids[e.containerId]) continue;
    const box = targets.find((t) => t.id === e.containerId);
    if (box) changes.set(e.id, { strokeColor: ink(mode === "stroke" ? color : e.strokeColor,
      mode === "fill" ? color !== "transparent" : onLightFill(box)) });
  }
  api.updateScene({
    appState,
    elements: elements.map((e) => changes.has(e.id) ? {
      ...e, ...changes.get(e.id), version: e.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: Date.now(),
    } : e),
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
}

export function BlueprintPalette({ api }) {
  const [picker, setPicker] = React.useState(null);
  const panel = React.useRef(null);
  React.useEffect(() => {
    // Only initialize new, empty labels. Existing text keeps its saved color.
    let editing;
    return api.onChange((elements, state) => {
      const text = state.editingTextElement;
      if (editing === text?.id) return;
      editing = text?.id;
      if (!text?.containerId || text.text || text.locked) return;
      const box = elements.find((e) => e.id === text.containerId);
      if (onLightFill(box)) api.mutateElement(text, { strokeColor: ink(text.strokeColor, true) });
    });
  }, [api]);
  React.useEffect(() => {
    // The pinned editor exposes the two triggers, but no custom palette prop.
    function open(event) {
      const button = event.target.closest?.('#canvas [data-openpopup="elementStroke"], #canvas [data-openpopup="elementBackground"]');
      if (!button) return;
      event.stopPropagation();
      event.preventDefault();
      const bounds = button.getBoundingClientRect();
      const state = api.getAppState();
      const ids = state.editingTextElement ? { [state.editingTextElement.id]: true } : state.selectedElementIds;
      setPicker({ fill: button.dataset.openpopup === "elementBackground", bounds, ids, button });
    }
    function shortcut(event) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
          event.target.closest?.("input, textarea, [contenteditable]")) return;
      const popup = { KeyS: "elementStroke", KeyG: "elementBackground" }[event.code];
      if (!popup) return;
      const button = document.querySelector('#canvas [data-openpopup="' + popup + '"]');
      if (!button?.getClientRects().length) return;
      event.preventDefault();
      event.stopPropagation();
      button.click();
    }
    document.addEventListener("click", open, true);
    window.addEventListener("keydown", shortcut, true);
    return () => {
      document.removeEventListener("click", open, true);
      window.removeEventListener("keydown", shortcut, true);
    };
  }, []);
  React.useLayoutEffect(() => {
    if (!picker) return;
    const node = panel.current;
    node.showPopover();
    node.style.left = Math.max(6, Math.min(innerWidth - node.offsetWidth - 6, picker.bounds.right + 8)) + "px";
    node.style.top = Math.max(6, Math.min(innerHeight - node.offsetHeight - 6, picker.bounds.top)) + "px";
    node.querySelector("button").focus({ preventScroll: true });
  }, [picker]);
  if (!picker) return null;
  const elements = api.getSceneElements();
  const targets = elements.filter((e) => picker.ids[e.id]);
  const label = targets.length === 1 && targets[0].type === "text" && !targets[0].containerId;
  const card = targets.length && targets.every((e) => onLightFill(e, elements));
  function row(title, mode, palette) {
    return h("div", null, h("strong", null, title), h("div", { className: "bp-colors" },
      palette.map((color, i) => {
        const name = color === "transparent" ? "No fill" : (palette === dark ? darkNames : names)[i];
        return h("button", { key: color, type: "button", title: name, "aria-label": name,
          "data-testid": "bp-" + mode + "-" + i, style: { backgroundColor: color },
          onClick: () => {
            changeColor(api, mode, color, picker.ids);
            panel.current.hidePopover();
            setPicker(null);
            picker.button.focus({ preventScroll: true });
          },
        });
      })));
  }
  return h("div", { ref: panel, popover: "auto", className: "bp-palette", role: "dialog", "aria-label": "Blueprint colors",
    onToggle: (e) => { if (e.currentTarget && !e.currentTarget.matches(":popover-open")) setPicker(null); } },
    picker.fill ? row("Fill", "fill", [...light, "transparent"]) : row(card ? "On card" : "On blueprint", "stroke", card ? dark : light),
    label && !picker.fill ? row("Add label background", "label", light) : null);
}
