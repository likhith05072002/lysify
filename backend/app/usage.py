"""Tutor time: lesson audio and voice sessions count; reading and typing do not."""
from datetime import datetime, timezone

from . import config, db


def _row(user_id: str) -> tuple[str, dict]:
    key = f"{user_id}:{datetime.now(timezone.utc):%Y-%m}"
    return key, db.get("usage", key) or {"used_seconds": 0.0, "charged": []}


def limit(user_id: str) -> int:
    return config.GUEST_SECONDS if (db.get("user", user_id) or {}).get("guest") else config.FREE_SECONDS


def summary(user_id: str) -> dict:
    _, row = _row(user_id)
    today = datetime.now(timezone.utc)
    reset = datetime(today.year + today.month // 12, today.month % 12 + 1, 1, tzinfo=timezone.utc)
    return {"plan_id": "free", "used_seconds": int(row["used_seconds"]), "limit_seconds": limit(user_id),
            "extra_seconds": 0, "resets_at": reset.isoformat()}


def remaining(user_id: str) -> float:
    return max(0.0, limit(user_id) - _row(user_id)[1]["used_seconds"])


def add(user_id: str, seconds: float, once: str = "") -> None:
    """`once` charges a replayable item (an audio chunk) a single time a month."""
    key, row = _row(user_id)
    if once:
        if once in row["charged"]:
            return
        row["charged"].append(once)
    row["used_seconds"] += max(0.0, seconds)
    db.put("usage", key, user_id, row)
