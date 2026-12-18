(function installPreviewStage(root) {
  const LOGICAL_WIDTH = 1080;
  const LOGICAL_HEIGHT = 1920;
  function fitPreviewStage(availableWidth, availableHeight) {
    const width = Number(availableWidth);
    const height = Number(availableHeight);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return { width: 0, height: 0 };
    const stageWidth = Math.min(width, height * LOGICAL_WIDTH / LOGICAL_HEIGHT);
    if (!Number.isFinite(stageWidth) || stageWidth <= 0) return { width: 0, height: 0 };
    return { width: stageWidth, height: stageWidth * LOGICAL_HEIGHT / LOGICAL_WIDTH };
  }
  function canvasResolution(stageWidth, stageHeight, devicePixelRatio = 1) {
    const width = Number(stageWidth), height = Number(stageHeight);
    const dpr = Math.max(1, Math.min(2, Number(devicePixelRatio) || 1));
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return { width: 0, height: 0, scaleX: 0, scaleY: 0 };
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    return { width: pixelWidth, height: pixelHeight, scaleX: pixelWidth / LOGICAL_WIDTH, scaleY: pixelHeight / LOGICAL_HEIGHT };
  }
  function screenDeltaToLogical(deltaX, deltaY, stageWidth, stageHeight) {
    const width = Number(stageWidth), height = Number(stageHeight);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return { x: 0, y: 0 };
    return { x: Number(deltaX) * LOGICAL_WIDTH / width, y: Number(deltaY) * LOGICAL_HEIGHT / height };
  }
  const api = { LOGICAL_WIDTH, LOGICAL_HEIGHT, fitPreviewStage, canvasResolution, screenDeltaToLogical };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.nurPreviewStage = api;
})(typeof window !== 'undefined' ? window : globalThis);
