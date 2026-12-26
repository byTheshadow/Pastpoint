const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadKeepAlive(saved) {
  const file = path.join(__dirname, "../src/pwa/keepalive.ts");
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", code)(() => ({
    loadKeepAlive: async () => false,
    saveKeepAlive: async value => saved.push(value),
  }), module, module.exports);
  return module.exports;
}

test("keepalive loop is ten minutes of periodic low-frequency samples", () => {
  const api = loadKeepAlive([]);
  let data;
  const buffer = api.createLowFrequencyLoop({
    createBuffer(channels, length, rate) {
      assert.equal(channels, 1);
      assert.equal(rate, 8000);
      assert.equal(length / rate, 600);
      data = new Float32Array(length);
      return { getChannelData: () => data };
    },
  });
  assert.ok(buffer);
  assert.equal(api.LOW_FREQUENCY_HZ, 30);
  assert.equal(data[0], 0);
  assert.equal(data[800], 0);
  assert.equal(data[17], data[817]);
  assert.ok(Math.abs(data[data.length - 1]) < 0.03);
});

test("play starts a looping source and stop releases it", async () => {
  const saved = [];
  const api = loadKeepAlive(saved);
  const originalWindow = global.window;
  const originalNavigator = Object.getOwnPropertyDescriptor(global, "navigator");
  let source;
  let context;
  class FakeAudioContext {
    state = "suspended";
    destination = {};
    constructor() { context = this; }
    async resume() { this.state = "running"; }
    async suspend() { this.state = "suspended"; }
    createBuffer(_channels, length) { return { getChannelData: () => new Float32Array(length) }; }
    createBufferSource() {
      source = { loop: false, connect() {}, disconnect() {}, start() { this.started = true; },
        stop() { this.stopped = true; } };
      return source;
    }
    createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; }
  }
  global.window = { AudioContext: FakeAudioContext, setInterval: () => 1, clearInterval() {} };
  Object.defineProperty(global, "navigator", { configurable: true, value: {} });
  try {
    const states = [];
    const unsubscribe = api.onKeepAlivePlaybackChange(active => states.push(active));
    await api.startKeepAliveAudio();
    assert.equal(source.loop, true);
    assert.equal(source.started, true);
    assert.equal(api.isKeepAlivePlaying(), true);
    context.state = "suspended";
    context.onstatechange();
    assert.equal(states.at(-1), false);
    context.state = "running";
    context.onstatechange();
    assert.equal(states.at(-1), true);
    await api.stopKeepAliveAudio();
    assert.equal(source.stopped, true);
    assert.equal(api.isKeepAlivePlaying(), false);
    assert.equal(states.at(-1), false);
    unsubscribe();
    assert.deepEqual(saved, [true, false]);
  } finally {
    global.window = originalWindow;
    if (originalNavigator) Object.defineProperty(global, "navigator", originalNavigator);
    else delete global.navigator;
  }
});
