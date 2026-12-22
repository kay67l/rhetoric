import { useState } from "react";
import { Copy, Download, FolderOpen, Loader2, Package, Sparkles } from "lucide-react";
import { api, type Entry, type Track } from "../api";
import { today } from "../study";
import { openLink } from "./Skills";

/** Gemini for one Track: its own signed-in Gemini window, a one-file bundle
 *  of the Track's notes to attach, and import of old chats from Google Takeout. */

const GEMINI = "https://gemini.google.com/app";

function mdFiles(es: Entry[], out: string[] = []) {
  for (const e of es) {
    if (e.is_dir) {
      if (!/^(\.|node_modules)/.test(e.name)) mdFiles(e.children ?? [], out);
    } else if (/\.(md|markdown|txt)$/i.test(e.name)) out.push(e.rel);
  }
  return out;
}

const slug = (t: Track) => (t.rel.split("/").pop() || "vault").toLowerCase();

/** Gemini entries from a Takeout "My Activity" file (JSON or HTML). */
export function parseTakeout(text: string): { time: string; prompt: string; reply: string }[] {
  const strip = (h: string) =>
    h
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h\d)>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  const t = text.trim();
  if (t.startsWith("[")) {
    const items = JSON.parse(t) as { header?: string; title?: string; time?: string; safeHtmlItem?: { html?: string }[]; subtitles?: { name?: string }[] }[];
    return items
      .filter((i) => /gemini|bard/i.test(i.header ?? "") && i.title)
      .map((i) => ({
        time: i.time ?? "",
        prompt: (i.title ?? "").replace(/^(Prompted|Asked)\s+/i, ""),
        reply: strip((i.safeHtmlItem ?? []).map((h) => h.html ?? "").join("\n")),
      }));
  }
  // HTML export: each activity is an outer-cell block
  const blocks = t.split(/<div class="outer-cell/).slice(1);
  return blocks
    .map((b) => {
      const body = strip(b.split(/<div class="content-cell[^"]*mdl-typography--caption/)[0] ?? b);
      const lines = body.split("\n").map((l) => l.trim()).filter(Boolean);
      const head = lines.findIndex((l) => /^(Prompted|Asked)\s/i.test(l));
      if (head < 0) return null;
      const prompt = lines[head].replace(/^(Prompted|Asked)\s+/i, "");
      const time = lines[head + 1] ?? "";
      const reply = lines.slice(head + 2).join("\n");
      return { time, prompt, reply };
    })
    .filter(Boolean) as { time: string; prompt: string; reply: string }[];
}

