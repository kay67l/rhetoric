mod board;
mod sims;
mod tutorials;
mod history;
mod voice;
mod index;
mod office;
mod ink_server;
mod pty;
mod study;
mod updates;
mod vault;

use history::{By, Version};
use index::{FileRef, Hit, Index};
use notify::{RecursiveMode, Watcher};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;
use vault::{Entry, TrackSettings, VaultInfo};

type Res<T> = Result<T, String>;

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

#[derive(Default)]
struct AppState {
    vault: Mutex<Option<PathBuf>>,
    index: Arc<Mutex<Option<Index>>>,
    watcher: Mutex<Option<notify::RecommendedWatcher>>,
}

impl AppState {
    fn root(&self) -> Res<PathBuf> {
        self.vault.lock().unwrap().clone().ok_or_else(|| "No vault is open".to_string())
    }
}

fn with_index<T>(state: &AppState, f: impl FnOnce(&Index) -> anyhow::Result<T>) -> Res<T> {
    let guard = state.index.lock().unwrap();
    let ix = guard.as_ref().ok_or("The index is not ready yet")?;
    f(ix).map_err(err)
}

fn start_watcher(app: &AppHandle, state: &AppState, root: PathBuf) -> Res<()> {
    let (tx, rx) = mpsc::channel::<notify::Result<notify::Event>>();
    let mut w = notify::recommended_watcher(tx).map_err(err)?;
    w.watch(&root, RecursiveMode::Recursive).map_err(err)?;
    *state.watcher.lock().unwrap() = Some(w);
    let index = state.index.clone();
    let app = app.clone();
    std::thread::spawn(move || {
        // Collect bursts of events (editors save in several steps) before re-indexing.
        while let Ok(first) = rx.recv() {
            let mut paths: Vec<PathBuf> = Vec::new();
            let mut push = |ev: notify::Result<notify::Event>| {
                if let Ok(ev) = ev {
                    if !ev.kind.is_access() {
                        paths.extend(ev.paths);
                    }
                }
            };
            push(first);
            while let Ok(ev) = rx.recv_timeout(Duration::from_millis(300)) {
                push(ev);
            }
            paths.sort();
            paths.dedup();
            let rels: Vec<String> = paths
                .iter()
                .filter_map(|p| vault::rel_of(&root, p))
                .filter(|r| !r.split('/').any(vault::is_hidden))
                .collect();
            if rels.is_empty() {
                continue;
            }
            if let Some(ix) = index.lock().unwrap().as_mut() {
                for p in &paths {
                    let _ = ix.sync_path(p);
                }
            }
            let _ = app.emit("vault://changed", rels);
        }
    });
    Ok(())
}

#[tauri::command]
fn open_vault(app: AppHandle, state: State<AppState>, path: String) -> Res<VaultInfo> {
    let root = PathBuf::from(&path).canonicalize().map_err(err)?;
    let info = vault::scan(&root).map_err(err)?;
    let _ = app.asset_protocol_scope().allow_directory(&root, true);
    *state.vault.lock().unwrap() = Some(root.clone());
    *state.watcher.lock().unwrap() = None;
    let mut ix = Index::open(&root).map_err(err)?;
    ix.sync_all().map_err(err)?;
    *state.index.lock().unwrap() = Some(ix);
    start_watcher(&app, &state, root)?;
    Ok(info)
}

#[tauri::command]
fn list_dirs(state: State<AppState>) -> Res<Vec<String>> {
    Ok(vault::all_dirs(&state.root()?, 5))
}

/// Choose which folders are Tracks (`None` = detect automatically).
#[tauri::command]
fn set_tracks(state: State<AppState>, tracks: Option<Vec<String>>) -> Res<VaultInfo> {
    let root = state.root()?;
    vault::save_config(&root, &vault::VaultConfig { tracks }).map_err(err)?;
    vault::scan(&root).map_err(err)
}

#[tauri::command]
fn cards(state: State<AppState>, dirs: Vec<String>) -> Res<Vec<study::Card>> {
    let root = state.root()?;
    for d in &dirs {
        vault::resolve(&root, d).map_err(err)?;
    }
    Ok(study::collect(&root, &dirs))
}

