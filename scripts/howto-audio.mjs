/**
 * Sound for the how-to video.
 *
 * Voice: Kokoro (Apache 2.0), run on this computer. Install it once with
 *   npm install --no-save kokoro-js
 * Music: written here as code, so it is ours to use anywhere.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const VOICE = "af_heart";
export const RATE = 24000;

/** Speaks every line once, keeping the results in `dir`. Returns line -> Float32Array at RATE. */
export async function speak(lines, dir) {
  mkdirSync(dir, { recursive: true });
  const file = (l) => join(dir, `${createHash("sha1").update(`${VOICE}|${l}`).digest("hex")}.f32`);
  const todo = [...new Set(lines)].filter((l) => !existsSync(file(l)));
  if (todo.length) {
    const { KokoroTTS } = await import("kokoro-js");
    const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "fp32", device: "cpu" });
    for (const l of todo) {
      const { audio } = await tts.generate(l, { voice: VOICE });
      writeFileSync(file(l), Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength));
    }
  }
  return new Map(lines.map((l) => {
    const b = readFileSync(file(l));
    return [l, new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))];
  }));
}

/** A calm electric-piano loop with a soft pad and bass, `seconds` long, as mono samples at RATE. */
export function music(seconds) {
  const out = new Float32Array(Math.ceil(seconds * RATE));
  const beat = 60 / 76;
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);
  const add = (start, length, gain, sample) => {
    const from = Math.floor(start * RATE);
    const to = Math.min(out.length, from + Math.floor(length * RATE));
    for (let i = from; i < to; i++) out[i] += gain * sample((i - from) / RATE);
  };
  const pad = (n, at, len) => {
    const f = 2 * Math.PI * hz(n);
    add(at, len, 0.028, (t) => Math.min(1, t / 1.2, (len - t) / 1.2) * (Math.sin(f * t) + Math.sin(f * 1.003 * t) + 0.25 * Math.sin(2 * f * t)));
  };
  const key = (n, at, gain) => {
    const f = 2 * Math.PI * hz(n);
    add(at, 2.6, gain, (t) => Math.min(1, t / 0.006) * Math.exp(-2.1 * t) * Math.min(1, (2.6 - t) / 0.1) * Math.sin(f * t + 0.9 * Math.exp(-5 * t) * Math.sin(2 * f * t)));
  };
  const bass = (n, at, len) => {
    const f = 2 * Math.PI * hz(n);
    add(at, len, 0.075, (t) => Math.min(1, t / 0.03, (len - t) / 0.15) * Math.exp(-0.7 * t) * Math.sin(f * t));
  };
  // Dmaj7, Bm7, Gmaj7, A6 and a second turn that ends differently. One chord a bar.
  const chords = [[50, 57, 61, 66], [47, 57, 62, 66], [43, 59, 62, 66], [45, 57, 61, 66], [50, 57, 61, 66], [54, 57, 61, 64], [43, 59, 62, 69], [45, 59, 62, 64]];
  const patterns = [[1, 2, 3, 2, 1, 3], [3, 2, 1, 2, 3, 1], [1, 3, 2, 3, 1, 2]];
  const steps = [0, 0.75, 1.5, 2, 2.75, 3.5];
  for (let bar = 0; bar * 4 * beat < seconds; bar++) {
    const at = bar * 4 * beat;
    const c = chords[bar % chords.length];
    for (const n of c.slice(1)) pad(n, at, 4 * beat + 0.8);
    bass(c[0] - 12 < 33 ? c[0] : c[0] - 12, at, 3.6 * beat);
    if (bar % 16 < 2) continue; // breathe
    const p = patterns[Math.floor(bar / 4) % patterns.length];
    steps.forEach((s, i) => key(c[p[i]] + (i % 3 === 2 ? 12 : 0), at + s * beat, i === 0 ? 0.085 : 0.055));
  }
  const fade = 3 * RATE;
  for (let i = 0; i < fade && i < out.length; i++) {
    out[i] *= Math.min(1, i / RATE);
    out[out.length - 1 - i] *= i / fade;
  }
  return out;
}

export function wav(samples) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36);
  b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + i * 2));
  return b;
}
