import { useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import { Bot, Check, Download, ExternalLink, FilePlus2, GraduationCap, FileText, FolderOpen, GitBranch, Loader2, PenLine, Search, Trash2, Upload } from "lucide-react";
import { api, type Skill, type Track } from "../api";
import { BLANK_SKILL, BLANK_TEACHING, FEATURED_REPOS, SKILL_TEMPLATES, skillFile, type SkillTemplate } from "../skillTemplates";
import { downloadSkill, ensureFrontmatter, fetchText, findSkills, frontmatter, parseGithub, safeName, searchRepos, type RemoteSkill, type RepoHit } from "../github";
import { WRITE_TEACHING, chooseStyle, editable, type Style } from "../teaching";
import Md from "./Md";
import { useTeaching } from "./TeachingStyle";

export const openLink = (url: string) => {
  if ("__TAURI_INTERNALS__" in window) void import("@tauri-apps/plugin-opener").then((o) => o.openUrl(url));
  else window.open(url, "_blank");
};

/** Agent skills: SKILL.md files that tell the agent how to work with you.
 *  They live where Claude Code looks for them: `<vault>/.claude/skills/` for
 *  every Track, and `<track>/.claude/skills/` for one Track. */

interface Props {
  track?: Track; // inside a Track, or the whole vault when missing
  tracks: Track[];
  refreshKey: number;
  onOpen: (rel: string) => void;
  onAsk: (prompt: string, track?: Track) => void;
}

type Tab = "library" | "discover" | "add";
type Scope = "vault" | "track";

const skillsBase = (scope: Scope, track?: Track) => (scope === "track" && track?.rel ? `${track.rel}/.claude/skills` : ".claude/skills");

export async function installFiles(base: string, folder: string, files: Record<string, string>) {
  const name = safeName(folder);
  for (const [path, text] of Object.entries(files)) {
    const body = /(^|\/)SKILL\.md$/i.test(path) ? ensureFrontmatter(text, name) : text;
    await api.writeText(`${base}/${name}/${path}`, body);
  }
  return `${base}/${name}/SKILL.md`;
}

function ScopePick({ scope, setScope, track }: { scope: Scope; setScope: (s: Scope) => void; track?: Track }) {
  if (!track?.rel) return null;
  return (
    <div className="segmented" title="Where the skill is saved">
      <button className={scope === "track" ? "on" : ""} onClick={() => setScope("track")}>
        Only {track.name}
      </button>
      <button className={scope === "vault" ? "on" : ""} onClick={() => setScope("vault")}>
        All Tracks
      </button>
    </div>
  );
}

/* ---------- Library ---------- */

function Library({ skills, styles, chosen, track, onOpen, onAsk, onDelete, onDiscover, onAdd }: { skills: Skill[]; styles: Style[]; chosen: string; onAdd: () => void; track?: Track; onOpen: (rel: string) => void; onAsk: (p: string) => void; onDelete: (s: Skill) => void; onDiscover: () => void }) {
  const [sure, setSure] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const builtIn = styles.filter((s) => !s.own);
  const list = skills.filter((s) => !builtIn.some((b) => b.id === s.folder) && (!q || `${s.name} ${s.description}`.toLowerCase().includes(q.toLowerCase())));
  const teach = (id: string) =>
    chosen === id ? (
      <span className="teach-on">
        <Check size={13} /> Teaches your tutorials
      </span>
    ) : (
      <button className="btn small" title="Your next tutorials on the Path are taught this way" onClick={() => void chooseStyle(id)}>
        <GraduationCap size={13} /> Use in tutorials
      </button>
    );
  const teaching = (
    <>
      <div className="row-between">
        <div className="section-title" style={{ margin: 0 }}>
          How your tutorials teach you
        </div>
        <button className="btn small ghost" onClick={onAdd}>
          <PenLine size={13} /> Add a teaching style of your own
        </button>
      </div>
      <div className="skill-grid">
        {builtIn.map((s) => (
          <div key={s.id} className={`card static skill-card ${chosen === s.id ? "on" : ""}`}>
            <div className="skill-head">
              <GraduationCap size={16} color="var(--track, var(--accent))" />
              <b>{s.name}</b>
              <span className="badge">Teaching style</span>
            </div>
            <p>{s.about}</p>
            <div className="skill-actions">
              {teach(s.id)}
              <button className="btn small ghost" onClick={() => void editable(s).then(onOpen)}>
                <PenLine size={13} /> Read or change it
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
  if (!list.length && !q)
    return (
      <>
      {teaching}
      <div className="center-col" style={{ padding: "36px 0" }}>
        <h3 style={{ margin: 0 }}>No other skills yet</h3>
        <p className="saved" style={{ maxWidth: 480, textAlign: "center", lineHeight: 1.6 }}>
          A skill is a short Markdown file that tells the agent how to work with you, like "give me hints, never answers" or "quiz me from my question banks". Claude Code reads them automatically.
        </p>
        <button className="btn primary" onClick={onDiscover}>
          <Download size={15} /> Get the learning skills
        </button>
      </div>
      </>
    );
  return (
    <>
      {teaching}
      <div className="section-title">Your skills</div>
      <div className="search-line">
        <Search size={15} />
        <input placeholder="Filter your skills" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="skill-grid">
        {list.map((s) => (
          <div key={s.rel} className="card static skill-card">
            <div className="skill-head">
              <FileText size={15} color="var(--track, var(--accent))" />
              <b>{s.name}</b>
              <span className="badge">{s.scope === "vault" ? "All Tracks" : track?.name ?? s.rel.split("/.claude")[0]}</span>
            </div>
            <p>{s.description || <i>No description. Add one so the agent knows when to use it.</i>}</p>
            <div className="skill-actions">
              <button className="btn small" onClick={() => onOpen(s.rel)}>
                <PenLine size={13} /> Open / edit
              </button>
              <button className="btn small" onClick={() => onAsk(`Use your "${s.name}" skill now. Start by asking me what I want to work on.`)}>
                <Bot size={13} /> Use now
              </button>
              {teach(s.folder)}
              <div className="spacer" />
              {sure === s.rel ? (
                <button className="btn small danger" onClick={() => onDelete(s)}>
                  Delete?
                </button>
              ) : (
                <button className="icon-btn" title="Delete this skill" onClick={() => setSure(s.rel)}>
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------- Discover ---------- */

function RemoteList({ items, installed, onInstall }: { items: RemoteSkill[]; installed: Set<string>; onInstall: (s: RemoteSkill) => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ key: string; text: string } | null>(null);
  const key = (s: RemoteSkill) => `${s.owner}/${s.repo}/${s.dir}`;
  return (
    <div className="list">
      {items.map((s) => {
        const k = key(s);
        const have = installed.has(s.folder);
        return (
          <div key={k} className="remote-skill">
            <div className="list-row static">
              <GitBranch size={14} color="var(--muted)" />
              <span>
                <b>{s.folder}</b> <small className="meta">{s.dir || "(repo root)"}</small>
              </span>
              <div className="spacer" />
              <button
                className="btn ghost small"
                onClick={async () => {
                  if (preview?.key === k) return setPreview(null);
                  const text = await fetchText(`https://raw.githubusercontent.com/${s.owner}/${s.repo}/${s.branch}/${s.dir ? `${s.dir}/` : ""}SKILL.md`).catch((e) => String(e));
                  setPreview({ key: k, text });
                }}
              >
                {preview?.key === k ? "Hide" : "Preview"}
              </button>
              <button
                className={`btn small ${have ? "" : "primary"}`}
                disabled={have || busy === k}
                onClick={async () => {
                  setBusy(k);
                  await onInstall(s);
                  setBusy(null);
                }}
              >
                {busy === k ? <Loader2 size={13} className="spin" /> : have ? <Check size={13} /> : <Download size={13} />} {have ? "Added" : "Add"}
              </button>
            </div>
            {preview?.key === k && (
              <div className="skill-preview">
                <Md text={frontmatter(preview.text).body} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Discover({ installed, onTemplate, onRemote, scopeUi }: { installed: Set<string>; onTemplate: (t: SkillTemplate) => Promise<void>; onRemote: (s: RemoteSkill) => Promise<void>; scopeUi: React.ReactNode }) {
  const [repo, setRepo] = useState<string | null>(null);
  const [items, setItems] = useState<RemoteSkill[] | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<RepoHit[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const browse = async (full: string) => {
    setRepo(full);
    setItems(null);
    setErr("");
    setLoading(true);
    try {
      const ref = parseGithub(full);
      if (!ref) throw new Error("Not a GitHub repo");
      const found = await findSkills(ref);
      setItems(found);
      if (!found.length) setErr("No SKILL.md files in this repo. It may be a list of links: open it on GitHub and paste a skill's link in Add.");
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    } finally {
      setLoading(false);
    }
  };

  const search = async () => {
    setErr("");
    setHits(null);
    setLoading(true);
    try {
      setHits(await searchRepos(`${q} skills SKILL.md in:readme,description`.trim()));
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div className="row-between">
        <div className="section-title" style={{ margin: 0 }}>
          Learning skills made for your vault
        </div>
        {scopeUi}
      </div>
      <div className="skill-grid">
        {SKILL_TEMPLATES.map((t) => {
          const have = installed.has(t.folder);
          return (
            <div key={t.folder} className="card static skill-card">
              <div className="skill-head">
                <FileText size={15} color="var(--accent)" />
                <b>{t.name}</b>
              </div>
              <p>{t.description}</p>
              <div className="skill-actions">
                <button
                  className={`btn small ${have ? "" : "primary"}`}
                  disabled={have || busy === t.folder}
                  onClick={async () => {
                    setBusy(t.folder);
                    await onTemplate(t);
                    setBusy(null);
                  }}
                >
                  {have ? <Check size={13} /> : <Download size={13} />} {have ? "Added" : "Add"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="section-title">From GitHub</div>
      <div className="list">
        {FEATURED_REPOS.map((r) => (
          <button key={r.repo} className={`list-row ${repo === r.repo ? "on" : ""}`} onClick={() => browse(r.repo)}>
            <GitBranch size={15} />
            <span>
              <b>{r.repo}</b> <small className="meta">{r.note}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="search-line" style={{ marginTop: 10 }}>
        <Search size={15} />
        <input placeholder="Search GitHub for skills, e.g. study, maths, writing" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} />
        <button className="btn small" onClick={search}>
          Search
        </button>
      </div>
      {loading && (
        <div className="saved">
          <Loader2 size={14} className="spin" /> Asking GitHub…
        </div>
      )}
      {err && <div className="error">{err}</div>}
      {hits && !repo && (
        <div className="list">
          {hits.length === 0 && <div className="empty">Nothing found.</div>}
          {hits.map((h) => (
            <button key={h.full_name} className="list-row" onClick={() => browse(h.full_name)}>
              <GitBranch size={15} />
              <span>
                <b>{h.full_name}</b> <small className="meta">{h.description}</small>
              </span>
              <span className="meta">★ {h.stargazers_count}</span>
            </button>
          ))}
        </div>
      )}
      {repo && (
        <>
          <div className="row-between" style={{ marginTop: 12 }}>
            <b>{repo}</b>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="btn ghost small" onClick={() => openLink(`https://github.com/${repo}`)}>
                <ExternalLink size={13} /> GitHub
              </button>
              <button className="btn ghost small" onClick={() => setRepo(null)}>
                Back
              </button>
            </div>
          </div>
          {items && <RemoteList items={items} installed={installed} onInstall={onRemote} />}
        </>
      )}
    </>
  );
}

/* ---------- Add your own ---------- */

export function AddOwn({ save, onAsk, scopeUi, teaching }: { /** For a style that tutorials are taught in. */ teaching?: boolean; save: (folder: string, files: Record<string, string>) => Promise<string>; onAsk: (p: string) => void; scopeUi: React.ReactNode }) {
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<RemoteSkill[] | null>(null);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const blank = teaching ? BLANK_TEACHING : BLANK_SKILL;
  const [body, setBody] = useState(blank);
  const fileIn = useRef<HTMLInputElement>(null);

  const run = async (f: () => Promise<void>) => {
    setErr("");
    setMsg("");
    setBusy(true);
    try {
      await f();
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const fromLink = () =>
    run(async () => {
      setFound(null);
      const ref = parseGithub(url);
      if (ref) {
        if (ref.file && ref.path && !/SKILL\.md$/i.test(ref.path)) {
          // a single Markdown file that isn't called SKILL.md
          const text = await fetchText(`https://raw.githubusercontent.com/${ref.owner}/${ref.repo}/${ref.branch}/${ref.path}`);
          const n = frontmatter(text).name ?? ref.path.split("/").pop()!;
          await save(n, { "SKILL.md": text });
          setMsg(`Added "${safeName(n)}".`);
          return;
        }
        const list = await findSkills(ref);
        if (!list.length) throw new Error("No SKILL.md found at that link.");
        if (list.length === 1) {
          const { files, skipped } = await downloadSkill(list[0]);
          await save(list[0].folder, files);
          setMsg(`Added "${list[0].folder}" (${Object.keys(files).length} files${skipped ? `, ${skipped} non-text files skipped` : ""}).`);
        } else setFound(list);
        return;
      }
      if (!/^https:\/\//.test(url)) throw new Error("Paste a GitHub link (repo, folder or SKILL.md) or a link to a .md file.");
      const text = await fetchText(url);
      const n = frontmatter(text).name ?? url.split("/").pop()!.replace(/\?.*$/, "");
      await save(n, { "SKILL.md": text });
      setMsg(`Added "${safeName(n)}".`);
    });

  const fromFiles = (files: FileList | null) =>
    run(async () => {
      if (!files?.length) return;
      const added: string[] = [];
      for (const f of Array.from(files)) {
        if (/\.(zip|skill)$/i.test(f.name)) {
          const zip = await JSZip.loadAsync(await f.arrayBuffer());
          const dirs = Object.keys(zip.files)
            .filter((p) => /(^|\/)SKILL\.md$/i.test(p))
            .map((p) => p.replace(/\/?SKILL\.md$/i, ""));
          for (const dir of dirs) {
            const out: Record<string, string> = {};
            for (const [p, entry] of Object.entries(zip.files)) {
              if (entry.dir || (dir && !p.startsWith(`${dir}/`)) || !/\.(md|txt|py|js|ts|sh|json|ya?ml|csv)$/i.test(p)) continue;
              out[dir ? p.slice(dir.length + 1) : p] = await entry.async("string");
            }
            const folder = dir.split("/").pop() || f.name.replace(/\.(zip|skill)$/i, "");
            await save(folder, out);
            added.push(safeName(folder));
          }
        } else {
          const text = await f.text();
          const n = frontmatter(text).name ?? (/^skill\.md$/i.test(f.name) ? "my-skill" : f.name);
          await save(n, { "SKILL.md": text });
          added.push(safeName(n));
        }
      }
      setMsg(added.length ? `Added ${added.join(", ")}.` : "No skills found in those files.");
    });

  return (
    <>
      {scopeUi && (
        <div className="row-between">
          <span className="saved">New skills are saved to:</span>
          {scopeUi}
        </div>
      )}

      <div className="card static add-box">
        <h3>
          <GitBranch size={16} /> From GitHub or a link
        </h3>
        <p>Paste a repo, a skill folder, or a SKILL.md / .md file link.</p>
        <div className="search-line">
          <input placeholder="https://github.com/owner/repo/tree/main/skills/my-skill" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && fromLink()} />
          <button className="btn small primary" disabled={!url.trim() || busy} onClick={fromLink}>
            {busy ? <Loader2 size={13} className="spin" /> : <Download size={13} />} Import
          </button>
        </div>
        {found && (
          <RemoteList
            items={found}
            installed={new Set()}
            onInstall={async (s) => {
              const { files } = await downloadSkill(s);
              await save(s.folder, files);
              setMsg(`Added "${s.folder}".`);
            }}
          />
        )}
      </div>

      <div className="card static add-box">
        <h3>
          <Upload size={16} /> From my computer
        </h3>
        <p>Choose .md files, or a .zip / .skill package with SKILL.md folders inside.</p>
        <input ref={fileIn} type="file" multiple accept=".md,.markdown,.zip,.skill" style={{ display: "none" }} onChange={(e) => fromFiles(e.target.files)} />
        <button className="btn small" onClick={() => fileIn.current?.click()}>
          <FolderOpen size={13} /> Choose files
        </button>
      </div>

      {msg && <div className="ok-line">{msg}</div>}
      {err && <div className="error">{err}</div>}

      <div className="card static add-box">
        <h3>
          <PenLine size={16} /> {teaching ? "In my own words" : "Write my own"}
        </h3>
        <div className="form-grid">
          <label>Name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={teaching ? "e.g. problems-first" : "e.g. circuit-tutor"} />
          <label>{teaching ? "What is it like?" : "When should the agent use it?"}</label>
          <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={teaching ? "e.g. One worked problem after another, each a little harder" : "e.g. Use when I ask about circuits in ELEC 130"} />
        </div>
        <textarea className="skill-body" rows={12} value={body} onChange={(e) => setBody(e.target.value)} spellCheck={false} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            className="btn primary small"
            disabled={!name.trim() || !desc.trim() || busy}
            onClick={() =>
              run(async () => {
                await save(name, { "SKILL.md": skillFile({ name: safeName(name), description: desc, body }) });
                setMsg(`Saved "${safeName(name)}". Find it in Library.`);
                setName("");
                setDesc("");
                setBody(blank);
              })
            }
          >
            <FilePlus2 size={13} /> Save skill
          </button>
          <button
            className="btn small"
            onClick={() =>
              onAsk(
                teaching ? WRITE_TEACHING : `Help me write a new agent skill${name ? ` called "${safeName(name)}"` : ""}${desc ? ` (${desc})` : ""}. Interview me with a few short questions about how I want you to work with me, then write it as .claude/skills/<name>/SKILL.md with name and description frontmatter. Follow SCHEMA.md. Show me the file before saving.`,
              )
            }
          >
            <Bot size={13} /> Write it with the agent
          </button>
        </div>
      </div>
    </>
  );
}

/* ---------- the Skills section ---------- */

export default function Skills({ track, tracks, refreshKey, onOpen, onAsk }: Props) {
  const [tab, setTab] = useState<Tab>("library");
  const [skills, setSkills] = useState<Skill[]>([]);
  const [scope, setScope] = useState<Scope>("vault");
  const [n, setN] = useState(0);
  const ask = (p: string) => onAsk(p, track);
  const { styles, chosen } = useTeaching(track, refreshKey + n);
  const [teaching, setTeaching] = useState(false);

  useEffect(() => {
    const lists = track ? [track.rel] : ["", ...tracks.map((t) => t.rel).filter(Boolean)];
    Promise.all(lists.map((r) => api.listSkills(r).catch(() => [] as Skill[]))).then((all) => {
      const seen = new Map<string, Skill>();
      all.flat().forEach((s) => seen.set(s.rel, s));
      setSkills([...seen.values()].sort((a, b) => a.name.localeCompare(b.name)));
    });
  }, [track, tracks, refreshKey, n]);

  const installed = useMemo(() => new Set(skills.map((s) => s.folder)), [skills]);
  const base = skillsBase(scope, track);
  const save = async (folder: string, files: Record<string, string>) => {
    const rel = await installFiles(base, folder, files);
    setN((x) => x + 1);
    return rel;
  };
  const scopeUi = <ScopePick scope={scope} setScope={setScope} track={track} />;

  return (
    <div className="skills-section">
      {!track && (
        <div className="hero">
          <div>
            <h1>Skills</h1>
            <p>How your agent works with you. Skills apply to every Track unless saved inside one.</p>
          </div>
        </div>
      )}
      <div className="tabs sub">
        <button className={tab === "library" ? "on" : ""} onClick={() => setTab("library")}>
          My library <span className="count">{skills.length}</span>
        </button>
        <button className={tab === "discover" ? "on" : ""} onClick={() => setTab("discover")}>
          Discover
        </button>
        <button className={tab === "add" ? "on" : ""} onClick={() => (setTeaching(false), setTab("add"))}>
          Add my own
        </button>
      </div>
      {tab === "library" && (
        <Library
          skills={skills}
          styles={styles}
          chosen={chosen}
          onAdd={() => (setTeaching(true), setTab("add"))}
          track={track}
          onOpen={onOpen}
          onAsk={ask}
          onDiscover={() => setTab("discover")}
          onDelete={async (s) => {
            await api.deleteSkill(s.rel);
            setN((x) => x + 1);
          }}
        />
      )}
      {tab === "discover" && (
        <Discover
          installed={installed}
          scopeUi={scopeUi}
          onTemplate={async (t) => {
            await save(t.folder, { "SKILL.md": skillFile(t) });
          }}
          onRemote={async (s) => {
            const { files } = await downloadSkill(s);
            await save(s.folder, files);
          }}
        />
      )}
      {tab === "add" && (
        <AddOwn
          key={String(teaching)}
          teaching={teaching}
          onAsk={ask}
          scopeUi={scopeUi}
          save={async (folder, files) => {
            const rel = await save(folder, files);
            if (teaching) await chooseStyle(safeName(folder));
            return rel;
          }}
        />
      )}
    </div>
  );
}
