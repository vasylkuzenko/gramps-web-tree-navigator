// Graphviz measures label text with a Canvas 2D context, which happy-dom
// does not implement. The relationship layout has no text in its labels.
function getContext() {
  return {font: '10px sans-serif', measureText: () => ({width: 0})}
}
HTMLCanvasElement.prototype.getContext = getContext
if (globalThis.OffscreenCanvas) {
  OffscreenCanvas.prototype.getContext = getContext
}
