//! Rhetoric's ears. A small program of its own, so that a fault in a sound
//! driver or in the speech engine can never close the app.
//!
//!   rhetoric-voice listen <model>            microphone -> text
//!   rhetoric-voice explain <model>           the same, but through pauses, until "stop"
//!   rhetoric-voice transcribe <model> <wav>  16-bit WAV -> text (for testing)
//!
//! It prints one JSON object per line: {"mic":"its name"}, {"state":"listening"}
//! once sound really arrives, {"level":0.4}, {"state":"thinking"}, then
//! {"text":"…"} or {"error":"…"}. "explain" also gives {"part":"…"} for every
//! few sentences while the person goes on talking.
//! "stop" on stdin ends the recording early; a closed stdin ends the program.
mod mic;

use std::io::{BufRead, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, mpsc};
use std::time::{Duration, Instant};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

const RATE: u32 = 16_000;

fn say(v: serde_json::Value) {
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{v}");
    let _ = out.flush();
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let res = match a.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        ["listen", model] => listen(model),
        ["explain", model] => explain(model),
        ["transcribe", model, wav] => load(model).and_then(|c| transcribe(&c, &read_wav(wav)?)),
        _ => Err("usage: rhetoric-voice listen <model> | explain <model> | transcribe <model> <wav>".into()),
    };
    match res {
        Ok(text) => say(serde_json::json!({ "text": text })),
        Err(e) => {
            say(serde_json::json!({ "error": e }));
            std::process::exit(1);
        }
    }
}

/// Set once "stop" arrives.
fn stop_button() -> Arc<AtomicBool> {
    let stop = Arc::new(AtomicBool::new(false));
    let s2 = stop.clone();
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines() {
            match line {
                Ok(l) if l.trim() == "stop" => s2.store(true, Ordering::SeqCst),
                Ok(_) => {}
                Err(_) => break,
            }
        }
        std::process::exit(0); // the app is gone or no longer interested
    });
    stop
}

fn listen(model: &str) -> Result<String, String> {
    let stop = stop_button();
    // The model loads while the person is already talking.
    let m = model.to_string();
    let loading = std::thread::spawn(move || load(&m));
    let (samples, rate) = record(&stop)?;
    say(serde_json::json!({ "state": "thinking" }));
    let ctx = loading.join().map_err(|_| "The speech model couldn't be loaded.".to_string())??;
    transcribe(&ctx, &resample(&samples, rate, RATE))
}

/// Someone explains a whole topic, with pauses to think. Each stretch of speech
/// is turned into text while they go on.
fn explain(model: &str) -> Result<String, String> {
    const LONGEST: Duration = Duration::from_secs(20 * 60);
    const GIVE_UP: Duration = Duration::from_secs(120); // nobody is talking any more
    let stop = stop_button();
    let (send, stretches) = mpsc::channel::<Vec<f32>>();
    let m = model.to_string();
    let writer = std::thread::spawn(move || -> Result<String, String> {
        let ctx = load(&m)?;
        let mut all: Vec<String> = vec![];
        for pcm in stretches {
            let text = transcribe(&ctx, &pcm)?;
            if text.chars().any(char::is_alphanumeric) {
                say(serde_json::json!({ "part": text }));
                all.push(text);
            }
        }
        Ok(all.join(" "))
    });

    let mic = mic::open(|name| say(serde_json::json!({ "mic": name })))?;
    let rate = mic.rate;
    let from = wake_up(&mic, &stop);
    while mic.sound.lock().unwrap().len() < from && !stop.load(Ordering::SeqCst) {
        std::thread::sleep(Duration::from_millis(20)); // the click is still coming in
    }
    {
        let mut b = mic.sound.lock().unwrap();
        let n = from.min(b.len());
        b.drain(..n);
    }
    say(serde_json::json!({ "state": "listening" }));
    let slice = (rate / 12).max(1) as usize;
    let time = Duration::from_secs_f32(slice as f32 / rate as f32);
    let (started, mut last_sound, mut last_word) = (Instant::now(), Instant::now(), Instant::now());
    let (mut ear, mut peak, mut spoke) = (Ear::new(), 0f32, false);
    let mut stretch: Vec<f32> = vec![];
    let mut lost = false;
    while !stop.load(Ordering::SeqCst) && started.elapsed() < LONGEST && last_word.elapsed() < GIVE_UP {
        std::thread::sleep(Duration::from_millis(40));
        loop {
            let part: Vec<f32> = {
                let mut b = mic.sound.lock().unwrap();
                if b.len() < slice {
                    break;
                }
                b.drain(..slice).collect()
            };
            last_sound = Instant::now();
            let rms = (part.iter().map(|s| s * s).sum::<f32>() / slice as f32).sqrt();
            peak = peak.max(rms);
            say(serde_json::json!({ "level": (rms * 12.0).min(1.0) }));
            stretch.extend(part);
            let paused = ear.finished(rms, time);
            if ear.heard && ear.quiet.is_zero() {
                (last_word, spoke) = (Instant::now(), true);
            }
            let secs = stretch.len() as f32 / rate as f32;
            // Cut at a pause, and never in the middle of a word unless it goes on and on.
            if (paused && secs > 6.0) || (secs > 20.0 && ear.quiet > Duration::from_millis(250)) || secs > 28.0 {
                let _ = send.send(resample(&std::mem::take(&mut stretch), rate, RATE));
                ear.next();
            } else if !ear.heard && secs > 3.0 {
                stretch.drain(..stretch.len() - rate as usize); // only the last second before they speak
            }
        }
        if last_sound.elapsed() > Duration::from_secs(4) {
            lost = true;
            break; // disconnected: use what was said before
        }
        if peak < SILENCE && started.elapsed() > Duration::from_secs(20) {
            return Err(format!("{} only sends silence. {}", mic.name, mic::CHECK));
        }
    }
    let name = mic.name.clone();
    drop(mic);
    if ear.heard {
        let _ = send.send(resample(&stretch, rate, RATE));
    }
    drop(send);
    if !spoke {
        return Err(if lost { format!("{name} stopped sending sound. {}", mic::CHECK) } else { format!("I didn't hear anything from {name}.") });
    }
    say(serde_json::json!({ "state": "thinking" }));
    writer.join().map_err(|_| "The speech couldn't be turned into text.".to_string())?
}

