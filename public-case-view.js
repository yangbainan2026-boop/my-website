(() => {
  "use strict";

  // The visitor gallery only displays the site's published media.
  for (const card of document.querySelectorAll("#cases article[data-showcase-slot]")) {
    const media = card.querySelector(".showcase-feature-media");
    const caption = card.querySelector("[data-case-caption]");
    const status = card.querySelector("[data-case-playback-status]");
    const headingNode = card.querySelector("h3");
    const category = headingNode.textContent;
    const originalCaption = caption.textContent;
    const placeholder = Array.from(media.childNodes);
    let player, play, source, cover, playingInline = false;

    function release() {
      if (player) {
        player.pause();
        player.removeAttribute("src");
        player.load();
      }
      player = play = source = cover = undefined;
      playingInline = false;
      status.textContent = "";
      status.hidden = true;
    }

    function updateControls() {
      if (!player) return;
      const landscape = card.dataset.coverRatio === "16:9";
      if (!landscape && playingInline) {
        playingInline = false;
        player.load();
      }
      if (landscape) play.removeAttribute("aria-haspopup");
      else play.setAttribute("aria-haspopup", "dialog");
      play.hidden = playingInline;
      player.controls = playingInline;
      player.tabIndex = playingInline ? 0 : -1;
    }

    function createPlayer(src, poster) {
      release();
      source = src;
      cover = poster;
      player = document.createElement("video");
      player.playsInline = true;
      player.preload = poster ? "none" : "metadata";
      if (poster) player.poster = poster;
      player.src = src;
      const currentPlayer = player;
      play = document.createElement("button");
      play.type = "button";
      play.dataset.casePlay = "";
      play.dataset.video = src;
      const icon = document.createElement("span");
      icon.className = "showcase-play-icon";
      icon.setAttribute("aria-hidden", "true");
      play.append(icon);
      play.addEventListener("click", event => {
        if (card.dataset.coverRatio !== "16:9") return; // The gallery opens the portrait player.
        event.stopPropagation();
        playingInline = true;
        updateControls();
        currentPlayer.focus();
        currentPlayer.play().catch(() => { /* Native controls remain available. */ });
      });
      currentPlayer.addEventListener("ended", () => {
        if (player !== currentPlayer) return;
        playingInline = false;
        currentPlayer.load();
        updateControls();
      });
      currentPlayer.addEventListener("error", () => {
        if (player !== currentPlayer || !currentPlayer.hasAttribute("src")) return;
        status.textContent = "视频暂时无法播放，请稍后重试。";
        status.hidden = false;
      });
      media.replaceChildren(player, play);
      updateControls();
    }

    function render() {
      const reference = card.querySelector("[data-use-reference]");
      const entry = window.ShowcasePublishedCases?.[card.dataset.showcaseSlot];
      const src = entry?.src;
      const available = !card.hidden && /^assets\/cases\/[\w-]+\.(mp4|webm|mov)$/i.test(src || "");
      if (reference) reference.disabled = !available;
      if (!available) {
        release();
        media.replaceChildren(...(card.hidden ? [] : placeholder));
        headingNode.textContent = category;
        caption.textContent = originalCaption;
        return;
      }
      const poster = entry.poster || window.ShowcaseCaseCovers?.[src] || "";
      if (source !== src || cover !== poster) createPlayer(src, poster);
      const title = window.showcaseDisplayName?.(src, entry.title || category) || entry.title || category;
      headingNode.textContent = title;
      if (caption !== headingNode) caption.textContent = category === title ? "" : category;
      player.setAttribute("aria-label", title);
      play.setAttribute("aria-label", `播放《${title}》`);
      reference?.setAttribute("aria-label", card.dataset.coverRatio === "16:9" ? "写入我的故事" : `将《${title}》作为对标`);
    }

    card.addEventListener("showcase:cover-ratio", updateControls);
    card.addEventListener("showcase:titles", render);
    card.addEventListener("showcase:visibility", render);
    render();
  }
})();
