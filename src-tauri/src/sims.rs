//! Simulations: one JavaScript file each in `.rhetoric/sims/`, written by the agent.
//! Rhetoric shows the one that was saved last (see src/sims.ts).
use crate::vault::APP_DIR;
use serde::Serialize;
use std::fs;
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const DIR: &str = "sims";

#[derive(Serialize, Debug, PartialEq)]
pub struct Sim {
    /// File name, such as `eigenvectors.js`.
    pub file: String,
    pub title: String,
    /// Milliseconds since 1970.
    pub saved: u64,
}

/// The words in `title("…")`, or else the comment on the first line.
fn title_of(code: &str, file: &str) -> String {
    let named = code.find("title(").and_then(|i| {
        let rest = code[i + 6..].trim_start();
        let quote = rest.chars().next().filter(|c| matches!(c, '"' | '\'' | '`'))?;
        let rest = &rest[quote.len_utf8()..];
        rest.find(quote).map(|e| rest[..e].trim().to_string())
    });
    named
        .filter(|t| !t.is_empty() && !t.contains("${"))
        .or_else(|| code.trim_start().strip_prefix("//").and_then(|c| c.lines().next()).map(|l| l.trim().to_string()).filter(|l| !l.is_empty()))
        .unwrap_or_else(|| file.trim_end_matches(".js").replace(['-', '_'], " "))
        .chars()
        .take(90)
        .collect()
}

/// All simulations, the newest first. A file that is still being written waits for the next look.
pub fn list(vault: &Path) -> Vec<Sim> {
    let now = SystemTime::now();
    let mut out: Vec<Sim> = fs::read_dir(vault.join(APP_DIR).join(DIR))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let file = e.file_name().to_string_lossy().to_string();
            if !file.to_lowercase().ends_with(".js") {
                return None;
            }
            let at = e.metadata().ok().filter(|m| m.is_file() && m.len() > 0)?.modified().ok()?;
            if now.duration_since(at).unwrap_or(Duration::MAX) < Duration::from_millis(250) {
                return None;
            }
            let code = String::from_utf8_lossy(&fs::read(e.path()).ok()?).to_string();
            Some(Sim { title: title_of(&code, &file), file, saved: at.duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64 })
        })
        .collect();
    out.sort_by(|a, b| b.saved.cmp(&a.saved).then_with(|| a.file.cmp(&b.file)));
    out
}

pub fn delete(vault: &Path, file: &str) -> std::io::Result<()> {
    if file.contains(['/', '\\']) || !file.to_lowercase().ends_with(".js") {
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, "not a simulation"));
    }
    fs::remove_file(vault.join(APP_DIR).join(DIR).join(file))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_a_simulation() {
        assert_eq!(title_of("// x\ntitle(\"Two carts\", \"about\");", "a.js"), "Two carts");
        assert_eq!(title_of("title('It''s')", "a.js"), "It");
        assert_eq!(title_of("// Eigenvectors: turn them\nview3d()", "a.js"), "Eigenvectors: turn them");
        assert_eq!(title_of("title(`${x} m`)", "ohms-law.js"), "ohms law");
        assert_eq!(title_of("title(", "ohms_law.js"), "ohms law");
    }

    #[test]
    fn lists_the_newest_first_and_deletes_only_simulations() {
        let v = std::env::temp_dir().join(format!("rhetoric-sims-{}", std::process::id()));
        let _ = fs::remove_dir_all(&v);
        let d = v.join(".rhetoric/sims");
        fs::create_dir_all(&d).unwrap();
        fs::write(d.join("a.js"), "title(\"A\")").unwrap();
        std::thread::sleep(Duration::from_millis(30));
        fs::write(d.join("b.js"), "title(\"B\")").unwrap();
        fs::write(d.join("HOW-TO.md"), "# How").unwrap();
        assert!(list(&v).is_empty()); // still warm
        std::thread::sleep(Duration::from_millis(300));
        assert_eq!(list(&v).iter().map(|s| s.title.as_str()).collect::<Vec<_>>(), ["B", "A"]);
        assert!(delete(&v, "../../note.js").is_err());
        assert!(delete(&v, "HOW-TO.md").is_err());
        delete(&v, "b.js").unwrap();
        assert_eq!(list(&v).len(), 1);
        let _ = fs::remove_dir_all(&v);
    }
}