export default function GeminiMenu({ track, onToast, onOpen, onPanel }: { track: Track; onToast: (m: string) => void; onOpen: (rel: string) => void; onPanel: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [bundle, setBundle] = useState<{ rel: string; text: string } | null>(null);
  const [filter, setFilter] = useState(track.name.replace(/^[A-Z]+\s*\d+\s*/, ""));

  const openPanel = () => {
    localStorage.setItem("rhetoric.agentMode", "gemini");
    window.dispatchEvent(new Event("rhetoric-agent-mode"));
    setOpen(false);
    onPanel();
  };
  const openWindow = async () => {
    try {
      await api.openWebWindow(`gemini-${track.id}`, GEMINI, `Gemini · ${track.name}`);
    } catch {
      openLink(GEMINI);
    }
  };

  const makeBundle = async () => {
    setBusy("bundle");
    try {
      const files = mdFiles(await api.listTree(track.rel)).filter((r) => !/\/\.rhetoric\//.test(r));
      const parts: string[] = [`# ${track.name}: notes bundle\n\nMade by Rhetoric on ${today()} from ${files.length} files in ${track.rel || "the vault"}. Each file starts with "## File:".\n`];
      for (const f of files) {
        const text = await api.readText(f).catch(() => "");
        if (text.trim()) parts.push(`\n---\n\n## File: ${f}\n\n${text.trim()}\n`);
      }
      const text = parts.join("");
      const rel = `.rhetoric/export/${slug(track)}-for-gemini.md`;
      await api.writeText(rel, text);
      setBundle({ rel, text });
      onToast(`Bundle made: ${files.length} files, ${Math.round(text.length / 1024)} KB`);
    } catch (e) {
      onToast(String(e));
    } finally {
      setBusy("");
    }
  };

  const importTakeout = async () => {
    try {
      const { open: pick } = await import("@tauri-apps/plugin-dialog");
      const path = await pick({ title: "Choose My Activity.json or My Activity.html from your Gemini Takeout", filters: [{ name: "Takeout", extensions: ["json", "html"] }] });
      if (typeof path !== "string") return;
      setBusy("import");
      const all = parseTakeout(await api.readExternal(path));
      const words = filter
        .toLowerCase()
        .split(/[,\s]+/)
        .filter((w) => w.length > 2);
      const mine = words.length ? all.filter((e) => words.some((w) => `${e.prompt} ${e.reply}`.toLowerCase().includes(w))) : all;
      if (!mine.length) {
        onToast(`Found ${all.length} Gemini chats, none about "${filter}".`);
        return;
      }
      const body = mine
        .sort((a, b) => a.time.localeCompare(b.time))
        .map((e) => `## ${e.prompt.slice(0, 120).replace(/\n/g, " ")}\n\n*${e.time}*\n\n**Me:** ${e.prompt}\n\n**Gemini:**\n\n${e.reply}\n`)
        .join("\n---\n\n");
      const folder = track.rel ? `${track.rel}/queries` : "queries";
      const rel = `${folder}/gemini-chats-${today()}.md`;
      await api.writeText(rel, `---\ntype: imported-chats\nsource: Google Takeout (Gemini Apps)\nimported: ${today()}\n---\n\n# Gemini chats about ${filter || track.name}\n\n${body}`);
      onToast(`Imported ${mine.length} of ${all.length} Gemini chats`);
      setOpen(false);
      onOpen(rel);
    } catch (e) {
      onToast(`Import failed: ${String((e as Error).message ?? e)}`);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="gemini-wrap">
      <button className="btn" onClick={() => setOpen((o) => !o)} title="Gemini for this Track">
        <Sparkles size={15} /> Gemini
      </button>
      {open && (
        <div className="gemini-menu card static">
          <button className="gm-item" onClick={openPanel}>
            <Sparkles size={15} />
            <div>
              <b>Open Gemini beside my notes</b>
              <small>In the side panel where the agent is, signed in with your Google account.</small>
            </div>
          </button>
          <div className="gm-row" style={{ marginTop: -4 }}>
            <button className="linkish" onClick={openWindow}>
              Separate window
            </button>
            ·
            <button className="linkish" onClick={() => openLink(GEMINI)}>
              My browser
            </button>
          </div>
          <button className="gm-item" onClick={makeBundle} disabled={!!busy}>
            {busy === "bundle" ? <Loader2 size={15} className="spin" /> : <Package size={15} />}
            <div>
              <b>Bundle this Track's notes</b>
              <small>All notes, questions and wiki pages in one .md file you can attach in Gemini.</small>
            </div>
          </button>
          {bundle && (
            <div className="gm-row">
              <button className="btn small" onClick={() => void api.openExternal(".rhetoric/export")}>
                <FolderOpen size={13} /> Show file
              </button>
              <button
                className="btn small"
                onClick={() =>
                  navigator.clipboard.writeText(bundle.text).then(
                    () => onToast("Copied. Paste it into Gemini."),
                    () => onToast("Couldn't copy; attach the file instead."),
                  )
                }
              >
                <Copy size={13} /> Copy text
              </button>
            </div>
          )}
          <div className="gm-row">
            <button className="btn small" onClick={() => void api.openExternal(track.sources ?? track.rel)}>
              <FolderOpen size={13} /> Open sources folder (to attach PDFs)
            </button>
          </div>
          <div className="gm-item static">
            <Download size={15} />
            <div>
              <b>Import old Gemini chats</b>
              <small>
                Get them from{" "}
                <button className="linkish" onClick={() => openLink("https://takeout.google.com/")}>
                  Google Takeout
                </button>{" "}
                (choose "My Activity", then "Gemini Apps"). Chats mentioning these words are saved to this Track's queries folder:
              </small>
              <div className="gm-row">
                <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="words, e.g. matrix, algebra (empty = all)" />
                <button className="btn small primary" disabled={!!busy} onClick={importTakeout}>
                  {busy === "import" ? <Loader2 size={13} className="spin" /> : null} Choose file
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
