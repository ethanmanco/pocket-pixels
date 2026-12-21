// The table is sized to fit the screen exactly, so zooming only gets in the way:
// keep the page at its normal size. The viewport tag in index.html asks too,
// but iPhones ignore it, so the gestures themselves are stopped here.

export function preventZoom(): void {
  // iPhone pinch (Safari's own gesture events).
  const stop = (e: Event) => e.preventDefault();
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(type, stop, { passive: false });
  // Two fingers on any other phone.
  document.addEventListener("touchmove", (e) => e.touches.length > 1 && e.preventDefault(), { passive: false });
  // Computers: Ctrl with the mouse wheel (also a trackpad pinch), and Ctrl or Cmd with + - 0.
  window.addEventListener("wheel", (e) => e.ctrlKey && e.preventDefault(), { passive: false });
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && ["+", "=", "-", "_", "0"].includes(e.key)) e.preventDefault();
  });
}
