async function loadCard(link) {
  try {
    const response = await fetch(link.href);
    if (response.headers.get("content-type")?.startsWith("image/svg+xml")) {
      // Show the server's unavailable SVG even for an HTTP error.
      const image = new Image();
      image.alt = link.getAttribute("aria-label");
      image.src = URL.createObjectURL(await response.blob());
      link.replaceChildren(image);
    } else {
      link.textContent = "Card unavailable";
    }
    return response.headers;
  } catch {
    link.textContent = "Unable to reach GitGlyph";
  }
}

Promise.all(Array.from(document.querySelectorAll("main a"), loadCard)).then(
  (headers) => {
    const states = headers.map((h) => h?.get("X-GitGlyph-State"));
    const next = headers[0]?.get("X-GitGlyph-Refresh-At");
    let message = "Public data unavailable. Try reloading later.";
    if (states.includes("stale"))
      message = "Refresh failed. Showing the last available data.";
    else if (states.every(Boolean) && next) {
      const time = new Date(next).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      message = "Next check available at " + time + " local time.";
    } else if (states.some(Boolean))
      message = "Some stats are unavailable. Try reloading later.";
    document.getElementById("status").textContent = message;
  },
);
