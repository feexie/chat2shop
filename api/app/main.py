"""Chat2Shop API. Run locally: uvicorn app.main:app --reload --port 8000
Docs: https://fastapi.tiangolo.com/
"""

import logging
import time
import uuid

from fastapi import FastAPI, Request, Response

from app.channels import meta_webhook
from app.config import get_settings
from app.log import setup_logging

settings = get_settings()
setup_logging(settings.log_level)
logger = logging.getLogger("chat2shop.api")

# Interactive docs at /docs only in development; production exposes nothing extra.
dev = settings.app_env == "development"
app = FastAPI(
    title="Chat2Shop API",
    version="0.1.0",
    docs_url="/docs" if dev else None,
    redoc_url=None,
    openapi_url="/openapi.json" if dev else None,
)


@app.middleware("http")
async def log_requests(request: Request, call_next) -> Response:
    """One log line per request: method, path (no query string), status, duration."""
    request_id = request.headers.get("x-request-id") or uuid.uuid4().hex
    start = time.perf_counter()
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        response.headers["x-request-id"] = request_id
        return response
    finally:
        logger.info(
            "request",
            extra={
                "fields": {
                    "request_id": request_id,
                    "method": request.method,
                    "path": request.url.path,
                    "status": status,
                    "duration_ms": round((time.perf_counter() - start) * 1000, 1),
                }
            },
        )


app.include_router(meta_webhook.router)


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness check for Render. Does not touch Supabase, so it stays fast and free."""
    return {"status": "ok"}
