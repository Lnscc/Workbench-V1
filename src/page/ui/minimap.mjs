import { CaptureUpdateAction, React, h } from "../deps.mjs";

const W = 180, H = 112, PAD = 10;

function fit(elements, x, y, w, h) {
  let left = x, top = y, right = x + w, bottom = y + h;
  for (const el of elements) {
    // Linear elements can extend backwards from their first point.
    if (el.points?.length) {
      for (const [dx, dy] of el.points) {
        left = Math.min(left, el.x + dx);
        top = Math.min(top, el.y + dy);
        right = Math.max(right, el.x + dx);
        bottom = Math.max(bottom, el.y + dy);
      }
    } else {
      left = Math.min(left, el.x);
      top = Math.min(top, el.y);
      right = Math.max(right, el.x + el.width);
      bottom = Math.max(bottom, el.y + el.height);
    }
  }
  const scale = Math.min((W - 2 * PAD) / (right - left), (H - 2 * PAD) / (bottom - top));
  return { scale, ox: (W - (left + right) * scale) / 2, oy: (H - (top + bottom) * scale) / 2 };
}

export function Minimap({ api }) {
  const ref = React.useRef(null);
  const blueprint = document.body.classList.contains("blueprint");
  React.useEffect(() => {
    const canvas = ref.current, ctx = canvas.getContext("2d");
    let frame, map, pointer;
    function draw() {
      frame = null;
      const state = api.getAppState(), elements = api.getSceneElements();
      const x = -state.scrollX, y = -state.scrollY;
      const w = state.width / state.zoom.value, h = state.height / state.zoom.value;
      if (!w || !h) return;
      // Keep pointer coordinates stable while the viewport moves.
      if (pointer == null) map = fit(elements, x, y, w, h);
      const { scale, ox, oy } = map;
      const dark = state.theme === "dark";
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.fillStyle = blueprint ? "#112d50" : dark ? "#232329" : "#fff";
      ctx.fillRect(0, 0, W, H);
      ctx.translate(ox, oy);
      ctx.fillStyle = ctx.strokeStyle = blueprint ? "#aecce7" : dark ? "#b9bbc8" : "#74798c";
      for (const el of elements) {
        if (el.points?.length) {
          ctx.beginPath();
          for (const [dx, dy] of el.points) ctx.lineTo((el.x + dx) * scale, (el.y + dy) * scale);
          ctx.stroke();
        } else {
          const box = [el.x * scale, el.y * scale, Math.max(1, el.width * scale), Math.max(1, el.height * scale)];
          if (el.type === "frame" || el.type === "rectangle") ctx.strokeRect(...box);
          else ctx.fillRect(...box);
        }
      }
      ctx.fillStyle = blueprint ? "#1372b944" : "rgba(116, 100, 255, .13)";
      ctx.strokeStyle = blueprint ? "#82ceff" : dark ? "#b2a7ff" : "#6554e8";
      ctx.lineWidth = 1.5;
      ctx.fillRect(x * scale, y * scale, w * scale, h * scale);
      ctx.strokeRect(x * scale, y * scale, w * scale, h * scale);
    }
    function schedule() {
      frame ??= requestAnimationFrame(draw);
    }
    function pan(event) {
      if (event.pointerId !== pointer) return;
      const rect = canvas.getBoundingClientRect(), s = api.getAppState();
      const x = ((event.clientX - rect.left) * W / rect.width - map.ox) / map.scale;
      const y = ((event.clientY - rect.top) * H / rect.height - map.oy) / map.scale;
      api.updateScene({
        appState: { scrollX: s.width / (2 * s.zoom.value) - x, scrollY: s.height / (2 * s.zoom.value) - y },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    }
    function start(event) {
      if (!map || event.button !== 0 || pointer != null) return;
      pointer = event.pointerId;
      canvas.setPointerCapture(pointer);
      pan(event);
    }
    function end(event) {
      if (event.pointerId !== pointer) return;
      pointer = null;
      schedule();
    }
    const unsubscribe = api.onChange(schedule);
    canvas.addEventListener("pointerdown", start);
    canvas.addEventListener("pointermove", pan);
    canvas.addEventListener("lostpointercapture", end);
    schedule();
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
      canvas.removeEventListener("pointerdown", start);
      canvas.removeEventListener("pointermove", pan);
      canvas.removeEventListener("lostpointercapture", end);
    };
  }, [api, blueprint]);
  return h("canvas", {
    ref, width: W * 2, height: H * 2, "data-testid": "minimap",
    title: "Minimap · Click or drag to pan",
    style: {
      position: "fixed", right: 16, zIndex: 3, width: "min(180px, 32vw)", height: "auto",
      borderRadius: 10, boxShadow: "0 0 0 1px #8883, 0 3px 14px #0002", cursor: "crosshair", touchAction: "none",
    },
  });
}
