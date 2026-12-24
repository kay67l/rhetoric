//! Older versions of the notes, kept in `.rhetoric/history.db`.
//!
//! The index holds a copy of every note as it was last seen. When a note turns
//! out to be different, no matter which program changed it, that copy goes here
//! before it is replaced. So an agent's edit can be undone too, also one made
//! while Rhetoric was closed.

use anyhow::Result;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

/// Who made the change that a version was saved from.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum By {
    /// You, in Rhetoric.
    You,
    /// An agent, Obsidian, or any other program.
    Other,
    /// Bringing back an older version.
    Restore,
    Deleted,
}

impl By {
    fn name(self) -> &'static str {
        match self {
            By::You => "you",
            By::Other => "other",
            By::Restore => "restore",
            By::Deleted => "deleted",
        }
    }

    /// Changes this close together count as one: how long the pause may be, and
    /// how long the whole run may take. Rhetoric saves while you type, and
    /// agents often write a file in several steps.
    fn run(self) -> (i64, i64) {
        match self {
            By::You => (5 * MINUTE, 20 * MINUTE),
            By::Other => (MINUTE, 5 * MINUTE),
            By::Restore | By::Deleted => (0, 0),
        }
    }
}

const MINUTE: i64 = 60_000;
const DAY: i64 = 24 * 60 * MINUTE;
const KEEP_DAYS: i64 = 180;
const KEEP_EACH: i64 = 200;
/// Longer files are not kept. No note is this long.
const LONGEST: usize = 2_000_000;

/// The note as it was before the change made at `at`.
#[derive(Serialize, Clone, Debug)]
pub struct Version {
    pub id: i64,
    pub rel: String,
    pub at: i64,
    pub by: String,
    pub title: String,
    pub words: i64,
}

pub struct History {
    conn: Connection,
}

fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

impl History {
    /// A history that can't be opened must never keep a vault from opening.
    pub fn open(file: &Path) -> Result<Self> {
        let conn = Connection::open(file).map_err(anyhow::Error::from).and_then(|c| Self::init(c, now()));
        match conn {
            Ok(h) => Ok(h),
            Err(e) => {
                eprintln!("history: {e}");
                let _ = std::fs::rename(file, file.with_extension("damaged.db"));
                Connection::open(file).map_err(anyhow::Error::from).and_then(|c| Self::init(c, now())).or_else(|_| Self::in_memory())
            }
        }
    }

    pub fn in_memory() -> Result<Self> {
        Self::init(Connection::open_in_memory()?, now())
    }

    fn init(conn: Connection, now: i64) -> Result<Self> {
        conn.execute_batch(
            "PRAGMA journal_mode=WAL;
             CREATE TABLE IF NOT EXISTS versions(
               id INTEGER PRIMARY KEY, rel TEXT NOT NULL, at INTEGER NOT NULL, until INTEGER NOT NULL,
               by TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL);
             CREATE INDEX IF NOT EXISTS versions_rel ON versions(rel, id);",
        )?;
        conn.execute("DELETE FROM versions WHERE until < ?1", [now - KEEP_DAYS * DAY])?;
        Ok(Self { conn })
    }

    /// Keep `body`, which is about to be replaced (or was, a moment ago).
    pub fn keep(&self, rel: &str, title: &str, body: &str, by: By) -> Result<()> {
        self.keep_at(rel, title, body, by, now())
    }

