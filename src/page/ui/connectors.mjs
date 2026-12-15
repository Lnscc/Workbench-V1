import { React, h, convertToExcalidrawElements, CaptureUpdateAction } from "../deps.mjs";
import { bindArrow } from "../arrows.mjs";

const types = new Set(["rectangle", "diamond", "ellipse", "image", "text", "stickynote"]);
const eligible = e => types.has(e.type) && !e.locked && !e.containerId && e.width > 0 && e.height > 0;
const sides = [[0,-1], [1,0], [0,1], [-1,0]];
const color = "#6554da";

function port(e, side, gap) {
  const [dx, dy] = sides[side];
  const x = dx * (e.width / 2 + gap), y = dy * (e.height / 2 + gap);
  const c = Math.cos(e.angle), s = Math.sin(e.angle);
  return [e.x + e.width / 2 + c*x - s*y, e.y + e.height / 2 + s*x + c*y];
}

function hit(e, [x, y], pad) {
  if (!eligible(e)) return false;
  x -= e.x + e.width / 2;
  y -= e.y + e.height / 2;
  const c = Math.cos(e.angle), s = Math.sin(e.angle);
  const u = Math.abs(c*x + s*y) / (e.width / 2 + pad);
  const v = Math.abs(c*y - s*x) / (e.height / 2 + pad);
  if (e.type === "diamond") return u + v <= 1;
  if (e.type === "ellipse") return u*u + v*v <= 1;
  return Math.max(u, v) <= 1;
}

function connect(api, source, target, startPoint, endPoint) {
  const [x,y] = startPoint;
  const [arrow] = convertToExcalidrawElements([{
    type: "arrow", x, y, points: [[0,0], [endPoint[0]-x, endPoint[1]-y]],
    roughness: 0, endArrowhead: "arrow", strokeColor: api.getAppState().currentItemStrokeColor,
  }]);
  const elements = new Map(api.getSceneElementsIncludingDeleted().map(e => [e.id, e]));
  elements.set(arrow.id, { ...arrow, index: null });
  bindArrow(elements, { id: arrow.id, start: source.id, end: target.id, startPoint, endPoint },
    () => Math.floor(Math.random() * 2 ** 31));
  api.updateScene({ elements: [...elements.values()], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
}

export function Connectors({ api }) {
  const [view, setView] = React.useState(null);
  const drag = React.useRef(null);
  React.useEffect(() => {
    let pointer, frame;
    function draw(commit = false) {
      const a = api.getAppState(), z = a.zoom.value;
      const screen = ([x,y]) => [(x+a.scrollX)*z+a.offsetLeft, (y+a.scrollY)*z+a.offsetTop];
      const hide = () => { drag.current = null; setView(null); };
      if (a.activeTool.type !== "selection" || a.viewModeEnabled || a.editingTextElement ||
          a.openDialog || a.openMenu || a.contextMenu || a.selectionElement || a.selectedElementsAreBeingDragged) return hide();
      const elements = api.getSceneElements();
      const d = drag.current;
      const point = pointer && [(pointer.clientX-a.offsetLeft)/z-a.scrollX, (pointer.clientY-a.offsetTop)/z-a.scrollY];
      const find = pad => elements.findLast(e => e.id !== d?.id && hit(e, point, pad/z));
      const ids = Object.keys(a.selectedElementIds);
      const hovered = !d && point && pointer.canvas && !pointer.buttons && (find(0) || find(18));
      const id = d?.id ?? (ids.length === 1 ? ids[0] : null);
      const source = hovered || (id && elements.find(e => e.id === id && eligible(e)));
      if (!source || (!d && pointer?.buttons)) return hide();
      const ports = sides.map((_,i) => screen(port(source,i,13/z)));
      if (!d) return setView({ source, ports });
      const start = port(source,d.side,6);
      const target = find(12);
      const distance = p => Math.hypot(p[0]-start[0],p[1]-start[1]);
      const end = target ? sides.map((_,i) => port(target,i,6)).sort((a,b) => distance(a)-distance(b))[0] : point;
      if (commit) {
        hide();
        if (target && distance(end) > 1) connect(api, source, target, start, end);
        return;
      }
      const [left,top] = target ? screen([target.x,target.y]) : [];
      const outline = target && { left, top, width: target.width*z, height: target.height*z,
        transform: "rotate(" + target.angle + "rad)", borderRadius: target.type === "ellipse" ? "50%" : 5 };
      setView({ source, ports, line: [...screen(start), ...screen(end)], outline });
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(() => { frame = null; draw(); });
    }
    function move(e) {
      if (drag.current && e.pointerId !== drag.current.pointerId) return;
      pointer = { clientX: e.clientX, clientY: e.clientY, buttons: e.buttons,
        canvas: !!e.target.closest?.("canvas.excalidraw__canvas, .xl-port") };
      if (e.type === "pointerup" && drag.current) draw(true);
      schedule();
    }
    function cancel(e) {
      if (e.type === "keydown" && e.key !== "Escape") return;
      drag.current = null;
      pointer = null;
      schedule();
    }
    const events = { pointermove: move, pointerup: move, pointercancel: cancel, blur: cancel, keydown: cancel };
    for (const [type,fn] of Object.entries(events)) window.addEventListener(type,fn,true);
    const off = api.onChange(schedule);
    schedule();
    return () => {
      off();
      cancelAnimationFrame(frame);
      for (const [type,fn] of Object.entries(events)) window.removeEventListener(type,fn,true);
    };
  }, [api]);

  if (!view) return null;
  const { source, ports, line, outline } = view;
  return h("div", { style: { position: "fixed", inset: 0, zIndex: 3, pointerEvents: "none" } },
    outline && h("div", { style: { position: "absolute", outline: "2px solid " + color, outlineOffset: 3, ...outline } }),
    line && h("svg", { width: "100%", height: "100%" },
      h("defs", null, h("marker", { id: "xl-tip", markerWidth: 6, markerHeight: 6, refX: 5, refY: 3, orient: "auto" },
        h("path", { d: "M0 0L6 3L0 6Z", fill: color }))),
      h("line", { x1: line[0], y1: line[1], x2: line[2], y2: line[3], stroke: color, strokeWidth: 2, markerEnd: "url(#xl-tip)" })),
    ports.map(([left,top],side) => h("button", {
      key: side, className: "xl-port", title: "Drag to connect", tabIndex: -1,
      style: { left, top, opacity: line ? 0 : 1, pointerEvents: line ? "none" : "auto" },
      onPointerDown(e) {
        if (e.button || !e.isPrimary) return;
        e.preventDefault();
        document.querySelector("#canvas .excalidraw")?.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: source.id, side, pointerId: e.pointerId };
      },
    })));
}
