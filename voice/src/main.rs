//! Rhetoric's ears. A small program of its own, so that a fault in a sound
//! driver or in the speech engine can never close the app.
//!
//!   rhetoric-voice listen <model>            microphone -> text
//!   rhetoric-voice transcribe <model> <wav>  16-bit WAV -> text (for testing)
//!
//! It prints one JSON object per line: {"state":"listening"}, {"level":0.4},
//! {"state":"thinking"}, then {"text":"…"} or {"error":"…"}.
//! "stop" on stdin ends the recording early; a closed stdin ends the program.
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, Sample, SampleFormat, SizedSample};
use std::io::{BufRead, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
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
        ["transcribe", model, wav] => load(model).and_then(|c| transcribe(&c, &read_wav(wav)?)),
        _ => Err("usage: rhetoric-voice listen <model> | transcribe <model> <wav>".into()),
    };
    match res {
        Ok(text) => say(serde_json::json!({ "text": text })),
        Err(e) => {
            say(serde_json::json!({ "error": e }));
            std::process::exit(1);
        }
    }
}

fn listen(model: &str) -> Result<String, String> {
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
    // The model loads while the person is already talking.
    let m = model.to_string();
    let loading = std::thread::spawn(move || load(&m));
    let (samples, rate) = record(&stop)?;
    say(serde_json::json!({ "state": "thinking" }));
    let ctx = loading.join().map_err(|_| "The speech model couldn't be loaded.".to_string())??;
    transcribe(&ctx, &resample(&samples, rate, RATE))
}

fn load(model: &str) -> Result<WhisperContext, String> {
    WhisperContext::new_with_params(model, WhisperContextParameters::default()).map_err(|e| format!("The speech model couldn't be loaded ({e})."))
}

type Buffer = Arc<Mutex<Vec<f32>>>;

fn open<T: SizedSample + Send + 'static>(dev: &cpal::Device, cfg: &cpal::SupportedStreamConfig, buf: Buffer) -> Result<cpal::Stream, cpal::Error>
where
    f32: FromSample<T>,
{
    let channels = cfg.channels().max(1) as usize;
    dev.build_input_stream(
        cfg.clone().into(),
        move |data: &[T], _: &_| {
            let mut b = buf.lock().unwrap();
            for frame in data.chunks(channels) {
                b.push(frame.iter().map(|s| f32::from_sample(*s)).sum::<f32>() / channels as f32);
            }
        },
        |e| eprintln!("mic: {e}"),
        None,
    )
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

fn record(stop: &AtomicBool) -> Result<(Vec<f32>, u32), String> {
    const CHECK: &str = "Check that it is plugged in, not muted, and allowed in your sound settings.";
    let dev = cpal::default_host().default_input_device().ok_or("No microphone found.")?;
    let cfg = dev.default_input_config().map_err(|e| format!("Couldn't open the microphone ({e}). {CHECK}"))?;
    let rate = cfg.sample_rate();
    let buf: Buffer = Arc::default();
    let b = buf.clone();
    let stream = match cfg.sample_format() {
        SampleFormat::F32 => open::<f32>(&dev, &cfg, b),
        SampleFormat::F64 => open::<f64>(&dev, &cfg, b),
        SampleFormat::I8 => open::<i8>(&dev, &cfg, b),
        SampleFormat::I16 => open::<i16>(&dev, &cfg, b),
        SampleFormat::I32 => open::<i32>(&dev, &cfg, b),
        SampleFormat::U8 => open::<u8>(&dev, &cfg, b),
        SampleFormat::U16 => open::<u16>(&dev, &cfg, b),
        SampleFormat::U32 => open::<u32>(&dev, &cfg, b),
        f => return Err(format!("This microphone's format ({f:?}) isn't supported.")),
    }
    .map_err(|e| format!("Couldn't open the microphone ({e}). {CHECK}"))?;
    stream.play().map_err(|e| format!("Couldn't start the microphone ({e}). {CHECK}"))?;
    say(serde_json::json!({ "state": "listening" }));

    let started = Instant::now();
    let slice = (rate / 12).max(1) as usize; // about 80 ms
    let (mut ear, mut seen, mut peak, mut done) = (Ear::new(), 0usize, 0f32, false);
    while !done && !stop.load(Ordering::SeqCst) {
        std::thread::sleep(Duration::from_millis(40));
        loop {
            let part: Vec<f32> = match buf.lock().unwrap().get(seen..seen + slice) {
                Some(p) => p.to_vec(),
                None => break,
            };
            seen += slice;
            let rms = (part.iter().map(|s| s * s).sum::<f32>() / slice as f32).sqrt();
            peak = peak.max(rms);
            say(serde_json::json!({ "level": (rms * 12.0).min(1.0) }));
            done = done || ear.finished(rms, Duration::from_secs_f32(slice as f32 / rate as f32));
        }
        if started.elapsed() > Duration::from_secs(if ear.heard { 90 } else { 15 }) {
            break;
        }
    }
    drop(stream);
    let samples = std::mem::take(&mut *buf.lock().unwrap());
    if peak < 1e-5 {
        return Err(format!("The microphone only sends silence. {CHECK}"));
    }
    if !ear.heard && !stop.load(Ordering::SeqCst) {
        return Err("I didn't hear anything.".into());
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
