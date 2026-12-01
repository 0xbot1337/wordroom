(() => {
  const key = "wordroom-theme";
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');

  function apply(theme) {
    root.dataset.theme = theme;
    themeColor?.setAttribute("content", theme === "dark" ? "#13121b" : "#f7f6f2");
  }

  try {
    apply(localStorage.getItem(key) === "light" ? "light" : "dark");
  } catch {
    apply("dark");
  }

  document.addEventListener("DOMContentLoaded", () => {
    const button = document.querySelector("[data-theme-toggle]");
    if (!button) return;
    function updateButton() {
      button.textContent = root.dataset.theme === "dark" ? "☀ Светлая тема" : "☾ Тёмная тема";
    }
    updateButton();
    button.hidden = false;
    button.addEventListener("click", () => {
      const theme = root.dataset.theme === "dark" ? "light" : "dark";
      apply(theme);
      updateButton();
      try {
        localStorage.setItem(key, theme);
      } catch {
        // The theme can still be switched for this visit.
      }
    });
  });
})();
