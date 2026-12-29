// Keeps a copy of the app's own files on the phone, so that it opens without signal.
// Server first, saved copy second. API answers and uploads are never saved.

const CACHE_PREFIX = "app:";
const CACHE = `${CACHE_PREFIX}1`;
// Every route gets the same HTML, so one saved page serves them all.
const PAGE = "/index.html";
const STARTUP_FILES = ["/env-config.js", "/meta/resources.json", "/meta/ui-configs.json"];
const MANIFEST = "/asset-manifest.json";
const ASSETS_PREFIX = "/assets/";
const NEVER_HANDLED = ["/api/", "/auth/", "/uploads/"];
const SERVER_WAIT_MS = 4000;
const SERVER_ERROR_STATUS = 500;

// Pages that got the saved HTML. Without this, a hanging signal costs a full wait for each startup file.
const savedCopyClients = new Set();

const isHtml = (response) => response.headers.get("content-type")?.includes("text/html");

// nginx answers a missing file with index.html and status 200, so during a release
// an old asset would otherwise be saved as HTML.
async function fetchFile(url) {
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok || isHtml(response)) throw new Error(`Couldn't download ${url}`);
  return response;
}

function assetPaths(manifest) {
  const paths = Object.values(manifest).flatMap(({ file, css = [], assets = [] }) =>
    [file, ...css, ...assets].map((path) => `/${path}`),
  );
  return [...new Set(paths)];
}

async function deleteOldAssets(cache, current) {
  // Compared as full URLs: a space in a file name is %20 in the cache and a space in the manifest.
  const keep = new Set(current.map((path) => new URL(path, self.location.origin).href));
  for (const request of await cache.keys()) {
    const isAsset = new URL(request.url).pathname.startsWith(ASSETS_PREFIX);
    if (isAsset && !keep.has(request.url)) await cache.delete(request);
  }
}

async function notSaved(cache, paths) {
  const missing = [];
  for (const path of paths) {
    if (!(await cache.match(path))) missing.push(path);
  }
  return missing;
}

// Everything is downloaded before anything is stored, and the HTML is stored last,
// so whatever fails, the old copy stays usable.
async function saveCopy(htmlResponse) {
  const html = await htmlResponse.clone().text();
  const manifest = await (await fetchFile(MANIFEST)).json();
  // HTML and manifest from different releases: this page must not be opened over a complete copy.
  const entries = Object.values(manifest).filter((chunk) => chunk.isEntry);
  if (!entries.every(({ file }) => html.includes(file))) {
    throw new Error("The page and the manifest are from different releases");
  }

  const cache = await caches.open(CACHE);
  // Old files are deleted only by a save that finds its own page already saved, so one opening
  // after the release: a page just opened from the old copy may still be loading them.
  const wasSaved = (await (await cache.match(PAGE))?.text()) === html;
  const assets = assetPaths(manifest);
  // Asset names are hashed, so a saved one never needs downloading again.
  const paths = [...STARTUP_FILES, ...(await notSaved(cache, assets))];
  const files = await Promise.all(paths.map(fetchFile));

  await Promise.all(paths.map((path, i) => cache.put(path, files[i])));
  // Another opening may have saved a newer release meanwhile and deleted files this one counts on.
  // Checked rather than locked: a save that hangs would block the next one.
  if ((await notSaved(cache, assets)).length) throw new Error("Saved files were deleted meanwhile");
  await cache.put(PAGE, htmlResponse);
  if (wasSaved) await deleteOldAssets(cache, assets);
}

async function savedFile(path) {
  try {
    const cache = await caches.open(CACHE);
    return await cache.match(path);
  } catch {
    // Broken storage on the phone must not keep the app from opening with signal.
    return undefined;
  }
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("The server took too long")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// nginx sends the page without a caching rule, so the browser would answer with an old release for days.
const fetchNewest = (request) => fetch(request, { cache: "no-cache" });

// The saved file stands in when the server is unreachable, broken or too slow.
async function unlessSlow(answer, saved) {
  // With nothing to fall back on, waiting is better than failing.
  if (!saved) return { response: await answer, fromCopy: false };
  try {
    const response = await withTimeout(answer, SERVER_WAIT_MS);
    // A redirect has status 0 here and passes through, as do 401 and 404.
    if (response.status < SERVER_ERROR_STATUS) return { response, fromCopy: false };
  } catch {
    // No signal, too slow, or a new release that couldn't be saved.
  }
  return { response: saved, fromCopy: true };
}

async function openPage(event) {
  const saved = await savedFile(PAGE);
  const answer = fetchNewest(event.request);
  // A file opened in its own tab, like the icon, isn't the app's page.
  const isPage = (response) => response.ok && isHtml(response);
  const saving = answer.then((response) => isPage(response) && saveCopy(response.clone()));
  // Registered before the page is answered: a slow one arrives after the saved copy has opened,
  // and is still saved.
  event.waitUntil(saving.catch((error) => console.warn("Couldn't save the app:", error)));
  // A new release's page waits for its files: on a weak signal it would arrive without its code
  // and stay blank, although a complete older copy is here.
  const ready = answer.then(async (response) => {
    if (saved && isPage(response) && (await response.clone().text()) !== (await saved.clone().text())) {
      await saving.catch((error) => {
        // All files arrived. Full storage must not hold the phone on the old release for good.
        if (error.name !== "QuotaExceededError") throw error;
      });
    }
    return response;
  });
  const { response, fromCopy } = await unlessSlow(ready, saved);
  if (fromCopy) savedCopyClients.add(event.resultingClientId);
  return response;
}

async function startupFile(event, path) {
  const saved = await savedFile(path);
  if (saved && savedCopyClients.has(event.clientId)) return saved;
  return (await unlessSlow(fetchNewest(event.request), saved)).response;
}

async function asset(request, path) {
  return (await savedFile(path)) ?? fetch(request);
}

async function install() {
  const response = await fetch("/", { cache: "no-cache" });
  if (!response.ok) throw new Error(`Couldn't download the page: ${response.status}`);
  await saveCopy(response);
  await self.skipWaiting();
}

async function deleteOldCaches() {
  const names = await caches.keys();
  const old = names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE);
  await Promise.all(old.map((name) => caches.delete(name)));
}

self.addEventListener("install", (event) => event.waitUntil(install()));

self.addEventListener("activate", (event) => event.waitUntil(deleteOldCaches()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== "GET" || origin !== self.location.origin) return;
  // Also for navigations: a photo opened in its own tab must not turn into the app.
  if (NEVER_HANDLED.some((prefix) => pathname.startsWith(prefix))) return;

  if (request.mode === "navigate") {
    event.respondWith(openPage(event));
  } else if (STARTUP_FILES.includes(pathname)) {
    event.respondWith(startupFile(event, pathname));
  } else if (pathname.startsWith(ASSETS_PREFIX)) {
    event.respondWith(asset(request, pathname));
  }
});
