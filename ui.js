(() => {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const canSpa = location.protocol === "http:" || location.protocol === "https:";
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  document.querySelectorAll(".cmdk-trigger kbd").forEach((key) => {
    key.textContent = isMac ? "⌘K" : "CTRL K";
  });

  /* ── Persistent widgets ── */
  const progress = document.createElement("div");
  progress.className = "progress";
  progress.setAttribute("aria-hidden", "true");
  document.body.appendChild(progress);

  const toTop = document.createElement("button");
  toTop.className = "to-top";
  toTop.type = "button";
  toTop.textContent = "↑";
  toTop.setAttribute("aria-label", "Back to top");
  document.body.appendChild(toTop);

  let cursor = null;
  if (!reduced && finePointer) {
    cursor = document.createElement("div");
    cursor.className = "cursor";
    cursor.setAttribute("aria-hidden", "true");
    document.body.appendChild(cursor);
  }

  const cmdk = document.createElement("div");
  cmdk.className = "cmdk";
  cmdk.hidden = true;
  cmdk.innerHTML =
    '<div class="cmdk-backdrop"></div>' +
    '<div class="cmdk-panel" role="dialog" aria-modal="true" aria-label="Command menu">' +
    '<div class="cmdk-input"><span>›</span><input type="text" placeholder="Jump to anything…" autocomplete="off" spellcheck="false" aria-label="Search commands" /></div>' +
    '<div class="cmdk-list"></div>' +
    '<div class="cmdk-foot"><kbd>↑↓</kbd> navigate · <kbd>↵</kbd> open · <kbd>esc</kbd> close</div>' +
    "</div>";
  document.body.appendChild(cmdk);
  const cmdkInput = cmdk.querySelector("input");
  const cmdkList = cmdk.querySelector(".cmdk-list");
  let commands = [];
  let matches = [];
  let selected = 0;
  let cmdkOpener = null;

  /* ── Scroll state ── */
  let scrollQueued = false;
  let tocLinks = [];
  let revealFallback = 0;

  function updateScroll() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const ratio = max > 0 ? Math.min(1, window.scrollY / max) : 0;
    progress.style.setProperty("--progress", ratio.toFixed(4));
    progress.classList.toggle("is-active", window.scrollY > 8);
    toTop.classList.toggle("is-visible", window.scrollY > 280);
    document
      .querySelector(".topbar")
      ?.classList.toggle("is-scrolled", window.scrollY > 8);

    if (tocLinks.length) {
      let active = tocLinks[0];
      for (const link of tocLinks) {
        const target = document.getElementById(link.hash.slice(1));
        if (target && target.getBoundingClientRect().top < window.innerHeight * 0.4) {
          active = link;
        }
      }
      tocLinks.forEach((link) => link.classList.toggle("is-active", link === active));
    }
    scrollQueued = false;
  }

  function onScroll() {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(updateScroll);
  }

  toTop.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  });

  /* ── Language ── */
  const LANG_KEY = "gotors-lang";
  const normalize = (value) =>
    typeof value === "string" && /^es/i.test(value) ? "es" : "en";

  function currentLang() {
    const pending = document.documentElement.dataset.pendingLang;
    const query = new URLSearchParams(location.search).get("lang");
    let stored = null;
    try {
      stored = localStorage.getItem(LANG_KEY);
    } catch {}
    return normalize(pending || query || stored || document.documentElement.lang || "en");
  }

  function applyLang(persist) {
    const lang = currentLang();
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-lang]").forEach((el) => {
      el.hidden = el.dataset.lang !== lang;
    });

    const head = document.querySelector(".post-head");
    const title = head && head.dataset[lang === "es" ? "titleEs" : "titleEn"];
    if (title) document.title = title;

    document.querySelectorAll("[data-set-lang]").forEach((button) => {
      const active = button.dataset.setLang === lang;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });

    if (persist) {
      try {
        localStorage.setItem(LANG_KEY, lang);
      } catch {}
    }
    buildToc();
  }

  /* ── Floating table of contents ── */
  let sectionObserver = null;

  function buildToc() {
    document.querySelector(".toc")?.remove();
    tocLinks = [];

    const article = document.querySelector(".prose:not([hidden])");
    if (!article) return;
    const headings = [...article.querySelectorAll("h2")];
    if (headings.length < 3) return;

    headings.forEach((heading, index) => {
      if (!heading.id) heading.id = `note-${index + 1}`;
    });

    const toc = document.createElement("aside");
    toc.className = "toc";
    toc.setAttribute("aria-label", "Table of contents");
    headings.forEach((heading) => {
      const link = document.createElement("a");
      link.href = `#${heading.id}`;
      link.textContent = heading.textContent.replace(/^#\s*/, "");
      toc.appendChild(link);
      tocLinks.push(link);
    });

    document.querySelector(".shell")?.appendChild(toc);
    updateScroll();
  }

  /* ── Command palette ── */
  function buildCommands() {
    const seen = new Set();
    const items = [];

    document.querySelectorAll("a[href]").forEach((anchor) => {
      const href = anchor.getAttribute("href");
      if (
        !href ||
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        anchor.target === "_blank"
      ) {
        return;
      }
      const url = new URL(href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && !url.hash) return;

      const label = (anchor.dataset.cmd || anchor.textContent)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 64);
      if (!label) return;

      const key = url.pathname + url.hash + label;
      if (seen.has(key)) return;
      seen.add(key);

      items.push({
        label,
        href: url.pathname + url.search + url.hash,
        hint: url.pathname === location.pathname ? "here" : url.pathname.replace(/^\//, "") || "home",
      });
    });

    document.querySelectorAll("main [id]").forEach((element) => {
      const id = element.id;
      if (!/^[a-z-]+$/.test(id)) return;
      items.push({ label: id, href: `#${id}`, hint: "section" });
    });

    if (document.querySelector("[data-set-lang]")) {
      ["en", "es"].forEach((lang) => {
        items.push({ label: `language: ${lang}`, href: `lang:${lang}`, hint: "toggle" });
      });
    }

    items.push({ label: "back to top", href: "#top", hint: "action" });
    commands = items;
  }

  function renderCommands() {
    const query = cmdkInput.value.trim().toLowerCase();
    matches = commands
      .filter((item) => item.label.toLowerCase().includes(query))
      .slice(0, 12);
    if (selected >= matches.length) selected = 0;

    cmdkList.innerHTML = "";
    if (!matches.length) {
      const empty = document.createElement("p");
      empty.className = "cmdk-empty";
      empty.textContent = "no matches";
      cmdkList.appendChild(empty);
      return;
    }

    matches.forEach((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.index = String(index);
      button.className = "cmdk-item" + (index === selected ? " is-selected" : "");

      const icon = document.createElement("span");
      icon.className = "cmdk-icon";
      icon.textContent = index === selected ? "→" : "·";
      const label = document.createElement("span");
      label.textContent = item.label;
      const hint = document.createElement("span");
      hint.className = "cmdk-hint";
      hint.textContent = item.hint;

      button.append(icon, label, hint);
      cmdkList.appendChild(button);
    });

    cmdkList.querySelector(".is-selected")?.scrollIntoView({ block: "nearest" });
  }

  function openCmdk() {
    cmdkOpener = document.activeElement;
    buildCommands();
    selected = 0;
    cmdkInput.value = "";
    renderCommands();
    cmdk.hidden = false;
    document.body.classList.add("cmdk-open");
    document.querySelector(".topbar")?.setAttribute("inert", "");
    document.querySelector("main")?.setAttribute("inert", "");
    cmdkInput.focus();
  }

  function closeCmdk() {
    cmdk.hidden = true;
    document.body.classList.remove("cmdk-open");
    document.querySelector(".topbar")?.removeAttribute("inert");
    document.querySelector("main")?.removeAttribute("inert");
    cmdkOpener?.focus?.();
  }

  /* ── Navigation (SPA with graceful fallback) ── */
  let navigating = false;

  function scrollTopInstantly() {
    const root = document.documentElement;
    const previous = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";
    window.scrollTo(0, 0);
    root.style.scrollBehavior = previous;
  }

  async function navigate(href, push) {
    if (!href) return;
    if (href.startsWith("lang:")) {
      const button = document.querySelector(`[data-set-lang="${href.slice(5)}"]`);
      if (button) button.click();
      return;
    }
    if (href.startsWith("#")) {
      const target = document.querySelector(href);
      if (target) {
        target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
        const full = location.pathname + location.search + href;
        history.pushState({ path: full }, "", full);
      }
      return;
    }
    if (!canSpa || navigating) {
      location.href = href;
      return;
    }

    const url = new URL(href, location.href);
    navigating = true;
    try {
      let response = await fetch(url.pathname + url.search, {
        credentials: "same-origin",
      });
      if (
        !response.ok &&
        !url.pathname.endsWith(".html") &&
        !url.pathname.endsWith("/")
      ) {
        response = await fetch(url.pathname + ".html" + url.search, {
          credentials: "same-origin",
        });
      }
      if (!response.ok) throw new Error("bad response");
      const markup = await response.text();
      const doc = new DOMParser().parseFromString(markup, "text/html");
      const nextMain = doc.querySelector("main");
      const currentMain = document.querySelector("main");
      if (!nextMain || !currentMain) throw new Error("no main");

      const swap = () => {
        currentMain.replaceWith(nextMain);
        document.title = doc.title;
        ["description", "og:title", "og:description"].forEach((name) => {
          const selector = name.startsWith("og:")
            ? `meta[property="${name}"]`
            : `meta[name="${name}"]`;
          const nextMeta = doc.head.querySelector(selector);
          const currentMeta = document.head.querySelector(selector);
          if (nextMeta && currentMeta) {
            currentMeta.setAttribute("content", nextMeta.getAttribute("content"));
          }
        });
        const full = url.pathname + url.search + url.hash;
        if (push) history.pushState({ path: full }, "", full);
        initPage();
        scrollTopInstantly();
        if (url.hash) {
          const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
          if (target) target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
        }
        updateScroll();
        window.dispatchEvent(new Event("resize"));
      };

      if (document.startViewTransition && !reduced) {
        document.startViewTransition(swap);
      } else {
        swap();
      }
    } catch {
      location.href = href;
    } finally {
      navigating = false;
    }
  }

  /* ── Cursor ring ── */
  if (cursor) {
    let x = window.innerWidth / 2;
    let y = window.innerHeight / 2;
    let targetX = x;
    let targetY = y;
    let running = false;

    function loop() {
      x += (targetX - x) * 0.2;
      y += (targetY - y) * 0.2;
      cursor.style.left = `${x}px`;
      cursor.style.top = `${y}px`;
      if (Math.abs(targetX - x) > 0.1 || Math.abs(targetY - y) > 0.1) {
        requestAnimationFrame(loop);
      } else {
        running = false;
      }
    }

    window.addEventListener(
      "pointermove",
      (event) => {
        targetX = event.clientX;
        targetY = event.clientY;
        cursor.classList.add("is-active");
        if (!running) {
          running = true;
          requestAnimationFrame(loop);
        }
      },
      { passive: true }
    );
    document.addEventListener("pointerover", (event) => {
      const target = event.target;
      cursor.classList.toggle(
        "is-link",
        !!(target && target.closest && target.closest("a, button"))
      );
    });
    document.addEventListener("pointerleave", () => cursor.classList.remove("is-active"));
    window.addEventListener("blur", () => cursor.classList.remove("is-active"));
  }

  /* ── Per-page initialization ── */
  function initPage() {
    document.documentElement.dataset.currentPath = location.pathname;
    clearTimeout(revealFallback);
    if (sectionObserver) {
      sectionObserver.disconnect();
      sectionObserver = null;
    }

    applyLang(false);

    const revealTargets = [
      ...document.querySelectorAll(".section, .hero, .page-head, .post-row, .rows .row, .prose h2"),
    ].filter((element) => !element.closest(".section--link"));

    if (!reduced && "IntersectionObserver" in window && revealTargets.length) {
      revealTargets.forEach((element) => {
        element.classList.add("reveal");
        const group = [...element.parentElement.children].filter((node) =>
          node.classList.contains("reveal")
        );
        const index = group.indexOf(element);
        if (index > 0) {
          element.style.setProperty("--delay", `${Math.min(index, 10) * 55}ms`);
        }
      });

      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("is-in");
            observer.unobserve(entry.target);
          });
        },
        { rootMargin: "0px 0px -6% 0px", threshold: 0.08 }
      );
      revealTargets.forEach((element) => observer.observe(element));

      // Nothing stays hidden forever (prints, find-in-page, skipped scrolling).
      revealFallback = setTimeout(() => {
        revealTargets.forEach((element) => element.classList.add("is-in"));
      }, 2200);
    }

    document.querySelectorAll("[data-copy]").forEach((element) => {
      element.addEventListener("click", async (event) => {
        event.preventDefault();
        try {
          await navigator.clipboard.writeText(element.dataset.copy);
          const original = element.textContent;
          element.textContent = "copied";
          setTimeout(() => {
            element.textContent = original;
          }, 1400);
        } catch {
          location.href = `mailto:${element.dataset.copy}`;
        }
      });
    });

    const headings = [...document.querySelectorAll(".prose:not([hidden]) h2")];
    if (headings.length >= 3 && !reduced && "IntersectionObserver" in window) {
      const navLinks = [...document.querySelectorAll('.topnav a[href^="#"]')].filter(
        (link) => new URL(link.href, location.href).pathname === location.pathname
      );
      if (navLinks.length) {
        sectionObserver = new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              navLinks.forEach((link) =>
                link.classList.toggle("is-active", link.hash === `#${entry.target.id}`)
              );
            });
          },
          { rootMargin: "-25% 0px -65% 0px" }
        );
        navLinks.forEach((link) => {
          const target = document.getElementById(link.hash.slice(1));
          if (target) sectionObserver.observe(target);
        });
      }
    }

    const article = document.querySelector(".prose:not([hidden])");
    if (article) {
      const words = (article.textContent.match(/\S+/g) || []).length;
      const minutes = Math.max(1, Math.round(words / 220));
      const label = document.createElement("span");
      label.className = "read-time";
      label.textContent = `· ${minutes} min read`;
      const time = document.querySelector(".post-head time");
      if (time) time.after(label);
    }

    updateScroll();
  }

  /* ── Global events ── */
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);

  if (!reduced && finePointer) {
    window.addEventListener(
      "pointermove",
      (event) => {
        const ny = (event.clientY / window.innerHeight - 0.5) * 2;
        document
          .querySelector(".hero-giant")
          ?.style.setProperty("--py", `${(ny * 8).toFixed(1)}px`);
      },
      { passive: true }
    );
  }

  document.addEventListener("click", (event) => {
    const item = event.target.closest(".cmdk-item");
    if (item) {
      closeCmdk();
      navigate(matches[Number(item.dataset.index)]?.href, true);
      return;
    }
    if (event.target.closest(".cmdk-backdrop")) {
      closeCmdk();
      return;
    }
    if (event.target.closest("[data-cmdk-open]")) {
      openCmdk();
      return;
    }
    const languageButton = event.target.closest("[data-set-lang]");
    if (languageButton) {
      document.documentElement.dataset.pendingLang = languageButton.dataset.setLang;
      try {
        localStorage.setItem(LANG_KEY, languageButton.dataset.setLang);
      } catch {}
      applyLang(true);
      delete document.documentElement.dataset.pendingLang;
      const clean = new URL(location.href);
      if (clean.searchParams.has("lang")) {
        clean.searchParams.delete("lang");
        history.replaceState(history.state, "", clean);
      }
      return;
    }

    const anchor = event.target.closest("a[href]");
    if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
    const href = anchor.getAttribute("href");
    if (!href || href.startsWith("mailto:") || href.startsWith("tel:")) return;
    const url = new URL(href, location.href);
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
    if (url.pathname === location.pathname && !url.search && !url.hash) return;

    event.preventDefault();
    navigate(url.pathname + url.search + url.hash, true);
  });

  cmdkInput.addEventListener("input", () => {
    selected = 0;
    renderCommands();
  });

  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      cmdk.hidden ? openCmdk() : closeCmdk();
      return;
    }
    const tag = document.activeElement?.tagName?.toLowerCase();
    if (event.key === "/" && tag !== "input" && tag !== "textarea") {
      event.preventDefault();
      openCmdk();
      return;
    }
    if (cmdk.hidden) return;

    if (event.key === "Escape") {
      closeCmdk();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      selected = matches.length ? (selected + 1) % matches.length : 0;
      renderCommands();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      selected = matches.length ? (selected - 1 + matches.length) % matches.length : 0;
      renderCommands();
    } else if (event.key === "Enter" && matches[selected]) {
      event.preventDefault();
      closeCmdk();
      navigate(matches[selected].href, true);
    }
  });

  window.addEventListener("popstate", () => {
    const full = location.pathname + location.search + location.hash;
    if (location.pathname === document.documentElement.dataset.currentPath && location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target) target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
      return;
    }
    navigate(full, false);
  });

  initPage();
})();