fn load(model: &str) -> Result<WhisperContext, String> {
    WhisperContext::new_with_params(model, WhisperContextParameters::default()).map_err(|e| format!("The speech model couldn't be loaded ({e})."))
}

/// Decides from the loudness of each short slice when someone started and
/// finished speaking. It follows the background noise, so it works in a quiet
/// room, next to a fan, and when the person starts talking at once.
struct Ear {
    floor: f32,
    heard: bool,
    quiet: Duration,
}

impl Ear {
    const PAUSE: Duration = Duration::from_millis(1300);
    fn new() -> Self {
        Ear { floor: f32::MAX, heard: false, quiet: Duration::ZERO }
    }
    /// Go on listening for the next thing that is said.
    fn next(&mut self) {
        (self.heard, self.quiet) = (false, Duration::ZERO);
    }
    /// True once speech was followed by a pause.
    fn finished(&mut self, rms: f32, slice: Duration) -> bool {
        self.floor = rms.min(self.floor * 1.02).max(1e-5);
        if rms > (self.floor * 3.0).clamp(0.006, 0.05) {
            self.heard = true;
            self.quiet = Duration::ZERO;
        } else if self.heard {
            self.quiet += slice;
        }
        self.heard && self.quiet > Self::PAUSE
    }
}

/// Wireless headphones play music and listen in different ways, and need a few
/// seconds to change over. Until then the microphone sends nothing, or pure
/// silence, and anything said would be lost. Waits for real sound, and gives
/// the place where it starts.
fn wake_up(mic: &mic::Mic, stop: &AtomicBool) -> usize {
    const PATIENCE: Duration = Duration::from_secs(6);
    let started = Instant::now();
    let mut seen = 0;
    while started.elapsed() < PATIENCE && !stop.load(Ordering::SeqCst) {
        {
            let b = mic.sound.lock().unwrap();
            if let Some(i) = b[seen..].iter().position(|s| s.abs() > 1e-6) {
                // A microphone that was asleep starts with a click: leave that out.
                return if seen + i > mic.rate as usize / 10 { seen + i + mic.rate as usize / 5 } else { seen + i };
            }
            seen = b.len();
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    seen
}

const SILENCE: f32 = 1e-5; // quieter than any real microphone

fn record(stop: &AtomicBool) -> Result<(Vec<f32>, u32), String> {
    let mic = mic::open(|name| say(serde_json::json!({ "mic": name })))?;
    let rate = mic.rate;
    let from = wake_up(&mic, stop);
    say(serde_json::json!({ "state": "listening" }));

    let started = Instant::now();
    let slice = (rate / 12).max(1) as usize; // about 80 ms
    let (mut ear, mut seen, mut peak, mut done) = (Ear::new(), from, 0f32, false);
    let mut last = (from, Duration::ZERO); // how far the sound had come, and when
    while !done && !stop.load(Ordering::SeqCst) {
        std::thread::sleep(Duration::from_millis(40));
        loop {
            let part: Vec<f32> = match mic.sound.lock().unwrap().get(seen..seen + slice) {
                Some(p) => p.to_vec(),
                None => break,
            };
            seen += slice;
            let rms = (part.iter().map(|s| s * s).sum::<f32>() / slice as f32).sqrt();
            peak = peak.max(rms);
            say(serde_json::json!({ "level": (rms * 12.0).min(1.0) }));
            done = done || ear.finished(rms, Duration::from_secs_f32(slice as f32 / rate as f32));
        }
        let waited = started.elapsed();
        if seen > last.0 {
            last = (seen, waited);
        } else if waited - last.1 > Duration::from_secs(4) {
            if !ear.heard {
                return Err(format!("{} stopped sending sound. {}", mic.name, mic::CHECK));
            }
            break; // it was disconnected: use what was said before
        }
        let limit = if ear.heard { 90 } else if peak < SILENCE { 7 } else { 15 };
        if waited > Duration::from_secs(limit) {
            break;
        }
    }
    let samples = std::mem::take(&mut *mic.sound.lock().unwrap()).split_off(from.min(seen));
    let name = mic.name.clone();
    drop(mic);
    if peak < SILENCE {
        return Err(format!("{name} only sends silence. {}", mic::CHECK));
    }
    if !ear.heard && !stop.load(Ordering::SeqCst) {
        return Err(format!("I didn't hear anything from {name}."));
    }
    Ok((samples, rate))
}

/// Averages (or repeats) samples to reach the rate the speech model expects.
fn resample(x: &[f32], from: u32, to: u32) -> Vec<f32> {
    if from == to || x.is_empty() {
        return x.to_vec();
    }
    let ratio = from as f64 / to as f64;
    (0..(x.len() as f64 / ratio) as usize)
        .map(|i| {
            let a = (i as f64 * ratio) as usize;
            let b = (((i + 1) as f64 * ratio) as usize).clamp(a + 1, x.len().max(a + 1));
            let s = &x[a.min(x.len() - 1)..b.min(x.len())];
            s.iter().sum::<f32>() / s.len().max(1) as f32
        })
        .collect()
}

fn transcribe(ctx: &WhisperContext, pcm: &[f32]) -> Result<String, String> {
    if pcm.len() < RATE as usize / 2 {
        return Ok(String::new());
    }
    let fail = |e| format!("The speech couldn't be turned into text ({e}).");
    let mut st = ctx.create_state().map_err(fail)?;
    let mut p = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    p.set_language(Some("en"));
    p.set_n_threads(std::thread::available_parallelism().map_or(4, |n| n.get().min(8) as i32));
    // The model normally works through 30 seconds however short the question
    // is. Looking only at what was said is about three times faster.
    let secs = pcm.len() as f32 / RATE as f32;
    if secs < 25.0 {
        p.set_audio_ctx(((secs * 50.0) as i32 + 128).clamp(512, 1500));
    }
    p.set_print_progress(false);
    p.set_print_realtime(false);
    p.set_print_special(false);
    p.set_print_timestamps(false);
    p.set_suppress_blank(true);
    p.set_initial_prompt("A student asking about maths, engineering and their course notes.");
    st.full(p, pcm).map_err(fail)?;
    let text: String = st.as_iter().map(|s| s.to_string()).collect();
    Ok(text.replace("[BLANK_AUDIO]", "").trim().to_string())
}

fn read_wav(path: &str) -> Result<Vec<f32>, String> {
    let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
    let data = bytes.windows(4).position(|w| w == b"data").filter(|_| bytes.len() > 44).ok_or("not a WAV file")? + 8;
    let rate = u32::from_le_bytes([bytes[24], bytes[25], bytes[26], bytes[27]]);
    let pcm: Vec<f32> = bytes[data..].chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]]) as f32 / 32768.0).collect();
    Ok(resample(&pcm, rate, RATE))
}

