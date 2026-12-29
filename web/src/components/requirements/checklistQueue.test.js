import { beforeEach, describe, expect, it, vi } from "vitest";

// Outside the module registry, so it outlives vi.resetModules(): the server doesn't restart with the page.
const { server, api, toasts } = vi.hoisted(() => {
  const server = {};
  const toasts = [];
  const fail = (status, message) => Object.assign(new Error(message), { status });

  // Behaves like the PUT in api/src/routes/eventPullSheet.js.
  function put(assetId, { direction, quantity, seen }) {
    const item = server.items.find(({ id }) => id === assetId);
    if (!item) throw fail(404, "This event reserves none of that asset");
    const answer = () => ({ quantity: item.quantity, out: item.out, back: item.back });
    if (item[direction] === quantity) return answer();
    if (item[direction] !== seen) throw fail(409, "Someone else changed this count");
    const next = { ...item, [direction]: quantity };
    if (next.out > item.quantity || next.back > next.out) throw fail(409, "Over the limit");
    item[direction] = quantity;
    return answer();
  }

  const api = {
    event: async () => {
      if (server.offline) throw new TypeError("Failed to fetch");
      return { name: "Show" };
    },
    pullSheet: async () => {
      if (server.offline) throw new TypeError("Failed to fetch");
      return { storages: [{ id: "s", name: "Shelf", items: structuredClone(server.items) }] };
    },
    // server.next scripts the coming requests, one function each.
    tick: async (eventId, assetId, body) => {
      server.requests.push({ assetId, ...body });
      if (server.offline) throw new TypeError("Failed to fetch");
      const script = server.next.shift();
      return script ? script(() => put(assetId, body), assetId) : put(assetId, body);
    },
  };
  return { server, api, toasts };
});

vi.mock("./requirementsApi", () => ({ requirementsApi: api }));
vi.mock("../../lib/toast", () => ({ toast: { error: (message) => toasts.push(message) } }));

const EVENT = "e1";

const lostAnswer = (save) => {
  save();
  throw new DOMException("timed out", "TimeoutError");
};
const lostRequest = () => {
  throw new DOMException("timed out", "TimeoutError");
};

let storage;
let queue;

const asset = (id, counts) => ({ id, name: id, quantity: 4, out: 0, back: 0, ...counts });
const stored = (id) => server.items.find((item) => item.id === id);
const saved = (id) => queue.getChecklist(EVENT).sheet.storages[0].items.find((item) => item.id === id);
const ticks = () => queue.getChecklist(EVENT).ticks;

async function open(...items) {
  server.items = items;
  await queue.sync(EVENT, { reload: true });
}

async function tick(id, direction, quantity) {
  queue.addTick(EVENT, id, direction, quantity);
  await queue.sync(EVENT);
}

// A page restart: the modules start over, storage stays.
async function restart() {
  vi.resetModules();
  queue = await import("./checklistQueue");
}

beforeEach(async () => {
  Object.assign(server, { items: [], offline: false, next: [], requests: [] });
  toasts.length = 0;
  storage = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
    key: (index) => [...storage.keys()][index],
    get length() {
      return storage.size;
    },
  });
  await restart();
});

