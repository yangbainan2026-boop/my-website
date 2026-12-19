(() => {
  "use strict";

  const cards = document.querySelectorAll("article[data-showcase-slot]");
  if (!cards.length) return;

  const formats = [
    { extension: "mp4", label: "MP4", type: "video/mp4" },
    { extension: "webm", label: "WebM", type: "video/webm" },
    { extension: "mov", label: "MOV", type: "video/quicktime" },
  ];
  const directory = new URL(".", document.baseURI).pathname;
  let databasePromise;

  async function getImportService() {
    const notice = "未连接本机案例管理服务，请重新打开管理页面后再保存。";
    const response = await fetch("/__case_import/status", {
      credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok || !response.headers.get("Content-Type")?.includes("application/json")) {
      throw new Error(notice);
    }
    const service = await response.json();
    if (service.enabled !== true || typeof service.token !== "string" || !service.token
        || !Number.isSafeInteger(service.maxBytes) || service.maxBytes <= 0) {
      throw new Error(notice);
    }
    return service;
  }

  const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
    && ["http:", "https:"].includes(location.protocol);
  const importerAvailable = isLoopback
    ? getImportService().then(() => true, () => false)
    : Promise.resolve(false);
  importerAvailable.then((available) => {
    const note = document.getElementById("case-upload-scope");
    if (available && note) note.textContent = "支持 MP4、WebM 和 MOV。先选样片预览，满意后点「保存到网站项目」；网站发布后，其他人就能看到。";
  });

  async function saveToProject(slot, sample) {
    const service = await getImportService();
    if (sample.blob.size > service.maxBytes) {
      throw new Error(`网站项目接受的单个视频上限为 ${Math.floor(service.maxBytes / 1048576)} MB。`);
    }
    const format = getFormat(sample.name, sample.blob.type);
    const filename = sample.name.includes(".") ? sample.name : `${sample.name}.${format.extension}`;
    const response = await fetch(`/__case_import/${slot}`, {
      method: "POST",
      credentials: "same-origin", mode: "same-origin", redirect: "error",
      headers: {
        "Content-Type": format.type,
        "X-Case-Token": service.token,
        "X-Case-Filename": encodeURIComponent(filename),
      },
      body: sample.blob,
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true) {
      throw new Error(result.error || "网站项目未能保存这部样片，请重试。");
    }
    if (result.slot !== slot || typeof result.entry?.title !== "string"
        || typeof result.entry?.src !== "string" || !result.entry.src.startsWith("assets/cases/")
        || new URL(result.entry.src, document.baseURI).origin !== location.origin) {
      throw new Error("网站项目的保存回执不完整，请刷新页面核对。");
    }
    return result.entry;
  }

  function openDatabase() {
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(`showcase-samples:${directory}`, 1);
        request.onupgradeneeded = () => request.result.createObjectStore("samples");
        request.onerror = () => reject(request.error);
        let blocked = false;
        request.onblocked = () => {
          blocked = true;
          reject(new Error("本地存储暂时被占用。"));
        };
        request.onsuccess = () => {
          const database = request.result;
          if (blocked) {
            database.close();
            return;
          }
          database.onversionchange = () => {
            database.close();
            databasePromise = undefined;
          };
          resolve(database);
        };
      }).catch((error) => {
        databasePromise = undefined;
        throw error;
      });
    }
    return databasePromise;
  }

  async function useStore(mode, operation) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction("samples", mode);
      const request = operation(transaction.objectStore("samples"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error || request.error);
    });
  }

  function getFormat(name, type) {
    const extension = name.match(/\.([^.]+)$/)?.[1].toLowerCase();
    const format = formats.find((item) => extension ? item.extension === extension : item.type === type);
    if (!format) throw new Error("请选择 MP4、WebM 或 MOV 视频。");
    return format;
  }

  function describeFile(file) {
    const format = getFormat(file.name, file.type);
    if (!file.size) throw new Error("这个文件是空的，请重新选择视频。");
    const size = file.size < 1048576
      ? `${Math.ceil(file.size / 1024)} KB`
      : `${(file.size / 1048576).toFixed(1)} MB`;
    return `${format.label} · ${size}`;
  }

  function releasePlayer(video) {
    if (!video) return;
    video.pause();
    video.removeAttribute("src");
    video.load();
  }

  function bindCard(card) {
    const slot = card.dataset.showcaseSlot;
    const media = card.querySelector(".showcase-feature-media");
    const caption = card.querySelector("[data-case-caption]");
    const input = card.querySelector("[data-case-upload]");
    const reset = card.querySelector("[data-case-reset]");
    const status = card.querySelector("[data-case-status]");
    const heading = card.querySelector("h3").textContent;
    const originalNodes = Array.from(media.childNodes);
    const originalCaption = caption.textContent;
    const playButton = media.querySelector("[data-case-play]");
    const displayName = (src, name) => window.showcaseDisplayName?.(src, name) || name;
    const referenceButton = card.querySelector("[data-use-reference]");
    let localUrl = null;
    let localPosterUrl = null;
    let hasStoredCopy = false;
    let localSample = null;
    let updateMediaCover = null;
    let canSaveToProject = false;
    const save = document.createElement("button");
    save.type = "button";
    save.dataset.caseSave = "";
    save.className = "showcase-use-reference";
    save.textContent = "保存到网站项目";
    save.hidden = true;
    reset.before(save);
    importerAvailable.then((available) => {
      canSaveToProject = available;
      save.hidden = !(available && localSample);
    });

    function busy(value) {
      input.disabled = value;
      reset.disabled = value;
      save.disabled = value;
    }

    function clearMedia() {
      updateMediaCover = null;
      releasePlayer(media.querySelector("video"));
      media.replaceChildren();
      if (localUrl) URL.revokeObjectURL(localUrl);
      if (localPosterUrl) URL.revokeObjectURL(localPosterUrl);
      localPosterUrl = null;
      localUrl = null;
      localSample = null;
      save.hidden = true;
    }

    function updateReference(title) {
      if (!referenceButton) return;
      if (card.hidden) title = null;
      referenceButton.disabled = !title;
      referenceButton.setAttribute("aria-label", `将《${title || heading}》作为对标`);
      delete referenceButton.dataset.localSampleTitle;
    }

    function showVideo(src, name, frame) {
      clearMedia();
      if (frame instanceof Blob) localPosterUrl = URL.createObjectURL(frame);
      const poster = localPosterUrl || frame || window.ShowcaseCaseCovers?.[src];
      const player = document.createElement("video");
      player.controls = true;
      player.playsInline = true;
      player.preload = poster ? "none" : "metadata";
      if (poster) player.poster = poster;
      player.setAttribute("aria-label", `${heading} · ${name}`);
      player.addEventListener("error", () => {
        if (player.hasAttribute("src") && media.contains(player)) {
          status.textContent = "视频播放失败，请检查文件或选择浏览器支持的编码。";
        }
      });
      player.src = src;
      const play = document.createElement("button");
      play.type = "button";
      play.dataset.casePlay = "";
      play.dataset.video = src;
      play.setAttribute("aria-haspopup", "dialog");
      play.setAttribute("aria-label", `播放《${name}》`);
      play.innerHTML = '<span class="showcase-play-icon" aria-hidden="true"></span>';
      media.append(player, play);
      let inlineStarted = false;
      updateMediaCover = () => {
        const portrait = card.dataset.coverRatio === "3:4";
        const showControls = inlineStarted && !portrait;
        play.hidden = showControls;
        player.controls = showControls;
        player.tabIndex = showControls ? 0 : -1;
      };
      play.addEventListener("click", event => {
        if (card.dataset.coverRatio !== "16:9") return;
        event.stopPropagation();
        inlineStarted = true;
        updateMediaCover();
        player.focus();
        player.play().catch(() => { /* Native controls allow another attempt. */ });
      });
      player.addEventListener("ended", () => {
        inlineStarted = false;
        player.load();
        updateMediaCover();
      });
      updateMediaCover();
      caption.textContent = name;
      updateReference(name);
    }

    function showDefault() {
      if (card.hidden) {
        clearMedia();
        updateReference(null);
        reset.hidden = true;
        return;
      }
      const published = window.ShowcasePublishedCases?.[slot];
      if (published?.src) {
        showVideo(published.src, displayName(published.src, published.title || heading), published.poster);
      } else {
        clearMedia();
        media.replaceChildren(...originalNodes);
        caption.textContent = displayName(playButton?.dataset.video, originalCaption);
        if (playButton) playButton.setAttribute("aria-label", `播放${heading}《${caption.textContent}》`);
        updateReference(null);
      }
      reset.hidden = true;
    }

    function showLocal(url, sample) {
      if (card.hidden) {
        URL.revokeObjectURL(url);
        return;
      }
      const title = referenceButton ? sample.name.replace(/\.(mp4|webm|mov)$/i, "").trim() : sample.name;
      showVideo(url, title || sample.name, sample.firstFrame);
      if (referenceButton) referenceButton.dataset.localSampleTitle = title || sample.name;
      localUrl = url;
      localSample = sample;
      save.hidden = !canSaveToProject;
      reset.hidden = false;
    }

    card.addEventListener("showcase:cover-ratio", () => updateMediaCover?.());

    input.addEventListener("change", async () => {
      const file = input.files[0];
      if (!file || input.disabled) return;
      input.value = "";
      busy(true);
      let candidate;
      try {
        const description = describeFile(file);
        status.textContent = "正在读取视频…";
        candidate = URL.createObjectURL(file);
        const firstFrame = await window.captureFirstFrame(candidate);
        const sample = { blob: file, name: file.name, description, firstFrame };
        let message;
        try {
          await useStore("readwrite", (store) => store.put(sample, slot));
          hasStoredCopy = true;
          message = "已保存到当前浏览器。";
        } catch (error) {
          const cause = error?.name === "QuotaExceededError" ? "本地存储空间不足" : "浏览器未能保存文件";
          message = `${cause}，本次可预览。${hasStoredCopy ? "刷新后将恢复上次保存的样片。" : "刷新后将恢复网站案例。"}`;
        }
        showLocal(candidate, sample);
        candidate = null;
        status.textContent = `${description} · ${message}`;
      } catch (error) {
        status.textContent = error.message || "文件读取失败，请重新选择。";
      } finally {
        if (candidate) URL.revokeObjectURL(candidate);
        busy(false);
      }
    });

    save.addEventListener("click", async () => {
      if (!canSaveToProject || save.disabled || !localSample) return;
      busy(true);
      status.textContent = "正在保存到网站项目…";
      try {
        const entry = await saveToProject(slot, localSample);
        window.ShowcasePublishedCases ||= {};
        window.ShowcasePublishedCases[slot] = entry;
        let notice = "已保存到网站项目，发布后对所有访客可见。";
        if (hasStoredCopy) {
          try {
            await useStore("readwrite", (store) => store.delete(slot));
            hasStoredCopy = false;
          } catch {
            notice += " 浏览器仍留有本地样片，可手动移除。";
          }
        }
        showDefault();
        reset.hidden = !hasStoredCopy;
        status.textContent = notice;
        input.disabled = false;
        input.focus();
      } catch (error) {
        status.textContent = error.name === "TypeError" || error.name === "SyntaxError" || error.name === "TimeoutError"
          ? "无法确认项目是否已保存，请检查本机案例管理服务后重试。"
          : error.message;
      } finally {
        busy(false);
      }
    });

    reset.addEventListener("click", async () => {
      if (reset.disabled) return;
      busy(true);
      try {
        if (hasStoredCopy) await useStore("readwrite", (store) => store.delete(slot));
        hasStoredCopy = false;
        showDefault();
        status.textContent = "已移除本地样片。";
        input.disabled = false;
        input.focus();
      } catch {
        status.textContent = "浏览器未能移除已保存的样片，请重试。";
      } finally {
        busy(false);
      }
    });

    async function restore() {
      showDefault();
      if (card.hidden) return;
      busy(true);
      let candidate;
      try {
        const sample = await useStore("readonly", (store) => store.get(slot));
        if (!sample) return;
        hasStoredCopy = true;
        candidate = URL.createObjectURL(sample.blob);
        if (!(sample.firstFrame instanceof Blob)) sample.firstFrame = await window.captureFirstFrame(candidate);
        showLocal(candidate, sample);
        candidate = null;
        status.textContent = `${sample.description} · 已恢复当前浏览器保存的样片。`;
      } catch {
        if (hasStoredCopy) {
          status.textContent = "已保存的样片读取失败，请重新上传或移除。";
          reset.hidden = false;
        }
      } finally {
        if (candidate) URL.revokeObjectURL(candidate);
        busy(false);
      }
    }

    card.addEventListener("showcase:titles", () => {
      if (localSample || card.hidden) return;
      const published = window.ShowcasePublishedCases?.[slot];
      if (published?.src) {
        const title = displayName(published.src, published.title || heading);
        caption.textContent = title;
        media.querySelector("video")?.setAttribute("aria-label", `${heading} · ${title}`);
        updateReference(title);
      } else if (playButton) {
        caption.textContent = displayName(playButton.dataset.video, originalCaption);
        playButton.setAttribute("aria-label", `播放${heading}《${caption.textContent}》`);
      }
    });
    card.addEventListener("showcase:visibility", () => {
      if (card.hidden) {
        showDefault();
      } else {
        restore();
      }
    });
    restore();
  }

  cards.forEach(bindCard);
})();
