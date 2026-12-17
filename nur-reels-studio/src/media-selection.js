(function attachMediaSelection(root) {
  function chooseMediaPath({ rowPath = '', mode = 'fixed', kind = 'image', fixedPath = '', files = [], previous = '', random = Math.random } = {}) {
    if (String(rowPath).trim()) return { path: String(rowPath), source: 'csv' };
    if (kind === 'audio' && mode === 'none') return { path: null, source: 'none' };
    const choices = files.map(file => typeof file === 'string' ? file : file.path).filter(Boolean);
    if (mode === 'random') {
      if (!choices.length) return { path: null, source: 'random' };
      const unique = choices.filter(file => file !== previous);
      const pool = unique.length ? unique : choices;
      const index = Math.max(0, Math.min(pool.length - 1, Math.floor(Number(random()) * pool.length)));
      return { path: pool[index], source: 'random' };
    }
    if (fixedPath && choices.includes(fixedPath)) return { path: fixedPath, source: 'fixed' };
    return { path: choices[0] || null, source: 'fixed' };
  }
  const api = { chooseMediaPath };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.nurMediaSelection = api;
})(typeof window !== 'undefined' ? window : globalThis);
