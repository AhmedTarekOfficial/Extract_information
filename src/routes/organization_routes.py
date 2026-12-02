"""
Routes: organizations + branches (sub-organizations).

Grouped in two classes because they are closely related:
  - OrganizationRoutes      -> /organizations        المؤسسات الرئيسية
  - SubOrganizationRoutes   -> /branches              الفروع التابعة
"""
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from src.database import get_connection


# ---------------------------------------------------------------------------
# Pydantic models — what the client may send
# ---------------------------------------------------------------------------
class OrganizationIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    head_office_location: str | None = None
    phone: str | None = None
    email: str | None = None


class SubOrganizationIn(BaseModel):
    organization_id: int
    name: str = Field(min_length=2, max_length=120)
    branch_location: str | None = None
    phone: str | None = None
    is_active: bool = True


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
class OrganizationRoutes:
    """CRUD للمؤسسات الرئيسية — /organizations"""

    router = APIRouter(prefix="/organizations", tags=["Organizations"])

    # -- READ ---------------------------------------------------------------
    @router.get("", summary="List all organizations")
    async def list_organizations():
        """Return every main organization, newest-created last."""
        with get_connection() as conn:
            rows = conn.execute(
                "SELECT * FROM organizations ORDER BY id"
            ).fetchall()
        return [dict(row) for row in rows]

    @router.get("/{org_id}", summary="Get one organization")
    async def get_organization(org_id: int):
        """Fetch a single organization by id, or 404."""
        with get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM organizations WHERE id = ?", (org_id,)
            ).fetchone()
        if row is None:
            raise HTTPException(404, f"Organization {org_id} not found")
        return dict(row)

    # -- CREATE ---------------------------------------------------------------
    @router.post("", status_code=201, summary="Create an organization")
    async def create_organization(payload: OrganizationIn):
        """Insert a new main organization."""
        with get_connection() as conn:
            cursor = conn.execute(
                """INSERT INTO organizations
                       (name, head_office_location, phone, email)
                   VALUES (?, ?, ?, ?)""",
                (payload.name, payload.head_office_location,
                 payload.phone, payload.email),
            )
            new_id = cursor.lastrowid
        return {"id": new_id, **payload.model_dump()}

    # -- UPDATE ---------------------------------------------------------------
    @router.put("/{org_id}", summary="Update an organization")
    async def update_organization(org_id: int, payload: OrganizationIn):
        """Overwrite the given organization's fields."""
        with get_connection() as conn:
            cursor = conn.execute(
                """UPDATE organizations
                      SET name = ?, head_office_location = ?, phone = ?, email = ?
                    WHERE id = ?""",
                (payload.name, payload.head_office_location,
                 payload.phone, payload.email, org_id),
            )
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Organization {org_id} not found")
        return {"id": org_id, **payload.model_dump()}

    # -- DELETE ---------------------------------------------------------------
    @router.delete("/{org_id}", summary="Delete an organization")
    async def delete_organization(org_id: int):
        """
        Delete a main organization.
        All its branches are removed too (ON DELETE CASCADE).
        """
        with get_connection() as conn:
            cursor = conn.execute(
                "DELETE FROM organizations WHERE id = ?", (org_id,)
            )
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Organization {org_id} not found")
        return {"deleted": org_id}


class SubOrganizationRoutes:
    """CRUD للفروع — /branches (كل فرع تابع لمؤسسة رئيسية)"""

    router = APIRouter(prefix="/branches", tags=["Organizations"])

    # -- READ ---------------------------------------------------------------
    @router.get("", summary="List branches (optionally filter by organization)")
    async def list_branches(
        organization_id: int | None = Query(default=None),
    ):
        """
        Return branches.
        Pass ?organization_id=1 to get only that organization's branches.
        """
        query = "SELECT * FROM sub_organizations"
        params: tuple = ()
        if organization_id is not None:
            query += " WHERE organization_id = ?"
            params = (organization_id,)
        query += " ORDER BY id"

        with get_connection() as conn:
            rows = conn.execute(query, params).fetchall()
        return [dict(row) for row in rows]

    @router.get("/{branch_id}", summary="Get one branch")
    async def get_branch(branch_id: int):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM sub_organizations WHERE id = ?", (branch_id,)
            ).fetchone()
        if row is None:
            raise HTTPException(404, f"Branch {branch_id} not found")
        return dict(row)

    # -- CREATE ---------------------------------------------------------------
    @router.post("", status_code=201, summary="Create a branch")
    async def create_branch(payload: SubOrganizationIn):
        """Attach a new branch to a main organization."""
        with get_connection() as conn:
            # Guard: the parent must exist, or the FK error is cryptic.
            parent = conn.execute(
                "SELECT id FROM organizations WHERE id = ?",
                (payload.organization_id,),
            ).fetchone()
            if parent is None:
                raise HTTPException(
                    400, f"Organization {payload.organization_id} not found"
                )

            cursor = conn.execute(
                """INSERT INTO sub_organizations
                       (organization_id, name, branch_location, phone, is_active)
                   VALUES (?, ?, ?, ?, ?)""",
                (payload.organization_id, payload.name,
                 payload.branch_location, payload.phone,
                 int(payload.is_active)),
            )
            new_id = cursor.lastrowid
        return {"id": new_id, **payload.model_dump()}

    # -- UPDATE ---------------------------------------------------------------
    @router.put("/{branch_id}", summary="Update a branch")
    async def update_branch(branch_id: int, payload: SubOrganizationIn):
        with get_connection() as conn:
            cursor = conn.execute(
                """UPDATE sub_organizations
                      SET organization_id = ?, name = ?,
                          branch_location = ?, phone = ?, is_active = ?
                    WHERE id = ?""",
                (payload.organization_id, payload.name,
                 payload.branch_location, payload.phone,
                 int(payload.is_active), branch_id),
            )
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Branch {branch_id} not found")
        return {"id": branch_id, **payload.model_dump()}

    # -- DELETE ---------------------------------------------------------------
    @router.delete("/{branch_id}", summary="Delete a branch")
    async def delete_branch(branch_id: int):
        with get_connection() as conn:
            cursor = conn.execute(
                "DELETE FROM sub_organizations WHERE id = ?", (branch_id,)
            )
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Branch {branch_id} not found")
        return {"deleted": branch_id}
