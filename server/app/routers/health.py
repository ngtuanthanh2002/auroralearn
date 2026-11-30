from fastapi import APIRouter, Request, Response, status
from sqlalchemy import text

from app.services.analyzer_bridge import analyzer_available

router = APIRouter(tags=["health"])


@router.get("/health")
def health(request: Request, response: Response) -> dict:
    """Trạng thái thật của API: CSDL trả lời được không, worker job còn sống không.

    Trả 503 khi có phần hỏng để HEALTHCHECK của Docker và `check-production.sh` thấy được. Trước 2026-09-21 endpoint này
    luôn trả "ok" nên luồng worker chết hay CSDL đứt đều không ai biết.
    """
    state = request.app.state
    problems: list[str] = []

    database = "ok"
    try:
        with state.engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as e:  # lỗi kết nối nào cũng tính là hỏng
        database = f"error: {type(e).__name__}"
        problems.append("database")

    worker = state.worker
    expected = state.settings.worker_enabled and state.dispatcher.automatic
    if not expected:
        worker_state = "disabled"
    elif worker.running:
        worker_state = "running" if worker.last_error is None else f"retrying: {worker.last_error}"
    else:
        worker_state = "stopped"
        problems.append("worker")

    if problems:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {
        "status": "ok" if not problems else "degraded",
        "dispatcher": state.dispatcher.name,
        "analyzerAvailable": analyzer_available(),
        "database": database,
        "worker": worker_state,
    }
