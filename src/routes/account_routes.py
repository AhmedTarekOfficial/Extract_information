"""
Routes: users + accounts — مستخدمو النظام وحسابات الدخول.

Two classes in one module because a login account belongs to a user:
  - UserRoutes    -> /users     بيانات المستخدم (بدون أسرار)
  - AccountRoutes -> /accounts  بيانات الدخول (password hash — never returned)
"""
import hashlib
import os

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from src.database import get_connection


# ---------------------------------------------------------------------------
# Password hashing (stdlib — swap for bcrypt/argon2 before real production)
# ---------------------------------------------------------------------------
def hash_password(password: str) -> str:
    """PBKDF2 with a random salt -> 'salt$digest'. Never store plain text."""
    salt = os.urandom(16).hex()
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode(), salt.encode(), 100_000
    ).hex()
    return f"{salt}${digest}"


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------
class UserIn(BaseModel):
    username: str = Field(min_length=3, max_length=60)
    email: str | None = None
    full_name: str | None = None
    role: str = "employee"          # admin | manager | employee
    employee_id: int | None = None  # optional link to the HR record


class UserUpdate(BaseModel):
    username: str | None = None
    email: str | None = None
    full_name: str | None = None
    role: str | None = None
    employee_id: int | None = None


class AccountIn(BaseModel):
    user_id: int
    password: str = Field(min_length=8, max_length=128)
    account_status: str = "active"  # active | suspended | locked


class AccountUpdate(BaseModel):
    password: str | None = Field(default=None, min_length=8, max_length=128)
    account_status: str | None = None


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
class UserRoutes:
    """CRUD للمستخدمين — /users (بدون أي بيانات حساسة)"""

    router = APIRouter(prefix="/users", tags=["Users & Accounts"])

    # -- READ ---------------------------------------------------------------
    @router.get("", summary="List users (optionally filter by role)")
    async def list_users(
        role: str | None = Query(default=None),
    ):
        """Return users with the linked employee name when present."""
        base = """
            SELECT u.id, u.username, u.email, u.full_name, u.role,
                   u.employee_id, u.created_at,
                   e.full_name AS employee_name
              FROM users u
         LEFT JOIN employees e ON e.id = u.employee_id
        """
        params: tuple = ()
        if role is not None:
            base += " WHERE u.role = ?"
            params = (role,)
        base += " ORDER BY u.id"

        with get_connection() as conn:
            rows = conn.execute(base, params).fetchall()
        return [dict(row) for row in rows]

    @router.get("/{user_id}", summary="Get one user")
    async def get_user(user_id: int):
        with get_connection() as conn:
            row = conn.execute(
                """
                SELECT u.id, u.username, u.email, u.full_name, u.role,
                       u.employee_id, u.created_at,
                       e.full_name AS employee_name
                  FROM users u
             LEFT JOIN employees e ON e.id = u.employee_id
                 WHERE u.id = ?
                """,
                (user_id,),
            ).fetchone()
        if row is None:
            raise HTTPException(404, f"User {user_id} not found")
        return dict(row)

    # -- CREATE ---------------------------------------------------------------
    @router.post("", status_code=201, summary="Create a user")
    async def create_user(payload: UserIn):
        if payload.role not in ("admin", "manager", "employee"):
            raise HTTPException(400, "role must be admin | manager | employee")

        with get_connection() as conn:
            try:
                cursor = conn.execute(
                    """INSERT INTO users
                           (username, email, full_name, role, employee_id)
                       VALUES (?, ?, ?, ?, ?)""",
                    (payload.username, payload.email, payload.full_name,
                     payload.role, payload.employee_id),
                )
                new_id = cursor.lastrowid
            except Exception as exc:
                message = str(exc)
                if "UNIQUE" in message:
                    raise HTTPException(
                        400, "Username or email already exists."
                    ) from exc
                raise HTTPException(400, message) from exc
        return {"id": new_id, **payload.model_dump()}

    # -- UPDATE ---------------------------------------------------------------
    @router.put("/{user_id}", summary="Update a user")
    async def update_user(user_id: int, payload: UserUpdate):
        # Build only the fields the client actually sent.
        updates = payload.model_dump(exclude_none=True)
        if not updates:
            raise HTTPException(400, "No fields to update.")

        if "role" in updates and updates["role"] not in (
            "admin", "manager", "employee",
        ):
            raise HTTPException(400, "role must be admin | manager | employee")

        set_clause = ", ".join(f"{column} = ?" for column in updates)
        values = list(updates.values()) + [user_id]

        with get_connection() as conn:
            cursor = conn.execute(
                f"UPDATE users SET {set_clause} WHERE id = ?", values
            )
            if cursor.rowcount == 0:
                raise HTTPException(404, f"User {user_id} not found")
        return {"id": user_id, "updated": list(updates.keys())}

    # -- DELETE ---------------------------------------------------------------
    @router.delete("/{user_id}", summary="Delete a user")
    async def delete_user(user_id: int):
        """The login account goes too (ON DELETE CASCADE on accounts)."""
        with get_connection() as conn:
            cursor = conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
            if cursor.rowcount == 0:
                raise HTTPException(404, f"User {user_id} not found")
        return {"deleted": user_id}


