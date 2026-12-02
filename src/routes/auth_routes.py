"""
Routes: authentication — تسجيل الدخول والتسجيل الجديد.

One class because both endpoints belong to the same auth flow:
  - AuthRoutes -> /auth/login  + /auth/register

Validation lives in the Pydantic models (shape/format) AND in the handlers
(business rules: unique email, active account, password strength), so the
client gets a clear human-readable message for every mistake.
"""
import hashlib
import hmac
import re
import secrets

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, field_validator

from src.database import get_connection

# Same hash_password implementation as account_routes — one source of truth.
from src.routes.account_routes import hash_password

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[a-zA-Z]{2,}$")


def verify_password(password: str, stored_hash: str) -> bool:
    """Check a plain password against the 'salt$digest' we stored."""
    try:
        salt, digest = stored_hash.split("$", 1)
    except ValueError:
        return False
    candidate = hashlib.pbkdf2_hmac(
        "sha256", password.encode(), salt.encode(), 100_000
    ).hex()
    # compare_digest avoids timing attacks — never compare hashes with ==.
    return hmac.compare_digest(candidate, digest)


# ---------------------------------------------------------------------------
# Pydantic models — shape + format validation
# ---------------------------------------------------------------------------
class LoginIn(BaseModel):
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=1, max_length=128)
    remember: bool = False   # "keep me signed in" checkbox (session policy later)

    @field_validator("email")
    @classmethod
    def email_must_look_like_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not EMAIL_PATTERN.match(value):
            raise ValueError("This does not look like a valid email address.")
        return value


class RegisterIn(BaseModel):
    full_name: str = Field(min_length=3, max_length=120)
    company: str | None = Field(default=None, max_length=150)
    email: str = Field(min_length=5, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    role: str = "client"     # client | sales | engineer
    password: str = Field(min_length=8, max_length=128)
    accept_terms: bool

    @field_validator("email")
    @classmethod
    def email_must_look_like_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not EMAIL_PATTERN.match(value):
            raise ValueError("This does not look like a valid email address.")
        return value

    @field_validator("password")
    @classmethod
    def password_must_be_strong(cls, value: str) -> str:
        """At least one lowercase, one uppercase and one digit."""
        if not re.search(r"[a-z]", value):
            raise ValueError("Password needs at least one lowercase letter.")
        if not re.search(r"[A-Z]", value):
            raise ValueError("Password needs at least one uppercase letter.")
        if not re.search(r"\d", value):
            raise ValueError("Password needs at least one digit.")
        return value

    @field_validator("role")
    @classmethod
    def role_must_be_known(cls, value: str) -> str:
        if value not in ("client", "sales", "engineer"):
            raise ValueError("Role must be client, sales or engineer.")
        return value


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
class AuthRoutes:
    """تسجيل الدخول + إنشاء حساب جديد — /auth"""

    router = APIRouter(prefix="/auth", tags=["Authentication"])

    # -- LOGIN ---------------------------------------------------------------
    @router.post("/login", summary="Sign in with work email + password")
    async def login(payload: LoginIn):
        """
        Steps:
          1. Find the user by email (joined with the login account).
          2. Wrong email OR wrong password -> the SAME generic 401 message,
             so nobody can discover which emails exist.
          3. Suspended/locked account -> 403.
          4. Success -> update last_login_at and return safe user data.
        """
        with get_connection() as conn:
            row = conn.execute(
                """
                SELECT u.id, u.username, u.full_name, u.role,
                       a.id AS account_id, a.password_hash, a.account_status
                  FROM users u
                  JOIN accounts a ON a.user_id = u.id
                 WHERE u.email = ?
                """,
                (payload.email,),
            ).fetchone()

            if row is None or not verify_password(
                payload.password, row["password_hash"]
            ):
                raise HTTPException(401, "Invalid email or password.")

            if row["account_status"] != "active":
                raise HTTPException(
                    403,
                    f"Your account is {row['account_status']}. "
                    "Contact your workspace admin.",
                )

            # Mark the successful login.
            conn.execute(
                "UPDATE accounts SET last_login_at = datetime('now') WHERE id = ?",
                (row["account_id"],),
            )

        return {
            "message": "Signed in successfully.",
            "user": {
                "id": row["id"],
                "username": row["username"],
                "email": payload.email,
                "full_name": row["full_name"],
                "role": row["role"],
            },
        }

    # -- REGISTER --------------------------------------------------------------
    @router.post("/register", status_code=201, summary="Create a new workspace account")
    async def register(payload: RegisterIn):
        """
        Steps:
          1. Terms must be accepted (checked in the handler — the model only
             checks the type).
          2. Email must not be used by another user yet.
          3. Create the user (username derived from the email), the login
             account, and — for clients — a matching record in `clients`.
        """
        if not payload.accept_terms:
            raise HTTPException(400, "You must accept the terms to register.")

        with get_connection() as conn:
            # Guard: this email may already exist.
            existing = conn.execute(
                "SELECT id FROM users WHERE email = ?", (payload.email,)
            ).fetchone()
            if existing is not None:
                raise HTTPException(400, "This email is already registered.")

            # Username: email local part; add random suffix on collision.
            username = payload.email.split("@")[0]
            while conn.execute(
                "SELECT id FROM users WHERE username = ?", (username,)
            ).fetchone() is not None:
                username = f"{payload.email.split('@')[0]}_{secrets.token_hex(2)}"

            try:
                cursor = conn.execute(
                    """INSERT INTO users
                           (username, email, full_name, role)
                       VALUES (?, ?, ?, 'employee')""",
                    (username, payload.email, payload.full_name),
                )
                user_id = cursor.lastrowid

                conn.execute(
                    """INSERT INTO accounts (user_id, password_hash)
                           VALUES (?, ?)""",
                    (user_id, hash_password(payload.password)),
                )

                # A "client" registration also opens a record in `clients`,
                # so the sales team sees the company right away.
                if payload.role == "client":
                    conn.execute(
                        """INSERT INTO clients
                               (company_name, contact_name, email, phone)
                           VALUES (?, ?, ?, ?)""",
                        (payload.company or payload.full_name,
                         payload.full_name, payload.email, payload.phone),
                    )
            except Exception as exc:
                raise HTTPException(400, str(exc)) from exc

        return {
            "message": "Account created — you can sign in now.",
            "user": {
                "id": user_id,
                "username": username,
                "email": payload.email,
                "role": payload.role,
            },
        }
