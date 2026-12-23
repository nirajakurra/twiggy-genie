"""Twiggy Genie — Unified FastAPI entrypoint serving REST API, Remote MCP (/mcp), and React UI."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.agent_routes import router as agent_router
from app.api.routes import router as api_router
from app.core.config import FRONTEND_DIST_DIR, get_settings
from app.core.db import SessionLocal, init_db
from app.core.seed import seed_database
from app.mcp_server.server import create_mcp_asgi_app, mcp_server


logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("twiggy")

mcp_asgi_app = create_mcp_asgi_app()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        stats = seed_database(db)
        logger.info("Twiggy Genie database ready: %s", stats)
    finally:
        db.close()

    # Start MCP Streamable HTTP session manager cleanly inside FastAPI lifespan
    async with mcp_server.session_manager.run():
        yield


settings = get_settings()
app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Twiggy Genie: AI food-ordering commerce backend, remote Streamable HTTP MCP server (/mcp), "
        "and Genie streaming agent with deterministic code-level guardrails."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Mcp-Session-Id"],
)

# REST API + Eval Token + Agent Streaming
app.include_router(api_router)
app.include_router(agent_router)

# Remote Streamable HTTP MCP server at /mcp (per-user Bearer auth)
app.mount("/mcp", mcp_asgi_app)


# Ensure POST /mcp (without trailing slash) is handled directly without a 307 redirect
@app.middleware("http")
async def normalize_mcp_path(request, call_next):
    if request.scope["path"] == "/mcp":
        request.scope["path"] = "/mcp/"
        request.scope["raw_path"] = b"/mcp/"
    return await call_next(request)


# Serve built React frontend if present (single-URL production deployment)
if FRONTEND_DIST_DIR.exists() and (FRONTEND_DIST_DIR / "index.html").exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path.startswith(("api/", "mcp")):
            return JSONResponse(status_code=404, content={"error": "NOT_FOUND"})
        candidate = FRONTEND_DIST_DIR / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
else:
    @app.get("/", include_in_schema=False)
    def root_info():
        return {
            "service": settings.app_name,
            "version": settings.app_version,
            "docs": "/docs",
            "health": "/api/health",
            "eval_token": "POST /api/eval/token",
            "mcp_endpoint": "/mcp",
        }
