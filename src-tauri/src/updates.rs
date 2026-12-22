//! New versions. The app only looks; downloading and installing wait for the user to press a button.

use crate::{err, pty, voice, Res};
use serde::Serialize;
use std::sync::Mutex;
use tauri::{ipc::Channel, utils::config::BundleType, utils::platform::bundle_type, AppHandle, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

/// What was found, and its installer once it is downloaded and its signature checked.
#[derive(Default)]
pub struct Updates(Mutex<Option<(Update, Option<Vec<u8>>)>>);

#[derive(Serialize)]
pub struct Found {
    version: String,
    notes: String,
    /// rpm, appimage, nsis or msi: how it will be installed.
    kind: &'static str,
}

fn kind() -> Option<&'static str> {
    match bundle_type()? {
        BundleType::Rpm => Some("rpm"),
        BundleType::AppImage => Some("appimage"),
        BundleType::Nsis => Some("nsis"),
        BundleType::Msi => Some("msi"),
        _ => None,
    }
}

/// Close what runs beside the window, so nothing is left behind when the app restarts.
fn wind_down(app: &AppHandle) {
    pty::kill_all(&app.state::<pty::Ptys>());
    voice::cancel(&app.state::<voice::Voice>());
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> Res<Option<Found>> {
    // A copy that was not installed from a package can't be replaced.
    let Some(kind) = kind() else { return Ok(None) };
    let handle = app.clone();
    let updater = app.updater_builder().on_before_exit(move || wind_down(&handle)).build().map_err(err)?;
    let found = updater.check().await.map_err(err)?;
    let updates = app.state::<Updates>();
    let mut held = updates.0.lock().unwrap();
    let Some(update) = found else {
        *held = None;
        return Ok(None);
    };
    let out = Found { version: update.version.clone(), notes: update.body.clone().unwrap_or_default(), kind };
    // Looking again must not throw away an installer that is already here.
    if !matches!(&*held, Some((old, Some(_))) if old.version == update.version) {
        *held = Some((update, None));
    }
    Ok(Some(out))
}

/// Download the update that was found. Sends the share that has arrived, 0 to 100.
#[tauri::command]
pub async fn update_download(state: State<'_, Updates>, progress: Channel<u8>) -> Res<()> {
    let update = match &*state.0.lock().unwrap() {
        Some((_, Some(_))) => return Ok(()),
        Some((u, None)) => u.clone(),
        None => return Err("There is no update to download".into()),
    };
    let (mut got, mut last) = (0u64, 0u8);
    let bytes = update
        .download(
            |n, total| {
                got += n as u64;
                let share = total.filter(|t| *t > 0).map_or(0, |t| (got * 100 / t).min(100) as u8);
                if share != last {
                    last = share;
                    let _ = progress.send(share);
                }
            },
            || {},
        )
        .await
        .map_err(err)?;
    *state.0.lock().unwrap() = Some((update, Some(bytes)));
    Ok(())
}

/// Install what was downloaded and start the new version. On Windows the installer closes the app itself.
#[tauri::command]
pub async fn update_install(app: AppHandle) -> Res<()> {
    let Some((update, Some(bytes))) = app.state::<Updates>().0.lock().unwrap().take() else {
        return Err("The update is not downloaded yet".into());
    };
    let done = tauri::async_runtime::spawn_blocking(move || {
        let r = if kind() == Some("rpm") { install_rpm(&update.version, &bytes) } else { update.install(&bytes).map_err(err) };
        (r, update, bytes)
    })
    .await
    .map_err(err)?;
    if let (Err(e), update, bytes) = done {
        *app.state::<Updates>().0.lock().unwrap() = Some((update, Some(bytes))); // so it can be tried again
        return Err(e);
    }
    wind_down(&app);
    app.restart()
}

/// Fedora 45 and later refuse packages without a GPG signature. The download was already
/// checked against Rhetoric's own key, so rpm is told not to look for another one.
#[cfg(target_os = "linux")]
fn install_rpm(version: &str, bytes: &[u8]) -> Res<()> {
    use std::process::Command;
    let dir = std::env::temp_dir().join(format!("rhetoric-update-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir(&dir).map_err(err)?;
    let file = dir.join(format!("rhetoric-{version}.rpm"));
    std::fs::write(&file, bytes).map_err(err)?;
    let out = Command::new("pkexec").args(["rpm", "-U", "--nosignature"]).arg(&file).output();
    let (code, said) = match &out {
        Ok(o) if o.status.success() => (Some(0), String::new()),
        Ok(o) => (o.status.code(), String::from_utf8_lossy(&o.stderr).trim().to_string()),
        Err(e) => (None, e.to_string()),
    };
    match code {
        Some(0) => {
            let _ = std::fs::remove_dir_all(&dir);
            Ok(())
        }
        // The password window was closed.
        Some(126) => {
            let _ = std::fs::remove_dir_all(&dir);
            Err("cancelled".into())
        }
        _ => Err(format!("{said}\nRun this in a terminal instead:\nsudo dnf install {}", file.display()).trim().to_string()),
    }
}

#[cfg(not(target_os = "linux"))]
fn install_rpm(_: &str, _: &[u8]) -> Res<()> {
    Err("Not a Fedora package".into())
}
