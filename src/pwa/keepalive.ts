import { loadKeepAlive, saveKeepAlive } from "@apps/settings/config";

const PING_MS = 25000;
export const LOOP_SECONDS = 600;
export const LOW_FREQUENCY_HZ = 30;
// A low sample rate keeps the ten-minute mono buffer reasonably small.
const BUFFER_RATE = 8000;
const GAIN = 0.0006;

let timer: number | null = null;
let started = false;
let playing = false;
let audioCtx: AudioContext | null = null;
let source: AudioBufferSourceNode | null = null;
let gainNode: GainNode | null = null;
let loopBuffer: AudioBuffer | null = null;
const playbackListeners = new Set<(active: boolean) => void>();

function notifyPlayback() {
  for (const listener of playbackListeners) listener(isKeepAlivePlaying());
}

export function onKeepAlivePlaybackChange(listener: (active: boolean) => void) {
  playbackListeners.add(listener);
  listener(isKeepAlivePlaying());
  return () => { playbackListeners.delete(listener); };
}

function ping() {
  try { navigator.serviceWorker?.controller?.postMessage({ type: "keepalive" }); }
  catch { /* The service worker is optional. */ }
}

function stopTimer() {
  if (timer !== null) window.clearInterval(timer);
  timer = null;
}

function stopSource() {
  try { source?.stop(); } catch { /* Already stopped. */ }
  try { source?.disconnect(); gainNode?.disconnect(); } catch { /* Already disconnected. */ }
  source = null;
  gainNode = null;
}

function AudioCtx() {
  const Ctor = window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new Error("此浏览器不支持 Web Audio。");
  return Ctor;
}

/** A periodic 30 Hz sine wave, exactly ten minutes long, with a seamless loop. */
export function createLowFrequencyLoop(ctx: AudioContext) {
  const buffer = ctx.createBuffer(1, BUFFER_RATE * LOOP_SECONDS, BUFFER_RATE);
  const samples = buffer.getChannelData(0);
  // 800 samples contain exactly three cycles at 30 Hz / 8000 Hz.
  const period = new Float32Array(800);
  for (let i = 0; i < period.length; i++)
    period[i] = Math.sin(2 * Math.PI * LOW_FREQUENCY_HZ * i / BUFFER_RATE);
  for (let i = 0; i < samples.length; i += period.length)
    samples.set(period, i);
  return buffer;
}

export function isKeepAlivePlaying() {
  return playing && audioCtx?.state === "running";
}

export async function applyKeepAlive() {
  stopTimer();
  if (!playing) return;
  ping();
  timer = window.setInterval(ping, PING_MS);
}

export async function startKeepAliveAudio() {
  const Ctor = AudioCtx();
  if (!audioCtx || audioCtx.state === "closed") {
    audioCtx = new Ctor();
    const current = audioCtx;
    current.onstatechange = () => {
      if (audioCtx === current) notifyPlayback();
    };
    loopBuffer = null;
  }
  // Resume directly from the user's click to satisfy autoplay restrictions.
  if (audioCtx.state !== "running") await audioCtx.resume();
  if (audioCtx.state !== "running") throw new Error("浏览器未允许播放，请检查音频权限。");
  if (source && playing) return;
  stopSource();
  try {
    loopBuffer ??= createLowFrequencyLoop(audioCtx);
    source = audioCtx.createBufferSource();
    source.buffer = loopBuffer;
    source.loop = true;
    gainNode = audioCtx.createGain();
    gainNode.gain.value = GAIN;
    source.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    source.start();
    playing = true;
    notifyPlayback();
  } catch (error) {
    stopSource();
    playing = false;
    notifyPlayback();
    throw error;
  }
  try {
    await saveKeepAlive(true);
    await applyKeepAlive();
  } catch (error) {
    playing = false;
    notifyPlayback();
    stopTimer();
    stopSource();
    try { await audioCtx.suspend(); } catch { /* Ignore shutdown errors. */ }
    throw error;
  }
}

export async function stopKeepAliveAudio() {
  playing = false;
  notifyPlayback();
  stopTimer();
  stopSource();
  if (audioCtx?.state === "running") {
    try { await audioCtx.suspend(); } catch { /* Ignore shutdown errors. */ }
  }
  await saveKeepAlive(false);
}

export function startKeepAliveWatcher() {
  if (started) return;
  started = true;
  const resume = () => {
    if (!playing || !audioCtx || audioCtx.state === "running") return;
    void audioCtx.resume().catch(() => {});
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    resume();
    void applyKeepAlive();
  });
  window.addEventListener("focus", resume);
}

export { loadKeepAlive };
