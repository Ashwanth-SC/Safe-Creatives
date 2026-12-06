// ============================================================================
// Safe Creatives — where to send someone after login / registration
// ============================================================================
//
// login.html and register.html receive a ?next= value from the address bar.
// Anyone can craft a link with anything in it, so it must never be trusted:
//
//   next=javascript:...      would run a script inside a signed-in session
//                            (an admin's, if an admin clicked the link)
//   next=https://lookalike   would bounce a signed-in user to a fake site
//
// Only ordinary pages on THIS site are allowed through; anything else becomes
// the fallback. The browser's own URL parser does the judging instead of
// matching text, so tricks such as "//host", "/\host", tabs inside "java\tscript:"
// or "https://safecreatives.com@evil.example" cannot slip past.
//
// Returns a path such as "/checkout.html" or "/experience?pkg=radiance".
// ============================================================================

function safeNextPage(raw, fallback = "index.html") {
  try {
    if (typeof raw !== "string" || !raw.trim()) return fallback;

    const url = new URL(raw.trim(), window.location.href);

    const ordinaryPage = url.protocol === "https:" || url.protocol === "http:";
    if (!ordinaryPage || url.origin !== window.location.origin) return fallback;

    return url.pathname + url.search + url.hash;
  } catch (_ignored) {
    return fallback;
  }
}
