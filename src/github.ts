/** Small GitHub helpers for importing skills (and finding Labs tools).
 *  Uses the public API without a key: 60 requests an hour, so results are cached. */

export interface RepoRef {
  owner: string;
  repo: string;
  branch?: string;
  path?: string; // folder or file inside the repo
  file?: boolean;
}

export interface TreeItem {
  path: string;
  type: "blob" | "tree";
  size?: number;
}

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";
const TEXT_EXT = /\.(md|markdown|txt|py|js|ts|mjs|sh|json|ya?ml|toml|csv|html|css|tex|xml)$/i;

async function getJson<T>(url: string): Promise<T> {
  const key = `rhetoric.gh:${url}`;
  const hit = sessionStorage.getItem(key);
  if (hit) return JSON.parse(hit) as T;
  const r = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
  if (r.status === 403 || r.status === 429) throw new Error("GitHub's hourly limit for apps without a login was reached. Try again in a while.");
  if (!r.ok) throw new Error(`GitHub answered ${r.status} for ${url.replace(API, "")}`);
  const j = (await r.json()) as T;
  try {
    sessionStorage.setItem(key, JSON.stringify(j));
  } catch {
    /* storage full */
  }
  return j;
}

export async function fetchText(url: string): Promise<string> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not download ${url} (${r.status})`);
  return r.text();
}

/** Understand github.com, raw.githubusercontent.com and "owner/repo" forms. */
export function parseGithub(input: string): RepoRef | null {
  const s = input.trim().replace(/\.git$/, "").replace(/\/$/, "");
  let m = /^([\w.-]+)\/([\w.-]+)$/.exec(s);
  if (m) return { owner: m[1], repo: m[2] };
  m = /^https?:\/\/raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+)\/([^/]+)\/(.+)$/.exec(s);
  if (m) return { owner: m[1], repo: m[2], branch: m[3], path: m[4], file: true };
  m = /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(tree|blob)\/([^/]+)(?:\/(.+))?)?$/.exec(s);
  if (m) return { owner: m[1], repo: m[2], branch: m[4], path: m[5], file: m[3] === "blob" };
  return null;
}

export async function defaultBranch(owner: string, repo: string) {
  const j = await getJson<{ default_branch: string }>(`${API}/repos/${owner}/${repo}`);
  return j.default_branch;
}

export async function repoTree(owner: string, repo: string, branch: string): Promise<TreeItem[]> {
  const j = await getJson<{ tree: TreeItem[] }>(`${API}/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  return j.tree;
}

export const rawUrl = (owner: string, repo: string, branch: string, path: string) =>
  `${RAW}/${owner}/${repo}/${encodeURIComponent(branch)}/${path.split("/").map(encodeURIComponent).join("/")}`;

export interface RemoteSkill {
  owner: string;
  repo: string;
  branch: string;
  dir: string; // folder holding SKILL.md ("" for repo root)
  folder: string; // name to install as
}

/** Every SKILL.md folder in a repo (optionally under a path). */
export async function findSkills(ref: RepoRef): Promise<RemoteSkill[]> {
  const branch = ref.branch ?? (await defaultBranch(ref.owner, ref.repo));
  const tree = await repoTree(ref.owner, ref.repo, branch);
  const under = ref.path ? ref.path.replace(/\/?SKILL\.md$/i, "") : "";
  return tree
    .filter((t) => t.type === "blob" && /(^|\/)SKILL\.md$/i.test(t.path))
    .map((t) => t.path.replace(/\/?SKILL\.md$/i, ""))
    .filter((dir) => !under || dir === under || dir.startsWith(`${under}/`))
    .map((dir) => ({ owner: ref.owner, repo: ref.repo, branch, dir, folder: safeName(dir.split("/").pop() || ref.repo) }));
}

/** Download the text files of one remote skill folder. */
export async function downloadSkill(s: RemoteSkill): Promise<{ files: Record<string, string>; skipped: number }> {
  const files: Record<string, string> = {};
  let skipped = 0;
  let tree: TreeItem[] = [];
  try {
    tree = await repoTree(s.owner, s.repo, s.branch);
  } catch {
    /* fall back to SKILL.md only */
  }
  const prefix = s.dir ? `${s.dir}/` : "";
  const inside = tree.filter((t) => t.type === "blob" && t.path.startsWith(prefix) && (s.dir || !t.path.includes("/") || /SKILL\.md$/i.test(t.path)));
  const list = inside.length ? inside : [{ path: `${prefix}SKILL.md`, type: "blob" as const, size: 0 }];
  for (const f of list.slice(0, 60)) {
    if (!TEXT_EXT.test(f.path) || (f.size ?? 0) > 1_000_000) {
      skipped++;
      continue;
    }
    files[f.path.slice(prefix.length)] = await fetchText(rawUrl(s.owner, s.repo, s.branch, f.path));
  }
  return { files, skipped };
}

export const safeName = (s: string) =>
  s
    .toLowerCase()
    .replace(/\.md$/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "skill";

/** name / description from SKILL.md frontmatter. */
export function frontmatter(text: string): { name?: string; description?: string; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { body: text };
  const get = (k: string) => new RegExp(`^${k}:\\s*(.*)$`, "m").exec(m[1])?.[1].trim().replace(/^["']|["']$/g, "");
  return { name: get("name"), description: get("description"), body: text.slice(m[0].length) };
}

/** Make sure a SKILL.md has the frontmatter Claude Code needs. */
export function ensureFrontmatter(text: string, fallbackName: string) {
  const fm = frontmatter(text);
  if (fm.name && fm.description) return text;
  const name = fm.name ?? fallbackName;
  const firstLine = fm.body.split("\n").find((l) => l.trim() && !l.startsWith("#"))?.trim() ?? `Guidance for ${name}`;
  return `---\nname: ${name}\ndescription: ${fm.description ?? firstLine.slice(0, 200)}\n---\n\n${fm.body.trimStart()}`;
}

export interface RepoHit {
  full_name: string;
  description: string | null;
  stargazers_count: number;
  html_url: string;
  pushed_at: string;
  topics?: string[];
}

export async function searchRepos(q: string, sort: "stars" | "updated" = "stars"): Promise<RepoHit[]> {
  const j = await getJson<{ items: RepoHit[] }>(`${API}/search/repositories?q=${encodeURIComponent(q)}&sort=${sort}&order=desc&per_page=30`);
  return j.items;
}
