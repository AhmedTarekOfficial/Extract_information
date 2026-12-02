"""
Routes: departments — الأقسام داخل كل فرع.

One class because the entity is self-contained: DepartmentRoutes -> /departments
"""
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from src.database import get_connection


# ---------------------------------------------------------------------------
# Pydantic model
# ---------------------------------------------------------------------------
class DepartmentIn(BaseModel):
    sub_organization_id: int          # which branch owns this department
    name: str = Field(min_length=2, max_length=120)


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
class DepartmentRoutes:
    """CRUD للأقسام — /departments"""

    router = APIRouter(prefix="/departments", tags=["Departments"])

    # -- READ ---------------------------------------------------------------
    @router.get("", summary="List departments (optionally filter by branch)")
    async def list_departments(
        sub_organization_id: int | None = Query(default=None),
    ):
        """
        Return departments with the branch name joined in,
        so the response is readable without extra requests.
        """
        base = """
            SELECT d.*, s.name AS branch_name
              FROM departments d
              JOIN sub_organizations s ON s.id = d.sub_organization_id
        """
        params: tuple = ()
        if sub_organization_id is not None:
            base += " WHERE d.sub_organization_id = ?"
            params = (sub_organization_id,)
        base += " ORDER BY d.id"

        with get_connection() as conn:
            rows = conn.execute(base, params).fetchall()
        return [dict(row) for row in rows]

    @router.get("/{dept_id}", summary="Get one department")
    async def get_department(dept_id: int):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM departments WHERE id = ?", (dept_id,)
            ).fetchone()
        if row is None:
            raise HTTPException(404, f"Department {dept_id} not found")
        return dict(row)

    # -- CREATE ---------------------------------------------------------------
    @router.post("", status_code=201, summary="Create a department")
    async def create_department(payload: DepartmentIn):
        """Add a department under an existing branch."""
        with get_connection() as conn:
            # Guard: the parent branch must exist.
            parent = conn.execute(
                "SELECT id FROM sub_organizations WHERE id = ?",
                (payload.sub_organization_id,),
            ).fetchone()
            if parent is None:
                raise HTTPException(
                    400, f"Branch {payload.sub_organization_id} not found"
                )

            cursor = conn.execute(
                """INSERT INTO departments (sub_organization_id, name)
                       VALUES (?, ?)""",
                (payload.sub_organization_id, payload.name),
            )
            new_id = cursor.lastrowid
        return {"id": new_id, **payload.model_dump()}

    # -- UPDATE ---------------------------------------------------------------
    @router.put("/{dept_id}", summary="Update a department")
    async def update_department(dept_id: int, payload: DepartmentIn):
        with get_connection() as conn:
            cursor = conn.execute(
                """UPDATE departments
                      SET sub_organization_id = ?, name = ?
                    WHERE id = ?""",
                (payload.sub_organization_id, payload.name, dept_id),
            )
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Department {dept_id} not found")
        return {"id": dept_id, **payload.model_dump()}

    # -- DELETE ---------------------------------------------------------------
    @router.delete("/{dept_id}", summary="Delete a department")
    async def delete_department(dept_id: int):
        """
        Managers keep existing but lose their department link
        (ON DELETE SET NULL on managers.department_id).
        """
        with get_connection() as conn:
            cursor = conn.execute(
                "DELETE FROM departments WHERE id = ?", (dept_id,)
            )
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Department {dept_id} not found")
        return {"deleted": dept_id}
