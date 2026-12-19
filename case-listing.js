(() => {
  "use strict";
  let cards = document.querySelectorAll("#cases article");
  const gallery = document.getElementById("cases");
  gallery.addEventListener("click", (event) => {
    const button = event.target.closest("[data-use-reference]");
    const card = button?.closest("article");
    if (!button || button.disabled || !card || card.hidden) return;
    if (card.dataset.coverRatio === "16:9") {
      const url = new URL("story.html", document.baseURI);
      url.searchParams.set("reference", button.dataset.useReference);
      url.hash = "story-text";
      location.assign(url.href);
      return;
    }
    const url = new URL("service.html", document.baseURI);
    url.searchParams.set("reference", button.dataset.useReference);
    try {
      const key = "showcase-sample-reference:" + url.pathname;
      if (button.dataset.localSampleTitle) {
        sessionStorage.setItem(key, JSON.stringify([button.dataset.useReference, button.dataset.localSampleTitle]));
      } else sessionStorage.removeItem(key);
    } catch { /* Published references also work without browser storage. */ }
    location.assign(url.href);
  });
  const dialog = document.getElementById("showcase-player");
  const modalPlayer = document.getElementById("showcase-video");
  const sourceKey = (path) => {
    if (/^assets\/cases\/new-[a-f0-9]{16}-[a-f0-9]{20}\.(?:mp4|webm|mov)$/.test(path)) return path;
    const match = /^assets\/cases\/[\w-]+-([a-f0-9]{20})\.(?:mov|mp4|webm)$/i.exec(path);
    return match ? `content:${match[1].toLowerCase()}` : path;
  };
  // Remember the built-in source before an upload can replace the original DOM.
  const defaults = new Map(Array.from(cards, (card) =>
    [card, card.querySelector("[data-video]")?.dataset.video]));
  const defaultsBySource = new Map();
  for (const card of cards) {
    const src = defaults.get(card);
    if (src && !card.dataset.showcaseSlot) defaultsBySource.set(src, card.querySelector("h3").textContent);
  }
  let names = new Map();
  const displayName = (src, fallback) => names.get(sourceKey(src)) || fallback;
  window.showcaseDisplayName = displayName;
  function syncAction(card) {
    const slot = card.dataset.showcaseSlot;
    const entry = window.ShowcasePublishedCases?.[slot];
    const src = slot ? entry?.src : defaults.get(card) || card.dataset.source;
    const wide = card.dataset.coverRatio === "16:9" && Boolean(src);
    let button = card.querySelector("[data-use-reference]");
    if (src && !card.hidden && !button) {
      const id = slot || card.id;
      const meta = card.querySelector(".showcase-feature-meta, .showcase-case-meta");
      if (!id || !meta) return;
      button = document.createElement("button");
      button.type = "button";
      button.className = "showcase-use-reference";
      button.dataset.useReference = id;
      button.dataset.galleryAction = "";
      meta.append(button);
    }
    if (!button) return;
    if ((!src || card.hidden) && button.hasAttribute("data-gallery-action")) {
      button.remove();
      return;
    }
    const title = displayName(src, entry?.title || defaultsBySource.get(src) || card.querySelector("h3")?.textContent);
    button.textContent = wide ? "写入我的故事" : "作为对标";
    button.setAttribute("aria-label", wide ? "写入我的故事" : `将《${title}》作为对标`);
    button.disabled = card.hidden || !src;
  }
  gallery.addEventListener("showcase:cover-ratio", (event) => {
    if (event.target.matches("article")) syncAction(event.target);
  }, true);
  function apply(list, titles, updateLayout = true) {
    if (updateLayout) window.ShowcaseApplyLayout?.();
    cards = document.querySelectorAll("#cases article");
    for (const card of cards) {
      if (defaults.has(card)) continue;
      const src = card.querySelector("[data-video]")?.dataset.video;
      defaults.set(card, src);
      if (src && !card.dataset.showcaseSlot) defaultsBySource.set(src, card.querySelector("h3").textContent);
    }
    names = new Map(Object.entries(titles || {}).map(([src, title]) => [sourceKey(src), title]));
    const hidden = new Set([...list, ...(window.ShowcaseDeletedSources || [])].map(sourceKey));
    const isHidden = (src) => src && hidden.has(sourceKey(src));
    for (const card of cards) {
      const slot = card.dataset.showcaseSlot;
      const src = window.ShowcasePublishedCases?.[slot]?.src || defaults.get(card);
      const withdrawn = Boolean(isHidden(src) || card.dataset.layoutHidden === "true");
      const button = card.querySelector("[data-use-reference]");
      if (!slot && src) {
        const title = displayName(src, defaultsBySource.get(src));
        card.querySelector("h3").textContent = title;
        card.querySelector(".showcase-play").setAttribute("aria-label", `播放《${title}》`);
        button?.setAttribute("aria-label", `将《${title}》作为对标`);
      } else {
        card.dispatchEvent(new Event("showcase:titles"));
      }
      if (card.hidden !== withdrawn) {
        card.hidden = withdrawn;
        card.dispatchEvent(new Event("showcase:visibility"));
      }
      syncAction(card);
    }
    if (dialog?.open) {
      const src = modalPlayer.getAttribute("src");
      if (isHidden(src)) dialog.close();
      else if (src) {
        // Use the same work name as the gallery, including a renamed category
        // slot or an added portrait case. Leave the playing video untouched.
        const playingCard = [...cards].find(card => !card.hidden &&
          (window.ShowcasePublishedCases?.[card.dataset.showcaseSlot]?.src || defaults.get(card)) === src);
        const fallback = window.ShowcasePublishedCases?.[playingCard?.dataset.showcaseSlot]?.title ||
          defaultsBySource.get(src) || playingCard?.querySelector("h3")?.textContent;
        const title = displayName(src, fallback);
        if (title) document.getElementById("showcase-player-title").textContent = title;
      }
    }
  }
  apply(Array.isArray(window.ShowcaseHiddenSources) ? window.ShowcaseHiddenSources : [], window.ShowcaseDisplayNames);

  // The local gallery can read its public title file without an admin session.
  // This also receives changes saved from the separate HTTPS management origin.
  if (location.origin !== "http://127.0.0.1:8799") return;
  const titlePrefix = "window.ShowcaseDisplayNames = ";
  let titleSequence = 0, catalogSequence = 0;
  let lastTitles = JSON.stringify(window.ShowcaseDisplayNames || {});
  async function refreshTitles() {
    const request = ++titleSequence;
    try {
      const response = await fetch("/case-titles.js", {
        mode: "same-origin", credentials: "omit", redirect: "error", cache: "no-store",
      });
      if (!response.ok) return;
      const text = (await response.text()).trim();
      if (request !== titleSequence || !text.startsWith(titlePrefix) || !text.endsWith(";")) return;
      const titles = JSON.parse(text.slice(titlePrefix.length, -1));
      if (!titles || typeof titles !== "object" || Array.isArray(titles) ||
          !Object.entries(titles).every(([path, title]) =>
            (/^assets\/ad-showcase-(?:bar|brand|fan|offroad)\.mp4$/.test(path) ||
              /^assets\/cases\/[\p{L}\p{N}_-]+\.(?:mp4|webm|mov)$/u.test(path)) &&
            typeof title === "string" && title.trim() && [...title].length <= 80 &&
            !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(title))) return;
      const snapshot = JSON.stringify(titles);
      if (snapshot === lastTitles) return;
      window.ShowcaseDisplayNames = titles;
      apply(window.ShowcaseHiddenSources || [], titles, false);
      lastTitles = snapshot;
    } catch { /* A missing or malformed file cannot replace known titles. */ }
  }
  async function refreshCatalog() {
    const request = ++catalogSequence;
    try {
      const response = await fetch("/__case_admin/catalog", {
        mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store",
      });
      if (!response.ok) return;
      const catalog = await response.json();
      if (request !== catalogSequence || !catalog.ok || !Array.isArray(catalog.hiddenSources)) return;
      window.ShowcaseHiddenSources = catalog.hiddenSources;
      window.ShowcaseDeletedSources = catalog.deletedSources || [];
      window.ShowcaseLayout = catalog.layout || {};
      if (catalog.library) window.ShowcasePublishedCases = catalog.library;
      apply(catalog.hiddenSources, window.ShowcaseDisplayNames);
      document.querySelectorAll("[data-case-admin-link]").forEach((link) => { link.href = "admin.html"; });
    } catch { /* The saved manifest still applies when the local editor is offline. */ }
  }
  function refresh() {
    if (document.hidden) return;
    refreshTitles();
    refreshCatalog();
  }
  refresh();
  window.addEventListener("storage", (event) => {
    if (event.key === "showcase-listing-updated") refresh();
  });
  window.addEventListener("pageshow", (event) => { if (event.persisted) refresh(); });
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  window.setInterval(() => { if (!document.hidden) refreshTitles(); }, 10000);
})();