    fn keep_at(&self, rel: &str, title: &str, body: &str, by: By, now: i64) -> Result<()> {
        if body.trim().is_empty() || body.len() > LONGEST {
            return Ok(());
        }
        let last = self
            .conn
            .query_row("SELECT id,at,until,by FROM versions WHERE rel=?1 ORDER BY id DESC LIMIT 1", [rel], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?, r.get::<_, String>(3)?))
            })
            .optional()?;
        if let Some((id, at, until, who)) = last {
            let (pause, whole) = by.run();
            if who == by.name() && now - until < pause && now - at < whole {
                self.conn.execute("UPDATE versions SET until=?2 WHERE id=?1", [id, now])?;
                return Ok(()); // what it was before this run of changes is already kept
            }
        }
        self.conn.execute(
            "INSERT INTO versions(rel,at,until,by,title,body) VALUES(?1,?2,?2,?3,?4,?5)",
            params![rel, now, by.name(), title, body],
        )?;
        self.conn.execute(
            "DELETE FROM versions WHERE rel=?1 AND id NOT IN (SELECT id FROM versions WHERE rel=?1 ORDER BY id DESC LIMIT ?2)",
            params![rel, KEEP_EACH],
        )?;
        Ok(())
    }

    /// A note was moved or renamed: its versions go along.
    pub fn moved(&self, from: &str, to: &str) -> Result<()> {
        self.conn.execute("UPDATE versions SET rel=?2 WHERE rel=?1", [from, to])?;
        Ok(())
    }

    /// The deleted note that had exactly this text, if there is one: a file that
    /// appears with it was moved, not written.
    pub fn deleted_with(&self, body: &str) -> Result<Option<String>> {
        Ok(self
            .conn
            .query_row(
                "SELECT rel,id FROM versions v WHERE by='deleted' AND body=?1
                 AND id=(SELECT max(id) FROM versions WHERE rel=v.rel) ORDER BY id DESC LIMIT 1",
                [body],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)),
            )
            .optional()?
            .map(|(rel, id)| {
                let _ = self.conn.execute("DELETE FROM versions WHERE id=?1", [id]);
                rel
            }))
    }

    const COLUMNS: &'static str = "id,rel,at,by,title,length(trim(body))-length(replace(trim(body),' ',''))+1";

    fn row(r: &rusqlite::Row) -> rusqlite::Result<Version> {
        Ok(Version { id: r.get(0)?, rel: r.get(1)?, at: r.get(2)?, by: r.get(3)?, title: r.get(4)?, words: r.get(5)? })
    }

    /// The versions of one note, newest first.
    pub fn of(&self, rel: &str) -> Result<Vec<Version>> {
        let mut st = self.conn.prepare(&format!("SELECT {} FROM versions WHERE rel=?1 ORDER BY id DESC", Self::COLUMNS))?;
        let rows = st.query_map([rel], Self::row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// The last version of every note under `prefix` that was deleted.
    pub fn deleted(&self, prefix: &str) -> Result<Vec<Version>> {
        let mut st = self.conn.prepare(&format!(
            "SELECT {} FROM versions v WHERE by='deleted' AND substr(rel,1,length(?1))=?1
             AND id=(SELECT max(id) FROM versions WHERE rel=v.rel) ORDER BY id DESC",
            Self::COLUMNS
        ))?;
        let rows = st.query_map([prefix], Self::row)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn text(&self, id: i64) -> Result<(String, String)> {
        Ok(self.conn.query_row("SELECT rel,body FROM versions WHERE id=?1", [id], |r| Ok((r.get(0)?, r.get(1)?)))?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_version_for_a_run_of_changes() {
        let h = History::in_memory().unwrap();
        let t = 1_000 * DAY;
        h.keep_at("a.md", "A", "one", By::You, t).unwrap();
        h.keep_at("a.md", "A", "one t", By::You, t + 2_000).unwrap(); // still typing
        h.keep_at("a.md", "A", "one two", By::Other, t + 3_000).unwrap(); // the agent
        h.keep_at("a.md", "A", "agent's", By::You, t + 4_000).unwrap();
        h.keep_at("a.md", "A", "later", By::You, t + 30 * MINUTE).unwrap();
        h.keep_at("b.md", "B", "  \n", By::You, t).unwrap(); // nothing worth keeping
        let v = h.of("a.md").unwrap();
        assert_eq!(v.iter().map(|v| h.text(v.id).unwrap().1).collect::<Vec<_>>(), ["later", "agent's", "one two", "one"]);
        assert_eq!(v[2].by, "other");
        assert_eq!(v[2].words, 2);
        assert!(h.of("b.md").unwrap().is_empty());
        // Hours of typing without a pause still leave a version now and then.
        for m in 0..60 {
            h.keep_at("c.md", "C", &format!("{m}"), By::You, t + m * MINUTE).unwrap();
        }
        assert_eq!(h.of("c.md").unwrap().len(), 3);
    }

    #[test]
    fn deleted_moved_and_old() {
        let h = History::in_memory().unwrap();
        h.keep("x/a.md", "A", "first", By::Other).unwrap();
        h.keep("x/a.md", "A", "second", By::Deleted).unwrap();
        assert_eq!(h.deleted("x/").unwrap()[0].rel, "x/a.md");
        assert!(h.deleted("y/").unwrap().is_empty());
        assert_eq!(h.deleted_with("other text").unwrap(), None);
        assert_eq!(h.deleted_with("second").unwrap().as_deref(), Some("x/a.md"));
        h.moved("x/a.md", "y/b.md").unwrap();
        assert_eq!(h.of("y/b.md").unwrap().len(), 1);
        assert!(h.deleted("").unwrap().is_empty());
        let h = History::init(h.conn, now() + (KEEP_DAYS + 1) * DAY).unwrap();
        assert!(h.of("y/b.md").unwrap().is_empty());
    }
}
