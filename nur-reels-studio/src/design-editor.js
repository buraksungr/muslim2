(function attachDesignEditor(root) {
  function updateAlignmentButtons(layout) {
    document.querySelectorAll('[data-align-block]').forEach(button => button.classList.toggle('active', layout[button.dataset.alignBlock]?.align === button.dataset.alignValue));
    document.querySelectorAll('[data-valign-block]').forEach(button => button.classList.toggle('active', layout[button.dataset.valignBlock]?.valign === button.dataset.valignValue));
  }
  function paintLayout(layout) {
    const normalized = root.nurLayout.normalizeLayout(layout);
    for (const key of ['title', 'body']) {
      const box = normalized[key]; const block = document.querySelector(`[data-block="${key}"]`);
      block.style.left = `${box.x}%`; block.style.top = `${box.y}%`; block.style.width = `${box.w}%`; block.style.height = `${box.h}%`;
      block.dataset.align = box.align; block.dataset.valign = box.valign;
    }
    updateAlignmentButtons(normalized);
    return normalized;
  }
  root.nurDesignEditor = { updateAlignmentButtons, paintLayout };
})(window);
