//! The live board. The agent writes one file per step into
//! `.rhetoric/board/<topic>/01.md, 02.md, …`; the topic written to last is what shows.
//! Whole-file writes are something every agent (and every model) can do, so steps
//! appear one by one without the agent having to edit one long file.
use crate::vault::APP_DIR;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

const CLEARED: &str = ".cleared";

fn mtime(p: &Path) -> SystemTime {
    fs::metadata(p).and_then(|m| m.modified()).unwrap_or(SystemTime::UNIX_EPOCH)
}

pub(crate) fn step_files(dir: &Path) -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_file() && p.extension().is_some_and(|e| e.eq_ignore_ascii_case("md")))
        .collect();
    // 2.md before 10.md: sort by the leading or trailing number, then by name
    v.sort_by_key(|p| {
        let stem = p.file_stem().unwrap_or_default().to_string_lossy().to_string();
        let digits: String = stem.chars().skip_while(|c| !c.is_ascii_digit()).take_while(|c| c.is_ascii_digit()).collect();
        (digits.parse::<u64>().unwrap_or(u64::MAX), stem)
    });
    v
}

/// What is on the board now ("" when it is empty or was cleared).
pub fn read(vault: &Path) -> String {
    let app = vault.join(APP_DIR);
    let dir = app.join("board");
    let mut boards: Vec<Vec<PathBuf>> = vec![vec![app.join("board.md")], step_files(&dir)];
    for e in fs::read_dir(&dir).into_iter().flatten().flatten() {
        if e.path().is_dir() {
            boards.push(step_files(&e.path()));
        }
    }
    let cleared = mtime(&dir.join(CLEARED));
    boards
        .into_iter()
        .filter_map(|files| files.iter().map(|p| mtime(p)).max().map(|t| (t, files)))
        .filter(|(t, _)| *t > cleared)
        .max_by_key(|(t, _)| *t)
        .map(|(_, files)| {
            files
                .iter()
                .filter_map(|p| fs::read_to_string(p).ok())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join("\n\n")
        })
        .unwrap_or_default()
}

/// Wipe the board. The files stay where they are; anything written after this shows.
pub fn clear(vault: &Path) -> std::io::Result<()> {
    let dir = vault.join(APP_DIR).join("board");
    fs::create_dir_all(&dir)?;
    fs::write(dir.join(CLEARED), "")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn put(p: PathBuf, s: &str) {
        std::thread::sleep(Duration::from_millis(15));
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, s).unwrap();
    }

    #[test]
    fn shows_the_latest_topic_in_step_order() {
        let v = std::env::temp_dir().join(format!("rhetoric-board-{}", std::process::id()));
        let _ = fs::remove_dir_all(&v);
        fs::create_dir_all(&v).unwrap();
        let b = v.join(".rhetoric/board");
        assert_eq!(read(&v), "");
        put(b.join("ohm/01.md"), "# Ohm\n");
        assert_eq!(read(&v), "# Ohm");
        put(b.join("ohm/10.md"), "ten");
        put(b.join("ohm/2.md"), "two");
        assert_eq!(read(&v), "# Ohm\n\ntwo\n\nten");
        put(b.join("ohm/01.md"), "# Ohm's law"); // fixing a step keeps the others
        assert_eq!(read(&v), "# Ohm's law\n\ntwo\n\nten");
        put(b.join("kirchhoff/01.md"), "# KVL");
        assert_eq!(read(&v), "# KVL");
        put(v.join(".rhetoric/board.md"), "# Old style"); // agents that keep one file
        assert_eq!(read(&v), "# Old style");
        std::thread::sleep(Duration::from_millis(15));
        clear(&v).unwrap();
        assert_eq!(read(&v), "");
        put(b.join("kirchhoff/02.md"), "step");
        assert_eq!(read(&v), "# KVL\n\nstep");
        let _ = fs::remove_dir_all(&v);
    }
}
