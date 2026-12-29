//! The phone link. A small web server on the laptop's Wi-Fi address serves two pages:
//! a writing pad, whose strokes are shown live in the Ink tab, and a camera page, whose
//! photo of a paper answer lands in the question on screen. The photo is only ever kept
//! on the laptop. A random token in the link keeps other devices out.

use crate::vault::APP_DIR;
use std::io::Read;
use std::net::{IpAddr, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::path::PathBuf;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

const PAGE: &str = include_str!("ink_phone.html");
const CAMERA: &str = include_str!("snap_phone.html");
/// Photos of paper answers, inside the app's own folder in the vault.
pub const SNAPS: &str = "snaps";
const BIGGEST: u64 = 12_000_000;

/// The question a photo is for: `id` is "quiz|<file>|<question>", the rest is shown on the phone.
#[derive(Clone, serde::Serialize, serde::Deserialize)]
pub struct Target {
    id: String,
    label: String,
    text: String,
    photos: u32,
}
impl Target {
    /// Another question of the same quiz is fine: the reader went on before the photo arrived.
    fn takes(&self, id: &str) -> bool {
        let whole = |s: &str| s.rsplit_once('|').map(|(a, _)| a.to_string());
        whole(id).is_some() && whole(id) == whole(&self.id)
    }
}

#[derive(Default)]
pub struct InkServer {
    inner: Mutex<Option<Running>>,
    target: Arc<Mutex<Option<(Target, PathBuf)>>>,
}

struct Running {
    port: u16,
    token: String,
    stop: Arc<AtomicBool>,
    server: Arc<tiny_http::Server>,
}

/// The laptop's address on the local network (no packets are sent).
fn lan_ip() -> Option<IpAddr> {
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("192.168.1.1:80").ok()?;
    let ip = s.local_addr().ok()?.ip();
    (!ip.is_loopback()).then_some(ip)
}

fn token() -> String {
    let mut bytes = [0u8; 12];
    if let Ok(mut f) = std::fs::File::open("/dev/urandom") {
        let _ = f.read_exact(&mut bytes);
    } else {
        // Windows: RandomState is keyed from the OS random source.
        use std::hash::{BuildHasher, Hasher};
        for (i, chunk) in bytes.chunks_mut(8).enumerate() {
            let mut h = std::collections::hash_map::RandomState::new().build_hasher();
            h.write_usize(i);
            let v = h.finish().to_le_bytes();
            chunk.copy_from_slice(&v[..chunk.len()]);
        }
    }
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Which question a photo is for, and the vault it goes to.
pub fn aim(state: &InkServer, target: Option<(Target, PathBuf)>) {
    *state.target.lock().unwrap() = target;
}

/// Keep a photo in the vault's app folder. Returns its path in the vault.
fn keep_photo(vault: &std::path::Path, bytes: &[u8]) -> std::io::Result<String> {
    let dir = vault.join(APP_DIR).join(SNAPS);
    std::fs::create_dir_all(&dir)?;
    let ms = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    let name = format!("{ms}.jpg");
    std::fs::write(dir.join(&name), bytes)?;
    Ok(format!("{APP_DIR}/{SNAPS}/{name}"))
}

/// Throw away photos: the ones named, or everything older than a day that isn't in `keep`.
pub fn clear_photos(vault: &std::path::Path, these: Option<Vec<String>>, keep: Vec<String>) {
    for e in std::fs::read_dir(vault.join(APP_DIR).join(SNAPS)).into_iter().flatten().flatten() {
        let rel = format!("{APP_DIR}/{SNAPS}/{}", e.file_name().to_string_lossy());
        let old = || e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|d| d > Duration::from_secs(86400));
        if these.as_ref().map_or_else(|| !keep.contains(&rel) && old(), |t| t.contains(&rel)) {
            let _ = std::fs::remove_file(e.path());
        }
    }
}

fn param(query: &str, key: &str) -> Option<String> {
    let v = query.split('&').find_map(|kv| kv.strip_prefix(key)?.strip_prefix('='))?;
    let b = v.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        let hex = (b[i] == b'%').then(|| b.get(i + 1..i + 3)).flatten().and_then(|h| u8::from_str_radix(std::str::from_utf8(h).ok()?, 16).ok());
        out.push(hex.unwrap_or(b[i]));
        i += if hex.is_some() { 3 } else { 1 };
    }
    String::from_utf8(out).ok()
}

