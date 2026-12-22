//! Office documents (Word, PowerPoint, Excel, OpenDocument) shown as PDF.
//! LibreOffice does the conversion; results are cached by path and mtime.

use crate::vault::{rel_of, APP_DIR};
use anyhow::{anyhow, Result};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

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
        let status = Command::new(bin)
            .args(["--headless", "--norestore", "--convert-to", "pdf", "--outdir"])
            .arg(&work)
            .arg(src)
            // A private profile so a running LibreOffice window doesn't block us.
            .arg(format!("-env:UserInstallation=file://{}", cache.join("lo-profile").display()))
            .status()?;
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
