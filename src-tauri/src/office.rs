//! Office documents (Word, PowerPoint, Excel, OpenDocument) shown as PDF.
//! LibreOffice does the conversion; results are cached by path and mtime.

use crate::vault::{rel_of, APP_DIR};
use anyhow::{anyhow, Result};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

fn soffice() -> Option<PathBuf> {
    let names = if cfg!(windows) { ["soffice.exe", "soffice.com"] } else { ["soffice", "libreoffice"] };
    let path = std::env::var_os("PATH").unwrap_or_default();
    let extra: Vec<PathBuf> = if cfg!(windows) {
        ["ProgramFiles", "ProgramFiles(x86)"].iter().filter_map(|v| std::env::var_os(v)).map(|p| PathBuf::from(p).join("LibreOffice").join("program")).collect()
    } else {
        vec!["/usr/bin".into(), "/usr/lib64/libreoffice/program".into(), "/opt/libreoffice/program".into()]
    };
    for dir in std::env::split_paths(&path).chain(extra) {
        for n in names {
            let p = dir.join(n);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

fn hash(s: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{h:016x}")
}

/// Waits for a program, but not for ever: LibreOffice can hang instead of failing.
fn run(mut cmd: Command, limit: Duration) -> Result<std::process::ExitStatus> {
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut cmd, 0); // so its helpers can be stopped too
    let mut child = cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn()?;
    let started = Instant::now();
    loop {
        if let Some(status) = child.try_wait()? {
            return Ok(status);
        }
        if started.elapsed() > limit {
            #[cfg(unix)]
            let _ = Command::new("kill").args(["-9", "--", &format!("-{}", child.id())]).status();
            let _ = child.kill();
            let _ = child.wait();
            return Err(anyhow!("LibreOffice took too long with this file"));
        }
        std::thread::sleep(Duration::from_millis(60));
    }
}

pub fn to_pdf(vault: &Path, src: &Path) -> Result<String> {
    let mtime = fs::metadata(src)?.modified()?.duration_since(std::time::UNIX_EPOCH)?.as_secs();
    let key = hash(&format!("{}:{mtime}", src.display()));
    let cache = vault.join(APP_DIR).join("cache");
    fs::create_dir_all(&cache)?;
    let out = cache.join(format!("{key}.pdf"));
    if !out.exists() {
        let bin = soffice().ok_or_else(|| anyhow!(if cfg!(windows) { "LibreOffice is not installed. Get it from libreoffice.org, then open the file again." } else { "LibreOffice is not installed. On Fedora: sudo dnf install libreoffice" }))?;
        let work = cache.join(format!("tmp-{key}"));
        fs::create_dir_all(&work)?;
        // A private profile so a running LibreOffice window doesn't block us.
        let profile = tauri::Url::from_file_path(cache.join("lo-profile")).map_err(|_| anyhow!("the folder's name can't be used"))?;
        let mut cmd = Command::new(bin);
        cmd.arg(format!("-env:UserInstallation={profile}")).args(["--headless", "--norestore", "--convert-to", "pdf", "--outdir"]).arg(&work).arg(src);
        // Started from an AppImage, LibreOffice must not pick up the libraries inside it.
        if std::env::var_os("APPIMAGE").is_some() {
            for v in ["LD_LIBRARY_PATH", "GTK_PATH", "GIO_MODULE_DIR", "PYTHONHOME", "PYTHONPATH"] {
                cmd.env_remove(v);
            }
        }
        #[cfg(windows)]
        std::os::windows::process::CommandExt::creation_flags(&mut cmd, 0x0800_0000); // no console window
        let status = run(cmd, Duration::from_secs(180)).inspect_err(|_| {
            let _ = fs::remove_dir_all(&work);
        })?;
        let made = fs::read_dir(&work)?.flatten().map(|e| e.path()).find(|p| p.extension().is_some_and(|e| e == "pdf"));
        match made {
            Some(p) if status.success() => fs::rename(p, &out)?,
            _ => {
                let _ = fs::remove_dir_all(&work);
                return Err(anyhow!("LibreOffice could not convert this file"));
            }
        }
        let _ = fs::remove_dir_all(&work);
    }
    rel_of(vault, &out).ok_or_else(|| anyhow!("cache outside vault"))
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn stops_a_program_that_hangs() {
        let mut c = Command::new("sh");
        c.args(["-c", "sleep 60 & wait"]);
        let t = Instant::now();
        assert!(run(c, Duration::from_millis(200)).is_err());
        assert!(t.elapsed() < Duration::from_secs(5));
    }

    /// Only where LibreOffice is installed.
    #[test]
    fn converts_in_a_folder_with_spaces_and_accents() {
        if soffice().is_none() {
            return;
        }
        let vault = std::env::temp_dir().join(format!("rhetoric é {}", std::process::id()));
        fs::create_dir_all(&vault).unwrap();
        let src = vault.join("my notes é.rtf");
        fs::write(&src, r"{\rtf1 Hello}").unwrap();
        let pdf = to_pdf(&vault, &src).map(|rel| fs::read(vault.join(rel)).unwrap());
        let _ = fs::remove_dir_all(&vault);
        assert!(pdf.unwrap().starts_with(b"%PDF"));
    }
}
