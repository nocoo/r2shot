try {
  const theme = localStorage.getItem("r2shot_theme");
  if (theme === "light" || theme === "dark") {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute("content", theme);
  }
} catch {
  // Storage may be unavailable in restricted contexts.
}
