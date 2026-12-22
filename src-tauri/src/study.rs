//! Practice cards found in the user's own notes.
//!
//! Supported formats (one card each):
//!   Q: question            question :: answer
//!   A: answer
//! A Q:/A: answer runs until a blank line or the next "Q:".

use crate::vault::is_hidden;
use serde::Serialize;
use std::fs;
use std::path::Path;
use walkdir::WalkDir;

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Card {
    pub id: String,
    pub rel: String,
    pub line: usize,
    pub question: String,
    pub answer: String,
}

fn fnv(s: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{h:016x}")
}

pub fn parse(rel: &str, text: &str) -> Vec<Card> {
    let mut out = Vec::new();
    let lines: Vec<&str> = text.lines().collect();
    let mut i = 0;
    let mut in_code = false;
    while i < lines.len() {
        let line = lines[i].trim();
        if line.starts_with("```") {
            in_code = !in_code;
            i += 1;
            continue;
        }
        if in_code {
            i += 1;
            continue;
        }
        let stripped = line.trim_start_matches(['-', '*', '>', ' ']).trim();
        if let Some(q) = stripped.strip_prefix("Q:").or_else(|| stripped.strip_prefix("**Q:**")) {
            let start = i;
            let mut question = q.trim().to_string();
            let mut answer = String::new();
            i += 1;
            // Question may continue until the "A:" line.
            while i < lines.len() {
                let l = lines[i].trim().trim_start_matches(['-', '*', '>', ' ']).trim();
                if let Some(a) = l.strip_prefix("A:").or_else(|| l.strip_prefix("**A:**")) {
                    answer = a.trim().to_string();
                    i += 1;
                    while i < lines.len() {
                        let l2 = lines[i].trim();
                        if l2.is_empty() || l2.trim_start_matches(['-', '*', '>', ' ']).starts_with("Q:") {
                            break;
                        }
                        answer.push('\n');
                        answer.push_str(lines[i]);
                        i += 1;
                    }
                    break;
                }
                if l.is_empty() || l.starts_with("Q:") {
                    break;
                }
                question.push('\n');
                question.push_str(lines[i]);
                i += 1;
            }
            if !question.is_empty() && !answer.is_empty() {
                out.push(Card { id: fnv(&format!("{rel}\u{1}{question}")), rel: rel.to_string(), line: start + 1, question, answer });
            }
            continue;
        }
        if let Some((q, a)) = stripped.split_once("::") {
            let (q, a) = (q.trim(), a.trim());
            // Skip Dataview-style fields like "status:: done" with one-word keys.
            if q.contains(' ') && !a.is_empty() {
                out.push(Card { id: fnv(&format!("{rel}\u{1}{q}")), rel: rel.to_string(), line: i + 1, question: q.to_string(), answer: a.to_string() });
            }
        }
        i += 1;
    }
    out
}

/// Cards in every Markdown file under the given vault-relative folders.
pub fn collect(vault: &Path, dirs: &[String]) -> Vec<Card> {
    let mut out = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for d in dirs {
        let root = vault.join(d);
        let walker = WalkDir::new(&root)
            .into_iter()
            .filter_entry(|e| e.depth() == 0 || !is_hidden(&e.file_name().to_string_lossy()));
        for e in walker.flatten() {
            let p = e.path();
            if !e.file_type().is_file() || !p.extension().is_some_and(|x| x.eq_ignore_ascii_case("md")) {
                continue;
            }
            let Some(rel) = crate::vault::rel_of(vault, p) else { continue };
            if !seen.insert(rel.clone()) {
                continue;
            }
            if let Ok(t) = fs::read_to_string(p) {
                out.extend(parse(&rel, &t));
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_both_formats() {
        let t = "# Qs\n\nQ: Differentiate $x^2$.\nA: $2x$\nbecause power rule\n\nQ: Two\nlines?\nA: yes\n\nWhat is 2+2 :: 4\nstatus:: done\n```\nQ: not a card\nA: no\n```\n";
        let c = parse("m/q.md", t);
        assert_eq!(c.len(), 3);
        assert_eq!(c[0].answer, "$2x$\nbecause power rule");
        assert_eq!(c[1].question, "Two\nlines?");
        assert_eq!(c[2].answer, "4");
        assert_eq!(c[0].line, 3);
        assert_ne!(c[0].id, c[1].id);
    }
}
