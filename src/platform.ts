/** Small platform helpers for the parts that differ on Windows (PowerShell) and Linux (bash). */
export const isWindows = typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent);

/** Quote one argument for the shell the agent terminal runs in. */
export const shq = (s: string) => (isWindows ? `'${s.replace(/'/g, "''")}'` : `'${s.replace(/'/g, "'\\''")}'`);
