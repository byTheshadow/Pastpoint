import { loadKeepAlive, saveKeepAlive } from "@apps/settings/config";

const PING_MS = 25000;
const FREQ_HZ = 18500;
const GAIN = 0.0006;

let timer: number | null = null;
let started = false;
let playing = false;
let audioCtx: AudioContext | null = null;
let oscillator: OscillatorNode | null = null;
let gainNode: GainNode | null = null;

function ping() {
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "keepalive" });
  } catch {
    /* ignore */
  }
}

function stopTimer() {
  if (timer != null) {
    window.clearInterval(timer);
    timer = null;
  }
}

function stopOscillator() {
  try {
    oscillator?.stop();
  } catch {
    /* already stopped */
  }
  try {
    oscillator?.disconnect();
    gainNode?.disconnect();
  } catch {
    /* ignore */
  }
  oscillator = null;
  gainNode = null;
}

function AudioCtx() {
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new Error("这台浏览器没有 Web Audio，保活音频开不了。");
  return Ctor;
}

export function isKeepAlivePlaying() {
  return playing;
}

export async function applyKeepAlive() {
  stopTimer();
  if (!playing) return;
  ping();
  timer = window.setInterval(ping, PING_MS);
}

export async function startKeepAliveAudio() {
  const Ctor = AudioCtx();
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx.state === "suspended") {
    await audioCtx.resume();
  }
  stopOscillator();
  oscillator = audioCtx.createOscillator();
  gainNode = audioCtx.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = FREQ_HZ;
  gainNode.gain.value = GAIN;
  oscillator.connect(gainNode);
  gainNode.connect(audioCtx.destination);
  oscillator.start();
  playing = true;
  await saveKeepAlive(true);
  await applyKeepAlive();
}

export async function stopKeepAliveAudio() {
  stopOscillator();
  playing = false;
  if (audioCtx && audioCtx.state === "running") {
    try {
      await audioCtx.suspend();
    } catch {
      /* ignore */
    }
  }
  await saveKeepAlive(false);
  await applyKeepAlive();
}

export function startKeepAliveWatcher() {
  if (started) return;
  started = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (playing && audioCtx?.state === "suspended") {
      void audioCtx.resume();
    }
    void applyKeepAlive();
  });
  window.addEventListener("focus", () => {
    if (playing && audioCtx?.state === "suspended") {
      void audioCtx.resume();
    }
  });
}

export { loadKeepAlive };
