(() => {
  "use strict";
  // Redirect only on known management services. Public Pages stays on the
  // instructions until the user chooses a top-level navigation explicitly.
  if (window.top !== window.self) return;
  if (location.origin === "http://127.0.0.1:8799" ||
      location.origin === "https://youni-admin.local:8800") {
    location.replace("/admin.html");
  }
})();
