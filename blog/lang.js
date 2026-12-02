(() => {
  const KEY = "gotors-lang";
  const root = document.documentElement;
  const buttons = () => document.querySelectorAll("[data-set-lang]");

  const normalize = (value) =>
    typeof value === "string" && value.toLowerCase().startsWith("es") ? "es" : "en";

  const apply = (value, persist) => {
    const lang = normalize(value);

    root.lang = lang;
    document.querySelectorAll("[data-lang]").forEach((el) => {
      el.hidden = el.dataset.lang !== lang;
    });

    const head = document.querySelector(".post-head");
    const title = head && head.dataset[lang === "es" ? "titleEs" : "titleEn"];
    if (title) document.title = title;

    buttons().forEach((button) => {
      const active = button.dataset.setLang === lang;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });

    if (persist) {
      try {
        localStorage.setItem(KEY, lang);
      } catch {}
    }
  };

  const fromQuery = new URLSearchParams(location.search).get("lang");
  let stored = null;
  try {
    stored = localStorage.getItem(KEY);
  } catch {}

  apply(fromQuery || stored || root.lang, false);

  buttons().forEach((button) => {
    button.addEventListener("click", () => apply(button.dataset.setLang, true));
  });
})();
