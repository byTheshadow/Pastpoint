const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const ts = require("typescript");

function generate(html) {
  const root = process.cwd();
  const source = fs.readFileSync("vite.config.ts", "utf8")
    .replaceAll("import.meta.url", JSON.stringify(pathToFileURL(path.join(root, "vite.config.ts")).href));
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  let output;
  const mockFs = { ...fs, writeFileSync: (name, value) => { output = { name, value }; } };
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)(name => {
    if (name === "vite") return { defineConfig: value => value };
    if (name === "@vitejs/plugin-react") return () => ({});
    if (name === "node:fs") return mockFs;
    return require(name);
  }, mod, mod.exports);
  const plugin = mod.exports.default.plugins.find(p => p.name === "pastpoint-worker");
  plugin.configResolved({ root, build: { outDir: "dist" } });
  plugin.writeBundle({}, {
    "index.html": { type: "asset", source: html },
    "assets/app.js": { type: "chunk", code: "app", isEntry: true },
  });
  return output.value;
}

test("worker version tracks release content and includes emitted and public assets", () => {
  const first = generate("first");
  assert.equal(first, generate("first"));
  assert.notEqual(first.match(/const BUILD = "([^"]+)"/)[1], generate("second").match(/const BUILD = "([^"]+)"/)[1]);
  const assets = JSON.parse(first.match(/const ASSETS = (.*);/)[1]);
  assert.ok(assets.includes("index.html"));
  assert.ok(assets.includes("assets/app.js"));
  assert.ok(assets.includes("manifest.webmanifest"));
  assert.ok(!assets.includes("sw.js"));
  const precache = JSON.parse(first.match(/const PRECACHE = (.*);/)[1]);
  assert.ok(precache.includes("index.html"));
  assert.ok(precache.includes("assets/app.js"));
  assert.ok(precache.includes("manifest.webmanifest"));
  assert.ok(!precache.includes("icons/float-memory.png"));
});
