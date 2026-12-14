(() => {
  const key = 'woji.theme.v1';
  const palettes = [
    { id: 'mono', name: '黑白', background: '#f7f7f7' },
    { id: 'forest', name: '松绿', background: '#f7f9f6' },
    { id: 'ocean', name: '海蓝', background: '#f5f8fc' },
    { id: 'sand', name: '暖棕', background: '#fcf8f3' },
    { id: 'night', name: '深色', background: '#181818' }
  ];
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');

  function apply(preference) {
    const palette = palettes.find(item => item.id === preference) ?? palettes[0];
    root.dataset.theme = palette.id;
    themeColor.content = palette.background;
    document.dispatchEvent(new Event('woji-theme-change'));
    return palette.id;
  }

  let saved;
  try {
    saved = localStorage.getItem(key);
  } catch {
    // The default palette also works with browser storage disabled.
  }
  apply(saved);

  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });

  globalThis.wojiTheme = {
    palettes,
    current: () => root.dataset.theme,
    choose(preference) {
      const id = apply(preference);
      try {
        localStorage.setItem(key, id);
        return true;
      } catch {
        return false;
      }
    }
  };
})();
