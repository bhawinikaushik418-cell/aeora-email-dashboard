"""Stateless HMAC-signed Bearer token authentication for Aeora Admin Dashboard.

Uses only the Python standard library (hmac, hashlib, base64, secrets, time)
so there are zero extra dependencies to install on Render.
"""

import base64
import hashlib
import hmac
import json
import threading
import time
from typing import Any

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

import config

_bearer_scheme = HTTPBearer(auto_error=False)

# Simple in-memory brute-force protection: max 5 failed attempts per IP per 5 min.
_MAX_FAILED_ATTEMPTS = 5
_LOCKOUT_SECONDS = 300
_attempts_lock = threading.Lock()
_failed_attempts: dict[str, list[float]] = {}


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def _sign(payload_b64: str) -> str:
    sig = hmac.new(
        config.AUTH_SECRET_KEY.encode("utf-8"),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).digest()
    return _b64url_encode(sig)


def is_auth_configured() -> bool:
    """Return True if ADMIN_PASSWORD has been configured on the backend."""
    return config.is_admin_auth_configured()


def create_access_token(username: str) -> tuple[str, int]:
    """Create a signed expiring session token and return (token, expires_in_seconds)."""
    now = int(time.time())
    ttl_seconds = max(300, int(config.AUTH_TOKEN_TTL_HOURS * 3600))
    payload = {
        "sub": username,
        "iat": now,
        "exp": now + ttl_seconds,
    }
    payload_bytes = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    payload_b64 = _b64url_encode(payload_bytes)
    signature = _sign(payload_b64)
    return f"{payload_b64}.{signature}", ttl_seconds


def verify_access_token(token: str) -> dict[str, Any] | None:
    """Verify signature and expiration; return payload dict or None."""
    if not token or "." not in token:
        return None
    parts = token.split(".")
    if len(parts) != 2:
        return None

    payload_b64, sig = parts
    expected_sig = _sign(payload_b64)
    if not hmac.compare_digest(sig, expected_sig):
        return None

    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception:
        return None

    exp = payload.get("exp")
    if not isinstance(exp, int) or exp < int(time.time()):
        return None

    return payload


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def check_rate_limit(request: Request) -> None:
    """Reject repeated failed login attempts from the same IP."""
    ip = _client_ip(request)
    cutoff = time.time() - _LOCKOUT_SECONDS
    with _attempts_lock:
        recent = [ts for ts in _failed_attempts.get(ip, []) if ts > cutoff]
        if recent:
            _failed_attempts[ip] = recent
        else:
            _failed_attempts.pop(ip, None)
        if len(recent) >= _MAX_FAILED_ATTEMPTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    "Too many failed login attempts. "
                    "Please wait 5 minutes and try again."
                ),
            )


def record_failed_attempt(request: Request) -> None:
    ip = _client_ip(request)
    with _attempts_lock:
        _failed_attempts.setdefault(ip, []).append(time.time())


def clear_failed_attempts(request: Request) -> None:
    ip = _client_ip(request)
    with _attempts_lock:
        _failed_attempts.pop(ip, None)


def verify_credentials(username: str, password: str) -> bool:
    """Constant-time check against configured ADMIN_USERNAME and ADMIN_PASSWORD."""
    if not is_auth_configured():
        return False
    expected_user = config.ADMIN_USERNAME.strip()
    expected_pw = config.ADMIN_PASSWORD
    user_ok = hmac.compare_digest(username.strip().lower(), expected_user.lower())
    pw_ok = hmac.compare_digest(password, expected_pw)
    return user_ok and pw_ok


def get_optional_admin(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
) -> dict[str, Any] | None:
    if not credentials or credentials.scheme.lower() != "bearer":
        return None
    return verify_access_token(credentials.credentials)


def require_admin(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
) -> dict[str, Any]:
    """Protect every private API endpoint (fails closed if auth isn't configured)."""
    if not is_auth_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Admin login is not configured on the backend yet. "
                "Set ADMIN_PASSWORD in Render Environment Variables (or backend/.env)."
            ),
        )

    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
        )

    payload = verify_access_token(credentials.credentials)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired or is invalid. Please sign in again.",
        )

    return payload
