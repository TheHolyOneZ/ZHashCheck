use crate::commands::settings::Settings;
use crate::error::{CoreError, CoreResult};
use crate::hashing::Algo;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};
use tokio::sync::OnceCell;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../src/bindings/")]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    #[ts(type = "number")]
    pub id: i64,
    pub path: String,
    #[ts(type = "number")]
    pub bytes: u64,
    #[ts(type = "number")]
    pub created_at: i64,
    pub hashes: BTreeMap<Algo, String>,
    pub pinned: bool,
}

static INIT: OnceCell<()> = OnceCell::const_new();

pub fn db_path_sync(app: &AppHandle) -> CoreResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| CoreError::msg(format!("app data dir: {e}")))?;
    std::fs::create_dir_all(&dir).map_err(CoreError::from)?;
    Ok(dir.join("zhashcheck.db"))
}

async fn db_path(app: &AppHandle) -> CoreResult<PathBuf> {
    db_path_sync(app)
}

pub fn read_settings_blocking(path: &std::path::Path) -> Option<Settings> {
    let conn = rusqlite::Connection::open(path).ok()?;
    read_settings(&conn)
}

fn read_settings(conn: &rusqlite::Connection) -> Option<Settings> {
    let json: String = conn
        .query_row("SELECT value FROM settings WHERE key = 'app'", [], |r| {
            r.get(0)
        })
        .ok()?;
    serde_json::from_str(&json).ok()
}

pub fn prune(conn: &rusqlite::Connection) -> CoreResult<usize> {
    let days = read_settings(conn)
        .map(|s| s.history_retention_days)
        .unwrap_or_else(|| Settings::default().history_retention_days);
    prune_older_than(conn, days)
}

pub fn prune_older_than(conn: &rusqlite::Connection, days: u32) -> CoreResult<usize> {
    if days == 0 {
        return Ok(0);
    }
    conn.execute(
        "DELETE FROM history WHERE pinned = 0 AND created_at < strftime('%s','now') - ?1 * 86400",
        rusqlite::params![days as i64],
    )
    .map_err(|e| CoreError::msg(e.to_string()))
}

pub async fn init(app: &AppHandle) -> CoreResult<()> {
    INIT.get_or_try_init(|| async {
        let path = db_path(app).await?;
        let conn = rusqlite_open(&path)?;
        conn.execute_batch(SCHEMA)
            .map_err(|e| CoreError::msg(e.to_string()))?;
        prune(&conn)?;
        Ok::<_, CoreError>(())
    })
    .await?;
    Ok(())
}

pub async fn record_hash(
    app: &AppHandle,
    path: &str,
    bytes: u64,
    hashes: &BTreeMap<Algo, String>,
) -> CoreResult<()> {
    init(app).await?;
    let path_owned = path.to_string();
    let hashes_json = serde_json::to_string(hashes).map_err(|e| CoreError::msg(e.to_string()))?;
    let dbp = db_path(app).await?;
    tokio::task::spawn_blocking(move || -> CoreResult<()> {
        let conn = rusqlite_open(&dbp)?;
        conn.execute(
            "INSERT INTO history(path, bytes, hashes, created_at, pinned)\
             VALUES(?1, ?2, ?3, strftime('%s','now'), 0)",
            rusqlite::params![path_owned, bytes as i64, hashes_json],
        )
        .map_err(|e| CoreError::msg(e.to_string()))?;
        prune(&conn)?;
        Ok(())
    })
    .await
    .map_err(|e| CoreError::msg(e.to_string()))??;
    Ok(())
}

fn like_pattern(query: &str) -> String {
    let mut out = String::from("%");
    for c in query.trim().chars() {
        if matches!(c, '%' | '_' | '\\') {
            out.push('\\');
        }
        out.push(c);
    }
    out.push('%');
    out
}

pub async fn list_history(
    app: &AppHandle,
    limit: u32,
    offset: u32,
    query: Option<String>,
) -> CoreResult<Vec<HistoryEntry>> {
    init(app).await?;
    let dbp = db_path(app).await?;
    let pattern = query
        .filter(|q| !q.trim().is_empty())
        .map(|q| like_pattern(&q));
    tokio::task::spawn_blocking(move || -> CoreResult<Vec<HistoryEntry>> {
        let conn = rusqlite_open(&dbp)?;
        query_history(&conn, limit, offset, pattern)
    })
    .await
    .map_err(|e| CoreError::msg(e.to_string()))?
}

fn query_history(
    conn: &rusqlite::Connection,
    limit: u32,
    offset: u32,
    pattern: Option<String>,
) -> CoreResult<Vec<HistoryEntry>> {
    let mut stmt = conn
            .prepare(
                "SELECT id, path, bytes, hashes, created_at, pinned FROM history \
                 WHERE ?3 IS NULL \
                    OR path LIKE ?3 ESCAPE '\\' \
                    OR EXISTS (SELECT 1 FROM json_each(history.hashes) WHERE json_each.value LIKE ?3 ESCAPE '\\') \
                 ORDER BY created_at DESC, id DESC LIMIT ?1 OFFSET ?2",
            )
            .map_err(|e| CoreError::msg(e.to_string()))?;
    let rows = stmt
        .query_map(
            rusqlite::params![limit as i64, offset as i64, pattern],
            |r| {
                let hashes_json: String = r.get(3)?;
                let hashes: BTreeMap<Algo, String> =
                    serde_json::from_str(&hashes_json).unwrap_or_default();
                let bytes: i64 = r.get(2)?;
                let pinned: i64 = r.get(5)?;
                Ok(HistoryEntry {
                    id: r.get(0)?,
                    path: r.get(1)?,
                    bytes: bytes.max(0) as u64,
                    hashes,
                    created_at: r.get(4)?,
                    pinned: pinned != 0,
                })
            },
        )
        .map_err(|e| CoreError::msg(e.to_string()))?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| CoreError::msg(e.to_string()))?);
    }
    Ok(out)
}

