// Переключатель светлой/тёмной темы. Выбор хранится в localStorage.
// Сама тема ставится ещё в <head> (см. строку с lazyop.theme в каждой странице), чтобы не мигало.
(function () {
  "use strict";
  const KEY = "lazyop.theme";
  const root = document.documentElement;

  const SUN = '<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">' +
    '<circle cx="12" cy="12" r="4.2" fill="currentColor"/>' +
    '<path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>';
  const MOON = '<svg class="moon" viewBox="0 0 24 24" fill="currentColor">' +
    '<path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z"/></svg>';
  const STARS = [[30, 8], [40, 18], [48, 9], [36, 24], [52, 20]]
    .map(([x, y]) => `<i style="left:${x - 26}px;top:${y - 2}px"></i>`).join("");

  function current() { return root.dataset.theme === "dark" ? "dark" : "light"; }

  function label(btn) {
    const dark = current() === "dark";
    btn.title = dark ? "Включить светлую тему" : "Включить тёмную тему";
    btn.setAttribute("aria-label", btn.title);
  }

  document.querySelectorAll(".theme-toggle").forEach(btn => {
    btn.innerHTML = `<span class="stars">${STARS}</span><span class="knob"><span class="wheel">${SUN}${MOON}</span></span>`;
    label(btn);
    btn.addEventListener("click", () => {
      const next = current() === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      localStorage.setItem(KEY, next);
      label(btn);
    });
  });
})();
