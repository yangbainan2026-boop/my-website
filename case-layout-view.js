(() => {
  const gallery = document.querySelector(".showcase-grid");
  const features = document.querySelector(".showcase-feature-grid");
  if (!gallery || !features) return;
  const key = (src = "") => /^assets\/cases\/new-[a-f0-9]{16}-/.test(src)
    ? src : src.match(/-([a-f0-9]{20})\.(mp4|mov|webm)$/)?.[1] || src;
  const originals = new Map();
  [...gallery.children, ...features.children].filter((el) => el.matches("article")).forEach((card, i) => {
    originals.set(card, {section: card.parentElement === gallery ? "cases" : "features", order: i});
  });
  function source(card) {
    return window.ShowcasePublishedCases?.[card.dataset.showcaseSlot]?.src ||
      card.dataset.source || card.querySelector("[data-video]")?.dataset.video;
  }
  window.ShowcaseApplyLayout = () => {
    const library = window.ShowcasePublishedCases || {};
    for (const [slot, entry] of Object.entries(library)) {
      if (!/^new-[a-f0-9]{16}$/.test(slot) || document.getElementById(slot)) continue;
      if (!/^assets\/cases\/[\w-]+\.(?:mp4|mov|webm)$/.test(entry.src)) continue;
      const card = document.createElement("article");
      card.id = slot;
      card.className = "showcase-case showcase-added";
      card.dataset.source = entry.src;
      card.innerHTML = '<button type="button" class="showcase-play"><video muted playsinline preload="metadata"></video><span class="showcase-play-icon" aria-hidden="true"></span></button><div class="showcase-case-meta"><h3 class="showcase-case-name"></h3><button type="button" class="showcase-use-reference">作为对标</button></div>';
      const play = card.querySelector(".showcase-play");
      play.dataset.video = entry.src;
      play.setAttribute("aria-haspopup", "dialog");
      const title = entry.title || "新案例";
      card.querySelector("h3").textContent = title;
      const thumbnail = play.querySelector("video");
      const cover = entry.poster || window.ShowcaseCaseCovers?.[entry.src];
      if (cover) {
        const image = new Image();
        image.alt = "";
        image.loading = "lazy";
        image.src = cover;
        thumbnail.replaceWith(image);
      } else thumbnail.src = entry.src;
      card.querySelector("[class=showcase-use-reference]").dataset.useReference = slot;
      originals.set(card, {section: entry.section || "cases", ratio: entry.ratio || "9:16", order: originals.size + 10});
      gallery.append(card);
    }
    const overrides = new Map(Object.entries(window.ShowcaseLayout || {}).map(([src, value]) => [key(src), value]));
    const seen = new Set();
    const sorted = {cases: [], features: []};
    for (const [card, initial] of originals) {
      const src = source(card);
      const custom = overrides.get(key(src));
      const setting = custom || initial;
      card.dataset.layoutHidden = custom && seen.has(key(src)) ? "true" : "false";
      if (custom) seen.add(key(src));
      const frame = card.querySelector(".showcase-play, .showcase-feature-media");
      const ratio = setting.ratio || (initial.section === "cases" ? "3:4" : "16:9");
      const coverRatio = ratio === "9:16" ? "3:4" : ratio;
      if (frame) frame.style.aspectRatio = coverRatio.replace(":", " / ");
      if (card.dataset.coverRatio !== coverRatio) {
        card.dataset.coverRatio = coverRatio;
        card.dispatchEvent(new Event("showcase:cover-ratio"));
      }
      sorted[setting.section === "features" ? "features" : "cases"].push({card, order: setting.order});
    }
    for (const [section, items] of Object.entries(sorted)) {
      const parent = section === "cases" ? gallery : features;
      const note = parent.querySelector(".showcase-upload-note");
      items.sort((a, b) => a.order - b.order).forEach(({card}) => parent.insertBefore(card, note));
    }
  };
  window.ShowcaseApplyLayout();
})();
