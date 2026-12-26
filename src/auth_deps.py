"""
Real token-based authentication and role-based authorization dependencies.

Tokens are opaque random 384-bit URL-safe strings; only their SHA-256 digest
is stored in SQLite (`auth_sessions.token_hash`), so raw tokens are never at
rest in the database.
"""
from datetime import datetime, timedelta, timezone
import hashlib
import secrets
import sqlite3
from typing import Callable

from fastapi import Depends, Header, HTTPException, status

from src.database import get_connection


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_session_token(
    conn: sqlite3.Connection,
    user_id: int,
    remember: bool = False,
) -> str:
    """Create a persisted session token in `auth_sessions` and return raw token."""
    raw_token = secrets.token_urlsafe(48)
    ttl = timedelta(days=7) if remember else timedelta(hours=24)
    expires_at = (datetime.now(timezone.utc) + ttl).strftime("%Y-%m-%d %H:%M:%S")
    conn.execute(
        """
        INSERT INTO auth_sessions (user_id, token_hash, expires_at)
        VALUES (?, ?, ?)
        """,
        (user_id, hash_token(raw_token), expires_at),
    )
    return raw_token


def extract_bearer_token(authorization: str | None) -> str:
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    parts = authorization.strip().split()
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1]:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authorization header format.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return parts[1]


def get_current_user(
    authorization: str | None = Header(default=None, alias="Authorization"),
) -> dict:
    """Validate Bearer token against SQLite `auth_sessions` and return current user."""
    raw_token = extract_bearer_token(authorization)
    token_digest = hash_token(raw_token)
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")

    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT u.id, u.username, u.email, u.full_name, u.phone,
                   u.department, u.engineering_license_id, u.role, u.created_at,
                   a.account_status,
                   s.id AS session_id, s.expires_at, s.revoked_at
              FROM auth_sessions s
              JOIN users u ON u.id = s.user_id
              JOIN accounts a ON a.user_id = u.id
             WHERE s.token_hash = ?
            """,
            (token_digest,),
        ).fetchone()

    if row is None or row["revoked_at"] is not None or row["expires_at"] <= now_str:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or invalid. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if row["account_status"] != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Your account is {row['account_status']}. Contact your workspace admin.",
        )

    return {
        "id": row["id"],
        "username": row["username"],
        "email": row["email"],
        "full_name": row["full_name"],
        "phone": row["phone"] or "",
        "department": row["department"] or "",
        "engineering_license_id": row["engineering_license_id"] or "",
        "role": row["role"],
        "account_status": row["account_status"],
        "created_at": row["created_at"],
        "_session_id": row["session_id"],
        "_token_hash": token_digest,
    }


def sanitize_user(user: dict) -> dict:
    """Strip internal session metadata before sending user JSON to clients."""
    return {
        "id": user["id"],
        "username": user["username"],
        "email": user["email"],
        "full_name": user["full_name"],
        "phone": user.get("phone") or "",
        "department": user.get("department") or "",
        "engineering_license_id": user.get("engineering_license_id") or "",
        "role": user["role"],
        "account_status": user.get("account_status", "active"),
        "created_at": user.get("created_at"),
    }


def require_roles(*allowed_roles: str) -> Callable:
    """Role-based authorization dependency."""
    allowed = set(allowed_roles)

    def _checker(current_user: dict = Depends(get_current_user)) -> dict:
        if current_user["role"] not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action.",
            )
        return current_user

    return _checker
