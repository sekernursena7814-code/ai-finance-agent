from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1_analysis import router as analysis_router
from app.api.v1_auth import router as auth_router
from app.api.v1_budgets import router as budgets_router
from app.api.v1_reports import router as reports_router
from app.api.v1_transactions import router as transactions_router
from app.config import settings
from app.db.database import init_db
from app.security.middleware import SecurityHeadersMiddleware

logging.basicConfig(level=getattr(logging, settings.log_level.upper(), logging.INFO))
logger = logging.getLogger("ai_finance_agent")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.get_allowed_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    req_id = getattr(request.state, "request_id", "unknown")
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": {
                "code": f"HTTP_{exc.status_code}",
                "message": str(exc.detail),
                "request_id": req_id,
                "details": [],
            }
        },
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    req_id = getattr(request.state, "request_id", "unknown")
    safe_details = [
        {"field": ".".join(str(x) for x in err.get("loc", [])), "message": err.get("msg", "")}
        for err in exc.errors()
    ]
    return JSONResponse(
        status_code=422,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "Gönderilen veriler doğrulama kurallarından geçemedi.",
                "request_id": req_id,
                "details": safe_details,
            }
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, _exc: Exception):
    req_id = getattr(request.state, "request_id", "unknown")
    logger.exception("Unhandled internal error [request_id=%s]", req_id)
    return JSONResponse(
        status_code=500,
        content={
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "Beklenmeyen bir sunucu hatası oluştu. Lütfen daha sonra tekrar deneyin.",
                "request_id": req_id,
                "details": [],
            }
        },
    )


@app.get("/api/v1/health", tags=["health"])
def health_check():
    return {
        "status": "ok",
        "service": "ai-finance-agent-backend",
        "version": "1.0.0",
        "llm_provider": settings.default_llm_provider,
        "cost_mode": "100% Free Educational Mode" if settings.default_llm_provider in ("local_free", "ollama") else "Configured Provider",
    }


app.include_router(auth_router)
app.include_router(transactions_router)
app.include_router(budgets_router)
app.include_router(analysis_router)
app.include_router(reports_router)
