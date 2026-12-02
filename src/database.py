"""
SQLite connection helper.

The database is a plain file at db/voltspec.db — it was created through
Docker (db/db.sh init with db/schema.sql) and needs no server: every route
opens a short-lived connection and closes it.
"""
import sqlite3
from pathlib import Path

# Project root = parent of src/ ; database lives in db/
PROJECT_ROOT = Path(__file__).resolve().parent.parent
DB_PATH = PROJECT_ROOT / "db" / "voltspec.db"


def get_connection() -> sqlite3.Connection:
    """
    Open a fresh SQLite connection.

    - row_factory = Row  -> lets us read rows like dicts: row["name"]
    - PRAGMA foreign_keys = ON -> SQLite ignores FKs by default per
      connection, so we must enable it every time or CASCADE never fires.
    """
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn
