"""
Create the SQLite database (db/voltspec.db) from db/schema.sql.

Works on Windows, Linux and macOS - no Docker needed.

    python db/init_db.py
"""
import sqlite3
from pathlib import Path

DB_DIR = Path(__file__).resolve().parent
SCHEMA = DB_DIR / "schema.sql"
DB_FILE = DB_DIR / "voltspec.db"


def main() -> None:
    with sqlite3.connect(DB_FILE) as conn:
        conn.executescript(SCHEMA.read_text(encoding="utf-8"))
    print(f"Database ready: {DB_FILE}")


if __name__ == "__main__":
    main()
