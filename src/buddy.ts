export type Mood = "idle" | "happy" | "think" | "sleep" | "wow";

/** Make Bit, the corner companion, say something. Safe to call from anywhere. */
export function buddySay(text: string, mood: Mood = "happy", ms = 6000) {
  window.dispatchEvent(new CustomEvent("rhetoric-buddy", { detail: { text, mood, ms } }));
}