pub async fn clear_history(app: &AppHandle) -> CoreResult<()> {
    init(app).await?;
    let dbp = db_path(app).await?;
    tokio::task::spawn_blocking(move || -> CoreResult<()> {
        let conn = rusqlite_open(&dbp)?;
        conn.execute("DELETE FROM history", [])
            .map_err(|e| CoreError::msg(e.to_string()))?;
        Ok(())
    })
    .await
    .map_err(|e| CoreError::msg(e.to_string()))?
}

pub async fn load_settings(app: &AppHandle) -> CoreResult<Settings> {
    init(app).await?;
    let dbp = db_path(app).await?;
    let json: Option<String> =
        tokio::task::spawn_blocking(move || -> CoreResult<Option<String>> {
            let conn = rusqlite_open(&dbp)?;
            let mut stmt = conn
                .prepare("SELECT value FROM settings WHERE key = 'app'")
                .map_err(|e| CoreError::msg(e.to_string()))?;
            let row: Option<String> = stmt.query_row([], |r| r.get(0)).ok();
            Ok(row)
        })
        .await
        .map_err(|e| CoreError::msg(e.to_string()))??;

    Ok(match json {
        Some(s) => serde_json::from_str(&s).unwrap_or_default(),
        None => Settings::default(),
    })
}

pub async fn save_settings(app: &AppHandle, settings: &Settings) -> CoreResult<()> {
    init(app).await?;
    let json = serde_json::to_string(settings).map_err(|e| CoreError::msg(e.to_string()))?;
    let dbp = db_path(app).await?;
    tokio::task::spawn_blocking(move || -> CoreResult<()> {
        let conn = rusqlite_open(&dbp)?;
        conn.execute(
            "INSERT INTO settings(key, value) VALUES('app', ?1)\
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            rusqlite::params![json],
        )
        .map_err(|e| CoreError::msg(e.to_string()))?;
        prune(&conn)?;
        Ok(())
    })
    .await
    .map_err(|e| CoreError::msg(e.to_string()))??;
    Ok(())
}

fn rusqlite_open(path: &std::path::Path) -> CoreResult<rusqlite::Connection> {
    rusqlite::Connection::open(path).map_err(|e| CoreError::msg(e.to_string()))
}

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS history (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  path        TEXT    NOT NULL,
  bytes       INTEGER NOT NULL,
  hashes      TEXT    NOT NULL,
  created_at  INTEGER NOT NULL,
  pinned      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS history_created_at ON history(created_at DESC);
CREATE INDEX IF NOT EXISTS history_path        ON history(path);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
";

#[cfg(test)]
mod tests {
    use super::*;

    fn db() -> rusqlite::Connection {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        conn.execute_batch(SCHEMA).unwrap();
        conn
    }

    fn insert(conn: &rusqlite::Connection, path: &str, hex: &str, age_days: i64, pinned: bool) {
        conn.execute(
            "INSERT INTO history(path, bytes, hashes, created_at, pinned) \
             VALUES(?1, 1, ?2, strftime('%s','now') - ?3 * 86400, ?4)",
            rusqlite::params![
                path,
                format!("{{\"sha256\":\"{hex}\"}}"),
                age_days,
                pinned as i64
            ],
        )
        .unwrap();
    }

    #[test]
    fn retention_removes_old_unpinned_rows() {
        let conn = db();
        insert(&conn, "/new", "aa", 1, false);
        insert(&conn, "/old", "bb", 120, false);
        insert(&conn, "/old-pinned", "cc", 120, true);
        assert_eq!(prune_older_than(&conn, 90).unwrap(), 1);
        assert_eq!(prune_older_than(&conn, 0).unwrap(), 0);
        let left = query_history(&conn, 10, 0, None).unwrap();
        assert_eq!(left.len(), 2);
    }

    #[test]
    fn search_covers_every_row_and_every_hash() {
        let conn = db();
        for i in 0..600 {
            insert(
                &conn,
                &format!("/files/{i}.bin"),
                &format!("{i:064x}"),
                0,
                false,
            );
        }
        insert(&conn, "/old/needle_report.pdf", "deadbeef", 3, false);
        let by_path = query_history(&conn, 50, 0, Some(like_pattern("needle_report"))).unwrap();
        assert_eq!(by_path.len(), 1);
        let by_hash = query_history(&conn, 50, 0, Some(like_pattern("DEADBEEF"))).unwrap();
        assert_eq!(by_hash.len(), 1);
        let none = query_history(&conn, 50, 0, Some(like_pattern("sha256"))).unwrap();
        assert!(none.is_empty());
        let literal = query_history(&conn, 50, 0, Some(like_pattern("%"))).unwrap();
        assert!(literal.is_empty());
    }
}