#[tauri::command]
fn graph(state: State<AppState>, prefix: String) -> Res<index::Graph> {
    with_index(&state, |ix| ix.graph(&prefix))
}

/// Make a new Track folder (sources/, notes/, questions/ …) and rescan.
#[tauri::command]
fn create_track(state: State<AppState>, name: String, group: String) -> Res<(String, VaultInfo)> {
    let root = state.root()?;
    let rel = vault::create_track(&root, &name, &group).map_err(err)?;
    if let Some(ix) = state.index.lock().unwrap().as_mut() {
        ix.sync_all().map_err(err)?;
    }
    Ok((rel, vault::scan(&root).map_err(err)?))
}

/// Copy books, slides or PDFs from elsewhere into a vault folder.
#[tauri::command]
fn import_files(state: State<AppState>, dest: String, paths: Vec<String>) -> Res<Vec<String>> {
    let root = state.root()?;
    let out = vault::import_files(&root, &dest, &paths).map_err(err)?;
    if let Some(ix) = state.index.lock().unwrap().as_mut() {
        for r in &out {
            let _ = ix.sync_path(&root.join(r));
        }
    }
    Ok(out)
}

#[tauri::command]
fn voice_status(app: AppHandle) -> Res<voice::ModelStatus> {
    voice::status(&app)
}
#[tauri::command]
fn voice_download(app: AppHandle) -> Res<()> {
    voice::download(app)
}
#[tauri::command]
fn voice_start(app: AppHandle, v: State<voice::Voice>, long: Option<bool>) -> Res<()> {
    voice::start(app.clone(), &v, long.unwrap_or(false))
}
#[tauri::command]
fn voice_stop(v: State<voice::Voice>) {
    voice::stop(&v)
}
#[tauri::command]
fn voice_cancel(v: State<voice::Voice>) {
    voice::cancel(&v)
}
#[tauri::command]
fn voice_speak(v: State<voice::Voice>, text: String) -> Res<()> {
    voice::speak(&v, &text)
}
#[tauri::command]
fn voice_quiet(v: State<voice::Voice>) {
    voice::stop_speaking(&v)
}
#[tauri::command]
fn voice_speaking(v: State<voice::Voice>) -> bool {
    voice::speaking(&v)
}

#[tauri::command]
fn rescan(state: State<AppState>) -> Res<VaultInfo> {
    vault::scan(&state.root()?).map_err(err)
}

#[tauri::command]
fn save_track_settings(state: State<AppState>, id: String, settings: TrackSettings) -> Res<VaultInfo> {
    let root = state.root()?;
    vault::save_settings(&root, &id, settings).map_err(err)?;
    vault::scan(&root).map_err(err)
}

#[tauri::command]
fn list_tree(state: State<AppState>, rel: String) -> Res<Vec<Entry>> {
    vault::tree(&state.root()?, &rel, 12).map_err(err)
}

#[tauri::command]
fn read_board(state: State<AppState>) -> Res<String> {
    Ok(board::read(&state.root()?))
}
#[tauri::command]
fn clear_board(state: State<AppState>) -> Res<()> {
    board::clear(&state.root()?).map_err(err)
}
#[tauri::command]
fn tutorial_pages(state: State<AppState>, track: String, topic: String) -> Res<Vec<tutorials::Page>> {
    tutorials::pages(&state.root()?, &track, &topic).map_err(err)
}

#[tauri::command]
fn list_tutorials(state: State<AppState>, track: String) -> Res<Vec<tutorials::Topic>> {
    tutorials::list(&state.root()?, &track).map_err(err)
}

#[tauri::command]
fn delete_tutorial(state: State<AppState>, track: String, topic: String) -> Res<()> {
    tutorials::delete(&state.root()?, &track, &topic).map_err(err)
}

#[tauri::command]
fn list_sims(state: State<AppState>) -> Res<Vec<sims::Sim>> {
    Ok(sims::list(&state.root()?))
}
#[tauri::command]
fn delete_sim(state: State<AppState>, file: String) -> Res<()> {
    sims::delete(&state.root()?, &file).map_err(err)
}

#[tauri::command]
fn read_text(state: State<AppState>, rel: String) -> Res<String> {
    let p = vault::resolve(&state.root()?, &rel).map_err(err)?;
    fs::read_to_string(p).map_err(err)
}

