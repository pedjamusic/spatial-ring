import { readdirSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";

const PUBLIC = new URL("../public/", import.meta.url);
const source = readFileSync(new URL("sw.js", PUBLIC), "utf8");
const ORIGIN = "https://app.test";
const SERVER_WAIT_MS = 4000;

const file = (body, type) => () => new Response(body, { headers: { "content-type": type } });
const html = (body) => file(body, "text/html");
const script = (body) => file(body, "text/javascript");

// The logo's name has a space, as a real one does.
const assetsOf = (version) => [`/assets/index-${version}.js`, `/assets/Logo full-${version}.png`];
// Read from the folder: a file added there but not to sw.js would be missing only without signal.
const NOT_NEEDED = ["sw.js", "vite.svg"];
const STARTUP = readdirSync(PUBLIC, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.name.startsWith(".") && !NOT_NEEDED.includes(entry.name))
  .map(({ parentPath, name }) => pathToFileURL(`${parentPath}/${name}`).href.replace(PUBLIC.href, "/"));

function release(version) {
  const [entry, logo] = assetsOf(version);
  const manifest = { "index.html": { isEntry: true, file: entry.slice(1), assets: [logo.slice(1)] } };
  return Object.fromEntries([
    ["/", html(`<script src="${entry}"></script>`)],
    ["/asset-manifest.json", file(JSON.stringify(manifest), "application/json")],
    ...[...STARTUP, entry, logo].map((path) => [path, script(`${version} ${path}`)]),
  ]);
}

const hrefOf = (input) => new URL(input.url ?? input, ORIGIN).href;

function startWorker() {
  const listeners = {};
  const stored = new Map();
  const cache = {
    match: async (key) => stored.get(hrefOf(key))?.clone(),
    put: async (key, response) => void stored.set(hrefOf(key), response),
    keys: async () => [...stored.keys()].map((url) => ({ url })),
    delete: async (key) => stored.delete(hrefOf(key)),
  };
  const server = { files: {}, answer: null, requests: [], held: new Map() };
  // Holds the next request for a path until the returned function is called.
  server.hold = (path) => {
    let letGo;
    server.held.set(path, new Promise((resolve) => (letGo = resolve)));
    return letGo;
  };
  const fetch = async (input) => {
    const path = decodeURIComponent(new URL(hrefOf(input)).pathname);
    server.requests.push(path);
    if (server.answer) return server.answer();
    // Like nginx: a missing file is index.html with status 200.
    // Picked before any hold, so a held request still brings the release it asked.
    const answer = server.files[path] ?? server.files["/"];
    const held = server.held.get(path);
    server.held.delete(path);
    await held;
    return answer();
  };
  vm.runInNewContext(source, {
    self: {
      location: { origin: ORIGIN },
      addEventListener: (type, listener) => (listeners[type] = listener),
      skipWaiting: async () => {},
    },
    caches: { open: async () => cache },
    fetch,
    URL,
    console: { warn: () => {} },
    setTimeout,
    clearTimeout,
  });

  const install = () => {
    let done;
    listeners.install({ waitUntil: (promise) => (done = promise) });
    return done;
  };
  const request = (path, { mode = "cors", method = "GET", clientId = "", resultingClientId = "" } = {}) => {
    const waits = [];
    const result = { response: undefined, saved: () => Promise.all(waits) };
    listeners.fetch({
      request: { url: ORIGIN + path, mode, method },
      clientId,
      resultingClientId,
      respondWith: (promise) => (result.response = promise),
      waitUntil: (promise) => waits.push(promise),
    });
    return result;
  };
  return { server, stored, cache, install, request };
}

const text = async ({ response }) => (await response).text();
const offline = () => Promise.reject(new TypeError("offline"));

describe("service worker", () => {
  afterEach(() => vi.useRealTimers());

  it("keeps the old copy complete when a new asset is answered as HTML", async () => {
    const { server, install, request } = startWorker();
    server.files = release("v1");
    await install();

    server.files = release("v2");
    delete server.files[assetsOf("v2")[1]];
    const opening = request("/admin", { mode: "navigate" });
    expect(await text(opening)).toContain("index-v1");
    await opening.saved();

    server.answer = offline;
    expect(await text(request("/admin", { mode: "navigate", resultingClientId: "page" }))).toContain("index-v1");
    for (const path of [...STARTUP, ...assetsOf("v1")]) {
      expect(await text(request(encodeURI(path), { clientId: "page" }))).toBe(`v1 ${path}`);
    }
  });

  it("saves nothing when the HTML and the manifest are from different releases", async () => {
    const { server, stored, install } = startWorker();
    server.files = { ...release("v2"), "/": release("v1")["/"] };
    await expect(install()).rejects.toThrow("different releases");
    expect([...stored.keys()]).toEqual([]);
  });

  it("opens the saved copy while a new release's code is still downloading", async () => {
    vi.useFakeTimers();
    const { server, install, request } = startWorker();
    server.files = release("v1");
    await install();

    server.files = release("v2");
    const letGo = server.hold(assetsOf("v2")[0]);
    const opening = request("/admin", { mode: "navigate" });
    await vi.advanceTimersByTimeAsync(SERVER_WAIT_MS);
    expect(await text(opening)).toContain("index-v1");

    letGo();
    await opening.saved();
    server.answer = offline;
    expect(await text(request("/admin", { mode: "navigate", resultingClientId: "page" }))).toContain("index-v2");
    for (const path of [...STARTUP, ...assetsOf("v2")]) {
      expect(await text(request(encodeURI(path), { clientId: "page" }))).toBe(`v2 ${path}`);
    }
    // A page opened from the old copy may still be loading these.
    for (const path of assetsOf("v1")) {
      expect(await text(request(encodeURI(path)))).toBe(`v1 ${path}`);
    }
  });

  it("opens a new release that can't be saved because the storage is full", async () => {
    const { server, cache, install, request } = startWorker();
    server.files = release("v1");
    await install();

    server.files = release("v2");
    cache.put = () => Promise.reject(new DOMException("Full", "QuotaExceededError"));
    expect(await text(request("/admin", { mode: "navigate" }))).toContain("index-v2");
  });

  it("keeps the saved page and its code from one release when an older save finishes last", async () => {
    const { server, stored, install, request } = startWorker();
    server.files = release("v1");
    await install();

    const letGo = server.hold("/env-config.js");
    const older = request("/admin", { mode: "navigate" });
    await vi.waitFor(() => expect(server.held.size).toBe(0));

    server.files = release("v2");
    for (let openings = 0; openings < 2; openings++) {
      const opening = request("/admin", { mode: "navigate" });
      expect(await text(opening)).toContain("index-v2");
      await opening.saved();
    }
    expect(stored.has(ORIGIN + assetsOf("v1")[0])).toBe(false);

    letGo();
    await older.saved();
    server.answer = offline;
    expect(await text(request("/admin", { mode: "navigate" }))).toContain("index-v2");
    for (const path of assetsOf("v2")) {
      expect(await text(request(encodeURI(path)))).toBe(`v2 ${path}`);
    }
  });

  it.each([
    ["answers 502", () => new Response("Bad gateway", { status: 502 })],
    ["hangs", () => new Promise(() => {})],
  ])("opens the saved copy when the server %s", async (_, answer) => {
    vi.useFakeTimers();
    const { server, install, request } = startWorker();
    server.files = release("v1");
    await install();
    server.answer = answer;

    const opening = request("/admin", { mode: "navigate", resultingClientId: "page" });
    await vi.advanceTimersByTimeAsync(SERVER_WAIT_MS);
    expect(await text(opening)).toContain("index-v1");

    const asked = server.requests.length;
    const env = request("/env-config.js", { clientId: "page" });
    await vi.advanceTimersByTimeAsync(0);
    expect(server.requests).toHaveLength(asked);
    expect(await text(env)).toBe("v1 /env-config.js");
  });

  it.each([
    ["/api/assets", {}],
    ["/auth/login", {}],
    ["/uploads/photo.jpg", { mode: "navigate" }],
    ["/admin", { method: "POST", mode: "navigate" }],
  ])("leaves %s to the browser", (path, options) => {
    const { request } = startWorker();
    expect(request(path, options).response).toBeUndefined();
  });
});
