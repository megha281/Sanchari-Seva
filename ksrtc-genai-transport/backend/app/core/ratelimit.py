"""Minimal in-memory sliding-window rate limiter (per client IP). Suitable for a single-process local deployment."""
from __future__ import annotations

import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request


class RateLimiter:
    def __init__(self):
        self.hits: dict[str, deque] = defaultdict(deque)

    def reset(self):
        self.hits.clear()

    def check(self, key: str, limit: int, window: int = 60):
        now = time.monotonic()
        q = self.hits[key]
        while q and now - q[0] > window:
            q.popleft()
        if len(q) >= limit:
            raise HTTPException(429, f"Too many requests. Please wait {window} seconds and try again.",
                                headers={"Retry-After": str(window)})
        q.append(now)


limiter = RateLimiter()


def rate_limit(name: str, limit_getter, window: int = 60):
    """Build a FastAPI dependency limiting `name` to limit_getter() calls per window per client IP."""
    def dep(request: Request):
        ip = request.client.host if request.client else "unknown"
        limiter.check(f"{name}:{ip}", limit_getter(), window)
    return dep
