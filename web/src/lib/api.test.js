import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// config.js reads window.env at import, and api.js reads localStorage per request; node has neither.
let resource;
beforeAll(async () => {
  vi.stubGlobal("window", { env: {} });
  vi.stubGlobal("localStorage", { getItem: () => null, removeItem: () => {} });
  ({ resource } = await import("./api"));
});

afterAll(() => {
  vi.unstubAllGlobals();
});

// Answers by the `page` query param, like the API does.
function stubFetch(respond) {
  const fetchMock = vi.fn(async (url) => {
    const page = Number(new URL(url, "http://test").searchParams.get("page"));
    return { ok: true, status: 200, json: async () => respond(page) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("resource().listAll", () => {
  it("joins every page into one list, in page order", async () => {
    const pages = {
      1: [{ id: 1 }, { id: 2 }],
      2: [{ id: 3 }, { id: 4 }],
      3: [{ id: 5 }],
    };
    stubFetch((page) => ({ data: pages[page], meta: { totalPages: 3 } }));

    const rows = await resource("assets").listAll();

    expect(rows.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it("returns a plain array response unchanged", async () => {
    const users = [{ id: "a" }, { id: "b" }];
    const fetchMock = stubFetch(() => users);

    const rows = await resource("users").listAll();

    expect(rows).toEqual(users);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("an expired login", () => {
  const calls = [
    ["get", (options) => resource("events").get("e", options)],
    ["list", (options) => resource("events").list(undefined, options)],
    ["update", (options) => resource("events").update("e", {}, options)],
  ];

  function stubExpired() {
    const reload = vi.fn();
    const removeItem = vi.fn();
    vi.stubGlobal("window", { env: {}, location: { reload } });
    vi.stubGlobal("localStorage", { getItem: () => "old", removeItem });
    vi.stubGlobal("fetch", async () => ({ ok: false, status: 401, json: async () => ({ error: "Expired" }) }));
    return { reload, removeItem };
  }

  it.each(calls)("leaves the token and the page for %s with keepPageOn401", async (_, call) => {
    const { reload, removeItem } = stubExpired();

    await expect(call({ keepPageOn401: true })).rejects.toMatchObject({ status: 401, message: "Expired" });
    expect(removeItem).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("drops the token and reloads the page without it", async () => {
    const { reload, removeItem } = stubExpired();

    await expect(resource("events").get("e")).rejects.toThrow("Unauthorized");
    expect(removeItem).toHaveBeenCalledWith("token");
    expect(reload).toHaveBeenCalled();
  });
});
