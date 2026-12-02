"""
Routes: HR — employees, managers, jobs.

Three classes in one module because they belong to the same domain:
  - EmployeeRoutes  -> /employees   الموظفون
  - ManagerRoutes   -> /managers    المديرون (كيان مستقل)
  - JobRoutes       -> /jobs        المسميات الوظيفية
"""
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from src.database import get_connection


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------
class EmployeeIn(BaseModel):
    full_name: str = Field(min_length=3, max_length=120)
    email: str | None = None
    phone: str | None = None
    hire_date: str | None = None       # ISO date: "2026-01-15"
    salary: float | None = None
    sub_organization_id: int | None = None
    department_id: int | None = None
    manager_id: int | None = None
    job_id: int | None = None
    is_active: bool = True


class ManagerIn(BaseModel):
    full_name: str = Field(min_length=3, max_length=120)
    email: str | None = None
    phone: str | None = None
    department_id: int | None = None


class JobIn(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    description: str | None = None


# ---------------------------------------------------------------------------
# Shared helper
# ---------------------------------------------------------------------------
def _translate_fk_errors(exc: Exception, table: str) -> HTTPException:
    """Turn a raw sqlite IntegrityError into a readable 400 response."""
    message = str(exc)
    if "FOREIGN KEY" in message:
        return HTTPException(
            400,
            f"One of the ids you sent does not exist — "
            f"check the parent records of {table}.",
        )
    if "UNIQUE" in message:
        return HTTPException(400, f"Duplicated value rejected by {table}.")
    return HTTPException(400, message)


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
class EmployeeRoutes:
    """CRUD للموظفين — /employees"""

    router = APIRouter(prefix="/employees", tags=["Employees"])

    # -- READ ---------------------------------------------------------------
    @router.get("", summary="List employees (with names, not just ids)")
    async def list_employees(
        department_id: int | None = Query(default=None),
        sub_organization_id: int | None = Query(default=None),
        manager_id: int | None = Query(default=None),
    ):
        """
        Return employees joined with their branch / department / manager /
        job names, so one call gives the full picture.
        Optional filters: ?department_id=  ?sub_organization_id=  ?manager_id=
        """
        query = """
            SELECT e.*,
                   s.name AS branch_name,
                   d.name AS department_name,
                   m.full_name AS manager_name,
                   j.title AS job_title
              FROM employees e
         LEFT JOIN sub_organizations s ON s.id = e.sub_organization_id
         LEFT JOIN departments d       ON d.id = e.department_id
         LEFT JOIN managers m          ON m.id = e.manager_id
         LEFT JOIN jobs j              ON j.id = e.job_id
        """
        conditions, params = [], []
        for column, value in (
            ("e.department_id", department_id),
            ("e.sub_organization_id", sub_organization_id),
            ("e.manager_id", manager_id),
        ):
            if value is not None:
                conditions.append(f"{column} = ?")
                params.append(value)
        if conditions:
            query += " WHERE " + " AND ".join(conditions)
        query += " ORDER BY e.id"

        with get_connection() as conn:
            rows = conn.execute(query, params).fetchall()
        return [dict(row) for row in rows]

    @router.get("/{employee_id}", summary="Get one employee (with names)")
    async def get_employee(employee_id: int):
        with get_connection() as conn:
            row = conn.execute(
                """
                SELECT e.*,
                       s.name AS branch_name,
                       d.name AS department_name,
                       m.full_name AS manager_name,
                       j.title AS job_title
                  FROM employees e
             LEFT JOIN sub_organizations s ON s.id = e.sub_organization_id
             LEFT JOIN departments d       ON d.id = e.department_id
             LEFT JOIN managers m          ON m.id = e.manager_id
             LEFT JOIN jobs j              ON j.id = e.job_id
                 WHERE e.id = ?
                """,
                (employee_id,),
            ).fetchone()
        if row is None:
            raise HTTPException(404, f"Employee {employee_id} not found")
        return dict(row)

    # -- CREATE ---------------------------------------------------------------
    @router.post("", status_code=201, summary="Create an employee")
    async def create_employee(payload: EmployeeIn):
        with get_connection() as conn:
            try:
                cursor = conn.execute(
                    """INSERT INTO employees
                           (full_name, email, phone, hire_date, salary,
                            sub_organization_id, department_id,
                            manager_id, job_id, is_active)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (payload.full_name, payload.email, payload.phone,
                     payload.hire_date, payload.salary,
                     payload.sub_organization_id, payload.department_id,
                     payload.manager_id, payload.job_id,
                     int(payload.is_active)),
                )
                new_id = cursor.lastrowid
            except Exception as exc:
                raise _translate_fk_errors(exc, "employees") from exc
        return {"id": new_id, **payload.model_dump()}

    # -- UPDATE ---------------------------------------------------------------
    @router.put("/{employee_id}", summary="Update an employee")
    async def update_employee(employee_id: int, payload: EmployeeIn):
        with get_connection() as conn:
            try:
                cursor = conn.execute(
                    """UPDATE employees
                          SET full_name = ?, email = ?, phone = ?,
                              hire_date = ?, salary = ?,
                              sub_organization_id = ?, department_id = ?,
                              manager_id = ?, job_id = ?, is_active = ?
                        WHERE id = ?""",
                    (payload.full_name, payload.email, payload.phone,
                     payload.hire_date, payload.salary,
                     payload.sub_organization_id, payload.department_id,
                     payload.manager_id, payload.job_id,
                     int(payload.is_active), employee_id),
                )
            except Exception as exc:
                raise _translate_fk_errors(exc, "employees") from exc
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Employee {employee_id} not found")
        return {"id": employee_id, **payload.model_dump()}

    # -- DELETE ---------------------------------------------------------------
    @router.delete("/{employee_id}", summary="Delete an employee")
    async def delete_employee(employee_id: int):
        with get_connection() as conn:
            cursor = conn.execute(
                "DELETE FROM employees WHERE id = ?", (employee_id,)
            )
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Employee {employee_id} not found")
        return {"deleted": employee_id}


class ManagerRoutes:
    """CRUD للمديرين — /managers"""

    router = APIRouter(prefix="/managers", tags=["Managers"])

    # -- READ ---------------------------------------------------------------
    @router.get("", summary="List managers (with department name)")
    async def list_managers():
        with get_connection() as conn:
            rows = conn.execute(
                """
                SELECT m.*, d.name AS department_name
                  FROM managers m
             LEFT JOIN departments d ON d.id = m.department_id
              ORDER BY m.id
                """
            ).fetchall()
        return [dict(row) for row in rows]

    @router.get("/{manager_id}", summary="Get one manager")
    async def get_manager(manager_id: int):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM managers WHERE id = ?", (manager_id,)
            ).fetchone()
        if row is None:
            raise HTTPException(404, f"Manager {manager_id} not found")
        return dict(row)

    # -- CREATE ---------------------------------------------------------------
    @router.post("", status_code=201, summary="Create a manager")
    async def create_manager(payload: ManagerIn):
        with get_connection() as conn:
            try:
                cursor = conn.execute(
                    """INSERT INTO managers
                           (full_name, email, phone, department_id)
                       VALUES (?, ?, ?, ?)""",
                    (payload.full_name, payload.email, payload.phone,
                     payload.department_id),
                )
                new_id = cursor.lastrowid
            except Exception as exc:
                raise _translate_fk_errors(exc, "managers") from exc
        return {"id": new_id, **payload.model_dump()}

    # -- UPDATE ---------------------------------------------------------------
    @router.put("/{manager_id}", summary="Update a manager")
    async def update_manager(manager_id: int, payload: ManagerIn):
        with get_connection() as conn:
            try:
                cursor = conn.execute(
                    """UPDATE managers
                          SET full_name = ?, email = ?, phone = ?, department_id = ?
                        WHERE id = ?""",
                    (payload.full_name, payload.email, payload.phone,
                     payload.department_id, manager_id),
                )
            except Exception as exc:
                raise _translate_fk_errors(exc, "managers") from exc
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Manager {manager_id} not found")
        return {"id": manager_id, **payload.model_dump()}

    # -- DELETE ---------------------------------------------------------------
    @router.delete("/{manager_id}", summary="Delete a manager")
    async def delete_manager(manager_id: int):
        with get_connection() as conn:
            cursor = conn.execute(
                "DELETE FROM managers WHERE id = ?", (manager_id,)
            )
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Manager {manager_id} not found")
        return {"deleted": manager_id}


class JobRoutes:
    """CRUD للوظائف — /jobs"""

    router = APIRouter(prefix="/jobs", tags=["Jobs"])

    # -- READ ---------------------------------------------------------------
    @router.get("", summary="List all job titles")
    async def list_jobs():
        with get_connection() as conn:
            rows = conn.execute("SELECT * FROM jobs ORDER BY id").fetchall()
        return [dict(row) for row in rows]

    @router.get("/{job_id}", summary="Get one job")
    async def get_job(job_id: int):
        with get_connection() as conn:
            row = conn.execute(
                "SELECT * FROM jobs WHERE id = ?", (job_id,)
            ).fetchone()
        if row is None:
            raise HTTPException(404, f"Job {job_id} not found")
        return dict(row)

    # -- CREATE ---------------------------------------------------------------
    @router.post("", status_code=201, summary="Create a job title")
    async def create_job(payload: JobIn):
        with get_connection() as conn:
            try:
                cursor = conn.execute(
                    "INSERT INTO jobs (title, description) VALUES (?, ?)",
                    (payload.title, payload.description),
                )
                new_id = cursor.lastrowid
            except Exception as exc:
                # jobs.title is UNIQUE -> a duplicate title lands here.
                raise _translate_fk_errors(exc, "jobs") from exc
        return {"id": new_id, **payload.model_dump()}

    # -- UPDATE ---------------------------------------------------------------
    @router.put("/{job_id}", summary="Update a job title")
    async def update_job(job_id: int, payload: JobIn):
        with get_connection() as conn:
            try:
                cursor = conn.execute(
                    "UPDATE jobs SET title = ?, description = ? WHERE id = ?",
                    (payload.title, payload.description, job_id),
                )
            except Exception as exc:
                raise _translate_fk_errors(exc, "jobs") from exc
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Job {job_id} not found")
        return {"id": job_id, **payload.model_dump()}

    # -- DELETE ---------------------------------------------------------------
    @router.delete("/{job_id}", summary="Delete a job title")
    async def delete_job(job_id: int):
        """Employees keep existing but their job_id becomes NULL."""
        with get_connection() as conn:
            cursor = conn.execute("DELETE FROM jobs WHERE id = ?", (job_id,))
            if cursor.rowcount == 0:
                raise HTTPException(404, f"Job {job_id} not found")
        return {"deleted": job_id}
