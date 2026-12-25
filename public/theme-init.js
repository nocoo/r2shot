try {
  const theme = localStorage.getItem("r2shot_theme");
  if (theme === "light" || theme === "dark") {
    document.documentElement.dataset.theme = theme;
  }
} catch {
  // Storage may be unavailable in restricted contexts.
}