#[tauri::command]
fn write_text(state: State<AppState>, rel: String, content: String) -> Res<()> {
    let root = state.root()?;
    let p = vault::resolve(&root, &rel).map_err(err)?;
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    // app bookkeeping (.rhetoric/…) is not part of the notes index
    if rel.starts_with(vault::APP_DIR) {
        return fs::write(&p, content).map_err(err);
    }
    save_note(&state, &p, &content, By::You)
}

/// Save a note, and keep what was in it before.
fn save_note(state: &AppState, p: &Path, content: &str, by: By) -> Res<()> {
    let mut index = state.index.lock().unwrap();
    if let Some(ix) = index.as_mut() {
        let _ = ix.sync_path(p); // another program may have changed it a moment ago
    }
    fs::write(p, content).map_err(err)?;
    if let Some(ix) = index.as_mut() {
        ix.sync_path_by(p, by).map_err(err)?;
    }
    Ok(())
}

#[tauri::command]
fn history(state: State<AppState>, rel: String) -> Res<Vec<Version>> {
    with_index(&state, |ix| ix.history.of(&rel))
}

#[tauri::command]
fn history_text(state: State<AppState>, id: i64) -> Res<String> {
    with_index(&state, |ix| Ok(ix.history.text(id)?.1))
}

/// Deleted notes that can still be brought back.
#[tauri::command]
fn history_deleted(state: State<AppState>, prefix: String) -> Res<Vec<Version>> {
    let root = state.root()?;
    let mut all = with_index(&state, |ix| ix.history.deleted(&prefix))?;
    all.retain(|v| !root.join(&v.rel).exists());
    Ok(all)
}

/// Bring back an older version. What is there now becomes a version itself.
#[tauri::command]
fn history_restore(state: State<AppState>, id: i64) -> Res<String> {
    let (rel, body) = with_index(&state, |ix| ix.history.text(id))?;
    let p = vault::resolve(&state.root()?, &rel).map_err(err)?;
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    save_note(&state, &p, &body, By::Restore)?;
    Ok(rel)
}

#[tauri::command]
fn create_note(state: State<AppState>, dir: String, title: String) -> Res<String> {
    let root = state.root()?;
    let clean: String = title
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | '#' | '^' | '[' | ']'))
        .collect();
    let clean = clean.trim();
    if clean.is_empty() {
        return Err("Give the note a name".into());
    }
    let rel = if dir.is_empty() { format!("{clean}.md") } else { format!("{dir}/{clean}.md") };
    let p = vault::resolve(&root, &rel).map_err(err)?;
    if p.exists() {
        return Err(format!("{clean}.md already exists"));
    }
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    fs::write(&p, format!("# {clean}\n\n")).map_err(err)?;
    if let Some(ix) = state.index.lock().unwrap().as_mut() {
        ix.sync_path(&p).map_err(err)?;
    }
    Ok(rel)
}

#[tauri::command]
fn search(state: State<AppState>, query: String, prefix: Option<String>) -> Res<Vec<Hit>> {
    with_index(&state, |ix| ix.search(&query, prefix.as_deref(), 30))
}

#[tauri::command]
fn backlinks(state: State<AppState>, rel: String) -> Res<Vec<FileRef>> {
    with_index(&state, |ix| ix.backlinks(&rel))
}

#[tauri::command]
fn resolve_link(state: State<AppState>, target: String, from: String) -> Res<Option<String>> {
    with_index(&state, |ix| ix.resolve(&target, &from))
}

#[tauri::command]
fn recent(state: State<AppState>, prefix: String, limit: usize) -> Res<Vec<FileRef>> {
    with_index(&state, |ix| ix.recent(&prefix, limit))
}

#[derive(Serialize)]
struct TrackStats {
    pages: i64,
    log: Vec<String>,
}

#[tauri::command]
fn track_stats(state: State<AppState>, prefix: String, log: Option<String>) -> Res<TrackStats> {
    let root = state.root()?;
    let pages = with_index(&state, |ix| ix.count(&prefix))?;
    let log = match log {
        Some(rel) => vault::resolve(&root, &rel)
            .ok()
            .and_then(|p| fs::read_to_string(p).ok())
            .map(|t| vault::log_tail(&t, 6))
            .unwrap_or_default(),
        None => vec![],
    };
    Ok(TrackStats { pages, log })
}

