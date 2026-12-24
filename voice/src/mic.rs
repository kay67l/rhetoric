//! The microphone chosen in the system's sound settings: built in, plugged in
//! or wireless.
//!
//! On Linux the sound server (PipeWire or PulseAudio) is asked directly. It
//! knows which microphone is the default, moves the recording when that
//! changes, and switches wireless headphones over to their microphone.
//! Everywhere else, and where no sound server runs, cpal opens the default.
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, Sample, SampleFormat, SizedSample};
use std::sync::{Arc, Mutex};

pub const CHECK: &str = "Check that it is connected and not muted, or choose another microphone in your system's sound settings.";

pub type Buffer = Arc<Mutex<Vec<f32>>>;

/// An open microphone. It records until it is dropped.
pub struct Mic {
    pub name: String,
    pub rate: u32,
    pub sound: Buffer,
    _open: Box<dyn std::any::Any + Send>,
}

/// Opens it, and first tells its name: a wireless one can take seconds to open.
pub fn open(named: impl Fn(&str)) -> Result<Mic, String> {
    #[cfg(target_os = "linux")]
    if let Some(mic) = server::open(&named) {
        return mic;
    }
    direct(&named)
}

/// Straight from the system's sound driver.
fn direct(named: &dyn Fn(&str)) -> Result<Mic, String> {
    let dev = cpal::default_host().default_input_device().ok_or("No microphone found.")?;
    let name = dev.description().map(|d| d.name().to_string()).ok().filter(|n| !n.is_empty() && n != "default").unwrap_or_else(|| "The microphone".into());
    named(&name);
    let fail = |e| format!("{name} couldn't be opened ({e}). {CHECK}");
    let cfg = dev.default_input_config().map_err(fail)?;
    let sound = Buffer::default();
    let stream = match cfg.sample_format() {
        SampleFormat::F32 => read::<f32>(&dev, &cfg, &sound),
        SampleFormat::F64 => read::<f64>(&dev, &cfg, &sound),
        SampleFormat::I8 => read::<i8>(&dev, &cfg, &sound),
        SampleFormat::I16 => read::<i16>(&dev, &cfg, &sound),
        SampleFormat::I32 => read::<i32>(&dev, &cfg, &sound),
        SampleFormat::U8 => read::<u8>(&dev, &cfg, &sound),
        SampleFormat::U16 => read::<u16>(&dev, &cfg, &sound),
        SampleFormat::U32 => read::<u32>(&dev, &cfg, &sound),
        f => return Err(format!("{name} sends sound in a form that isn't supported ({f:?}).")),
    }
    .map_err(fail)?;
    stream.play().map_err(fail)?;
    Ok(Mic { rate: cfg.sample_rate(), name, sound, _open: Box::new(stream) })
}

fn read<T: SizedSample + Send + 'static>(dev: &cpal::Device, cfg: &cpal::SupportedStreamConfig, sound: &Buffer) -> Result<cpal::Stream, cpal::Error>
where
    f32: FromSample<T>,
{
    let channels = cfg.channels().max(1) as usize;
    let sound = sound.clone();
    dev.build_input_stream(
        cfg.clone().into(),
        move |data: &[T], _: &_| {
            let mut b = sound.lock().unwrap();
            for frame in data.chunks(channels) {
                b.push(frame.iter().map(|s| f32::from_sample(*s)).sum::<f32>() / channels as f32);
            }
        },
        |e| eprintln!("mic: {e}"), // a microphone that is lost stops sending, see `record`
        None,
    )
}

#[cfg(target_os = "linux")]
mod server {
    use super::*;
    use futures::executor::block_on;
    use pulseaudio::protocol::{self, Prop};
    use std::ffi::{CStr, CString};
    use std::path::Path;
    use std::sync::mpsc::{Sender, channel};
    use std::time::Duration;

    const RATE: u32 = 16_000; // what the speech model expects; the server converts

    /// None if there is no sound server to ask.
    pub fn open(named: &dyn Fn(&str)) -> Option<Result<Mic, String>> {
        let socket = pulseaudio::socket_path_from_env()?;
        // A server that hangs must not take Rhetoric's ears with it.
        let (say_name, name) = channel();
        let (done, mic) = channel();
        std::thread::spawn(move || done.send(connect(&socket, &say_name)));
        if let Ok(n) = name.recv_timeout(Duration::from_secs(4)) {
            named(&n);
            // The answer comes once sound can flow, which takes wireless headphones a while.
            return match mic.recv_timeout(Duration::from_secs(12)) {
                Ok(m) => m,
                Err(_) => Some(Err(format!("{n} didn't start. {CHECK}"))),
            };
        }
        mic.recv_timeout(Duration::from_millis(100)).ok()?
    }

    fn connect(socket: &Path, say_name: &Sender<String>) -> Option<Result<Mic, String>> {
        // Many systems have no cookie file. The server still wants one of the
        // right length, and like every other program we then send an empty one.
        let cookie = pulseaudio::cookie_path_from_env().and_then(|p| std::fs::read(p).ok()).unwrap_or_else(|| vec![0; 256]);
        let socket = std::os::unix::net::UnixStream::connect(socket).ok()?;
        let client = pulseaudio::Client::new_unix(c"Rhetoric", socket, Some(cookie)).ok()?;
        let Ok(source) = block_on(client.source_info_by_name(protocol::DEFAULT_SOURCE.to_owned())) else {
            return Some(Err("No microphone found. Connect one, or choose it in your system's sound settings.".into()));
        };
        let text = |s: &CStr| s.to_string_lossy().trim().to_string();
        let name = source.description.as_deref().map(text).filter(|n| !n.is_empty()).unwrap_or_else(|| text(&source.name));
        if source.muted {
            return Some(Err(format!("{name} is muted. Turn it on in your system's sound settings.")));
        }
        let _ = say_name.send(name.clone());
        let mut props = protocol::Props::new();
        // "phone" tells the server that someone is about to talk, so that it
        // brings wireless headphones into the mode with a microphone.
        for (k, v) in [(Prop::MediaRole, c"phone"), (Prop::MediaName, c"Talking to the agent"), (Prop::ApplicationName, c"Rhetoric"), (Prop::ApplicationId, c"app.rhetoric.desktop")] {
            props.set(k, CString::from(v));
        }
        let params = protocol::RecordStreamParams {
            sample_spec: protocol::SampleSpec { format: protocol::SampleFormat::S16Le, channels: 1, sample_rate: RATE },
            channel_map: protocol::ChannelMap::mono(),
            // No source is named, so the recording follows the system's choice.
            buffer_attr: protocol::stream::BufferAttr { fragment_size: RATE * 2 / 25, ..Default::default() }, // 40 ms
            flags: protocol::stream::StreamFlags { adjust_latency: true, ..Default::default() },
            props,
            ..Default::default()
        };
        let sound = Buffer::default();
        let s2 = sound.clone();
        let sink = move |data: &[u8]| {
            s2.lock().unwrap().extend(data.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.0));
        };
        match block_on(client.create_record_stream(params, sink)) {
            Ok(stream) => Some(Ok(Mic { name, rate: RATE, sound, _open: Box::new((stream, client)) })),
            Err(e) => {
                eprintln!("sound server: {e}");
                None // try the driver instead
            }
        }
    }
}
