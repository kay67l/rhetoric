//! Vault model: a vault is a folder of Markdown files (an Obsidian vault or any
//! Markdown folder). Each Track is one subject folder laid out as an LLM wiki.

use anyhow::{anyhow, Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};

pub const APP_DIR: &str = ".rhetoric";

const SOURCE_DIRS: &[&str] = &["raw", "sources", "source", "books"];
const WIKI_DIRS: &[&str] = &["wiki", "concepts"];
const NOTE_DIRS: &[&str] = &["notes"];
// Question banks you work in come before past papers (which are read-only sources).
const PRACTICE_DIRS: &[&str] = &["practice", "questions", "past-questions", "past questions"];
const SCHEMA_FILES: &[&str] = &["AGENTS.md", "CLAUDE.md", "SCHEMA.md", "GEMINI.md"];
/// Folders whose presence marks a subject folder (a Track).
const LAYER_DIRS: &[&str] = &[
    "raw", "sources", "source", "books", "wiki", "notes", "practice", "past-questions",
    "past questions", "questions", "queries",
];

const PALETTE: &[&str] = &[
    "#5B7CFA", "#E0795B", "#3FA37C", "#B26BD6", "#D9A23B", "#3B9FC4", "#D35D8C", "#7A8B3C",
];

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
pub struct TrackSettings {
    pub name: Option<String>,
    pub colour: Option<String>,
    pub icon: Option<String>,
    /// Layer folders/files chosen by hand (vault-relative). They win over detection.
    #[serde(default)]
    pub sources: Option<String>,
    #[serde(default)]
    pub wiki: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub practice: Option<String>,
    #[serde(default)]
    pub schema: Option<String>,
    #[serde(default)]
    pub index: Option<String>,
    #[serde(default)]
    pub log: Option<String>,
}

/// Vault-wide choices: which folders are Tracks. `None` = detect automatically.
#[derive(Serialize, Deserialize, Clone, Default, Debug)]
pub struct VaultConfig {
    #[serde(default)]
    pub tracks: Option<Vec<String>>,
}

fn config_path(vault: &Path) -> PathBuf {
    vault.join(APP_DIR).join("vault.json")
}