/// The link for the phone. The address is looked up each time: the laptop may have moved to another network.
pub fn start(app: &AppHandle, state: &InkServer) -> Result<String, String> {
    let mut guard = state.inner.lock().unwrap();
    let ip = lan_ip().ok_or("This laptop isn't on a network. Connect to Wi-Fi first.")?;
    if let Some(r) = guard.as_ref() {
        return Ok(format!("http://{ip}:{}/?t={}", r.port, r.token));
    }
    let mut server = None;
    let mut port = 0;
    for p in 8765..8785 {
        if let Ok(s) = tiny_http::Server::http(("0.0.0.0", p)) {
            server = Some(s);
            port = p;
            break;
        }
    }
    let server = Arc::new(server.ok_or("No free port for the phone link")?);
    let tok = token();
    let url = format!("http://{ip}:{port}/?t={tok}");
    let stop = Arc::new(AtomicBool::new(false));
    let (srv, stop2, app2, tok2, target) = (server.clone(), stop.clone(), app.clone(), tok.clone(), state.target.clone());
    thread::spawn(move || {
        for mut req in srv.incoming_requests() {
            if stop2.load(Ordering::Relaxed) {
                break;
            }
            let full = req.url().to_string();
            let (path, query) = full.split_once('?').unwrap_or((&full, ""));
            let ok = query.split('&').any(|kv| kv == format!("t={tok2}"));
            let respond = |req: tiny_http::Request, code: u16, body: &str, ctype: &str| {
                let h = tiny_http::Header::from_bytes(&b"Content-Type"[..], ctype.as_bytes()).unwrap();
                let fresh = tiny_http::Header::from_bytes(&b"Cache-Control"[..], &b"no-store"[..]).unwrap();
                let _ = req.respond(tiny_http::Response::from_string(body).with_status_code(code).with_header(h).with_header(fresh));
            };
            if !ok {
                respond(req, 403, "This link has expired. Scan the QR code in Rhetoric again.", "text/plain; charset=utf-8");
                continue;
            }
            match (req.method(), path) {
                (tiny_http::Method::Get, "/") => respond(req, 200, PAGE, "text/html; charset=utf-8"),
                (tiny_http::Method::Post, "/event") => {
                    let mut body = String::new();
                    if req.as_reader().take(2_000_000).read_to_string(&mut body).is_ok() {
                        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&body) {
                            let _ = app2.emit("ink://phone", v);
                        }
                    }
                    respond(req, 200, "ok", "text/plain");
                }
                (tiny_http::Method::Get, "/snap") => respond(req, 200, CAMERA, "text/html; charset=utf-8"),
                (tiny_http::Method::Get, "/now") => {
                    let now = target.lock().unwrap().as_ref().map(|(t, _)| t.clone());
                    let _ = app2.emit("ink://phone", serde_json::json!({ "type": "camera" }));
                    respond(req, 200, &serde_json::to_string(&now).unwrap_or_else(|_| "null".into()), "application/json");
                }
                (tiny_http::Method::Post, "/photo") => {
                    let id = param(query, "q").unwrap_or_default();
                    let vault = target.lock().unwrap().as_ref().filter(|(t, _)| t.takes(&id)).map(|(_, v)| v.clone());
                    let mut bytes = Vec::new();
                    let read = req.as_reader().take(BIGGEST + 1).read_to_end(&mut bytes);
                    let (code, say) = match vault {
                        None => (409, "That question isn't open on your laptop any more."),
                        Some(_) if read.is_err() || bytes.len() as u64 > BIGGEST || !bytes.starts_with(&[0xff, 0xd8, 0xff]) => (400, "The photo didn't arrive in one piece. Try again."),
                        Some(v) => match keep_photo(&v, &bytes) {
                            Ok(rel) => {
                                let _ = app2.emit("ink://phone", serde_json::json!({ "type": "photo", "id": id, "rel": rel }));
                                (200, "ok")
                            }
                            Err(_) => (500, "Your laptop couldn't keep the photo. Is its disk full?"),
                        },
                    };
                    respond(req, code, say, "text/plain; charset=utf-8");
                }
                _ => respond(req, 404, "not found", "text/plain"),
            }
        }
    });
    let _ = app.emit("ink://phone", serde_json::json!({ "type": "server", "url": url }));
    *guard = Some(Running { port, token: tok, stop, server });
    Ok(url)
}

pub fn stop(state: &InkServer) {
    if let Some(r) = state.inner.lock().unwrap().take() {
        r.stop.store(true, Ordering::Relaxed);
        r.server.unblock();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_photo_goes_to_the_quiz_that_is_open() {
        let t = Target { id: "quiz|sem-1/a quiz.md|Q2".into(), label: String::new(), text: String::new(), photos: 0 };
        assert!(t.takes("quiz|sem-1/a quiz.md|Q1"));
        assert!(!t.takes("quiz|sem-1/other.md|Q1"));
        assert!(!t.takes(""));
        assert_eq!(param("t=1&q=quiz%7Ca%20b.md%7CQ1", "q").as_deref(), Some("quiz|a b.md|Q1"));
        assert_eq!(param("q=100%&t=1", "q").as_deref(), Some("100%"));
        assert_eq!(param("t=1", "q"), None);
    }

    #[test]
    fn photos_are_thrown_away_by_name() {
        let v = std::env::temp_dir().join(format!("rhetoric-snaps-{}", std::process::id()));
        let a = keep_photo(&v, b"one").unwrap();
        std::thread::sleep(Duration::from_millis(3));
        let b = keep_photo(&v, b"two").unwrap();
        clear_photos(&v, None, vec![]); // both are new
        assert!(v.join(&a).exists() && v.join(&b).exists());
        clear_photos(&v, Some(vec![a.clone(), "../../etc/passwd".into()]), vec![]);
        assert!(!v.join(&a).exists() && v.join(&b).exists());
        std::fs::remove_dir_all(&v).unwrap();
    }
}
