//! Terminal sessions for the Agent panel. Each session runs the user's login
//! shell inside a Track folder and starts an agent CLI (Claude Code, Antigravity)
//! that signs in with the user's own account, so the app never handles API keys.

use anyhow::{anyhow, Result};
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

pub struct Session {
    writer: Box<dyn Write + Send>,
    master: Box<dyn MasterPty + Send>,
    child: Box<dyn Child + Send + Sync>,
    run: u64, // tells a restarted terminal from the one it replaced
}

static RUNS: AtomicU64 = AtomicU64::new(1);

#[derive(Default)]
pub struct Ptys(pub Mutex<HashMap<String, Session>>);

#[derive(Serialize, Clone)]
struct Data {
    id: String,
    data: String,
}

/// Split off the longest valid UTF-8 prefix, keeping an incomplete trailing
/// sequence for the next read so multi-byte characters are never broken.
fn take_utf8(buf: &mut Vec<u8>) -> String {
    match std::str::from_utf8(buf) {
        Ok(s) => {
            let s = s.to_string();
            buf.clear();
            s
        }
        Err(e) => {
            let valid = e.valid_up_to();
            let cut = if e.error_len().is_none() { valid } else { buf.len() };
            let s = String::from_utf8_lossy(&buf[..cut]).to_string();
            buf.drain(..cut);
            s
        }
    }
}

#[cfg(not(windows))]
fn user_shell() -> String {
    std::env::var("SHELL").ok().filter(|s| !s.is_empty()).unwrap_or_else(|| "/bin/bash".into())
}

/// Windows: PowerShell. The command runs first, then the shell stays open in the folder.
#[cfg(windows)]
fn shell_command(command: Option<&str>) -> CommandBuilder {
    let mut cmd = CommandBuilder::new("powershell.exe");
    // npm starts its programs through small scripts, which Windows refuses to run unless told otherwise.
    // This holds for this one window only; a rule set by the computer's owner still wins.
    cmd.args(["-NoLogo", "-NoExit", "-ExecutionPolicy", "RemoteSigned"]);
    if let Some(c) = command {
        cmd.args(["-Command", &format!("{c}; Write-Host -NoNewline \"$([char]27)]777;rhetoric-agent-left$([char]7)\"")]);
    }
    cmd
}

#[cfg(not(windows))]
fn shell_command(command: Option<&str>) -> CommandBuilder {
    let shell = user_shell();
    let mut cmd = CommandBuilder::new(&shell);
    // A login shell picks up the PATH from ~/.bashrc / ~/.profile, where
    // installers put `claude` and other CLIs. When the agent exits, the user
    // is left in a shell in the same Track folder.
    match command {
        Some(c) => {
            cmd.args(["-l", "-c", &format!("{c}; printf '\\033]777;rhetoric-agent-left\\007'; exec {shell} -l")]);
        }
        None => {
            cmd.arg("-l");
        }
    }
    cmd.env("PATH", crate::agents::path());
    cmd
}

pub fn spawn(
    app: &AppHandle,
    ptys: &Ptys,
    id: String,
    cwd: &Path,
    command: Option<String>,
    cols: u16,
    rows: u16,
) -> Result<()> {
    kill(ptys, &id);
    let pair = native_pty_system().openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })?;
    let mut cmd = shell_command(command.as_deref().map(str::trim).filter(|c| !c.is_empty()));
    cmd.cwd(cwd);
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    let child = pair.slave.spawn_command(cmd)?;
    drop(pair.slave);
    let mut reader = pair.master.try_clone_reader()?;
    let writer = pair.master.take_writer()?;

    let run = RUNS.fetch_add(1, Ordering::Relaxed);
    let app2 = app.clone();
    let id2 = id.clone();
    std::thread::spawn(move || {
        let mut chunk = [0u8; 8192];
        let mut pending: Vec<u8> = Vec::new();
        loop {
            match reader.read(&mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    pending.extend_from_slice(&chunk[..n]);
                    let s = take_utf8(&mut pending);
                    if !s.is_empty() {
                        let _ = app2.emit("pty://data", Data { id: id2.clone(), data: s });
                    }
                }
            }
        }
        // After a restart the old terminal's end must not mark the new one as ended.
        let replaced = app2.state::<Ptys>().0.lock().unwrap().get(&id2).is_some_and(|s| s.run != run);
        if !replaced {
            let _ = app2.emit("pty://exit", id2);
        }
    });

    ptys.0
        .lock()
        .unwrap()
        .insert(id, Session { writer, master: pair.master, child, run });
    Ok(())
}

pub fn write(ptys: &Ptys, id: &str, data: &str) -> Result<()> {
    let mut map = ptys.0.lock().unwrap();
    let s = map.get_mut(id).ok_or_else(|| anyhow!("no terminal {id}"))?;
    s.writer.write_all(data.as_bytes())?;
    s.writer.flush()?;
    Ok(())
}

pub fn resize(ptys: &Ptys, id: &str, cols: u16, rows: u16) -> Result<()> {
    let map = ptys.0.lock().unwrap();
    if let Some(s) = map.get(id) {
        s.master.resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })?;
    }
    Ok(())
}

pub fn kill(ptys: &Ptys, id: &str) {
    if let Some(mut s) = ptys.0.lock().unwrap().remove(id) {
        let _ = s.child.kill();
    }
}

pub fn kill_all(ptys: &Ptys) {
    for (_, mut s) in ptys.0.lock().unwrap().drain() {
        let _ = s.child.kill();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn utf8_split_is_kept() {
        let mut b = "é".as_bytes().to_vec();
        let tail = b.pop().unwrap();
        b.insert(0, b'a');
        assert_eq!(take_utf8(&mut b), "a");
        b.push(tail);
        assert_eq!(take_utf8(&mut b), "é");
        assert!(b.is_empty());
    }
}
