/** What is different between two texts, line by line and then word by word. */

export type Piece = { kind: "same" | "old" | "new"; text: string };
export type Row =
  | { kind: "same"; text: string }
  | { kind: "old" | "new"; words: Piece[] }
  | { kind: "gap"; lines: number };

/** Longest common subsequence of two lists, as pieces in order. */
function compare(a: string[], b: string[]): { kind: Piece["kind"]; item: string }[] {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const x = a.slice(s, a.length - e);
  const y = b.slice(s, b.length - e);
  const mid: { kind: Piece["kind"]; item: string }[] = [];
  if (x.length * y.length > 4_000_000) {
    // Too different to line up in a moment: show one after the other.
    mid.push(...x.map((item) => ({ kind: "old" as const, item })), ...y.map((item) => ({ kind: "new" as const, item })));
  } else {
    const w = y.length + 1;
    const len = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--)
      for (let j = y.length - 1; j >= 0; j--)
        len[i * w + j] = x[i] === y[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
    let i = 0;
    let j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        mid.push({ kind: "same", item: x[i++] });
        j++;
      } else if (j >= y.length || (i < x.length && len[(i + 1) * w + j] >= len[i * w + j + 1])) mid.push({ kind: "old", item: x[i++] });
      else mid.push({ kind: "new", item: y[j++] });
    }
  }
  return [
    ...a.slice(0, s).map((item) => ({ kind: "same" as const, item })),
    ...mid,
    ...a.slice(a.length - e).map((item) => ({ kind: "same" as const, item })),
  ];
}

const words = (t: string) => t.match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? [];

function join(parts: { kind: Piece["kind"]; item: string }[], keep: "old" | "new"): Piece[] {
  const out: Piece[] = [];
  for (const p of parts) {
    if (p.kind !== "same" && p.kind !== keep) continue;
    const last = out[out.length - 1];
    if (last?.kind === p.kind) last.text += p.item;
    else out.push({ kind: p.kind, text: p.item });
  }
  return out;
}

const changed = (kind: "old" | "new", text: string): Row => ({ kind, words: [{ kind, text }] });

/** At least half of the words of the longer line are in the other one too. */
function alike(a: string[], b: string[]) {
  const [x, y] = [a, b].map((l) => l.filter((w) => w.trim()));
  const left = [...y];
  const both = x.filter((w) => {
    const i = left.indexOf(w);
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  }).length;
  return both > 0 && both * 2 >= Math.max(x.length, y.length);
}

/** Rows to show, with long stretches that are the same folded away. */
export function diffRows(before: string, now: string, around = 2): Row[] {
  const lines = compare(before.replace(/\s+$/, "").split(/\r?\n/), now.replace(/\s+$/, "").split(/\r?\n/));
  const rows: Row[] = [];
  let same: string[] = [];
  const flush = (last: boolean) => {
    const head = rows.length ? around : 0;
    const tail = last ? 0 : around;
    if (same.length > head + tail + 1) {
      rows.push(...same.slice(0, head).map((text) => ({ kind: "same" as const, text })));
      rows.push({ kind: "gap", lines: same.length - head - tail });
      rows.push(...same.slice(same.length - tail).map((text) => ({ kind: "same" as const, text })));
    } else rows.push(...same.map((text) => ({ kind: "same" as const, text })));
    same = [];
  };
  for (let i = 0; i < lines.length; ) {
    if (lines[i].kind === "same") {
      same.push(lines[i++].item);
      continue;
    }
    flush(false);
    const old: string[] = [];
    const fresh: string[] = [];
    for (; i < lines.length && lines[i].kind !== "same"; i++) (lines[i].kind === "old" ? old : fresh).push(lines[i].item);
    // A line that was edited stands next to what it became, with only the changed words marked.
    let j = 0;
    for (const line of old) {
      const w = words(line);
      const at = fresh.findIndex((f, k) => k >= j && alike(w, words(f)));
      if (at >= 0) {
        for (; j < at; j++) rows.push(changed("new", fresh[j]));
        const parts = compare(w, words(fresh[j++]));
        rows.push({ kind: "old", words: join(parts, "old") }, { kind: "new", words: join(parts, "new") });
      } else rows.push(changed("old", line));
    }
    for (; j < fresh.length; j++) rows.push(changed("new", fresh[j]));
  }
  flush(true);
  return rows;
}