/// Make a Track ready for Claude Code: point CLAUDE.md at AGENTS.md and stop
/// the agent from editing the sources folder. Never overwrites existing files.
#[tauri::command]
fn prepare_agent(state: State<AppState>, track_rel: String, schema: Option<String>, sources: Option<String>) -> Res<Vec<String>> {
    let root = state.root()?;
    let dir = vault::resolve(&root, &track_rel).map_err(err)?;
    let mut made = Vec::new();
    let claude_md = dir.join("CLAUDE.md");
    if let Some(schema) = schema.filter(|s| !s.ends_with("CLAUDE.md")) {
        if !claude_md.exists() {
            let name = relative_to(&track_rel, &schema);
            fs::write(
                &claude_md,
                format!("Follow the rules for this study track in @{name}.\n\nSources are read-only. Cite the source file and page when you answer.\nShared pages elsewhere in the vault, such as a concepts/ wiki, can be read too.\n"),
            )
            .map_err(err)?;
            made.push("CLAUDE.md".to_string());
        }
    }
    if let Some(src) = sources {
        let settings = dir.join(".claude").join("settings.json");
        if !settings.exists() {
            let local = src
                .strip_prefix(&format!("{track_rel}/"))
                .unwrap_or(&src)
                .to_string();
            // Sources and past papers are read-only; question banks are yours,
            // so the agent asks before changing them. Worked answers in
            // past-questions/solutions/ stay writable.
            let mut deny = vec![format!("Edit(./{local}/**)"), format!("Write(./{local}/**)")];
            if dir.join("past-questions").is_dir() {
                deny.push("Edit(./past-questions/*)".into());
                deny.push("Write(./past-questions/*)".into());
            }
            let body = serde_json::json!({
                "permissions": {
                    "deny": deny,
                    "ask": ["Edit(./questions/**)", "Write(./questions/**)"]
                }
            });
            fs::create_dir_all(settings.parent().unwrap()).map_err(err)?;
            fs::write(&settings, serde_json::to_string_pretty(&body).unwrap()).map_err(err)?;
            made.push(".claude/settings.json".to_string());
        }
    }
    Ok(made)
}

/// Path of `target` as seen from the folder `from` (both vault-relative).
fn relative_to(from: &str, target: &str) -> String {
    if from.is_empty() {
        return target.to_string();
    }
    if let Some(inside) = target.strip_prefix(&format!("{from}/")) {
        return inside.to_string();
    }
    let up = from.split('/').count();
    format!("{}{target}", "../".repeat(up))
}

/// Raw bytes of a vault file (PDFs, Word, PowerPoint, audio…).
#[tauri::command]
fn read_bytes(state: State<AppState>, rel: String) -> Res<tauri::ipc::Response> {
    let p = vault::resolve(&state.root()?, &rel).map_err(err)?;
    Ok(tauri::ipc::Response::new(fs::read(p).map_err(err)?))
}

/// Convert an office file (docx, pptx, xlsx, odt…) to PDF with LibreOffice,
/// cached in .rhetoric/cache. Returns the PDF's vault-relative path, or an
/// error if LibreOffice isn't installed.
#[tauri::command]
async fn convert_office(state: State<'_, AppState>, rel: String) -> Res<String> {
    let root = state.root()?;
    let src = vault::resolve(&root, &rel).map_err(err)?;
    tauri::async_runtime::spawn_blocking(move || office::to_pdf(&root, &src).map_err(err))
        .await
        .map_err(err)?
}

#[derive(Serialize)]
struct Skill {
    rel: String,
    folder: String,
    name: String,
    description: String,
    scope: String,
}