describe("checklist queue", () => {
  it("keeps ticks without signal over a restart and sends them after", async () => {
    await open(asset("mic"));
    server.offline = true;
    expect(queue.isStalled(EVENT)).toBe(false);

    await tick("mic", "out", 4);
    expect(queue.isStalled(EVENT)).toBe(true);
    await restart();
    expect(ticks().mic.out.quantity).toBe(4);

    server.offline = false;
    await queue.sync(EVENT);
    expect(stored("mic").out).toBe(4);
    expect(ticks()).toEqual({});
    expect(queue.isStalled(EVENT)).toBe(false);
  });

  it("leaves another phone's count and refuses the tick, saying so once", async () => {
    await open(asset("mic"));
    stored("mic").out = 2;

    await tick("mic", "out", 4);
    await queue.sync(EVENT);

    expect(stored("mic").out).toBe(2);
    expect(saved("mic").out).toBe(2);
    expect(ticks()).toEqual({ mic: { out: { quantity: 4, refused: true } } });
    expect(toasts).toEqual(["mic: Someone else changed this count"]);
  });

  it("loads the sheet once for all the ticks refused in a run", async () => {
    await open(asset("mic"), asset("amp"), asset("truss"));
    server.offline = true;
    for (const id of ["mic", "amp", "truss"]) await tick(id, "out", 4);
    stored("mic").out = 2;
    stored("amp").out = 2;

    server.offline = false;
    const reload = vi.spyOn(api, "pullSheet");
    await queue.sync(EVENT);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(ticks()).toEqual({ mic: { out: { quantity: 4, refused: true } }, amp: { out: { quantity: 4, refused: true } } });
    expect(toasts).toEqual(["Not saved: mic, amp"]);
    expect(stored("truss").out).toBe(4);
    reload.mockRestore();
  });

  it("drops a change the crew undid, and keeps another phone's count without a word", async () => {
    await open(asset("mic"));
    server.offline = true;
    await tick("mic", "out", 4);
    await tick("mic", "out", 0);
    stored("mic").out = 2;

    server.offline = false;
    await queue.sync(EVENT);

    expect(stored("mic").out).toBe(2);
    expect(ticks()).toEqual({});
    expect(toasts).toEqual([]);
  });

  it("accepts the same count from another phone", async () => {
    await open(asset("mic"));
    stored("mic").out = 4;

    await tick("mic", "out", 4);

    expect(ticks()).toEqual({});
    expect(toasts).toEqual([]);
  });

  it("unticks what it saved itself without hearing back", async () => {
    await open(asset("mic"));
    server.next = [lostAnswer];
    await tick("mic", "out", 4);

    await tick("mic", "out", 0);

    expect(stored("mic").out).toBe(0);
    expect(ticks()).toEqual({});
    expect(toasts).toEqual([]);
  });

  it("recognises its own count after two requests without an answer", async () => {
    await open(asset("mic"));
    server.next = [lostAnswer, lostRequest];
    await tick("mic", "out", 4);
    await tick("mic", "out", 2);

    await tick("mic", "out", 0);

    expect(stored("mic").out).toBe(0);
    expect(ticks()).toEqual({});
    expect(toasts).toEqual([]);
  });

  it("ends at the last count tapped while a request was under way", async () => {
    await open(asset("mic"));
    let answer;
    server.next = [(save) => new Promise((resolve) => (answer = () => resolve(save())))];
    queue.addTick(EVENT, "mic", "out", 4);
    queue.addTick(EVENT, "mic", "out", 1);

    answer();
    await queue.sync(EVENT);

    expect(stored("mic").out).toBe(1);
    expect(ticks()).toEqual({});
    expect(toasts).toEqual([]);
  });

  it.each([
    ["up", 0, 4],
    ["down", 4, 0],
  ])("sends out and back of one item in an order the server takes, going %s", async (_, from, to) => {
    await open(asset("mic", { out: from, back: from }));
    server.offline = true;
    // Tapped in the order the screen allows: back can't pass out.
    const order = to > from ? ["out", "back"] : ["back", "out"];
    for (const direction of order) await tick("mic", direction, to);

    server.offline = false;
    await queue.sync(EVENT);

    expect(stored("mic")).toMatchObject({ out: to, back: to });
    expect(ticks()).toEqual({});
    expect(toasts).toEqual([]);
  });

  it("forgets a tick undone before it was sent", async () => {
    await open(asset("amp"), asset("mic"));
    // The run is busy with another item, so the mic's tick is never sent.
    let answer;
    server.next = [(save) => new Promise((resolve) => (answer = () => resolve(save())))];
    queue.addTick(EVENT, "amp", "out", 4);
    queue.addTick(EVENT, "mic", "out", 4);
    queue.addTick(EVENT, "mic", "out", 0);
    expect(Object.keys(ticks())).toEqual(["amp"]);

    stored("mic").out = 2;
    answer();
    await queue.sync(EVENT);

    expect(stored("mic").out).toBe(2);
    expect(server.requests.map(({ assetId }) => assetId)).toEqual(["amp"]);
  });

  it("sends the others when one item gets a 500", async () => {
    await open(asset("mic"), asset("amp"));
    const broken = () => {
      throw Object.assign(new Error("Internal server error"), { status: 500 });
    };
    server.offline = true;
    await tick("mic", "out", 4);
    await tick("amp", "out", 4);

    server.offline = false;
    server.next = [broken];
    await queue.sync(EVENT);

    expect(stored("mic").out).toBe(0);
    expect(stored("amp").out).toBe(4);
    expect(Object.keys(ticks())).toEqual(["mic"]);
    expect(queue.isStalled(EVENT)).toBe(true);
  });

  it("refuses nothing on an error page that isn't from the API", async () => {
    await open(asset("mic"));
    server.next = [
      () => {
        throw new Error("Request failed: Not Found");
      },
    ];

    await tick("mic", "out", 4);

    expect(ticks().mic.out).toMatchObject({ quantity: 4, seen: 0 });
    expect(toasts).toEqual([]);
  });

  it("knows the list is old until a reload succeeds", async () => {
    await open(asset("mic"));
    server.offline = true;
    await tick("mic", "out", 4);
    expect(queue.isOutdated(EVENT)).toBe(false);

    // Stops at the unanswered tick, before it gets to the load.
    await queue.sync(EVENT, { reload: true });
    expect(queue.isOutdated(EVENT)).toBe(true);

    server.offline = false;
    await queue.sync(EVENT);
    expect(queue.isOutdated(EVENT)).toBe(true);
    await queue.sync(EVENT, { reload: true });
    expect(queue.isOutdated(EVENT)).toBe(false);

    server.offline = true;
    await queue.sync(EVENT, { reload: true });
    expect(queue.isOutdated(EVENT)).toBe(true);
  });

  it("calls the list old when the load for a refused tick fails", async () => {
    await open(asset("mic"));
    server.next = [
      () => {
        server.offline = true;
        throw Object.assign(new Error("Someone else changed this count"), { status: 409 });
      },
    ];

    await tick("mic", "out", 4);

    expect(queue.isOutdated(EVENT)).toBe(true);
    expect(ticks().mic.out.quantity).toBe(4);
  });

  it("puts the new counts into the saved sheet without a reload", async () => {
    await open(asset("mic"));
    const reload = vi.spyOn(api, "pullSheet");

    await tick("mic", "out", 3);

    expect(saved("mic")).toMatchObject({ out: 3, back: 0 });
    expect(reload).not.toHaveBeenCalled();
    reload.mockRestore();
  });
});
