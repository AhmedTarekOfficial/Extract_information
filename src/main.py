"""
FastAPI application entry point.

Run:  venv/bin/uvicorn src.main:app --reload
Docs: http://127.0.0.1:8000/docs
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.database import init_schema
from src.routes.organization_routes import OrganizationRoutes, SubOrganizationRoutes
from src.routes.department_routes import DepartmentRoutes
from src.routes.employee_routes import EmployeeRoutes, JobRoutes, ManagerRoutes
from src.routes.client_routes import ClientRoutes
from src.routes.account_routes import AccountRoutes, UserRoutes
from src.routes.auth_routes import AuthRoutes
from src.routes.workspace_routes import WorkspaceRoutes
from src.routes.agent_routes import AgentRoutes
from src.routes import fileroute


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_schema()
    yield


app = FastAPI(
    title="VoltSpec API",
    description="Transformer-specification workspace backend.",
    version="0.2.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:5174",
        "http://localhost:5174",
        "http://127.0.0.1:4173",
        "http://localhost:4173",
        "http://127.0.0.1:3000",
        "http://localhost:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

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
    WorkspaceRoutes.router,
    AgentRoutes.router,
    fileroute.accept_files,
]

for _router in ROUTERS:
    app.include_router(_router)


@app.get("/", tags=["Health"])
async def health_check() -> dict:
    """Simple liveness probe."""
    return {"status": "ok", "message": "VoltSpec API is running"}
