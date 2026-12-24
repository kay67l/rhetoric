//! Search and link index kept in `.rhetoric/index.db`. It is only a fast copy of
//! what is in the files and can be deleted at any time; it is rebuilt on open.

use crate::history::{By, History};
use crate::vault::{is_hidden, rel_of, APP_DIR};
use anyhow::Result;
use once_cell::sync::Lazy;
use regex::Regex;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use walkdir::WalkDir;

static WIKILINK: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"!?\[\[([^\]\|#\^]+)(?:[#\^][^\]\|]*)?(?:\|[^\]]*)?\]\]").unwrap());
static MDLINK: Lazy<Regex> = Lazy::new(|| Regex::new(r"\]\(([^)\s]+\.md)(?:#[^)]*)?\)").unwrap());
static HEADING: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?m)^#\s+(.+)$").unwrap());

#[derive(Serialize, Clone, Debug)]
pub struct Hit {
    pub rel: String,
    pub title: String,
    pub snippet: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct FileRef {
    pub rel: String,
    pub title: String,
    pub mtime: i64,
}

#[derive(Serialize, Clone, Debug)]
pub struct GraphNode {
    pub rel: String,
    pub title: String,
    pub mtime: i64,
    /// "note", "attachment" or "unresolved" (a link to a page that doesn't exist).
    pub kind: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct Graph {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<(String, String)>,
}

pub struct Index {
    conn: Connection,
    vault: PathBuf,
    pub history: History,
}

/// The name a [[link]] uses for a file: the stem for Markdown, the full file
/// name otherwise (Obsidian's rule), lower-cased.
pub fn link_name(rel: &str) -> String {
    let file = rel.rsplit('/').next().unwrap_or(rel);
    let lower = file.to_lowercase();
    lower.strip_suffix(".md").map(str::to_string).unwrap_or(lower)
}

pub fn extract_links(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for c in WIKILINK.captures_iter(text) {
        out.push(c[1].trim().to_lowercase());
    }
    for c in MDLINK.captures_iter(text) {
        let t = c[1].replace("%20", " ").to_lowercase();
        out.push(t.trim_end_matches(".md").trim_start_matches("./").to_string());
    }
    out
}

pub fn title_of(rel: &str, text: &str) -> String {
    if let Some(rest) = text.strip_prefix("---") {
        if let Some(end) = rest.find("\n---") {
            for line in rest[..end].lines() {
                if let Some(t) = line.strip_prefix("title:") {
                    let t = t.trim().trim_matches('"').trim_matches('\'');
                    if !t.is_empty() {
                        return t.to_string();
                    }
                }
            }
        }
    }
    if let Some(c) = HEADING.captures(text) {
        return c[1].trim().to_string();
    }
    let file = rel.rsplit('/').next().unwrap_or(rel);
    file.strip_suffix(".md").unwrap_or(file).to_string()
}

fn mtime(p: &Path) -> i64 {
    fs::metadata(p)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Build an FTS5 query from free text: every word must appear, as a prefix.
fn fts_query(q: &str) -> String {
    q.split_whitespace()
        .map(|w| w.chars().filter(|c| c.is_alphanumeric()).collect::<String>())
        .filter(|w| !w.is_empty())
        .map(|w| format!("\"{w}\"*"))
        .collect::<Vec<_>>()
        .join(" ")
}

impl Index {
    pub fn open(vault: &Path) -> Result<Self> {
        let dir = vault.join(APP_DIR);
        fs::create_dir_all(&dir)?;
        let conn = Connection::open(dir.join("index.db"))?;
        Self::init(conn, vault, History::open(&dir.join("history.db"))?)
    }

    #[cfg(test)]
    pub fn in_memory(vault: &Path) -> Result<Self> {
        Self::init(Connection::open_in_memory()?, vault, History::in_memory()?)
    }

    fn init(conn: Connection, vault: &Path, history: History) -> Result<Self> {
        conn.execute_batch(
            "PRAGMA journal_mode=WAL;
             CREATE TABLE IF NOT EXISTS files(rel TEXT PRIMARY KEY, name TEXT, title TEXT, mtime INTEGER, is_md INTEGER);
             CREATE INDEX IF NOT EXISTS files_name ON files(name);
             CREATE TABLE IF NOT EXISTS links(src TEXT, target TEXT);
             CREATE INDEX IF NOT EXISTS links_target ON links(target);
             CREATE INDEX IF NOT EXISTS links_src ON links(src);
             CREATE VIRTUAL TABLE IF NOT EXISTS fts USING fts5(rel UNINDEXED, title, body);",
        )?;
        Ok(Self { conn, vault: vault.to_path_buf(), history })
    }

    /// Bring the index up to date with the files on disk. Returns files changed.
    pub fn sync_all(&mut self) -> Result<usize> {
        let mut seen = HashSet::new();
        let mut changed = 0;
        let walker = WalkDir::new(&self.vault)
            .into_iter()
            .filter_entry(|e| e.depth() == 0 || !is_hidden(&e.file_name().to_string_lossy()));
        let (tx, history) = (self.conn.transaction()?, &self.history);
        for e in walker.flatten() {
            if !e.file_type().is_file() {
                continue;
            }
            let Some(rel) = rel_of(&self.vault, e.path()) else { continue };
            seen.insert(rel.clone());
            let m = mtime(e.path());
            let old: Option<i64> = tx
                .query_row("SELECT mtime FROM files WHERE rel=?1", [&rel], |r| r.get(0))
                .optional()?;
            if old == Some(m) {
                continue;
            }
            Self::put(&tx, history, &rel, e.path(), m, By::Other)?;
            changed += 1;
        }
        let all: Vec<String> = {
            let mut st = tx.prepare("SELECT rel FROM files")?;
            st.query_map([], |r| r.get(0))?.flatten().collect()
        };
        for rel in all.into_iter().filter(|r| !seen.contains(r)) {
            Self::gone(&tx, history, &rel)?;
            changed += 1;
        }
        tx.commit()?;
        Ok(changed)
    }

    /// Re-index (or forget) one file after a change on disk by another program.
    pub fn sync_path(&mut self, abs: &Path) -> Result<()> {
        self.sync_path_by(abs, By::Other)
    }

    pub fn sync_path_by(&mut self, abs: &Path, by: By) -> Result<()> {
        let Some(rel) = rel_of(&self.vault, abs) else { return Ok(()) };
        if rel.split('/').any(is_hidden) {
            return Ok(());
        }
        let (tx, history) = (self.conn.transaction()?, &self.history);
        if abs.is_file() {
            Self::put(&tx, history, &rel, abs, mtime(abs), by)?;
        } else if !abs.exists() {
            // the file itself, or everything that was in the folder
            let gone: Vec<String> = {
                let mut st = tx.prepare("SELECT rel FROM files WHERE rel=?1 OR substr(rel,1,length(?1)+1)=?1||'/'")?;
                let rows = st.query_map([&rel], |r| r.get(0))?;
                rows.flatten().collect()
            };
            for rel in gone {
                Self::gone(&tx, history, &rel)?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    fn drop_file(tx: &rusqlite::Transaction, rel: &str) -> Result<()> {
        tx.execute("DELETE FROM files WHERE rel=?1", [rel])?;
        tx.execute("DELETE FROM links WHERE src=?1", [rel])?;
        tx.execute("DELETE FROM fts WHERE rel=?1", [rel])?;
        Ok(())
    }

    /// The note as it was when it was last indexed.
    fn known(tx: &rusqlite::Transaction, rel: &str) -> Result<Option<(String, String)>> {
        Ok(tx.query_row("SELECT title,body FROM fts WHERE rel=?1", [rel], |r| Ok((r.get(0)?, r.get(1)?))).optional()?)
    }

    fn gone(tx: &rusqlite::Transaction, history: &History, rel: &str) -> Result<()> {
        let was = Self::known(tx, rel)?;
        Self::drop_file(tx, rel)?;
        if let Some((title, body)) = was {
            // Moved, if the same text is in the vault under another name.
            let there: Option<String> = tx.query_row("SELECT rel FROM fts WHERE body=?1", [&body], |r| r.get(0)).optional()?;
            match there {
                Some(to) if history.of(&to)?.is_empty() => history.moved(rel, &to)?,
                _ => history.keep(rel, &title, &body, By::Deleted)?,
            }
        }
        Ok(())
    }

    fn put(tx: &rusqlite::Transaction, history: &History, rel: &str, abs: &Path, m: i64, by: By) -> Result<()> {
        let is_md = rel.to_lowercase().ends_with(".md");
        let (title, body) = if is_md {
            let text = fs::read_to_string(abs).unwrap_or_default();
            match Self::known(tx, rel)? {
                Some((title, body)) if body != text => history.keep(rel, &title, &body, by)?,
                None if !text.trim().is_empty() => {
                    if let Some(from) = history.deleted_with(&text)? {
                        history.moved(&from, rel)?;
                    }
                }
                _ => {}
            }
            (title_of(rel, &text), text)
        } else {
            (rel.rsplit('/').next().unwrap_or(rel).to_string(), String::new())
        };
        Self::drop_file(tx, rel)?;
        tx.execute(
            "INSERT INTO files(rel,name,title,mtime,is_md) VALUES(?1,?2,?3,?4,?5)",
            params![rel, link_name(rel), title, m, is_md as i64],
        )?;
        if is_md {
            tx.execute("INSERT INTO fts(rel,title,body) VALUES(?1,?2,?3)", params![rel, title, body])?;
            for t in extract_links(&body) {
                tx.execute("INSERT INTO links(src,target) VALUES(?1,?2)", params![rel, t])?;
            }
        }
        Ok(())
    }

    pub fn search(&self, q: &str, prefix: Option<&str>, limit: usize) -> Result<Vec<Hit>> {
        let fq = fts_query(q);
        if fq.is_empty() {
            return Ok(vec![]);
        }
        let like = format!("{}%", prefix.unwrap_or(""));
        let mut out: Vec<Hit> = Vec::new();
        // Title and file-name matches first, then full-text matches. Books,
        // slides and other files are found by their name, in which words are
        // often joined ("Calculus_Made_Easy.pdf").
        let words: Vec<String> = q.to_lowercase().split_whitespace().map(str::to_string).collect();
        let named = |s: &str| {
            let s = s.to_lowercase();
            words.iter().all(|w| s.contains(w.as_str()))
        };
        let mut st = self.conn.prepare("SELECT rel,title,name FROM files WHERE rel LIKE ?1 ORDER BY is_md DESC, length(title)")?;
        for r in st.query_map(params![like], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)))? {
            let (rel, title, name) = r?;
            if named(&title) || named(&name) {
                out.push(Hit { rel, title, snippet: String::new() });
                if out.len() == limit {
                    break;
                }
            }
        }
        let mut st = self.conn.prepare(
            "SELECT rel,title,snippet(fts,2,'<mark>','</mark>','…',14) FROM fts
             WHERE fts MATCH ?1 AND rel LIKE ?2 ORDER BY bm25(fts,0,8,1) LIMIT ?3",
        )?;
        for r in st.query_map(params![fq, like, limit as i64], |r| {
            Ok(Hit { rel: r.get(0)?, title: r.get(1)?, snippet: r.get(2)? })
        })? {
            let h = r?;
            if let Some(existing) = out.iter_mut().find(|x| x.rel == h.rel) {
                existing.snippet = h.snippet;
            } else {
                out.push(h);
            }
        }
        out.truncate(limit);
        Ok(out)
    }

    /// Pages that link to `rel`, by name ([[Page]]) or by path ([[folder/Page]]).
    pub fn backlinks(&self, rel: &str) -> Result<Vec<FileRef>> {
        let name = link_name(rel);
        let path = rel.to_lowercase();
        let path = path.trim_end_matches(".md").to_string();
        let mut st = self.conn.prepare(
            "SELECT DISTINCT f.rel,f.title,f.mtime FROM links l JOIN files f ON f.rel=l.src
             WHERE (l.target=?1 OR l.target=?2 OR ?2 LIKE '%/' || l.target) AND l.src<>?3 ORDER BY f.title",
        )?;
        let rows = st.query_map(params![name, path, rel], |r| {
            Ok(FileRef { rel: r.get(0)?, title: r.get(1)?, mtime: r.get(2)? })
        })?;
        Ok(rows.flatten().collect())
    }

    /// Resolve a [[link]] the way Obsidian does: by path if it has a slash,
    /// otherwise by name, preferring files in the same Track, then shorter paths.
    pub fn resolve(&self, target: &str, from: &str) -> Result<Option<String>> {
        let t = target.trim().to_lowercase();
        let t = t.trim_start_matches("./").to_string();
        let candidates: Vec<String> = if t.contains('/') {
            let stem = t.trim_end_matches(".md").to_string();
            let mut st = self.conn.prepare(
                "SELECT rel FROM files WHERE lower(rel)=?1 OR lower(rel)=?2 OR lower(rel) LIKE ?3 OR lower(rel) LIKE ?4",
            )?;
            st.query_map(
                params![t, format!("{stem}.md"), format!("%/{t}"), format!("%/{stem}.md")],
                |r| r.get(0),
            )?
            .flatten()
            .collect()
        } else {
            let name = t.strip_suffix(".md").unwrap_or(&t).to_string();
            let mut st = self.conn.prepare("SELECT rel FROM files WHERE name=?1")?;
            st.query_map([name], |r| r.get(0))?.flatten().collect()
        };
        let from_top = from.split('/').next().unwrap_or("");
        let best = candidates.into_iter().min_by_key(|c| {
            let same = c.split('/').next().unwrap_or("") == from_top;
            (!same, c.matches('/').count(), c.len())
        });
        Ok(best)
    }

    pub fn recent(&self, prefix: &str, limit: usize) -> Result<Vec<FileRef>> {
        let mut st = self.conn.prepare(
            "SELECT rel,title,mtime FROM files WHERE is_md=1 AND rel LIKE ?1 ORDER BY mtime DESC LIMIT ?2",
        )?;
        let rows = st.query_map(params![format!("{prefix}%"), limit as i64], |r| {
            Ok(FileRef { rel: r.get(0)?, title: r.get(1)?, mtime: r.get(2)? })
        })?;
        Ok(rows.flatten().collect())
    }

    /// Notes under `prefix`, every file they link to (even outside it), and
    /// link targets that don't exist yet (`unresolved`), like Obsidian's graph.
    pub fn graph(&self, prefix: &str) -> Result<Graph> {
        let like = format!("{prefix}%");
        let mut st = self.conn.prepare("SELECT rel,title,mtime,is_md FROM files")?;
        let all: HashMap<String, (String, i64, bool)> = st
            .query_map([], |r| Ok((r.get::<_, String>(0)?, (r.get(1)?, r.get(2)?, r.get::<_, i64>(3)? == 1))))?
            .flatten()
            .collect();
        let mut nodes: Vec<GraphNode> = Vec::new();
        let mut added = HashSet::new();
        let mut add = |rel: &str, nodes: &mut Vec<GraphNode>| {
            if added.insert(rel.to_string()) {
                if let Some((title, mtime, is_md)) = all.get(rel) {
                    nodes.push(GraphNode { rel: rel.to_string(), title: title.clone(), mtime: *mtime, kind: if *is_md { "note" } else { "attachment" }.into() });
                } else {
                    nodes.push(GraphNode { rel: rel.to_string(), title: rel.trim_start_matches("?").to_string(), mtime: 0, kind: "unresolved".into() });
                }
            }
        };
        let mut rels: Vec<&String> = all.keys().filter(|r| r.starts_with(prefix)).collect();
        rels.sort();
        for r in rels {
            add(r, &mut nodes);
        }
        let mut st = self.conn.prepare("SELECT DISTINCT src,target FROM links WHERE src LIKE ?1")?;
        let raw: Vec<(String, String)> = st.query_map([&like], |r| Ok((r.get(0)?, r.get(1)?)))?.flatten().collect();
        let mut edges = Vec::new();
        let mut seen = HashSet::new();
        for (src, target) in raw {
            let dst = match self.resolve(&target, &src)? {
                Some(d) => d,
                None if !target.contains("://") && !target.is_empty() => format!("?{target}"),
                None => continue,
            };
            if dst != src && seen.insert((src.clone(), dst.clone())) {
                add(&dst, &mut nodes);
                edges.push((src, dst));
            }
        }
        Ok(Graph { nodes, edges })
    }

    pub fn count(&self, prefix: &str) -> Result<i64> {
        Ok(self.conn.query_row(
            "SELECT count(*) FROM files WHERE is_md=1 AND rel LIKE ?1",
            [format!("{prefix}%")],
            |r| r.get(0),
        )?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links_and_titles() {
        let l = extract_links("See [[Product rule]] and [[calc/Chain rule#Proof|chain]] and ![[fig.png]] and [x](notes/Limits.md)");
        assert_eq!(l, vec!["product rule", "calc/chain rule", "fig.png", "notes/limits"]);
        assert_eq!(title_of("a/b.md", "---\ntitle: Hello\n---\n# Other"), "Hello");
        assert_eq!(title_of("a/b.md", "text\n# Heading\n"), "Heading");
        assert_eq!(title_of("a/Plain name.md", "no heading"), "Plain name");
    }

    #[test]
    fn index_search_backlinks_resolve() {
        let v = std::env::temp_dir().join(format!("rhetoric-index-{}", std::process::id()));
        let _ = fs::remove_dir_all(&v);
        fs::create_dir_all(v.join("Maths/wiki")).unwrap();
        fs::create_dir_all(v.join("Physics/wiki")).unwrap();
        fs::write(v.join("Maths/wiki/Product rule.md"), "# Product rule\nDifferentiate uv.").unwrap();
        fs::write(v.join("Maths/wiki/Integration by parts.md"), "# Integration by parts\nComes from [[Product rule]].").unwrap();
        fs::write(v.join("Physics/wiki/Product rule.md"), "# Physics product\n").unwrap();
        let mut ix = Index::in_memory(&v).unwrap();
        assert_eq!(ix.sync_all().unwrap(), 3);
        assert_eq!(ix.sync_all().unwrap(), 0);
        let hits = ix.search("differentiate", None, 10).unwrap();
        assert_eq!(hits[0].rel, "Maths/wiki/Product rule.md");
        assert!(hits[0].snippet.contains("<mark>"));
        fs::write(v.join("Maths/Calculus_Made_Easy.pdf"), "%PDF").unwrap();
        ix.sync_path(&v.join("Maths/Calculus_Made_Easy.pdf")).unwrap();
        assert_eq!(ix.search("calculus easy", Some("Maths/"), 10).unwrap()[0].rel, "Maths/Calculus_Made_Easy.pdf");
        assert_eq!(ix.search("product", None, 1).unwrap().len(), 1);
        fs::remove_file(v.join("Maths/Calculus_Made_Easy.pdf")).unwrap();
        ix.sync_path(&v.join("Maths/Calculus_Made_Easy.pdf")).unwrap();
        let bl = ix.backlinks("Maths/wiki/Product rule.md").unwrap();
        assert_eq!(bl.len(), 1);
        assert_eq!(
            ix.resolve("Product rule", "Physics/wiki/x.md").unwrap().as_deref(),
            Some("Physics/wiki/Product rule.md")
        );
        assert_eq!(
            ix.resolve("Product rule", "Maths/wiki/x.md").unwrap().as_deref(),
            Some("Maths/wiki/Product rule.md")
        );
        // Every change keeps what was there before, whoever made it.
        let note = v.join("Maths/wiki/Product rule.md");
        fs::write(&note, "# Product rule\nChanged by an agent.").unwrap();
        ix.sync_path(&note).unwrap();
        ix.sync_path(&note).unwrap(); // seen twice, changed once
        let old = ix.history.of("Maths/wiki/Product rule.md").unwrap();
        assert_eq!(old.len(), 1);
        assert!(ix.history.text(old[0].id).unwrap().1.contains("Differentiate uv."));
        // A renamed note keeps its history, in whichever order the news arrives.
        let to = v.join("Maths/wiki/The product rule.md");
        fs::rename(&note, &to).unwrap();
        ix.sync_path(&note).unwrap();
        ix.sync_path(&to).unwrap();
        assert_eq!(ix.history.of("Maths/wiki/The product rule.md").unwrap().len(), 1);
        fs::rename(&to, &note).unwrap();
        ix.sync_path(&note).unwrap();
        ix.sync_path(&to).unwrap();
        assert_eq!(ix.history.of("Maths/wiki/Product rule.md").unwrap().len(), 1);
        assert!(ix.history.deleted("").unwrap().is_empty());
        fs::remove_file(v.join("Physics/wiki/Product rule.md")).unwrap();
        ix.sync_path(&v.join("Physics/wiki/Product rule.md")).unwrap();
        assert_eq!(ix.count("Physics").unwrap(), 0);
        assert_eq!(ix.history.deleted("Physics/").unwrap()[0].title, "Physics product");
        let g = ix.graph("Maths/").unwrap();
        assert_eq!(g.nodes.len(), 2);
        assert_eq!(g.edges.len(), 1);
    }
}