/// Agent skills: `.claude/skills/<name>/SKILL.md` at the vault root (shared by
/// every Track, since Claude Code loads skills from parent folders) and in the Track.
#[tauri::command]
fn list_skills(state: State<AppState>, track_rel: String) -> Res<Vec<Skill>> {
    let root = state.root()?;
    let mut out = Vec::new();
    let mut places = vec![(String::new(), "vault")];
    if !track_rel.is_empty() {
        places.push((track_rel.clone(), "track"));
    }
    for (base, scope) in places {
        let dir_rel = if base.is_empty() { ".claude/skills".to_string() } else { format!("{base}/.claude/skills") };
        let Ok(dir) = vault::resolve(&root, &dir_rel) else { continue };
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        let mut entries: Vec<_> = rd.flatten().filter(|e| e.path().join("SKILL.md").is_file()).collect();
        entries.sort_by_key(|e| e.file_name());
        for e in entries {
            let folder = e.file_name().to_string_lossy().to_string();
            let rel = format!("{dir_rel}/{folder}/SKILL.md");
            let text = fs::read_to_string(e.path().join("SKILL.md")).unwrap_or_default();
            let (name, description) = skill_meta(&text, &folder);
            out.push(Skill { rel, folder, name, description, scope: scope.into() });
        }
    }
    Ok(out)
}

fn skill_meta(text: &str, folder: &str) -> (String, String) {
    let mut name = folder.to_string();
    let mut desc = String::new();
    if let Some(rest) = text.strip_prefix("---\n") {
        if let Some(end) = rest.find("\n---") {
            for line in rest[..end].lines() {
                if let Some(v) = line.strip_prefix("name:") {
                    name = v.trim().trim_matches('"').to_string();
                } else if let Some(v) = line.strip_prefix("description:") {
                    desc = v.trim().trim_matches('"').to_string();
                }
            }
        }
    }
    (name, desc)
}

/// Remove one skill folder (only inside a .claude/skills folder).
#[tauri::command]
fn delete_skill(state: State<AppState>, rel: String) -> Res<()> {
    let root = state.root()?;
    let p = vault::resolve(&root, &rel).map_err(err)?;
    let dir = p.parent().ok_or_else(|| "bad path".to_string())?;
    if !dir.parent().is_some_and(|d| d.ends_with(".claude/skills")) {
        return Err("Only skill folders can be deleted here".into());
    }
    fs::remove_dir_all(dir).map_err(err)
}

/// Small always-on-top focus timer window (shares the clock via localStorage).
#[tauri::command]
fn open_timer_window(app: AppHandle) -> Res<()> {
    if let Some(w) = app.get_webview_window("timer") {
        let _ = w.show();
        return w.set_focus().map_err(err);
    }
    tauri::WebviewWindowBuilder::new(&app, "timer", tauri::WebviewUrl::App("index.html#timer".into()))
        .title("Focus timer")
        .inner_size(250.0, 150.0)
        .min_inner_size(180.0, 110.0)
        .always_on_top(true)
        .resizable(true)
        .build()
        .map(|_| ())
        .map_err(err)
}

/// A web window inside the app (Gemini, etc.). Sign-in is kept between runs.
/// Each label gets its own window, so every Track can have its own Gemini.
#[tauri::command]
fn open_web_window(app: AppHandle, label: String, url: String, title: String) -> Res<()> {
    let label: String = label.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '-' }).collect();
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.show();
        let _ = w.unminimize();
        return w.set_focus().map_err(err);
    }
    if !(url.starts_with("https://")) {
        return Err("Only https pages can be opened".into());
    }
    let parsed = url.parse().map_err(err)?;
    tauri::WebviewWindowBuilder::new(&app, label, tauri::WebviewUrl::External(parsed))
        .title(title)
        .inner_size(520.0, 820.0)
        .build()
        .map(|_| ())
        .map_err(err)
}

/// A web page (Gemini) shown inside the main window, laid over the agent panel.
/// Sites like Gemini refuse to load in an iframe, so this is a second native
/// webview placed at the panel's position. Sign-in is kept between runs.
#[tauri::command]
fn embed_web(app: AppHandle, label: String, url: String, x: f64, y: f64, w: f64, h: f64) -> Res<()> {
    let label: String = label.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '-' }).collect();
    let pos = tauri::LogicalPosition::new(x, y);
    let size = tauri::LogicalSize::new(w.max(1.0), h.max(1.0));
    // only one embedded page visible at a time
    for (l, wv) in app.webviews() {
        if l.starts_with("embed-") && l != label {
            let _ = wv.hide();
        }
    }
    if let Some(wv) = app.get_webview(&label) {
        wv.set_position(pos).map_err(err)?;
        wv.set_size(size).map_err(err)?;
        return wv.show().map_err(err);
    }
    if !url.starts_with("https://") {
        return Err("Only https pages can be opened".into());
    }
    let window = app.get_window("main").ok_or_else(|| "no main window".to_string())?;
    let builder = tauri::webview::WebviewBuilder::new(label, tauri::WebviewUrl::External(url.parse().map_err(err)?));
    window.add_child(builder, pos, size).map(|_| ()).map_err(err)
}

