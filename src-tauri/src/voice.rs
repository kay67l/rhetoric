//! Voice: hand the microphone to the separate voice program, which turns speech
//! into text on this computer with whisper.cpp (no API keys, nothing sent
//! anywhere), and read replies aloud.
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::RecvTimeoutError;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

pub const MODEL_FILE: &str = "ggml-base.en.bin";
const MODEL_URL: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin";

#[derive(Default)]
pub struct Voice {
    ear: Mutex<Option<Child>>, // the voice program while it listens
    turn: AtomicU64,           // counts recordings, so a dropped one can't answer
    speaker: Mutex<Option<Child>>,
}

#[derive(Serialize, Clone)]
pub struct ModelStatus {
    pub ready: bool,
    pub path: String,
}

pub fn model_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("models");
    Ok(dir.join(MODEL_FILE))
}

pub fn status(app: &AppHandle) -> Result<ModelStatus, String> {
    let p = model_path(app)?;
    Ok(ModelStatus { ready: p.is_file(), path: p.to_string_lossy().to_string() })
}

/// Download the speech model (about 140 MB, once), with progress events.
pub fn download(app: AppHandle) -> Result<(), String> {
    let path = model_path(&app)?;
    std::thread::spawn(move || {
        let res = (|| -> Result<(), String> {
            std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
            let resp = ureq::get(MODEL_URL).call().map_err(|e| e.to_string())?;
            let total: u64 = resp.headers().get("content-length").and_then(|v| v.to_str().ok()).and_then(|v| v.parse().ok()).unwrap_or(0);
            let tmp = path.with_extension("part");
            let mut out = std::fs::File::create(&tmp).map_err(|e| e.to_string())?;
            let mut body = resp.into_body();
            let mut reader = body.as_reader();
            let mut buf = vec![0u8; 1 << 16];
            let (mut done, mut last) = (0u64, Instant::now());
            loop {
                let n = reader.read(&mut buf).map_err(|e| e.to_string())?;
                if n == 0 {
                    break;
                }
                out.write_all(&buf[..n]).map_err(|e| e.to_string())?;
                done += n as u64;
                if last.elapsed() > Duration::from_millis(300) {
                    last = Instant::now();
                    let _ = app.emit("voice://download", serde_json::json!({ "done": done, "total": total }));
                }
            }
            out.flush().map_err(|e| e.to_string())?;
            if done < 10_000_000 {
                return Err("The download was cut short. Try again.".into());
            }
            std::fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
            Ok(())
        })();
        let _ = app.emit("voice://download", serde_json::json!({ "finished": true, "error": res.err() }));
    });
    Ok(())
}

/// The voice programs that can run here, best first (see voice/ and scripts/build-voice.mjs).
fn ears() -> Vec<PathBuf> {
    #[cfg(target_arch = "x86_64")]
    let fast = is_x86_feature_detected!("avx2") && is_x86_feature_detected!("fma") && is_x86_feature_detected!("f16c") && is_x86_feature_detected!("bmi2");
    #[cfg(not(target_arch = "x86_64"))]
    let fast = true;
    let dir = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.to_path_buf())).unwrap_or_default();
    let mut names = vec!["rhetoric-voice-basic"];
    if fast {
        names.insert(0, "rhetoric-voice");
    }
    names.iter().map(|n| dir.join(format!("{n}{}", std::env::consts::EXE_SUFFIX))).filter(|p| p.is_file()).collect()
}

/// Start listening, in a separate program: whatever happens to the sound driver
/// or the speech engine, the app stays open. Ends by itself after a pause in
/// speech (or when `stop` is called), then emits `voice://text`.
///
/// With `long` it goes on through pauses until `stop`, for explaining a whole
/// topic, and tells its news as `explain://…` with a `part` for every few sentences.
pub fn start(app: AppHandle, v: &Voice, long: bool) -> Result<(), String> {
    let (job, channel) = if long { ("explain", "explain") } else { ("listen", "voice") };
    let model = model_path(&app)?;
    if !model.is_file() {
        return Err("The speech model isn't downloaded yet.".into());
    }
    let ears = ears();
    if ears.is_empty() {
        return Err("Rhetoric's voice program is missing. Installing Rhetoric again puts it back.".into());
    }
    cancel(v);
    let turn = v.turn.load(Ordering::SeqCst);
    std::thread::spawn(move || {
        let v = app.state::<Voice>();
        let current = || v.turn.load(Ordering::SeqCst) == turn;
        let mut why = String::new();
        // The best program first, then the plainer one, then the best once more.
        let tries: Vec<_> = ears.iter().chain(ears.first()).collect();
        for (i, ear) in tries.iter().enumerate() {
            let listening = AtomicBool::new(false);
            let end = hear(ear, job, &model, &v.ear, current, |event, value| {
                if value == "listening" {
                    listening.store(true, Ordering::SeqCst);
                }
                let _ = app.emit(&format!("{channel}://{event}"), value);
            });
            match end {
                _ if !current() => return, // stopped, or a newer turn took over
                Ok(()) => return,
                Err(e) => why = e,
            }
            // It stopped by itself. Start another one, and say so if words were lost.
            if listening.load(Ordering::SeqCst) && i + 1 < tries.len() {
                let _ = app.emit(&format!("{channel}://again"), ());
            }
        }
        let _ = app.emit(&format!("{channel}://error"), format!("Voice stopped working on this computer ({why}). The rest of Rhetoric is fine. You can try again."));
    });
    Ok(())
}

