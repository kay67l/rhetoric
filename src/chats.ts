import { shq } from "./platform";
import { readJson, writeJson } from "./api";

/** Named agent chats, e.g. "Linear algebra / Echelon form". Each one is a
 *  Claude Code session with a fixed id, so it can be resumed later. */

export interface Chat {
  id: string; // uuid, also the Claude Code session id
  name: string;
  track: string; // Track id ("vault" for the whole vault)
  agent: string;
  created: number;
  last: number;
  used: boolean; // started at least once, so it can be resumed
}

const FILE = ".rhetoric/chats.json";

export const loadChats = () => readJson<Chat[]>(FILE, []);
export const saveChats = (c: Chat[]) => writeJson(FILE, c);

export const uuid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

/** "Linear algebra / Echelon form" -> ["Linear algebra", "Echelon form"] */
export const splitName = (name: string) => {
  const i = name.indexOf("/");
  return i < 0 ? ["", name.trim()] : [name.slice(0, i).trim(), name.slice(i + 1).trim()];
};

export function groupChats(chats: Chat[]) {
  const m = new Map<string, Chat[]>();
  [...chats]
    .sort((a, b) => b.last - a.last)
    .forEach((c) => {
      const [topic] = splitName(c.name);
      m.set(topic, [...(m.get(topic) ?? []), c]);
    });
  return [...m.entries()].sort((a, b) => (a[0] === "" ? 1 : b[0] === "" ? -1 : a[0].localeCompare(b[0])));
}

const q = shq;

/** The command that starts or resumes a chat. */
export function chatCommand(base: string, agent: string, chat: Chat | null) {
  if (!chat || agent !== "claude") return base;
  return chat.used ? `${base} --resume ${chat.id}` : `${base} --session-id ${chat.id} -n ${q(chat.name)}`;
}
