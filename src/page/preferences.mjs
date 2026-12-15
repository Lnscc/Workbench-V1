import { FONT_IDS } from "/lib/fonts.mjs";
import { RENDERER } from "./state.mjs";

const oneOf = (...values) => value => values.includes(value);
const bool = oneOf(true, false);
const color = value => typeof value === "string" && /^(transparent|#[\da-f]{3,8})$/i.test(value) && CSS.supports("color", value);
const arrow = oneOf(null, "arrow", "bar", "dot", "triangle", "triangle_outline", "circle", "circle_outline",
  "diamond", "diamond_outline", "crowfoot_one", "crowfoot_many", "crowfoot_one_or_many");
const editor = {
  gridModeEnabled: bool, objectsSnapModeEnabled: bool, zenModeEnabled: bool,
  gridSize: n => Number.isInteger(n) && n >= 1 && n <= 100,
  gridStep: n => Number.isInteger(n) && n >= 1 && n <= 100,
  currentItemFontFamily: oneOf(...Object.values(FONT_IDS)),
  currentItemFontSize: n => Number.isFinite(n) && n > 0 && n <= 1000,
  currentItemTextAlign: oneOf("left", "center", "right"),
  currentItemRoughness: oneOf(0, 1, 2),
  currentItemFillStyle: oneOf("solid", "hachure", "cross-hatch", "zigzag"),
  currentItemStrokeStyle: oneOf("solid", "dashed", "dotted"),
  currentItemStrokeWidth: n => Number.isFinite(n) && n > 0 && n <= 100,
  currentItemOpacity: n => Number.isFinite(n) && n >= 0 && n <= 100,
  currentItemRoundness: oneOf("round", "sharp"),
  currentItemStartArrowhead: arrow, currentItemEndArrowhead: arrow,
  currentItemArrowType: oneOf("sharp", "round", "elbow"),
};
const colors = { currentItemStrokeColor: color, currentItemBackgroundColor: color };
const board = {
  scrollX: Number.isFinite, scrollY: Number.isFinite,
  zoom: n => Number.isFinite(n) && n >= 0.1 && n <= 30,
  viewBackgroundColor: color,
};
const boardKey = name => "workbench.board." + name;
const inkKey = blueprint => blueprint ? "workbench.ink.blueprint" : "workbench.ink";

function read(key, schema) {
  if (RENDERER) return {};
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (data) return Object.fromEntries(Object.entries(schema)
      .filter(([k, valid]) => valid(data[k])).map(([k]) => [k, data[k]]));
  } catch { /* Fall back to the editor defaults. */ }
  return {};
}

// onChange also fires on pointer movement. Only write actual preference changes.
const previous = new Map();
function save(key, schema, state) {
  const last = previous.get(key);
  if (last && Object.keys(schema).every(k => state[k] === last[k])) return;
  const data = {}, observed = {};
  for (const [k, valid] of Object.entries(schema)) {
    observed[k] = state[k];
    if (valid(state[k])) data[k] = state[k];
  }
  previous.set(key, observed);
  try { localStorage.setItem(key, JSON.stringify(data)); } catch { /* Storage full. */ }
}

export const editorDefaults = () => read("workbench.editor", editor);
export const inkDefaults = blueprint => read(inkKey(blueprint), colors);
export function boardDefaults(name) {
  const { zoom, scrollX, scrollY, viewBackgroundColor } = read(boardKey(name), board);
  const viewport = zoom && scrollX != null && scrollY != null ? { zoom: { value: zoom }, scrollX, scrollY } : null;
  return { viewport, viewBackgroundColor };
}

export function rememberSettings(state, name, blueprint, background) {
  save("workbench.editor", editor, state);
  save(inkKey(blueprint), colors, state);
  save(boardKey(name), board, {
    zoom: state.zoom.value, scrollX: state.scrollX, scrollY: state.scrollY,
    viewBackgroundColor: blueprint ? background : state.viewBackgroundColor,
  });
}

export function moveSettings(from, to) {
  const key = boardKey(from);
  previous.delete(key);
  try {
    const value = localStorage.getItem(key);
    if (to && value) localStorage.setItem(boardKey(to), value);
    localStorage.removeItem(key);
  } catch { /* Keep page navigation available. */ }
}
