"""
SQLite connection helper and idempotent schema bootstrap.

The database is a plain file at db/voltspec.db — every route opens a
short-lived connection and closes it, with foreign keys enforced.
"""
import sqlite3
from pathlib import Path

# Project root = parent of src/ ; database lives in db/
PROJECT_ROOT = Path(__file__).resolve().parent.parent
DB_PATH = PROJECT_ROOT / "db" / "voltspec.db"
SCHEMA_PATH = PROJECT_ROOT / "db" / "schema.sql"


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


def init_schema() -> None:
    """Ensure all tables and profile columns exist without wiping existing data."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with get_connection() as conn:
        if SCHEMA_PATH.exists():
            conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))

        # Idempotent column additions for pre-existing users tables
        existing_cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(users)").fetchall()
        }
        for col_name in ("phone", "department", "engineering_license_id"):
            if col_name not in existing_cols:
                conn.execute(f"ALTER TABLE users ADD COLUMN {col_name} TEXT")