#[tauri::command]
fn embed_bounds(app: AppHandle, label: String, x: f64, y: f64, w: f64, h: f64) -> Res<()> {
    if let Some(wv) = app.get_webview(&label) {
        wv.set_position(tauri::LogicalPosition::new(x, y)).map_err(err)?;
        wv.set_size(tauri::LogicalSize::new(w.max(1.0), h.max(1.0))).map_err(err)?;
    }
    Ok(())
}

#[tauri::command]
fn embed_hide(app: AppHandle) {
    for (l, wv) in app.webviews() {
        if l.starts_with("embed-") {
            let _ = wv.hide();
        }
    }
}

#[tauri::command]
fn embed_reload(app: AppHandle, label: String, url: String) -> Res<()> {
    if let Some(wv) = app.get_webview(&label) {
        wv.navigate(url.parse().map_err(err)?).map_err(err)?;
    }
    Ok(())
}

/// Put text into the embedded Gemini page's prompt box (it is not sent; the user presses Enter).
/// Returns false if the embedded page isn't open.
#[tauri::command]
fn embed_insert_text(app: AppHandle, label: String, text: String) -> Res<bool> {
    let Some(wv) = app.get_webview(&label) else { return Ok(false) };
    let quoted = serde_json::to_string(&text).map_err(err)?;
    let js = format!(
        r#"(function(t){{
  var tries = 0;
  (function go(){{
    var box = document.querySelector('rich-textarea .ql-editor, div.ql-editor[contenteditable=true], [contenteditable=true][role=textbox], textarea');
    if (!box) {{ if (tries++ < 40) setTimeout(go, 250); return; }}
    box.focus();
    if (box.tagName === 'TEXTAREA') {{ box.value += t; box.dispatchEvent(new Event('input', {{bubbles:true}})); return; }}
    var sel = window.getSelection(); var r = document.createRange(); r.selectNodeContents(box); r.collapse(false); sel.removeAllRanges(); sel.addRange(r);
    if (!document.execCommand('insertText', false, t)) {{ box.textContent += t; box.dispatchEvent(new InputEvent('input', {{bubbles:true}})); }}
  }})();
}})({quoted});"#
    );
    wv.eval(&js).map_err(err)?;
    let _ = wv.set_focus();
    Ok(true)
}

/// Run Claude Code once, without a window, in a Track folder (daily auto-practice).
/// It may read, and write/edit files; no shell. Emits "auto-practice://done" with the result.
#[tauri::command]
fn agent_headless(app: AppHandle, state: State<AppState>, cwd: String, prompt: String, tag: String, agent: Option<String>, command: Option<String>) -> Res<()> {
    let dir = vault::resolve(&state.root()?, &cwd).map_err(err)?;
    let kind = agent.unwrap_or_else(|| "claude".into());
    let program = command.map(|c| c.trim().to_string()).filter(|c| !c.is_empty()).unwrap_or_else(|| match kind.as_str() {
        "opencode" => "opencode".into(),
        "antigravity" => "agy".into(),
        _ => "claude".into(),
    });
    // cmd.exe re-reads the line, so keep characters it treats specially out of the prompt.
    #[cfg(windows)]
    let prompt = prompt.replace('"', "'").replace(['<', '>'], "").replace(['&', '|', '^', '%', '\n'], " ");
    // Each CLI's one-shot mode, allowed to edit files in the Track but not to run commands.
    let (args, envs): (Vec<String>, Vec<(&str, &str)>) = match kind.as_str() {
        "opencode" => (
            vec!["run".into(), prompt.clone()],
            vec![("OPENCODE_PERMISSION", r#"{"edit":"allow","read":"allow","bash":"deny","webfetch":"deny","external_directory":"deny"}"#)],
        ),
        // agy -p runs in auto mode: edits inside the workspace are applied, other tools are refused.
        "antigravity" => (vec!["-p".into(), prompt.clone()], vec![]),
        "claude" => (
            ["-p", &prompt, "--permission-mode", "acceptEdits", "--allowedTools", "Read,Write,Edit,Glob,Grep", "--output-format", "text"].iter().map(|s| s.to_string()).collect(),
            vec![],
        ),
        other => return Err(format!("{other} has no background mode")),
    };
    std::thread::spawn(move || {
        #[cfg(windows)]
        let out = {
            use std::os::windows::process::CommandExt;
            std::process::Command::new("cmd").arg("/C").arg(&program).args(&args).envs(envs.iter().cloned()).current_dir(&dir).creation_flags(0x08000000).output()
        };
        #[cfg(not(windows))]
        let out = {
            let shell = std::env::var("SHELL").ok().filter(|s| !s.is_empty()).unwrap_or_else(|| "/bin/bash".into());
            let quoted: Vec<String> = args.iter().map(|a| format!("'{}'", a.replace('\'', "'\\''"))).collect();
            std::process::Command::new(shell).args(["-l", "-c", &format!("{program} {}", quoted.join(" "))]).envs(envs.iter().cloned()).current_dir(&dir).output()
        };
        let (ok, text) = match out {
            Ok(o) => (o.status.success(), String::from_utf8_lossy(if o.status.success() { &o.stdout } else { &o.stderr }).chars().rev().take(1500).collect::<String>().chars().rev().collect()),
            Err(e) => (false, e.to_string()),
        };
        let _ = app.emit("auto-practice://done", serde_json::json!({ "tag": tag, "ok": ok, "text": text }));
    });
    Ok(())
}

/// Start the phone writing-pad link; returns the URL to put in a QR code.
#[tauri::command]
fn ink_server_start(app: AppHandle, ink: State<ink_server::InkServer>) -> Res<String> {
    ink_server::start(&app, &ink)
}

#[tauri::command]
fn ink_server_stop(ink: State<ink_server::InkServer>) {
    ink_server::stop(&ink)
}

/// Write binary data (base64), e.g. a PNG of a handwritten page.
#[tauri::command]
fn write_base64(state: State<AppState>, rel: String, data: String) -> Res<()> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(data.as_bytes()).map_err(err)?;
    let p = vault::resolve(&state.root()?, &rel).map_err(err)?;
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(err)?;
    }
    fs::write(p, bytes).map_err(err)
}

/// Pages saved for an agent to read are thrown away after two days.
#[tauri::command]
fn clear_reading(state: State<AppState>) -> Res<()> {
    let dir = state.root()?.join(vault::APP_DIR).join("reading");
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let old = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|d| d > Duration::from_secs(2 * 86400));
        if old {
            let _ = if e.path().is_dir() { fs::remove_dir_all(e.path()) } else { fs::remove_file(e.path()) };
        }
    }
    Ok(())
}

/// Remove the last schedule draft, so that an agent can write a new file without having to read the old one first.
#[tauri::command]
fn clear_draft(state: State<AppState>) -> Res<()> {
    let p = vault::resolve(&state.root()?, ".rhetoric/schedule-draft.json").map_err(err)?;
    match fs::remove_file(p) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(err(e)),
        _ => Ok(()),
    }
}

