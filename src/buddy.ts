export type Mood = "idle" | "happy" | "think" | "sleep" | "wow";

export interface BuddyAction {
  label: string;
  run: () => void;
}
export interface BuddyLine {
  text: string;
  mood: Mood;
  ms: number;
  actions?: BuddyAction[];
}

/** Make Bit, the corner companion, say something, with a button or two if it needs an answer. Safe to call from anywhere. */
export function buddySay(text: string, mood: Mood = "happy", ms = 6000, actions?: BuddyAction[]) {
  window.dispatchEvent(new CustomEvent<BuddyLine>("rhetoric-buddy", { detail: { text, mood, ms, actions } }));
}