class AccountRoutes:
    """حسابات الدخول — /accounts (الـ password_hash لا يُعاد أبداً)"""

    router = APIRouter(prefix="/accounts", tags=["Users & Accounts"])

    # -- READ ---------------------------------------------------------------
    @router.get("", summary="List accounts (safe fields only)")
    async def list_accounts():
        """Password hashes are NEVER included in any response."""
        with get_connection() as conn:
            rows = conn.execute(
                """
                SELECT a.id, a.user_id, a.account_status,
                       a.last_login_at, a.created_at,
                       u.username
                  FROM accounts a
                  JOIN users u ON u.id = a.user_id
              ORDER BY a.id
                """
            ).fetchall()
        return [dict(row) for row in rows]

    @router.get("/{account_id}", summary="Get one account (safe fields only)")
    async def get_account(account_id: int):
        with get_connection() as conn:
            row = conn.execute(
                """
                SELECT id, user_id, account_status, last_login_at, created_at
                  FROM accounts WHERE id = ?
                """,
                (account_id,),
            ).fetchone()
        if row is None:
            raise HTTPException(404, f"Account {account_id} not found")
        return dict(row)

    # -- CREATE ---------------------------------------------------------------
    @router.post("", status_code=201, summary="Create a login account")
    async def create_account(payload: AccountIn):
        """Store a hashed password for an existing user."""
        with get_connection() as conn:
            # Guard: the user must exist first.
            user = conn.execute(
                "SELECT id FROM users WHERE id = ?", (payload.user_id,)
            ).fetchone()
            if user is None:
                raise HTTPException(400, f"User {payload.user_id} not found")

            try:
                cursor = conn.execute(
                    """INSERT INTO accounts
                           (user_id, password_hash, account_status)
                       VALUES (?, ?, ?)""",
                    (payload.user_id,
                     hash_password(payload.password),
                     payload.account_status),
                )
                new_id = cursor.lastrowid
            except Exception as exc:
                if "UNIQUE" in str(exc):
                    raise HTTPException(
                        400,
                        f"User {payload.user_id} already has an account.",
                    ) from exc
                raise HTTPException(400, str(exc)) from exc
        return {
            "id": new_id,
            "user_id": payload.user_id,
            "account_status": payload.account_status,
        }

    # -- UPDATE ---------------------------------------------------------------
    @router.put("/{account_id}", summary="Change password / status")
    async def update_account(account_id: int, payload: AccountUpdate):
        updates = payload.model_dump(exclude_none=True)
        if not updates:
            raise HTTPException(400, "No fields to update.")

        # Hash the new password if one was sent.
        if "password" in updates:
            updates["password_hash"] = hash_password(updates.pop("password"))

        set_clause = ", ".join(f"{column} = ?" for column in updates)
        values = list(updates.values()) + [account_id]

        with get_connection() as conn:
            cursor = conn.execute(
                f"UPDATE accounts SET {set_clause} WHERE id = ?", values
            )
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Account {account_id} not found")
        return {"id": account_id, "updated": list(updates.keys())}

    # -- DELETE ---------------------------------------------------------------
    @router.delete("/{account_id}", summary="Delete a login account")
    async def delete_account(account_id: int):
        """The user record stays; only the credentials are removed."""
        with get_connection() as conn:
            cursor = conn.execute(
                "DELETE FROM accounts WHERE id = ?", (account_id,)
            )
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Account {account_id} not found")
        return {"deleted": account_id}