/// Save a note as a web page to send to someone. The user picks the place; returns the path, or nothing if they closed the window.
#[tauri::command]
async fn save_shared(app: AppHandle, name: String, html: String) -> Res<Option<String>> {
    use tauri_plugin_dialog::DialogExt;
    let mut ask = app.dialog().file().set_title("Save the note to send").set_file_name(name).add_filter("Web page", &["html"]);
    if let Ok(dir) = app.path().download_dir().or_else(|_| app.path().home_dir()) {
        ask = ask.set_directory(dir);
    }
    let Some(picked) = ask.blocking_save_file() else { return Ok(None) };
    let mut path = picked.into_path().map_err(err)?;
    if path.extension().is_none() {
        path.set_extension("html");
    }
    fs::write(&path, html).map_err(err)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Read a text file anywhere on disk the user picked (e.g. a Google Takeout export).
#[tauri::command]
fn read_external(path: String) -> Res<String> {
    let meta = fs::metadata(&path).map_err(err)?;
    if meta.len() > 200 * 1024 * 1024 {
        return Err("That file is too large to import".into());
    }
    let bytes = fs::read(&path).map_err(err)?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

#[tauri::command]
fn open_external(app: AppHandle, state: State<AppState>, rel: String) -> Res<()> {
    let p = vault::resolve(&state.root()?, &rel).map_err(err)?;
    app.opener().open_path(p.to_string_lossy(), None::<&str>).map_err(err)
}

#[tauri::command]
fn abs_path(state: State<AppState>, rel: String) -> Res<String> {
    let p = vault::resolve(&state.root()?, &rel).map_err(err)?;
    Ok(p.to_string_lossy().to_string())
}

/// A vault folder passed on the command line (`rhetoric ~/Vault`), if any.
#[tauri::command]
fn startup_vault() -> Option<String> {
    std::env::args()
        .skip(1)
        .find(|a| !a.starts_with('-') && std::path::Path::new(a).is_dir())
}

#[tauri::command]
fn pty_spawn(app: AppHandle, state: State<AppState>, ptys: State<pty::Ptys>, id: String, cwd: String, command: Option<String>, cols: u16, rows: u16) -> Res<()> {
    let dir = vault::resolve(&state.root()?, &cwd).map_err(err)?;
    pty::spawn(&app, &ptys, id, &dir, command, cols, rows).map_err(err)
}

#[tauri::command]
fn pty_write(ptys: State<pty::Ptys>, id: String, data: String) -> Res<()> {
    pty::write(&ptys, &id, &data).map_err(err)
}

#[tauri::command]
fn pty_resize(ptys: State<pty::Ptys>, id: String, cols: u16, rows: u16) -> Res<()> {
    pty::resize(&ptys, &id, cols, rows).map_err(err)
}

#[tauri::command]
fn pty_kill(ptys: State<pty::Ptys>, id: String) {
    pty::kill(&ptys, &id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState::default())
        .manage(pty::Ptys::default())
        .manage(ink_server::InkServer::default())
        .manage(voice::Voice::default())
        .manage(updates::Updates::default())
        .invoke_handler(tauri::generate_handler![
            open_vault,
            rescan,
            create_track,
            voice_status,
            voice_download,
            voice_start,
            voice_stop,
            voice_cancel,
            voice_speak,
            voice_quiet,
            voice_speaking,
            import_files,
            list_dirs,
            set_tracks,
            cards,
            graph,
            save_track_settings,
            list_tree,
            read_text,
            read_board,
            clear_board,
            list_sims,
            tutorial_pages,
            list_tutorials,
            delete_tutorial,
            delete_sim,
            write_text,
            history,
            history_text,
            history_deleted,
            history_restore,
            read_bytes,
            convert_office,
            list_skills,
            delete_skill,
            open_timer_window,
            open_web_window,
            ink_server_start,
            ink_server_stop,
            write_base64,
            clear_draft,
            clear_reading,
            save_shared,
            updates::update_check,
            updates::update_download,
            updates::update_install,
            embed_web,
            embed_bounds,
            embed_hide,
            embed_reload,
            embed_insert_text,
            agent_headless,
            read_external,
            create_note,
            search,
            backlinks,
            resolve_link,
            recent,
            track_stats,
            prepare_agent,
            open_external,
            abs_path,
            startup_vault,
            pty_spawn,
            pty_write,
            pty_resize,
            pty_kill
        ])
        .on_window_event(|w, e| {
            if let (tauri::WindowEvent::Destroyed, "main") = (e, w.label()) {
                pty::kill_all(&w.state::<pty::Ptys>());
                voice::cancel(&w.state::<voice::Voice>());
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Rhetoric");
}

#[cfg(test)]
mod tests {
    use super::relative_to;

    #[test]
    fn relative_paths() {
        assert_eq!(relative_to("", "SCHEMA.md"), "SCHEMA.md");
        assert_eq!(relative_to("sem-1/env-110", "SCHEMA.md"), "../../SCHEMA.md");
        assert_eq!(relative_to("Maths", "Maths/AGENTS.md"), "AGENTS.md");
    }
}
