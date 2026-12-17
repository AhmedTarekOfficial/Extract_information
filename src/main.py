"""
FastAPI application entry point.

Every domain owns its own router class inside src/routes/, and all we do
here is register them — the app file stays tiny and readable.

Run:  venv/bin/uvicorn src.main:app --reload
Docs: http://127.0.0.1:8000/docs
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.routes.organization_routes import OrganizationRoutes, SubOrganizationRoutes
from src.routes.department_routes import DepartmentRoutes
from src.routes.employee_routes import EmployeeRoutes, JobRoutes, ManagerRoutes
from src.routes.client_routes import ClientRoutes
from src.routes.account_routes import AccountRoutes, UserRoutes
from src.routes.auth_routes import AuthRoutes
from src.routes import embedding_routes, fileroute

app = FastAPI(
    title="VoltSpec API",
    description="Transformer-specification workspace backend.",
    version="0.1.0",
)

# The React/Vite frontend (src/ELSEWEDY-ELECTRIC-main) runs on :5173 (dev)
# or :4173 (preview) while this API runs on :8000 — allow those origins via CORS.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:4173",
        "http://localhost:4173",
        "http://127.0.0.1:3000",
        "http://localhost:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# All router classes, registered in one place.
ROUTERS = [
    OrganizationRoutes.router,
    SubOrganizationRoutes.router,
    DepartmentRoutes.router,
    EmployeeRoutes.router,
    ManagerRoutes.router,
    JobRoutes.router,
    ClientRoutes.router,
    UserRoutes.router,
    AccountRoutes.router,
    AuthRoutes.router,
    embedding_routes.router,
    fileroute.accept_files
]

for _router in ROUTERS:
    app.include_router(_router)


@app.get("/", tags=["Health"])
async def health_check() -> dict:
    """Simple liveness probe."""
    return {"status": "ok", "message": "VoltSpec API is running"}
