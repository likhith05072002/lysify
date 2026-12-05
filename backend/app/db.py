"""One SQLite table of JSON documents, scoped by user. Enough for early users."""
import json
import sqlite3
import threading
import time
import uuid

from . import config

_lock = threading.RLock()
_conn: sqlite3.Connection | None = None


def _db() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        config.DATA_DIR.mkdir(parents=True, exist_ok=True)
        _conn = sqlite3.connect(config.DATA_DIR / "lysifi.db", check_same_thread=False)
        _conn.execute("PRAGMA journal_mode=WAL")
        _conn.execute("CREATE TABLE IF NOT EXISTS items (kind TEXT, id TEXT, user_id TEXT,"
                      " parent TEXT, data TEXT, created REAL, PRIMARY KEY (kind, id))")
        _conn.execute("CREATE INDEX IF NOT EXISTS items_user ON items (kind, user_id, parent)")
    return _conn


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:16]}"


def put(kind: str, item_id: str, user_id: str, data: dict, parent: str = "") -> dict:
    with _lock:
        _db().execute(
            "INSERT INTO items VALUES (?,?,?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data",
            (kind, item_id, user_id, parent, json.dumps(data), time.time()))
        _db().commit()
    return data


def get(kind: str, item_id: str, user_id: str | None = None) -> dict | None:
    """With user_id, another user's item reads as missing."""
    with _lock:
        row = _db().execute("SELECT user_id, data FROM items WHERE kind=? AND id=?",
                            (kind, item_id)).fetchone()
    if row is None or (user_id is not None and row[0] != user_id):
        return None
    return json.loads(row[1])


def find(kind: str, user_id: str | None = None, parent: str | None = None) -> list[dict]:
    """Newest first."""
    sql, args = "SELECT data FROM items WHERE kind=?", [kind]
    if user_id is not None:
        sql, args = sql + " AND user_id=?", args + [user_id]
    if parent is not None:
        sql, args = sql + " AND parent=?", args + [parent]
    with _lock:
        rows = _db().execute(sql + " ORDER BY created DESC", args).fetchall()
    return [json.loads(r[0]) for r in rows]


def delete(kind: str, item_id: str) -> None:
    with _lock:
        _db().execute("DELETE FROM items WHERE kind=? AND id=?", (kind, item_id))
        _db().commit()


def delete_parent(user_id: str, parent: str) -> None:
    with _lock:
        _db().execute("DELETE FROM items WHERE user_id=? AND parent=?", (user_id, parent))
        _db().commit()


def delete_user(user_id: str) -> None:
    with _lock:
        _db().execute("DELETE FROM items WHERE user_id=?", (user_id,))
        _db().commit()
