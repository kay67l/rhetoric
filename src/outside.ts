import { api, readJson, type Track } from "./api";
import { slug } from "./practiceFiles";
import { subjectOf } from "./sims";

/** What a tutorial may use besides the course: the reader's other Tracks, and the internet.
 *  The course always comes first; the rest fills in what it leaves out. */

/** The sites the agent is sent to: free, written by teachers, and readable without signing in. */
const SITES: Record<string, { url: string; what: string }[]> = {
  Electricity: [
    { url: "allaboutcircuits.com", what: "All About Circuits, a free textbook with worked circuits" },
    { url: "eng.libretexts.org", what: "LibreTexts Engineering, free university textbooks" },
  ],
  Mechanics: [
    { url: "engineeringstatics.org", what: "Engineering Statics, a free textbook" },
    { url: "eng.libretexts.org", what: "LibreTexts Engineering" },
    { url: "phys.libretexts.org", what: "LibreTexts Physics" },
  ],
  Maths: [
    { url: "tutorial.math.lamar.edu", what: "Paul's Online Math Notes, with many worked examples" },
    { url: "math.libretexts.org", what: "LibreTexts Mathematics" },
  ],
  Drawing: [{ url: "eng.libretexts.org", what: "LibreTexts Engineering" }],
};
const ALWAYS = [
  { url: "openstax.org", what: "OpenStax, free university textbooks" },
  { url: "ocw.mit.edu", what: "MIT OpenCourseWare, lecture notes" },
  { url: "en.wikipedia.org", what: "Wikipedia" },
];
export const sitesFor = (t: Track, topic: string) => [...(SITES[subjectOf(t, topic)] ?? []), ...ALWAYS];
export const ALL_SITES = [...new Set([...Object.values(SITES).flat(), ...ALWAYS].map((s) => s.url))];

const FILE = ".rhetoric/teaching.json";
/** May tutorials go beyond the course? Yes, unless the reader has said no. */
export const goesOutside = async () => (await readJson<{ outside?: boolean }>(FILE, {})).outside !== false;

const MORE: Record<string, string> = { Electricity: "electric circuit", Mechanics: "engineering mechanics", Maths: "mathematics", Drawing: "technical drawing" };
interface Page {
  title: string;
  extract?: string;
  fullurl?: string;
}
async function wiki(params: Record<string, string>): Promise<{ query?: { search?: { title: string }[]; pages?: Page[] } }> {
  const stop = new AbortController();
  const id = setTimeout(() => stop.abort(), 9000);
  try {
    const r = await fetch(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", ...params })}`, { signal: stop.signal });
    return r.ok ? await r.json() : {};
  } finally {
    clearTimeout(id);
  }
}
/** Formulas come out as "{\displaystyle x}" with a copy in loose letters above it. */
const tidy = (s: string) =>
  s
    .replace(/^[ \t]*\S{0,3}[ \t]*$\n?/gm, "")
    .replace(/\{\\displaystyle ([^\n]*)\}/g, "$$$1$$")
    .replace(/\n==+ (See also|References|Notes|External links|Further reading|Bibliography) ==+[\s\S]*$/, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export interface Outside {
  /** Where the text is, for the agent. */
  file: string;
  titles: string[];
}
/** Two pages about the topic, saved as text: an agent that can't open web pages has something from outside too. */
export async function readOnline(t: Track, topic: string, fits: (heading: string, topic: string) => number): Promise<Outside | null> {
  const look = async (q: string) => (await wiki({ list: "search", srsearch: q, srlimit: "8" })).query?.search?.map((s) => s.title) ?? [];
  const more = MORE[subjectOf(t, topic)] ?? "";
  const found = [...new Set([...(await look(topic)), ...(more ? await look(`${topic} ${more}`) : [])])];
  const best = found
    .map((title, i) => ({ title, score: fits(title, topic) - i * 0.01 }))
    .filter((x) => x.score > 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((x) => x.title);
  const pages: string[] = [];
  const titles: string[] = [];
  for (const title of best) {
    const p = (await wiki({ prop: "extracts|info", explaintext: "1", inprop: "url", redirects: "1", titles: title })).query?.pages?.[0];
    if (!p?.extract || p.extract.length < 400) continue;
    pages.push(`# ${p.title}\n\nFrom ${p.fullurl ?? "Wikipedia"} (CC BY-SA). Read on ${new Date().toISOString().slice(0, 10)}.\n\n${tidy(p.extract).slice(0, 14_000)}`);
    titles.push(p.title);
  }
  if (!pages.length) return null;
  const rel = `.rhetoric/reading/online-${slug(topic)}.md`;
  await api.writeText(rel, `${pages.join("\n\n---\n\n")}\n`);
  return { file: await api.absPath(rel), titles };
}