/// How long the program may say nothing at all. While it listens it reports the
/// loudness many times a second; opening a wireless microphone and turning a
/// long answer into text take longer.
const QUIET: Duration = Duration::from_secs(180);

/// Runs one voice program and passes on what it reports. An error means that it
/// ended, or hung, without giving an answer. It is always gone afterwards.
fn hear(ear: &Path, job: &str, model: &Path, slot: &Mutex<Option<Child>>, current: impl Fn() -> bool, emit: impl Fn(&str, Value)) -> Result<(), String> {
    let mut cmd = Command::new(ear);
    cmd.arg(job).arg(model).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut cmd, 0x0800_0000); // no console window
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    let out = child.stdout.take().ok_or("no output")?;
    let id = child.id();
    {
        let mut s = slot.lock().unwrap();
        if !current() {
            let _ = child.kill(); // dropped while it was starting
            let _ = child.wait();
            return Ok(());
        }
        *s = Some(child);
    }
    let (tx, lines) = std::sync::mpsc::channel();
    std::thread::spawn(move || BufReader::new(out).lines().map_while(Result::ok).try_for_each(|l| tx.send(l)));
    let mut answered = false;
    let hung = loop {
        match lines.recv_timeout(QUIET) {
            Ok(line) => {
                let Ok(Value::Object(o)) = serde_json::from_str::<Value>(&line) else { continue };
                for (k, value) in o {
                    answered |= k == "text" || k == "error";
                    if current() {
                        emit(&k, value);
                    }
                }
            }
            Err(e) => break e == RecvTimeoutError::Timeout,
        }
    };
    // Collect it, so that no dead program is left behind.
    let mine = {
        let mut s = slot.lock().unwrap();
        if s.as_ref().is_some_and(|c| c.id() == id) { s.take() } else { None }
    };
    if let Some(mut c) = mine {
        let _ = c.kill();
        let _ = c.wait();
    }
    match (answered, hung) {
        (true, _) => Ok(()),
        (_, true) => Err("the speech engine stopped answering".into()),
        _ => Err("the speech engine closed unexpectedly".into()),
    }
}

/// Finish the recording now and use what was said.
pub fn stop(v: &Voice) {
    if let Some(input) = v.ear.lock().unwrap().as_mut().and_then(|c| c.stdin.as_mut()) {
        let _ = input.write_all(b"stop\n").and_then(|_| input.flush());
    }
}

/// Drop the recording: nothing is sent.
pub fn cancel(v: &Voice) {
    v.turn.fetch_add(1, Ordering::SeqCst);
    if let Some(mut c) = v.ear.lock().unwrap().take() {
        let _ = c.kill();
        let _ = c.wait();
    }
}

/// Read text aloud with the system's speech (Linux: speech-dispatcher or espeak-ng).
pub fn speak(v: &Voice, text: &str) -> Result<(), String> {
    stop_speaking(v);
    let tries: &[(&str, &[&str])] = &[("spd-say", &["-w", "-r", "-5"]), ("espeak-ng", &["-s", "165"]), ("espeak", &["-s", "165"])];
    for (cmd, args) in tries {
        if let Ok(c) = Command::new(cmd).args(*args).arg(text).spawn() {
            *v.speaker.lock().unwrap() = Some(c);
            return Ok(());
        }
    }
    Err("No text-to-speech found. On Fedora: sudo dnf install espeak-ng".into())
}

pub fn stop_speaking(v: &Voice) {
    if let Some(mut c) = v.speaker.lock().unwrap().take() {
        let _ = c.kill();
        let _ = c.wait();
    }
    if let Ok(mut c) = Command::new("spd-say").arg("-C").stdout(Stdio::null()).stderr(Stdio::null()).spawn() {
        std::thread::spawn(move || c.wait());
    }
}

pub fn speaking(v: &Voice) -> bool {
    let mut g = v.speaker.lock().unwrap();
    match g.as_mut() {
        Some(c) => matches!(c.try_wait(), Ok(None)),
        None => false,
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn fake_ear(name: &str, body: &str) -> (Result<(), String>, Vec<(String, Value)>) {
        let p = std::env::temp_dir().join(format!("rhetoric-ear-{}-{name}", std::process::id()));
        std::fs::write(&p, format!("#!/bin/sh\n{body}\n")).unwrap();
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
        let (seen, slot) = (Mutex::new(vec![]), Mutex::new(None));
        let res = hear(&p, "listen", Path::new("model"), &slot, || true, |e, v| seen.lock().unwrap().push((e.to_string(), v)));
        assert!(slot.lock().unwrap().is_none(), "the program must be collected");
        let _ = std::fs::remove_file(&p);
        (res, seen.into_inner().unwrap())
    }

    #[test]
    fn passes_on_what_was_said() {
        let (res, seen) = fake_ear("ok", r#"echo '{"state":"listening"}'; echo noise; echo '{"text":"hello"}'"#);
        assert!(res.is_ok());
        assert_eq!(seen, vec![("state".into(), "listening".into()), ("text".into(), "hello".into())]);
    }

    #[test]
    fn survives_a_crash_in_the_speech_engine() {
        let (res, seen) = fake_ear("crash", r#"echo '{"state":"listening"}'; kill -ILL $$"#);
        assert!(res.is_err());
        assert_eq!(seen.len(), 1);
    }
}
