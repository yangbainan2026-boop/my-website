(() => {
  "use strict";
  let cards = document.querySelectorAll("#cases article");
  document.getElementById("cases").addEventListener("click", (event) => {
    const button = event.target.closest("[data-use-reference]");
    if (!button || button.disabled || button.closest("article")?.hidden) return;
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
  function apply(list, titles) {
    window.ShowcaseApplyLayout?.();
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
      if (card.hidden === withdrawn) continue;
      card.hidden = withdrawn;
      if (button && (withdrawn || !slot)) button.disabled = withdrawn;
      card.dispatchEvent(new Event("showcase:visibility"));
    }
    if (dialog?.open) {
      const src = modalPlayer.getAttribute("src");
      if (isHidden(src)) dialog.close();
      else if (defaultsBySource.has(src)) {
        document.getElementById("showcase-player-title").textContent = displayName(src, defaultsBySource.get(src));
      }
    }
  }
  apply(Array.isArray(window.ShowcaseHiddenSources) ? window.ShowcaseHiddenSources : [], window.ShowcaseDisplayNames);

  // Static hosting reads the shipped visibility manifest; the local editor also
  // reflects changes made in another tab without reloading a customer's brief.
  if (location.hostname !== "127.0.0.1" || location.protocol !== "http:") return;
  let sequence = 0;
  async function refresh() {
    const request = ++sequence;
    try {
      const response = await fetch("/__case_admin/catalog", {
        mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store",
      });
      if (!response.ok) return;
      const catalog = await response.json();
      if (request !== sequence || !catalog.ok || !Array.isArray(catalog.hiddenSources)) return;
      window.ShowcaseHiddenSources = catalog.hiddenSources;
      window.ShowcaseDeletedSources = catalog.deletedSources || [];
      window.ShowcaseDisplayNames = catalog.displayNames || {};
      window.ShowcaseLayout = catalog.layout || {};
      if (catalog.library) window.ShowcasePublishedCases = catalog.library;
      apply(catalog.hiddenSources, window.ShowcaseDisplayNames);
      document.querySelectorAll("[data-case-admin-link]").forEach((link) => { link.href = "admin.html"; });
    } catch { /* The saved manifest still applies when the local editor is offline. */ }
  }
  refresh();
  window.addEventListener("storage", (event) => {
    if (event.key === "showcase-listing-updated") refresh();
  });
  window.addEventListener("pageshow", (event) => { if (event.persisted) refresh(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
})();
