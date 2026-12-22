//! Phone as a writing pad. A small web server on the laptop's Wi-Fi address
//! serves a drawing page; strokes drawn on the phone are sent back and shown
//! live in the Ink tab. A random token in the link keeps other devices out.

use std::io::Read;
use std::net::{IpAddr, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use tauri::{AppHandle, Emitter};

const PAGE: &str = include_str!("ink_phone.html");

#[derive(Default)]
pub struct InkServer {
    inner: Mutex<Option<Running>>,
}

struct Running {
    url: String,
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

pub fn start(app: &AppHandle, state: &InkServer) -> Result<String, String> {
    let mut guard = state.inner.lock().unwrap();
    if let Some(r) = guard.as_ref() {
        return Ok(r.url.clone());
    }
    let ip = lan_ip().ok_or("This laptop isn't on a network. Connect to Wi-Fi first.")?;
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
    let (srv, stop2, app2, tok2) = (server.clone(), stop.clone(), app.clone(), tok.clone());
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
                let _ = req.respond(tiny_http::Response::from_string(body).with_status_code(code).with_header(h));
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
                _ => respond(req, 404, "not found", "text/plain"),
            }
        }
    });
    let _ = app.emit("ink://phone", serde_json::json!({ "type": "server", "url": url }));
    *guard = Some(Running { url: url.clone(), stop, server });
    Ok(url)
}

pub fn stop(state: &InkServer) {
    if let Some(r) = state.inner.lock().unwrap().take() {
        r.stop.store(true, Ordering::Relaxed);
        r.server.unblock();
    }
}
