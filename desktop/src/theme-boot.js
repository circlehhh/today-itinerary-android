if (!/Electron/i.test(navigator.userAgent)) {
  document.documentElement.classList.add('is-browser');
}

function initialTheme() {
  const fromQuery = new URLSearchParams(location.search).get('theme');
  if (fromQuery === 'dark' || fromQuery === 'light') return fromQuery;
  try {
    const saved = JSON.parse(localStorage.getItem('today-itinerary') || 'null');
    if (saved && saved.theme === 'dark') return 'dark';
  } catch {
    // 读不到就用浅色。
  }
  return 'light';
}

document.documentElement.dataset.theme = initialTheme();
