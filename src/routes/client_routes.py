"""
Routes: clients — العملاء.

One class: ClientRoutes -> /clients
"""
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from src.database import get_connection


# ---------------------------------------------------------------------------
# Pydantic model
# ---------------------------------------------------------------------------
class ClientIn(BaseModel):
    company_name: str = Field(min_length=2, max_length=150)
    contact_name: str | None = None
    email: str | None = None
    phone: str | None = None
    address: str | None = None
    is_active: bool = True


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
class ClientRoutes:
    """CRUD للعملاء — /clients"""

    router = APIRouter(prefix="/clients", tags=["Clients"])

    # -- READ ---------------------------------------------------------------
    @router.get("", summary="List clients (optionally only active ones)")
    async def list_clients(
        active_only: bool = Query(default=False),
    ):
        """Return clients; pass ?active_only=true to skip inactive ones."""
        query = "SELECT * FROM clients"
        if active_only:
            query += " WHERE is_active = 1"
        query += " ORDER BY id"

        with get_connection() as conn:
            rows = conn.execute(query).fetchall()
        return [dict(row) for row in rows]

    @router.get("/{client_id}", summary="Get one client")
    async def get_client(client_id: int):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM clients WHERE id = ?", (client_id,)
            ).fetchone()
        if row is None:
            raise HTTPException(404, f"Client {client_id} not found")
        return dict(row)

    # -- CREATE ---------------------------------------------------------------
    @router.post("", status_code=201, summary="Create a client")
    async def create_client(payload: ClientIn):
        with get_connection() as conn:
            cursor = conn.execute(
                """INSERT INTO clients
                       (company_name, contact_name, email, phone,
                        address, is_active)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (payload.company_name, payload.contact_name, payload.email,
                 payload.phone, payload.address, int(payload.is_active)),
            )
            new_id = cursor.lastrowid
        return {"id": new_id, **payload.model_dump()}

    # -- UPDATE ---------------------------------------------------------------
    @router.put("/{client_id}", summary="Update a client")
    async def update_client(client_id: int, payload: ClientIn):
        with get_connection() as conn:
            cursor = conn.execute(
                """UPDATE clients
                      SET company_name = ?, contact_name = ?, email = ?,
                          phone = ?, address = ?, is_active = ?
                    WHERE id = ?""",
                (payload.company_name, payload.contact_name, payload.email,
                 payload.phone, payload.address, int(payload.is_active),
                 client_id),
            )
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Client {client_id} not found")
        return {"id": client_id, **payload.model_dump()}

    # -- DELETE ---------------------------------------------------------------
    @router.delete("/{client_id}", summary="Delete a client")
    async def delete_client(client_id: int):
        with get_connection() as conn:
            cursor = conn.execute(
                "DELETE FROM clients WHERE id = ?", (client_id,)
            )
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Client {client_id} not found")
        return {"deleted": client_id}
