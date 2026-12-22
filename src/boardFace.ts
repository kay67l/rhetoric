import { useEffect, useState } from "react";

/** Which way round the board is: white with ink, or black with chalk. It follows
 *  the theme until the reader turns it over with the button on the board. */
export type Face = "white" | "black";
const KEY = "rhetoric.boardFace";
const CHANGED = "rhetoric-board-face";

const isBlackboardTheme = () => document.documentElement.dataset.look === "board-dark";
const face = (): Face => (localStorage.getItem(KEY) as Face | null) ?? (isBlackboardTheme() ? "black" : "white");

export function turnBoard() {
  localStorage.setItem(KEY, face() === "black" ? "white" : "black");
  window.dispatchEvent(new Event(CHANGED));
}
/** Forget the button's choice, so the board matches the theme again. */
export function followThemeFace() {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(CHANGED));
}

/** Re-reads `get` whenever the theme changes or the board is turned over. */
function useLook<T>(get: () => T): T {
  const [v, setV] = useState(get);
  useEffect(() => {
    const read = () => setV(get());
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-look"] });
    window.addEventListener(CHANGED, read);
    return () => {
      mo.disconnect();
      window.removeEventListener(CHANGED, read);
    };
  }, [get]);
  return v;
}
export const useBoardFace = () => useLook(face);
export const useBlackboardTheme = () => useLook(isBlackboardTheme);
