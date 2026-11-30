export const themeKey = "mzg-theme";

export const themeScript = `(() => {
  let theme;
  try { theme = localStorage.getItem(${JSON.stringify(themeKey)}); } catch {}
  document.documentElement.dataset.theme =
    theme === 'light' || theme === 'dark' ? theme : 'dark';
})();`;
