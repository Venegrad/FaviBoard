// Match the first paint to the last theme before async Chrome storage is available.
try {
  const theme = localStorage.getItem('faviboard-theme');
  if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme;
} catch { /* The system color scheme is the fallback. */ }
