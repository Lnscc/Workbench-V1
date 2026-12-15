export function zoomWithWheel(event) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (!event.target.matches?.("#canvas .excalidraw canvas.excalidraw__canvas")) return;

  const { deltaMode, deltaX, deltaY, clientX, clientY, buttons } = event;
  if (!deltaY) return;

  // Use Excalidraw's Ctrl+wheel path for pointer anchoring and viewport constraints.
  event.preventDefault();
  event.stopPropagation();
  event.target.dispatchEvent(new WheelEvent("wheel", {
    bubbles: true,
    cancelable: true,
    ctrlKey: true,
    deltaMode, deltaX, deltaY, clientX, clientY, buttons,
  }));
}