#[cfg(test)]
mod tests {
    use super::*;
    const MS80: Duration = Duration::from_millis(80);

    fn slices_until_done(levels: impl Iterator<Item = f32>) -> Option<usize> {
        let mut ear = Ear::new();
        levels.enumerate().find(|(_, l)| ear.finished(*l, MS80)).map(|(i, _)| i)
    }

    #[test]
    fn hears_speech_then_a_pause() {
        let say = |lead: usize, noise: f32, voice: f32| {
            let talk = (0..30).map(move |i| if i % 6 == 5 { voice * 0.2 } else { voice });
            slices_until_done(std::iter::repeat_n(noise, lead).chain(talk).chain(std::iter::repeat_n(noise, 40)))
        };
        assert!(say(10, 0.002, 0.1).is_some_and(|i| i > 40)); // quiet room
        assert!(say(0, 0.002, 0.1).is_some_and(|i| i > 30)); // talks at once
        assert!(say(10, 0.02, 0.15).is_some_and(|i| i > 40)); // next to a fan
        assert!(say(10, 0.001, 0.012).is_some_and(|i| i > 40)); // weak laptop microphone
        assert_eq!(slices_until_done(std::iter::repeat_n(0.003, 200)), None); // nobody spoke
    }

    #[test]
    fn resamples_to_the_right_length() {
        assert_eq!(resample(&vec![0.5; 48_000], 48_000, RATE).len(), 16_000);
        assert_eq!(resample(&vec![0.5; 44_100], 44_100, RATE).len(), 16_000);
        assert_eq!(resample(&vec![0.5; 8_000], 8_000, RATE).len(), 16_000);
        assert!(resample(&vec![0.5; 44_100], 44_100, RATE).iter().all(|s| (s - 0.5).abs() < 1e-6));
    }
}
