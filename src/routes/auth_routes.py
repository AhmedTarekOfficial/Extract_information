"""
Routes: authentication & authorization — /auth

Endpoints:
  - POST /auth/login
  - POST /auth/register
  - POST /auth/register-company
  - GET  /auth/me
  - PUT  /auth/me
  - POST /auth/logout
  - POST /auth/change-password
  - POST /auth/forgot-password
"""
import hashlib
import hmac
import re
import secrets

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from src.auth_deps import (
    create_session_token,
    get_current_user,
    sanitize_user,
)
from src.database import get_connection
from src.routes.account_routes import hash_password

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[a-zA-Z]{2,}$")


def verify_password(password: str, stored_hash: str) -> bool:
    """Check a plain password against the 'salt$digest' stored in SQLite."""
    try:
        salt, digest = stored_hash.split("$", 1)
    except ValueError:
        return False
    candidate = hashlib.pbkdf2_hmac(
        "sha256", password.encode(), salt.encode(), 100_000
    ).hex()
    return hmac.compare_digest(candidate, digest)


def _validate_email_value(value: str) -> str:
    cleaned = value.strip().lower()
    if not EMAIL_PATTERN.match(cleaned):
        raise ValueError("This does not look like a valid email address.")
    return cleaned


def _validate_strong_password(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters.")
    if not re.search(r"[a-z]", value):
        raise ValueError("Password needs at least one lowercase letter.")
    if not re.search(r"[A-Z]", value):
        raise ValueError("Password needs at least one uppercase letter.")
    if not re.search(r"\d", value):
        raise ValueError("Password needs at least one digit.")
    return value


def _generate_unique_username(conn, email: str) -> str:
    base = re.sub(r"[^a-zA-Z0-9._-]", "", email.split("@")[0]) or "user"
    username = base[:48]
    while (
        conn.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
        is not None
    ):
        username = f"{base[:40]}_{secrets.token_hex(2)}"
    return username


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------
class LoginIn(BaseModel):
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=1, max_length=128)
    remember: bool = False

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return _validate_email_value(value)


class RegisterIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    company: str | None = Field(default=None, max_length=150)
    email: str = Field(min_length=5, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    role: str = "employee"
    password: str = Field(min_length=8, max_length=128)
    accept_terms: bool

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return _validate_email_value(value)

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return _validate_strong_password(value)

    @field_validator("role")
    @classmethod
    def check_role(cls, value: str) -> str:
        if value not in ("employee", "manager", "client", "sales", "engineer"):
            raise ValueError("Invalid role.")
        return value


class CompanyRegisterIn(BaseModel):
    company_name: str = Field(min_length=2, max_length=150)
    company_email: str = Field(min_length=5, max_length=120)
    company_size: str | None = Field(default=None, max_length=60)
    country: str | None = Field(default=None, max_length=80)
    website: str | None = Field(default=None, max_length=200)
    full_name: str = Field(min_length=2, max_length=120)
    job_title: str | None = Field(default=None, max_length=100)
    password: str = Field(min_length=8, max_length=128)
    accept_terms: bool

    @field_validator("company_email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return _validate_email_value(value)

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return _validate_strong_password(value)


class ProfileUpdateIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=120)
    phone: str | None = Field(default="", max_length=40)
    department: str | None = Field(default="", max_length=120)
    engineering_license_id: str | None = Field(default="", max_length=80)

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return _validate_email_value(value)


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_new_password(cls, value: str) -> str:
        return _validate_strong_password(value)


class ForgotPasswordIn(BaseModel):
    email: str = Field(min_length=5, max_length=120)

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return _validate_email_value(value)


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
class AuthRoutes:
    """Authentication & session endpoints — /auth"""

    router = APIRouter(prefix="/auth", tags=["Authentication"])

    @router.post("/login", summary="Sign in with work email + password")
    async def login(payload: LoginIn):
        with get_connection() as conn:
            row = conn.execute(
                """
                SELECT u.id, u.username, u.email, u.full_name, u.phone,
                       u.department, u.engineering_license_id, u.role, u.created_at,
                       a.id AS account_id, a.password_hash, a.account_status
                  FROM users u
                  JOIN accounts a ON a.user_id = u.id
                 WHERE lower(u.email) = ?
                """,
                (payload.email,),
            ).fetchone()

            if row is None or not verify_password(payload.password, row["password_hash"]):
                raise HTTPException(401, "Invalid email or password.")

            if row["account_status"] != "active":
                raise HTTPException(
                    403,
                    f"Your account is {row['account_status']}. Contact your workspace admin.",
                )

            conn.execute(
                "UPDATE accounts SET last_login_at = datetime('now') WHERE id = ?",
                (row["account_id"],),
            )
            access_token = create_session_token(conn, row["id"], remember=payload.remember)

        return {
            "message": "Signed in successfully.",
            "access_token": access_token,
            "token_type": "bearer",
            "user": {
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
            },
        }

    @router.post("/register", status_code=201, summary="Create a new user account")
    async def register(payload: RegisterIn):
        if not payload.accept_terms:
            raise HTTPException(400, "You must accept the terms to register.")

        db_role = "manager" if payload.role == "manager" else "employee"

        with get_connection() as conn:
            existing = conn.execute(
                "SELECT id FROM users WHERE lower(email) = ?", (payload.email,)
            ).fetchone()
            if existing is not None:
                raise HTTPException(400, "This email is already registered.")

            username = _generate_unique_username(conn, payload.email)

            try:
                cursor = conn.execute(
                    """
                    INSERT INTO users (username, email, full_name, phone, role)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        username,
                        payload.email,
                        payload.full_name.strip(),
                        (payload.phone or "").strip(),
                        db_role,
                    ),
                )
                user_id = cursor.lastrowid

                conn.execute(
                    "INSERT INTO accounts (user_id, password_hash) VALUES (?, ?)",
                    (user_id, hash_password(payload.password)),
                )

                if payload.role == "client":
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO clients (company_name, contact_name, email, phone)
                        VALUES (?, ?, ?, ?)
                        """,
                        (
                            payload.company or payload.full_name.strip(),
                            payload.full_name.strip(),
                            payload.email,
                            (payload.phone or "").strip() or None,
                        ),
                    )

                access_token = create_session_token(conn, user_id, remember=False)
            except Exception as exc:
                raise HTTPException(400, str(exc)) from exc

        return {
            "message": "Account created successfully.",
            "access_token": access_token,
            "token_type": "bearer",
            "user": {
                "id": user_id,
                "username": username,
                "email": payload.email,
                "full_name": payload.full_name.strip(),
                "phone": (payload.phone or "").strip(),
                "department": "",
                "engineering_license_id": "",
                "role": db_role,
                "account_status": "active",
            },
        }

    @router.post("/register-company", status_code=201, summary="Create a company workspace and admin account")
    async def register_company(payload: CompanyRegisterIn):
        if not payload.accept_terms:
            raise HTTPException(400, "You must accept the terms to register.")

        with get_connection() as conn:
            existing_user = conn.execute(
                "SELECT id FROM users WHERE lower(email) = ?", (payload.company_email,)
            ).fetchone()
            if existing_user is not None:
                raise HTTPException(400, "This work email is already registered.")

            existing_org = conn.execute(
                "SELECT id FROM organizations WHERE lower(name) = ?",
                (payload.company_name.strip().lower(),),
            ).fetchone()
            if existing_org is not None:
                raise HTTPException(400, "A company with this name is already registered.")

            username = _generate_unique_username(conn, payload.company_email)

            try:
                conn.execute(
                    """
                    INSERT INTO organizations (name, head_office_location, email)
                    VALUES (?, ?, ?)
                    """,
                    (
                        payload.company_name.strip(),
                        (payload.country or "").strip() or None,
                        payload.company_email,
                    ),
                )
                cursor = conn.execute(
                    """
                    INSERT INTO users (username, email, full_name, department, role)
                    VALUES (?, ?, ?, ?, 'admin')
                    """,
                    (
                        username,
                        payload.company_email,
                        payload.full_name.strip(),
                        (payload.job_title or "").strip(),
                    ),
                )
                user_id = cursor.lastrowid
                conn.execute(
                    "INSERT INTO accounts (user_id, password_hash) VALUES (?, ?)",
                    (user_id, hash_password(payload.password)),
                )
                access_token = create_session_token(conn, user_id, remember=False)
            except Exception as exc:
                raise HTTPException(400, str(exc)) from exc

        return {
            "message": "Company workspace created successfully.",
            "access_token": access_token,
            "token_type": "bearer",
            "user": {
                "id": user_id,
                "username": username,
                "email": payload.company_email,
                "full_name": payload.full_name.strip(),
                "phone": "",
                "department": (payload.job_title or "").strip(),
                "engineering_license_id": "",
                "role": "admin",
                "account_status": "active",
            },
        }

    @router.get("/me", summary="Return the currently authenticated user")
    async def get_me(current_user: dict = Depends(get_current_user)):
        return {"user": sanitize_user(current_user)}

    @router.put("/me", summary="Update the authenticated user's profile")
    async def update_me(
        payload: ProfileUpdateIn,
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            conflict = conn.execute(
                "SELECT id FROM users WHERE lower(email) = ? AND id != ?",
                (payload.email, current_user["id"]),
            ).fetchone()
            if conflict is not None:
                raise HTTPException(400, "That email address is already in use.")

            conn.execute(
                """
                UPDATE users
                   SET full_name = ?,
                       email = ?,
                       phone = ?,
                       department = ?,
                       engineering_license_id = ?
                 WHERE id = ?
                """,
                (
                    payload.full_name.strip(),
                    payload.email,
                    (payload.phone or "").strip(),
                    (payload.department or "").strip(),
                    (payload.engineering_license_id or "").strip(),
                    current_user["id"],
                ),
            )
            row = conn.execute(
                """
                SELECT id, username, email, full_name, phone, department,
                       engineering_license_id, role, created_at
                  FROM users
                 WHERE id = ?
                """,
                (current_user["id"],),
            ).fetchone()

        return {
            "message": "Profile updated successfully.",
            "user": {
                "id": row["id"],
                "username": row["username"],
                "email": row["email"],
                "full_name": row["full_name"],
                "phone": row["phone"] or "",
                "department": row["department"] or "",
                "engineering_license_id": row["engineering_license_id"] or "",
                "role": row["role"],
                "account_status": current_user["account_status"],
                "created_at": row["created_at"],
            },
        }

    @router.post("/logout", summary="Revoke the active session token")
    async def logout(current_user: dict = Depends(get_current_user)):
        with get_connection() as conn:
            conn.execute(
                "UPDATE auth_sessions SET revoked_at = datetime('now') WHERE id = ?",
                (current_user["_session_id"],),
            )
        return {"message": "Signed out successfully."}

    @router.post("/change-password", summary="Change password for the authenticated user")
    async def change_password(
        payload: ChangePasswordIn,
        current_user: dict = Depends(get_current_user),
    ):
        with get_connection() as conn:
            account = conn.execute(
                "SELECT id, password_hash FROM accounts WHERE user_id = ?",
                (current_user["id"],),
            ).fetchone()
            if account is None or not verify_password(
                payload.current_password, account["password_hash"]
            ):
                raise HTTPException(400, "Current password is incorrect.")

            conn.execute(
                "UPDATE accounts SET password_hash = ? WHERE id = ?",
                (hash_password(payload.new_password), account["id"]),
            )
            # Revoke all other sessions for security
            conn.execute(
                """
                UPDATE auth_sessions
                   SET revoked_at = datetime('now')
                 WHERE user_id = ? AND id != ? AND revoked_at IS NULL
                """,
                (current_user["id"], current_user["_session_id"]),
            )

        return {"message": "Password updated successfully."}

    @router.post("/forgot-password", summary="Request password recovery")
    async def forgot_password(payload: ForgotPasswordIn):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT id FROM users WHERE lower(email) = ?",
                (payload.email,),
            ).fetchone()
            if row is not None:
                conn.execute(
                    """
                    INSERT INTO project_activities (user_id, title, description, color)
                    VALUES (?, ?, ?, ?)
                    """,
                    (
                        row["id"],
                        "Password reset requested",
                        f"Recovery request logged for {payload.email}",
                        "#eab308",
                    ),
                )
        return {
            "message": "If an account exists for that email, recovery instructions have been logged."
        }
