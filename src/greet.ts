import { loadSettings } from "./settings";

export function greeting(now = new Date()) {
  const h = now.getHours();
  const part = h < 5 ? "Still up" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const name = loadSettings().name?.trim();
  return name ? `${part}, ${name}` : part;
}