pub fn load_config(vault: &Path) -> VaultConfig {
    fs::read_to_string(config_path(vault))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_config(vault: &Path, c: &VaultConfig) -> Result<()> {
    fs::create_dir_all(vault.join(APP_DIR))?;
    fs::write(config_path(vault), serde_json::to_string_pretty(c)?)?;
    Ok(())
}

/// Every non-hidden folder in the vault down to `depth`, for the Track picker.
pub fn all_dirs(vault: &Path, depth: usize) -> Vec<String> {
    let mut out = Vec::new();
    fn walk(vault: &Path, dir: &Path, depth: usize, out: &mut Vec<String>) {
        let Ok(rd) = fs::read_dir(dir) else { return };
        let mut ds: Vec<PathBuf> = rd
            .flatten()
            .filter(|e| e.path().is_dir() && !is_hidden(&e.file_name().to_string_lossy()))
            .map(|e| e.path())
            .collect();
        ds.sort();
        for d in ds {
            if let Some(r) = rel_of(vault, &d) {
                out.push(r);
            }
            if depth > 1 {
                walk(vault, &d, depth - 1, out);
            }
        }
    }
    walk(vault, vault, depth, &mut out);
    out
}

#[derive(Serialize, Clone, Debug)]
pub struct Track {
    pub id: String,
    pub name: String,
    /// Path relative to the vault root ("" when the whole vault is one Track).
    pub rel: String,
    pub colour: String,
    pub icon: String,
    pub sources: Option<String>,
    pub wiki: Option<String>,
    pub notes: Option<String>,
    pub practice: Option<String>,
    pub schema: Option<String>,
    pub index: Option<String>,
    pub log: Option<String>,
    /// The folder the Track sits in (e.g. "sem-1"), for grouping in the sidebar.
    pub group: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct VaultInfo {
    pub path: String,
    pub name: String,
    pub tracks: Vec<Track>,
    /// True when the user picked the Tracks by hand.
    pub custom: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct Entry {
    pub name: String,
    pub rel: String,
    pub is_dir: bool,
    pub children: Vec<Entry>,
}

pub fn is_hidden(name: &str) -> bool {
    name.starts_with('.')
}

/// Turn a vault-relative path into an absolute path, refusing anything that
/// would escape the vault (`..`, absolute paths, symlinks pointing outside).
pub fn resolve(vault: &Path, rel: &str) -> Result<PathBuf> {
    let rel_path = Path::new(rel);
    for c in rel_path.components() {
        match c {
            Component::Normal(_) | Component::CurDir => {}
            _ => return Err(anyhow!("path is outside the vault: {rel}")),
        }
    }
    let joined = vault.join(rel_path);
    let root = vault.canonicalize()?;
    // Canonicalise the deepest existing ancestor and make sure it stays inside.
    let mut probe = joined.clone();
    while !probe.exists() {
        if !probe.pop() {
            break;
        }
    }
    let probe = probe.canonicalize().unwrap_or(root.clone());
    if !probe.starts_with(&root) {
        return Err(anyhow!("path is outside the vault: {rel}"));
    }
    Ok(joined)
}

pub fn rel_of(vault: &Path, abs: &Path) -> Option<String> {
    abs.strip_prefix(vault)
        .ok()
        .map(|p| p.to_string_lossy().replace('\\', "/"))
}

fn find_child(dir: &Path, names: &[&str]) -> Option<PathBuf> {
    let entries = fs::read_dir(dir).ok()?;
    let mut found: HashMap<String, PathBuf> = HashMap::new();
    for e in entries.flatten() {
        let n = e.file_name().to_string_lossy().to_lowercase();
        found.insert(n, e.path());
    }
    names
        .iter()
        .find_map(|n| found.get(&n.to_lowercase()).cloned())
}

fn find_child_dir(dir: &Path, names: &[&str]) -> Option<PathBuf> {
    find_child(dir, names).filter(|p| p.is_dir())
}

fn find_child_file(dir: &Path, names: &[&str]) -> Option<PathBuf> {
    find_child(dir, names).filter(|p| p.is_file())
}

fn layer_count(dir: &Path) -> usize {
    let Ok(rd) = fs::read_dir(dir) else { return 0 };
    rd.flatten()
        .filter(|e| e.path().is_dir())
        .filter(|e| {
            let n = e.file_name().to_string_lossy().to_lowercase();
            LAYER_DIRS.contains(&n.as_str())
        })
        .count()
}

/// Folders below `dir` that look like subject folders: they hold at least two
/// layer folders (notes/, sources/, past-questions/ …). Stops descending at a match.
fn find_subject_dirs(dir: &Path, depth: usize, top: bool, out: &mut Vec<PathBuf>) {
    let Ok(rd) = fs::read_dir(dir) else { return };
    let mut ds: Vec<PathBuf> = rd
        .flatten()
        .filter(|e| e.path().is_dir())
        .filter(|e| {
            let n = e.file_name().to_string_lossy().to_lowercase();
            !is_hidden(&n) && !LAYER_DIRS.contains(&n.as_str())
        })
        .map(|e| e.path())
        .collect();
    ds.sort();
    for d in ds {
        // Top-level folders need one layer folder; deeper ones need two, so
        // grouping folders such as sem-1/ are walked through, not taken.
        if layer_count(&d) >= if top { 1 } else { 2 } {
            out.push(d);
        } else if depth > 1 {
            find_subject_dirs(&d, depth - 1, false, out);
        }
    }
}

/// "env-110-environmental-studies" → "ENV 110 Environmental Studies".
pub fn pretty_name(folder: &str) -> String {
    let parts: Vec<&str> = folder.split(['-', '_']).filter(|p| !p.is_empty()).collect();
    let is_code = parts.len() >= 3
        && parts[0].chars().all(|c| c.is_ascii_alphabetic())
        && parts[0].len() <= 5
        && parts[1].chars().all(|c| c.is_ascii_digit());
    // Common acronyms in course names stay in capitals.
    const ACRONYMS: [&str; 8] = ["ai", "ict", "it", "dc", "ac", "cad", "ml", "ii"];
    let title = |w: &str| {
        if ACRONYMS.contains(&w) {
            return w.to_uppercase();
        }
        let mut c = w.chars();
        match c.next() {
            Some(f) if w.chars().all(|c| c.is_lowercase() || c.is_ascii_digit()) => {
                f.to_uppercase().collect::<String>() + c.as_str()
            }
            _ => w.to_string(),
        }
    };
    if is_code {
        let rest: Vec<String> = parts[2..].iter().map(|w| title(w)).collect();
        format!("{} {} {}", parts[0].to_uppercase(), parts[1], rest.join(" "))
    } else if folder.contains(['-', '_']) && folder.chars().all(|c| !c.is_uppercase()) {
        parts.iter().map(|w| title(w)).collect::<Vec<_>>().join(" ")
    } else {
        folder.to_string()
    }
}

/// Look in `dir`, then each parent up to the vault root.
fn find_up(vault: &Path, dir: &Path, f: impl Fn(&Path) -> Option<PathBuf>) -> Option<PathBuf> {
    let mut d = dir.to_path_buf();
    loop {
        if let Some(p) = f(&d) {
            return Some(p);
        }
        if d == vault || !d.pop() || !d.starts_with(vault) {
            return None;
        }
    }
}

/// The Track's hub page: index.md, or a note named like the folder's start
/// ("env-110.md" in "env-110-environmental-studies/").
fn find_hub(dir: &Path) -> Option<PathBuf> {
    if let Some(p) = find_child_file(dir, &["index.md"]) {
        return Some(p);
    }
    let folder = dir.file_name()?.to_string_lossy().to_lowercase();
    let mut best: Option<(usize, PathBuf)> = None;
    for e in fs::read_dir(dir).ok()?.flatten() {
        let p = e.path();
        let name = e.file_name().to_string_lossy().to_lowercase();
        let Some(stem) = name.strip_suffix(".md") else { continue };
        let fits = folder == stem
            || folder.starts_with(&format!("{stem}-"))
            || stem.ends_with("-index")
            || stem == "readme";
        if fits && p.is_file() {
            let score = if stem.ends_with("-index") { 1000 } else { stem.len() };
            if best.as_ref().is_none_or(|(b, _)| score > *b) {
                best = Some((score, p));
            }
        }
    }
    best.map(|(_, p)| p)
}

fn looks_like_llm_wiki(dir: &Path) -> bool {
    find_child_dir(dir, SOURCE_DIRS).is_some() && find_child_dir(dir, &["wiki", "concepts"]).is_some()
}

fn colour_for(id: &str) -> String {
    let h = id.bytes().fold(7u32, |a, b| a.wrapping_mul(31).wrapping_add(b as u32));
    PALETTE[(h as usize) % PALETTE.len()].to_string()
}

fn settings_path(vault: &Path) -> PathBuf {
    vault.join(APP_DIR).join("tracks.json")
}

pub fn load_settings(vault: &Path) -> HashMap<String, TrackSettings> {
    fs::read_to_string(settings_path(vault))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_settings(vault: &Path, id: &str, s: TrackSettings) -> Result<()> {
    let mut all = load_settings(vault);
    // Layers left out keep what was chosen before.
    let mut s = s;
    if let Some(old) = all.get(id) {
        let keep = |new: &mut Option<String>, old: &Option<String>| {
            if new.is_none() {
                *new = old.clone();
            }
        };
        keep(&mut s.sources, &old.sources);
        keep(&mut s.wiki, &old.wiki);
        keep(&mut s.notes, &old.notes);
        keep(&mut s.practice, &old.practice);
        keep(&mut s.schema, &old.schema);
        keep(&mut s.index, &old.index);
        keep(&mut s.log, &old.log);
    }
    all.insert(id.to_string(), s);
    fs::create_dir_all(vault.join(APP_DIR))?;
    fs::write(settings_path(vault), serde_json::to_string_pretty(&all)?)?;
    Ok(())
}

fn detect_track(vault: &Path, dir: &Path, settings: &HashMap<String, TrackSettings>) -> Track {
    let rel = rel_of(vault, dir).unwrap_or_default();
    let id = if rel.is_empty() { "vault".to_string() } else { rel.clone() };
    let folder_name = dir
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Vault".into());
    let s = settings.get(&id).cloned().unwrap_or_default();
    let r = |p: Option<PathBuf>| p.and_then(|p| rel_of(vault, &p));
    // A layer chosen by hand wins if it still exists; "" means "none".
    let pick = |manual: &Option<String>, detected: Option<String>| -> Option<String> {
        match manual {
            Some(m) if m.is_empty() => None,
            Some(m) if vault.join(m).exists() => Some(m.clone()),
            _ => detected,
        }
    };
    // The wiki, rules and log can live in the Track or be shared higher up
    // (e.g. a vault-wide concepts/ folder, SCHEMA.md and log.md at the root).
    let wiki_dir = find_up(vault, dir, |d| find_child_dir(d, WIKI_DIRS));
    let index = find_hub(dir)
        .or_else(|| find_child_dir(dir, WIKI_DIRS).and_then(|w| find_child_file(&w, &["index.md"])));
    let log = find_child_file(dir, &["log.md"])
        .or_else(|| find_child_dir(dir, WIKI_DIRS).and_then(|w| find_child_file(&w, &["log.md"])))
        .or_else(|| find_up(vault, dir, |d| find_child_file(d, &["log.md"])));
    let schema = find_up(vault, dir, |d| find_child_file(d, SCHEMA_FILES));
    let group = Path::new(&rel)
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    Track {
        group,
        name: s.name.clone().unwrap_or_else(|| pretty_name(&folder_name)),
        colour: s.colour.clone().unwrap_or_else(|| colour_for(&id)),
        icon: s.icon.clone().unwrap_or_else(|| "book".into()),
        sources: pick(&s.sources, r(find_child_dir(dir, SOURCE_DIRS))),
        wiki: pick(&s.wiki, r(wiki_dir)),
        notes: pick(&s.notes, r(find_child_dir(dir, NOTE_DIRS))),
        practice: pick(&s.practice, r(find_child_dir(dir, PRACTICE_DIRS))),
        schema: pick(&s.schema, r(schema)),
        index: pick(&s.index, r(index)),
        log: pick(&s.log, r(log)),
        id,
        rel,
    }
}

/// Find the Tracks in a vault. A vault that is itself one LLM wiki (it has raw/
/// and wiki/ at the top) is one Track; otherwise every top-level folder is one.
pub fn scan(vault: &Path) -> Result<VaultInfo> {
    if !vault.is_dir() {
        return Err(anyhow!("{} is not a folder", vault.display()));
    }
    let settings = load_settings(vault);
    let config = load_config(vault);
    let mut tracks = Vec::new();
    if let Some(chosen) = &config.tracks {
        for rel in chosen {
            let d = if rel.is_empty() { vault.to_path_buf() } else { vault.join(rel) };
            if d.is_dir() && resolve(vault, rel).is_ok() {
                tracks.push(detect_track(vault, &d, &settings));
            }
        }
    } else {
        // Subject folders anywhere in the vault (e.g. sem-1/env-110-…/ with
        // notes/ and sources/); else the vault itself if it is one LLM wiki;
        // else every top-level folder.
        let mut dirs = Vec::new();
        find_subject_dirs(vault, 4, true, &mut dirs);
        if dirs.is_empty() && looks_like_llm_wiki(vault) {
            dirs.push(vault.to_path_buf());
        }
        if dirs.is_empty() {
            dirs = fs::read_dir(vault)
                .context("reading vault")?
                .flatten()
                .filter(|e| e.path().is_dir())
                .filter(|e| !is_hidden(&e.file_name().to_string_lossy()))
                .map(|e| e.path())
                .collect();
            dirs.sort();
        }
        for d in dirs {
            tracks.push(detect_track(vault, &d, &settings));
        }
    }
    Ok(VaultInfo {
        path: vault.to_string_lossy().to_string(),
        name: vault
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "Vault".into()),
        tracks,
        custom: config.tracks.is_some(),
    })
}

pub fn tree(vault: &Path, rel: &str, depth: usize) -> Result<Vec<Entry>> {
    let dir = resolve(vault, rel)?;
    let mut out = Vec::new();
    let mut items: Vec<_> = fs::read_dir(&dir)?.flatten().collect();
    items.sort_by_key(|e| (!e.path().is_dir(), e.file_name().to_string_lossy().to_lowercase()));
    for e in items {
        let name = e.file_name().to_string_lossy().to_string();
        if is_hidden(&name) {
            continue;
        }
        let child_rel = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
        let is_dir = e.path().is_dir();
        let children = if is_dir && depth > 0 {
            tree(vault, &child_rel, depth - 1).unwrap_or_default()
        } else {
            Vec::new()
        };
        out.push(Entry { name, rel: child_rel, is_dir, children });
    }
    Ok(out)
}

/// The last `n` entries of a log.md: lines starting with "## " begin an entry
/// (the LLM-wiki convention); otherwise the last `n` non-empty lines.
pub fn log_tail(text: &str, n: usize) -> Vec<String> {
    let heads: Vec<&str> = text.lines().filter(|l| l.starts_with("## ")).collect();
    let src: Vec<&str> = if heads.is_empty() {
        text.lines().filter(|l| !l.trim().is_empty()).collect()
    } else {
        heads.iter().map(|l| l.trim_start_matches("## ")).collect()
    };
    src.iter().rev().take(n).map(|s| s.to_string()).collect()
}


/// Turn a name into a safe folder name: "Math 140 Algebra" -> "math-140-algebra".
pub fn slugify(name: &str) -> String {
    let mut out = String::new();
    for c in name.trim().chars() {
        if c.is_alphanumeric() {
            out.extend(c.to_lowercase());
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    out.trim_end_matches('-').to_string()
}

fn write_new(p: &Path, text: &str) -> Result<()> {
    if !p.exists() {
        if let Some(d) = p.parent() {
            fs::create_dir_all(d)?;
        }
        fs::write(p, text)?;
    }
    Ok(())
}

const STARTER_SCHEMA: &str = "# How this vault works\n\nRules for me and for the AI agents that read this folder.\n\n## Layout\n- One folder per course or subject (a Track), grouped by semester if you like.\n- `sources/` books, slides and PDFs. Never edit them.\n- `past-questions/` past papers. Never edit them.\n- `notes/` my own notes and the agent's summaries.\n- `questions/` question banks I work through. `questions/flashcards/` and `questions/quizzes/` hold practice the agent makes.\n- `concepts/` shared wiki pages, one idea per page, linked with [[wiki links]].\n\n## Rules for the agent\n- Read my notes and sources before answering, and say which file you used.\n- Never write a solution into a question bank before I have tried it myself.\n- Log my mistakes in `questions/error-log.md`.\n- Add a line to `log.md` when you change files.\n";

/// Create a new Track folder with the usual layout, plus vault-wide starter
/// files (SCHEMA.md, index.md, log.md, concepts/) if they are missing.
/// Returns the Track's path relative to the vault.
pub fn create_track(vault: &Path, name: &str, group: &str) -> Result<String> {
    let slug = slugify(name);
    if slug.is_empty() {
        return Err(anyhow!("Give the Track a name"));
    }
    let group = group.trim().trim_matches('/');
    let gslug = if group.is_empty() { String::new() } else { slugify(group) };
    let rel = if gslug.is_empty() { slug.clone() } else { format!("{gslug}/{slug}") };
    let dir = resolve(vault, &rel)?;
    if dir.exists() && fs::read_dir(&dir)?.next().is_some() {
        return Err(anyhow!("A folder called {rel} already exists"));
    }
    let title = name.trim();
    for d in ["sources", "notes", "questions/flashcards", "questions/quizzes", "past-questions"] {
        fs::create_dir_all(dir.join(d))?;
    }
    write_new(
        &dir.join(format!("{slug}.md")),
        &format!("# {title}\n\nHub page for this course. Links to the main topics go here.\n\n- [[{slug}-roadmap]]\n- Sources: put books, slides and PDFs in `sources/`\n- Past papers go in `past-questions/`\n"),
    )?;
    write_new(
        &dir.join(format!("{slug}-roadmap.md")),
        &format!("# {title} roadmap\n\nList the topics in the order you will study them. The agent can fill this in from your course outline.\n\n## Block 1\n- [ ] Topic 1\n- [ ] Topic 2\n\n## Checkpoint\n- [ ] Quiz on block 1\n"),
    )?;
    write_new(
        &dir.join("questions/error-log.md"),
        "# Error log\n\nMistakes I made, what went wrong, and the fix.\n",
    )?;
    write_new(&dir.join("notes/start-here.md"), &format!("# Start here\n\nWrite your first {title} note here, or ask the agent to summarise a PDF in `sources/` into a note.\n"))?;
    write_new(&vault.join("SCHEMA.md"), STARTER_SCHEMA)?;
    write_new(&vault.join("index.md"), "# Index\n\nMy courses:\n")?;
    write_new(&vault.join("log.md"), "# Log\n\n")?;
    fs::create_dir_all(vault.join("concepts"))?;
    // List the Track in the root index.
    let ix = vault.join("index.md");
    let cur = fs::read_to_string(&ix).unwrap_or_default();
    let link = format!("[[{slug}]]");
    if !cur.contains(&link) {
        fs::write(&ix, format!("{}\n- {link}\n", cur.trim_end()))?;
    }
    // If Tracks were picked by hand, add this one to the list.
    let mut cfg = load_config(vault);
    if let Some(t) = cfg.tracks.as_mut() {
        if !t.contains(&rel) {
            t.push(rel.clone());
            save_config(vault, &cfg)?;
        }
    }
    Ok(rel)
}

/// Copy files from elsewhere on the computer into a folder of the vault.
pub fn import_files(vault: &Path, dest_rel: &str, paths: &[String]) -> Result<Vec<String>> {
    let dest = resolve(vault, dest_rel)?;
    fs::create_dir_all(&dest)?;
    let mut out = Vec::new();
    for p in paths {
        let src = PathBuf::from(p);
        let Some(name) = src.file_name() else { continue };
        if !src.is_file() {
            continue;
        }
        let mut target = dest.join(name);
        let stem = src.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        let ext = src.extension().map(|s| format!(".{}", s.to_string_lossy())).unwrap_or_default();
        let mut n = 2;
        while target.exists() {
            target = dest.join(format!("{stem} ({n}){ext}"));
            n += 1;
        }
        fs::copy(&src, &target)?;
        if let Some(r) = rel_of(vault, &target) {
            out.push(r);
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("rhetoric-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn detects_tracks_and_layers() {
        let v = tmp("layers");
        fs::create_dir_all(v.join("Mathematics/raw")).unwrap();
        fs::create_dir_all(v.join("Mathematics/wiki")).unwrap();
        fs::write(v.join("Mathematics/wiki/index.md"), "# Index").unwrap();
        fs::write(v.join("Mathematics/AGENTS.md"), "rules").unwrap();
        fs::create_dir_all(v.join("Communication Skills/notes")).unwrap();
        fs::create_dir_all(v.join(".obsidian")).unwrap();
        let info = scan(&v).unwrap();
        assert_eq!(info.tracks.len(), 2);
        let m = info.tracks.iter().find(|t| t.name == "Mathematics").unwrap();
        assert_eq!(m.sources.as_deref(), Some("Mathematics/raw"));
        assert_eq!(m.index.as_deref(), Some("Mathematics/wiki/index.md"));
        assert_eq!(m.schema.as_deref(), Some("Mathematics/AGENTS.md"));
    }

    #[test]
    fn whole_vault_as_one_llm_wiki() {
        let v = tmp("single");
        fs::create_dir_all(v.join("raw")).unwrap();
        fs::create_dir_all(v.join("wiki")).unwrap();
        let info = scan(&v).unwrap();
        assert_eq!(info.tracks.len(), 1);
        assert_eq!(info.tracks[0].rel, "");
    }

    #[test]
    fn semester_layout() {
        // A semester layout: shared raw/, concepts/, SCHEMA.md and log.md at the root,
        // one folder per course inside sem-1/.
        let v = tmp("semester");
        for d in ["raw", "concepts", "questions/error-log", "_meta",
                  "sem-1/env-110-environmental-studies/notes", "sem-1/env-110-environmental-studies/sources",
                  "sem-1/env-110-environmental-studies/past-questions", "sem-1/env-110-environmental-studies/queries", "sem-1/env-110-environmental-studies/questions",
                  "sem-1/math-140-algebra/notes", "sem-1/math-140-algebra/sources"] {
            fs::create_dir_all(v.join(d)).unwrap();
        }
        fs::write(v.join("SCHEMA.md"), "rules").unwrap();
        fs::write(v.join("log.md"), "## a").unwrap();
        fs::write(v.join("sem-1/env-110-environmental-studies/env-110.md"), "# hub").unwrap();
        fs::write(v.join("sem-1/env-110-environmental-studies/env-110-outline.md"), "x").unwrap();
        let info = scan(&v).unwrap();
        let names: Vec<_> = info.tracks.iter().map(|t| t.name.as_str()).collect();
        assert_eq!(names, vec!["ENV 110 Environmental Studies", "MATH 140 Algebra"]);
        let ce = &info.tracks[0];
        assert_eq!(ce.group, "sem-1");
        assert_eq!(ce.sources.as_deref(), Some("sem-1/env-110-environmental-studies/sources"));
        assert_eq!(ce.practice.as_deref(), Some("sem-1/env-110-environmental-studies/questions"));
        assert_eq!(ce.index.as_deref(), Some("sem-1/env-110-environmental-studies/env-110.md"));
        assert_eq!(ce.schema.as_deref(), Some("SCHEMA.md"));
        assert_eq!(ce.log.as_deref(), Some("log.md"));
        assert_eq!(ce.wiki.as_deref(), Some("concepts"));
    }

    #[test]
    fn chosen_tracks_and_layers() {
        let v = tmp("chosen");
        fs::create_dir_all(v.join("School/Year 2/Maths/Books")).unwrap();
        fs::create_dir_all(v.join("School/Year 2/Maths/Summaries")).unwrap();
        fs::create_dir_all(v.join("Inbox")).unwrap();
        save_config(&v, &VaultConfig { tracks: Some(vec!["School/Year 2/Maths".into()]) }).unwrap();
        save_settings(&v, "School/Year 2/Maths", TrackSettings {
            sources: Some("School/Year 2/Maths/Books".into()),
            wiki: Some("School/Year 2/Maths/Summaries".into()),
            ..Default::default()
        }).unwrap();
        let info = scan(&v).unwrap();
        assert!(info.custom);
        assert_eq!(info.tracks.len(), 1);
        assert_eq!(info.tracks[0].sources.as_deref(), Some("School/Year 2/Maths/Books"));
        assert_eq!(info.tracks[0].wiki.as_deref(), Some("School/Year 2/Maths/Summaries"));
        assert!(all_dirs(&v, 4).contains(&"School/Year 2/Maths/Books".to_string()));
    }

    #[test]
    fn refuses_paths_outside_vault() {
        let v = tmp("escape");
        assert!(resolve(&v, "../etc/passwd").is_err());
        assert!(resolve(&v, "/etc/passwd").is_err());
        assert!(resolve(&v, "a/b.md").is_ok());
    }

    #[test]
    fn log_tail_reads_entries() {
        let t = "# Log\n## [2026-12-01] ingest | Ch 1\ntext\n## [2026-12-02] query | Limits\n";
        assert_eq!(log_tail(t, 1), vec!["[2026-12-02] query | Limits".to_string()]);
    }

    #[test]
    fn creates_track_in_empty_folder() {
        let v = tmp("fresh");
        let rel = create_track(&v, "Math 140: Algebra", "Sem 1").unwrap();
        assert_eq!(rel, "sem-1/math-140-algebra");
        assert!(v.join("sem-1/math-140-algebra/questions/quizzes").is_dir());
        assert!(v.join("SCHEMA.md").is_file());
        let info = scan(&v).unwrap();
        assert_eq!(info.tracks.len(), 1);
        assert_eq!(info.tracks[0].rel, "sem-1/math-140-algebra");
        assert!(create_track(&v, "Math 140: Algebra", "Sem 1").is_err());
        create_track(&v, "English", "Sem 1").unwrap();
        assert_eq!(scan(&v).unwrap().tracks.len(), 2);
    }
}
