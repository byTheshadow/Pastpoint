const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function worker(online = false) {
  const handlers = {};
  const scope = "https://example.test/Pastpoint/";
  const stores = new Map();
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async key => stores.delete(key),
    open: async key => {
      if (!stores.has(key)) stores.set(key, new Map());
      const rows = stores.get(key);
      return {
        addAll: async requests => requests.forEach(r => rows.set(r.url, "cached:" + r.url)),
        match: async request => rows.get(typeof request === "string" ? request : request.url),
        put: async (request, response) => rows.set(request.url, response),
      };
    },
  };
  const self = {
    registration: { scope }, location: { origin: "https://example.test" },
    addEventListener: (name, handler) => { handlers[name] = handler; },
    skipWaiting: async () => {}, clients: { claim: async () => {} },
  };
  const source = fs.readFileSync("public/sw.js", "utf8")
    .replace("__PASTPOINT_BUILD__", "test")
    .replace("__PASTPOINT_ASSETS__", JSON.stringify(["index.html", "assets/app.js", "icons/float-memory.png"]))
    .replace("__PASTPOINT_PRECACHE__", JSON.stringify(["index.html", "assets/app.js"]));
  vm.runInNewContext(source, { self, caches, URL, Request, Response,
    fetch: async () => { if (online) return new Response("asset"); throw Error("offline"); } });
  return { handlers, stores, scope };
}

test("worker installs its shell and preserves unrelated caches", async () => {
  const { handlers, stores, scope } = worker();
  stores.set("other-app", new Map());
  const prefix = "pastpoint:" + encodeURIComponent(scope) + ":";
  stores.set(prefix + "older", new Map());
  stores.set(prefix + "previous", new Map());
  let pending;
  handlers.install({ waitUntil: p => { pending = p; } });
  await pending;
  assert.equal(stores.get(prefix + "test").has(scope + "icons/float-memory.png"), false);
  handlers.activate({ waitUntil: p => { pending = p; } });
  await pending;
  assert.equal(stores.has("other-app"), true);
  assert.equal(stores.has(prefix + "older"), false);
  assert.equal(stores.has(prefix + "previous"), true);
  handlers.fetch({ request: { method: "GET", mode: "navigate", url: scope },
    respondWith: p => { pending = p; } });
  assert.equal(await pending, "cached:" + scope + "index.html");
});

test("worker caches optional assets only after they are requested", async () => {
  const { handlers, stores, scope } = worker(true);
  let pending;
  handlers.install({ waitUntil: p => { pending = p; } });
  await pending;
  const cache = stores.values().next().value;
  const url = scope + "icons/float-memory.png";
  assert.equal(cache.has(url), false);
  const waiters = [];
  handlers.fetch({ request: new Request(url), waitUntil: p => waiters.push(p),
    respondWith: p => { pending = p; } });
  assert.equal((await pending).status, 200);
  await Promise.all(waiters);
  assert.equal(cache.has(url), true);
});

test("worker ignores other scopes and external requests", () => {
  const { handlers } = worker();
  for (const url of ["https://example.test/other/", "https://api.example.test/"]) {
    let intercepted = false;
    handlers.fetch({ request: { method: "GET", mode: "cors", url },
      respondWith: () => { intercepted = true; } });
    assert.equal(intercepted, false);
  }
});
