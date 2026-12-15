// Corresponding columns keep the same hue when a label gains or loses its fill.
export const light = ["#ffffff", "#84e6ff", "#a5efce", "#ffea99", "#ffc4a5", "#ffbddc"];
export const dark = ["#112d50", "#064555", "#124734", "#534000", "#653321", "#652b4c"];

const shapes = new Set(["rectangle", "diamond", "ellipse", "stickynote"]);
const strokes = new Set(["text", "line", "arrow", "freedraw"]);
const grid = "#20476e";

function luminance(color) {
  if (!/^#[a-f0-9]{6}$/i.test(color)) return null;
  const [r, g, b] = color.slice(1).match(/../g).map((hex) => {
    const v = parseInt(hex, 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// A heading may sit on a separate rectangle without being bound to it.
function covers(box, x, y) {
  const dx = x - box.x - box.width / 2, dy = y - box.y - box.height / 2;
  const c = Math.cos(box.angle), s = Math.sin(box.angle);
  const u = Math.abs(dx * c + dy * s) * 2 / box.width;
  const v = Math.abs(dy * c - dx * s) * 2 / box.height;
  if (box.type === "ellipse") return u * u + v * v <= 1;
  if (box.type === "diamond") return u + v <= 1;
  return u <= 1 && v <= 1;
}

function backdrop(e, boxes) {
  const x = e.x + e.width / 2, y = e.y + e.height / 2;
  return boxes.findLast((b) => b.id === e.containerId || covers(b, x, y));
}

function surface(e) {
  return !e.isDeleted && shapes.has(e.type) && e.opacity > 0 && luminance(e.backgroundColor) !== null;
}

export function onLightFill(e, scene) {
  if (e?.type === "text") e = backdrop(e, scene.slice(0, scene.indexOf(e)).filter(surface));
  return e && surface(e) && luminance(e.backgroundColor) >= 0.18;
}

function readable(color, background, text) {
  const fg = luminance(color), bg = luminance(background);
  if (fg === null || bg === null) return color;
  const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  if (ratio >= (text ? 4.5 : 3)) return color;
  const palette = bg < 0.18 ? light : dark;
  const index = Math.max(light.indexOf(color), dark.indexOf(color));
  if (index >= 0) return palette[index];
  // Retain the hue of existing accents. Neutral and near-black ink uses white.
  if (fg < 0.04 || bg >= 0.18) return palette[0];
  const rgb = color.slice(1).match(/../g).map((hex) => parseInt(hex, 16));
  return "#" + rgb.map((v) => Math.round(v + (255 - v) * 0.7).toString(16)).join("");
}

// Only the visible editor gets display colors. Sync, patches and page changes
// read the source colors, including when a displayed element is moved or edited.
export function themedEditor(api) {
  let replacements = new Map();
  function sourceElements() {
    return api.getSceneElementsIncludingDeleted().map((e) => {
      const pair = replacements.get(e.id);
      return pair && pair.display === e.strokeColor ? { ...e, strokeColor: pair.source } : e;
    });
  }
  function updateScene(update) {
    if (!update.elements) return api.updateScene(update);
    const blueprint = document.body.classList.contains("blueprint");
    const paper = blueprint ? grid : (update.appState?.viewBackgroundColor || api.getAppState().viewBackgroundColor);
    const boxes = [], next = new Map();
    const elements = update.elements.map((e) => {
      if (e.isDeleted) return e;
      if (surface(e)) {
        boxes.push(e);
        return e;
      }
      if (!strokes.has(e.type) && !shapes.has(e.type)) return e;
      // Regular themes keep the original ink, except for Blueprint's light palette.
      if (!blueprint && !light.includes(e.strokeColor)) return e;
      const box = e.type === "text" && backdrop(e, boxes);
      const display = readable(e.strokeColor, box ? box.backgroundColor : paper, e.type === "text");
      if (display === e.strokeColor) return e;
      next.set(e.id, { source: e.strokeColor, display });
      return { ...e, strokeColor: display };
    });
    replacements = next;
    api.updateScene({ ...update, elements });
  }
  return { ...api, getSceneElementsIncludingDeleted: sourceElements, updateScene };
}
