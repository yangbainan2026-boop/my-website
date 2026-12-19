// Decode the frame initially presented by the file, without playing or seeking.
window.captureFirstFrame = (url, {type = "image/webp", maxEdge = 1080, signal} = {}) =>
  new Promise((resolve, reject) => {
    const video = document.createElement("video");
    let done = false;
    function finish(error, blob) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      video.onloadeddata = video.onerror = null;
      video.removeAttribute("src");
      video.load();
      if (error) reject(error); else resolve(blob);
    }
    const abort = () => finish(new DOMException("已取消预览。", "AbortError"));
    const timer = setTimeout(() => finish(new Error("读取视频首帧超时，请重新选择文件。")), 20000);
    if (signal?.aborted) return abort();
    signal?.addEventListener("abort", abort, {once: true});
    video.muted = video.playsInline = true;
    video.preload = "auto";
    video.onloadeddata = () => {
      video.onloadeddata = null;
      try {
        const w = video.videoWidth, h = video.videoHeight;
        if (!w || !h) throw new Error("视频没有可读取的画面。");
        const scale = Math.min(1, maxEdge / Math.max(w, h));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => {
          canvas.width = canvas.height = 0;
          finish(blob ? null : new Error("首帧封面生成失败。"), blob);
        }, type, 0.92);
      } catch (error) { finish(error); }
    };
    video.onerror = () => finish(new Error("无法解码视频首帧，请检查视频或换用 H.264 编码的 MP4。"));
    video.src = url;
    video.load();
  });
