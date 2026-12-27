//! Tutorials for the topics on a learning path: `.rhetoric/tutorials/<track>/<topic>/01.md, 02.md, …`,
//! one small file for each page, written by the agent (see src/tutorial.ts).
use crate::{board::step_files, vault::APP_DIR};
use serde::Serialize;
use std::fs;
use std::io::{Error, ErrorKind, Result};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const DIR: &str = "tutorials";

#[derive(Serialize, Debug, PartialEq)]
pub struct Page {
    /// File name, such as `03.md`; `03b.md` is an extra page after it.
    pub file: String,
    pub text: String,
    /// Milliseconds since 1970.
    pub saved: u64,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Topic {
    pub id: String,
    pub pages: usize,
}

/// Names come from the page, so only plain ones are allowed: they can't lead out of the folder.
fn folder(vault: &Path, parts: &[&str]) -> Result<PathBuf> {
    let mut dir = vault.join(APP_DIR).join(DIR);
    for p in parts {
        if p.is_empty() || !p.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            return Err(Error::new(ErrorKind::InvalidInput, format!("\"{p}\" is not a tutorial")));
        }
        dir.push(p);
    }
    Ok(dir)
}

fn read(p: &Path) -> Option<Page> {
    let text = String::from_utf8_lossy(&fs::read(p).ok()?).trim().to_string();
    let saved = fs::metadata(p).ok()?.modified().ok()?.duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64;
    (!text.is_empty()).then(|| Page { file: p.file_name().unwrap_or_default().to_string_lossy().to_string(), text, saved })
}

/// The pages of one tutorial, in order.
pub fn pages(vault: &Path, track: &str, topic: &str) -> Result<Vec<Page>> {
    Ok(step_files(&folder(vault, &[track, topic])?).iter().filter_map(|p| read(p)).collect())
}

/// The topics in a Track that have a tutorial.
pub fn list(vault: &Path, track: &str) -> Result<Vec<Topic>> {
    let mut out: Vec<Topic> = fs::read_dir(folder(vault, &[track])?)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().is_dir())
        .map(|e| Topic { id: e.file_name().to_string_lossy().to_string(), pages: step_files(&e.path()).len() })
        .filter(|t| t.pages > 0)
        .collect();
    out.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(out)
}

/// Throw one away, to write it afresh.
pub fn delete(vault: &Path, track: &str, topic: &str) -> Result<()> {
    match fs::remove_dir_all(folder(vault, &[track, topic])?) {
        Err(e) if e.kind() != ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pages_come_in_order_with_extra_ones_after_their_page() {
        let v = std::env::temp_dir().join(format!("rhetoric-tutorials-{}", std::process::id()));
        let _ = fs::remove_dir_all(&v);
        assert_eq!(pages(&v, "maths", "sets").unwrap(), vec![]);
        assert_eq!(list(&v, "maths").unwrap(), vec![]);
        let d = v.join(".rhetoric/tutorials/maths/sets");
        fs::create_dir_all(&d).unwrap();
        for (f, t) in [("10.md", "ten"), ("03.md", "three"), ("03b.md", "extra"), ("01.md", "# One\n"), ("04.md", " \n"), ("notes.txt", "no")] {
            fs::write(d.join(f), t).unwrap();
        }
        let files: Vec<String> = pages(&v, "maths", "sets").unwrap().into_iter().map(|p| p.file).collect();
        assert_eq!(files, ["01.md", "03.md", "03b.md", "10.md"]); // an empty page is still being written
        assert_eq!(list(&v, "maths").unwrap(), vec![Topic { id: "sets".into(), pages: 5 }]);
        delete(&v, "maths", "sets").unwrap();
        delete(&v, "maths", "sets").unwrap();
        assert_eq!(pages(&v, "maths", "sets").unwrap(), vec![]);
        let _ = fs::remove_dir_all(&v);
    }

    #[test]
    fn stays_inside_its_folder() {
        let v = std::env::temp_dir();
        for bad in ["..", "", "a/b", "a\\b", "C:"] {
            assert!(pages(&v, "maths", bad).is_err());
            assert!(delete(&v, bad, "sets").is_err());
        }
    }
}
