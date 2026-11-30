// An unset mode preserves existing combined installations.
export function runtimeMode(value = process.env.APP_MODE) {
  const mode = (value ?? "combined").trim().toLowerCase();
  if (!["pos", "combined"].includes(mode)) {
    throw new Error("APP_MODE must be pos or combined; a dedicated AI runtime is not available yet.");
  }
  return mode;
}

export async function loadAiFeatures(mode, importer = () => import("./ai-platform.js")) {
  return mode === "pos" ? null : importer();
}

export function blockAiRequest(req, res, mode) {
  if (mode !== "pos") return false;
  const rawPath = new URL(req.url, "http://localhost").pathname;
  let pathname;
  try { pathname = decodeURIComponent(rawPath); }
  catch { pathname = rawPath; }
  const blocked = pathname === "/api/ai" || pathname.startsWith("/api/ai/") ||
    /^\/ai(?:[./-]|$)/i.test(pathname) ||
    /^\/assets\/bringness-ai(?:[./-]|$)/i.test(pathname);
  if (!blocked) return false;
  res.writeHead(404, {"content-type": "application/json; charset=utf-8", "cache-control": "no-store"});
  res.end(JSON.stringify({error: "Nicht gefunden"}));
  return true;
}


// Migrate only the public production Bringness installation, preserving custom installs.
export function configurePosOrigin(env, mode) {
  if (mode !== 'pos' || env.NODE_ENV !== 'production') return;
  for (const key of ['PUBLIC_BASE_URL', 'PUBLIC_URL']) {
    const value = String(env[key] || '').replace(/\/$/, '');
    if (!value || /^https:\/\/(?:www\.)?bringness-pos\.de$/i.test(value) ||
        value === 'https://bringness-pos-app-production.up.railway.app') {
      env[key] = 'https://bringness.de';
    }
  }
}

export function redirectLegacyPosDomain(req, res, mode, env = process.env) {
  if (mode !== "pos" || env.NODE_ENV !== "production") return false;
  // Keep legacy API callbacks and existing API clients working without requiring redirect support.
  if (!["GET", "HEAD"].includes(req.method)) return false;
  const host = String(req.headers.host || "").toLowerCase();
  if (!/^(?:www\.)?bringness-pos\.de(?::443)?$/.test(host)) return false;
  const path = String(req.url || "/");
  if (!path.startsWith("/") || /[\r\n]/.test(path)) return false;
  const pathname = new URL(path, "https://bringness.de").pathname;
  // This domain owns the POS product homepage. Only bringness.de owns the marketplace root.
  // Serve the existing POS index here, keeping the visitor on bringness-pos.de.
  const publicFiles = new Set(['/', '/index.html', '/styles.css', '/preview-motion.css', '/preview-motion.js', '/cookie.js', '/brand-logo.js', '/qr-bestellungen.html', '/assets/bringness-logo.png', '/assets/bringness-pos-icon.png', '/assets/bringness-pos-touch-icon.png']);
  const publicSections = ['/bestellen', '/vorfuehrung', '/preise', '/ueber-uns', '/demo', '/rechtliches'];
  if (publicFiles.has(pathname) || publicSections.some(section => pathname === section || pathname.startsWith(section + '/'))) return false;
  if (pathname === "/api" || pathname.startsWith("/api/")) return false;
  res.writeHead(308, {location: "https://bringness.de" + path, "cache-control": "no-store"});
  res.end();
  return true;
}
