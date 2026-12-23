"""Backend configuration loader for Aeora Email Management Dashboard.

All sensitive credentials live in environment variables (backend/.env locally,
or host environment variables in production). Credentials are NEVER returned
in API responses or printed to logs.
"""

from pathlib import Path
import os
import secrets

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(dotenv_path=BASE_DIR / ".env")


def _parse_bool(value: str | None, default: bool = True) -> bool:
    if value is None:
        return default
    return value.strip().lower() in ("1", "true", "yes", "on")


def _parse_int(value: str | None, default: int, minimum: int = 0) -> int:
    try:
        parsed = int(str(value).strip())
        return max(minimum, parsed)
    except (TypeError, ValueError):
        return default


def _parse_float(value: str | None, default: float, minimum: float = 0.0) -> float:
    try:
        parsed = float(str(value).strip())
        return max(minimum, parsed)
    except (TypeError, ValueError):
        return default


# SMTP settings (Gmail SSL)
SMTP_SERVER: str = os.getenv("SMTP_SERVER", "smtp.gmail.com").strip() or "smtp.gmail.com"
SMTP_PORT: int = _parse_int(os.getenv("SMTP_PORT"), default=465, minimum=1)

# Credentials (never expose to frontend or logs)
GMAIL_SENDER_EMAIL: str = os.getenv("GMAIL_SENDER_EMAIL", "").strip()
_RAW_GMAIL_APP_PASSWORD: str = os.getenv("GMAIL_APP_PASSWORD", "").strip()
# Google displays App Passwords as 4x4 groups with spaces; strip spaces for reliable SMTP login.
GMAIL_APP_PASSWORD: str = _RAW_GMAIL_APP_PASSWORD.replace(" ", "")
TEST_RECIPIENT_EMAIL: str = os.getenv("TEST_RECIPIENT_EMAIL", "").strip()

# Brevo HTTPS API (recommended for Render Free tier where SMTP ports 25/465/587 are blocked)
BREVO_API_KEY: str = os.getenv("BREVO_API_KEY", "").strip()
BREVO_SENDER_EMAIL: str = (
    os.getenv("BREVO_SENDER_EMAIL", "").strip() or GMAIL_SENDER_EMAIL
)
BREVO_SENDER_NAME: str = os.getenv("BREVO_SENDER_NAME", "Team Aeora").strip() or "Team Aeora"

# Admin Dashboard Authentication (never expose to frontend or logs)
ADMIN_USERNAME: str = os.getenv("ADMIN_USERNAME", "admin").strip() or "admin"
ADMIN_PASSWORD: str = os.getenv("ADMIN_PASSWORD", "")
AUTH_SECRET_KEY: str = (
    os.getenv("AUTH_SECRET_KEY", "").strip() or secrets.token_urlsafe(32)
)
AUTH_TOKEN_TTL_HOURS: float = _parse_float(
    os.getenv("AUTH_TOKEN_TTL_HOURS"), default=12.0, minimum=0.25
)

# Safety defaults
TEST_MODE_DEFAULT: bool = _parse_bool(os.getenv("TEST_MODE"), default=True)
EMAIL_DELAY_SECONDS: float = _parse_float(os.getenv("EMAIL_DELAY_SECONDS"), default=2.0, minimum=0.0)
MAX_EMAILS_PER_BATCH: int = _parse_int(os.getenv("MAX_EMAILS_PER_BATCH"), default=100, minimum=1)

# CORS allowed origins
_raw_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
)
ALLOWED_ORIGINS: list[str] = [
    origin.strip().rstrip("/")
    for origin in _raw_origins.split(",")
    if origin.strip()
]

# Database path
_raw_db_path = os.getenv("DATABASE_PATH", "data/aeora.db").strip() or "data/aeora.db"
DATABASE_PATH: Path = (
    Path(_raw_db_path) if Path(_raw_db_path).is_absolute() else BASE_DIR / _raw_db_path
)
DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)

SAMPLE_EXCEL_PATH: Path = BASE_DIR / "sample_recipients.xlsx"

# Roles supported by Aeora
VALID_ROLES: tuple[str, ...] = ("Client", "Therapist", "Trainee")

_PLACEHOLDER_EMAILS = {"", "your_gmail@gmail.com", "your_gmail_address@gmail.com"}
_PLACEHOLDER_PASSWORDS = {"", "your_16_char_app_password", "your_16_character_app_password"}
_PLACEHOLDER_TEST_EMAILS = {"", "test_recipient@example.com", "sister_email@example.com"}


_PLACEHOLDER_ADMIN_PASSWORDS = {"", "change_me_to_a_strong_password", "your_admin_password"}


def is_admin_auth_configured() -> bool:
    """Return True if a non-placeholder ADMIN_PASSWORD is configured."""
    return ADMIN_PASSWORD.strip().lower() not in _PLACEHOLDER_ADMIN_PASSWORDS


_PLACEHOLDER_BREVO_KEYS = {"", "your_brevo_api_key", "xkeysib-your_key_here"}


def is_brevo_configured() -> bool:
    """Return True if Brevo HTTPS API key and sender email are configured."""
    if BREVO_API_KEY.lower() in _PLACEHOLDER_BREVO_KEYS:
        return False
    if BREVO_SENDER_EMAIL.lower() in _PLACEHOLDER_EMAILS:
        return False
    return True


def is_smtp_configured() -> bool:
    """Return True if Gmail sender email and app password look configured."""
    if GMAIL_SENDER_EMAIL.lower() in _PLACEHOLDER_EMAILS:
        return False
    if GMAIL_APP_PASSWORD.lower() in _PLACEHOLDER_PASSWORDS:
        return False
    return True


def get_email_provider() -> str:
    """Return active provider: 'brevo' (preferred HTTPS API), 'smtp', or 'none'."""
    if is_brevo_configured():
        return "brevo"
    if is_smtp_configured():
        return "smtp"
    return "none"


def is_email_configured() -> bool:
    """Return True if any outbound email provider (Brevo or Gmail SMTP) is ready."""
    return get_email_provider() != "none"


def get_active_sender_email() -> str:
    """Return the active sender email address for masking in /api/config."""
    if is_brevo_configured():
        return BREVO_SENDER_EMAIL
    if is_smtp_configured():
        return GMAIL_SENDER_EMAIL
    return ""


def get_configured_test_email() -> str:
    """Return configured test recipient email, or empty string if placeholder/unset."""
    if TEST_RECIPIENT_EMAIL.lower() in _PLACEHOLDER_TEST_EMAILS:
        return ""
    return TEST_RECIPIENT_EMAIL


def mask_email(email: str) -> str:
    """Mask an email address for safe UI display (e.g., ae***@gmail.com)."""
    if not email or "@" not in email:
        return ""
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        masked_local = local[0] + "***"
    else:
        masked_local = local[:2] + "***"
    return f"{masked_local}@{domain}"


def sanitize_error_message(message: str) -> str:
    """Strip any accidental occurrence of credentials from error strings."""
    cleaned = str(message)
    for secret in (
        _RAW_GMAIL_APP_PASSWORD,
        GMAIL_APP_PASSWORD,
        BREVO_API_KEY,
        ADMIN_PASSWORD,
        AUTH_SECRET_KEY,
    ):
        if secret:
            cleaned = cleaned.replace(secret, "[REDACTED]")
    return cleaned
