from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..config import settings
from ..core.ratelimit import rate_limit
from ..database.session import get_db
from ..schemas.ai import ChatIn
from ..services.assistant import Assistant
from ..services.catalog import dataset_info, load_catalog
from ..services.gemini_service import GeminiService

router = APIRouter(prefix="/ai", tags=["AI assistant"])
_assistant: Assistant | None = None
_limit = rate_limit("chat", lambda: settings.chat_rate_limit)


def get_assistant() -> Assistant:
    global _assistant
    if _assistant is None:
        _assistant = Assistant(GeminiService(settings.gemini_api_key, settings.gemini_model, settings.gemini_timeout_s))
    return _assistant


@router.post("/chat", dependencies=[Depends(_limit)])
def chat(body: ChatIn, db: Session = Depends(get_db), assistant: Assistant = Depends(get_assistant)):
    """Grounded travel assistant. Answers come from stored records; see the `mode` field for how they were worded."""
    cat = load_catalog(db)
    info = dataset_info(db)
    return assistant.chat(body.message, body.session_id, cat, {"is_demo": info["is_demo"], "counts": info["counts"]})


@router.get("/suggestions")
def suggestions(db: Session = Depends(get_db), assistant: Assistant = Depends(get_assistant)):
    cat = load_catalog(db)
    return {"items": assistant.starter(cat),
            "gemini_configured": assistant.gemini.configured,
            "examples": ["How can I travel from Bengaluru to Mangaluru?", "Which services are listed from Bengaluru to Mysuru?",
                         "Find services departing in the morning", "What stops are included on this route?",
                         "Compare the available options", "Which option has the shortest recorded journey duration?",
                         "Show me an alternative route", "What information is available about this journey?"]}
