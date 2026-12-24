"""FastAPI backend for AEORA - Email Management Dashboard."""

from contextlib import asynccontextmanager
import sqlite3
from typing import Any

from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

import auth
import config
import database
import email_service
import excel_service
from schemas import (
    DirectSendRequest,
    LoginRequest,
    RecipientCreate,
    RecipientUpdate,
    SendPreviewRequest,
    SendStartRequest,
    TemplateUpdate,
)

# Max upload size: 5 MB
MAX_UPLOAD_BYTES = 5 * 1024 * 1024


@asynccontextmanager
async def lifespan(_app: FastAPI):
    database.init_db()
    if not config.SAMPLE_EXCEL_PATH.exists():
        try:
            excel_service.generate_sample_excel(config.SAMPLE_EXCEL_PATH)
        except Exception:
            pass
    yield


app = FastAPI(
    title="Aeora Email Management Dashboard API",
    version="1.0.0",
    description="Backend API for managing recipients, templates, and safe Gmail SMTP delivery.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "aeora-email-dashboard"}


# ======================================================================
# AUTHENTICATION (Admin Login protecting all private endpoints)
# ======================================================================
@app.get("/api/auth/status")
def get_auth_status(
    admin: dict[str, Any] | None = Depends(auth.get_optional_admin),
) -> dict[str, Any]:
    return {
        "configured": auth.is_auth_configured(),
        "authenticated": admin is not None,
        "username": admin.get("sub") if admin else None,
    }


@app.post("/api/auth/login")
def admin_login(payload: LoginRequest, request: Request) -> dict[str, Any]:
    if not auth.is_auth_configured():
        raise HTTPException(
            status_code=503,
            detail=(
                "Admin login is not configured on the backend yet. "
                "Set ADMIN_PASSWORD in Render Environment Variables (or backend/.env)."
            ),
        )

    auth.check_rate_limit(request)

    if not auth.verify_credentials(payload.username, payload.password):
        auth.record_failed_attempt(request)
        raise HTTPException(
            status_code=401,
            detail="Invalid username or password.",
        )

    auth.clear_failed_attempts(request)
    token, expires_in = auth.create_access_token(config.ADMIN_USERNAME)
    return {
        "token": token,
        "username": config.ADMIN_USERNAME,
        "expires_in": expires_in,
        "message": "Signed in successfully.",
    }


@app.post("/api/auth/logout")
def admin_logout() -> dict[str, str]:
    return {"message": "Signed out successfully."}


@app.get("/api/config", dependencies=[Depends(auth.require_admin)])
def get_safe_config() -> dict[str, Any]:
    """Return ONLY non-secret runtime metadata for the dashboard UI."""
    test_email = config.get_configured_test_email()
    provider = config.get_email_provider()
    active_sender = config.get_active_sender_email()
    return {
        "test_mode_default": config.TEST_MODE_DEFAULT,
        "smtp_configured": config.is_email_configured(),
        "email_configured": config.is_email_configured(),
        "email_provider": provider,
        "sender_email": active_sender,
        "sender_email_masked": (
            config.mask_email(active_sender) if active_sender else ""
        ),
        "test_recipient_configured": bool(test_email),
        "test_recipient_masked": config.mask_email(test_email) if test_email else "",
        "email_delay_seconds": config.EMAIL_DELAY_SECONDS,
        "max_emails_per_batch": config.MAX_EMAILS_PER_BATCH,
        "valid_roles": list(config.VALID_ROLES),
    }


@app.get("/api/stats", dependencies=[Depends(auth.require_admin)])
def get_stats() -> dict[str, Any]:
    return database.get_dashboard_stats()


# ======================================================================
# RECIPIENTS
# ======================================================================
@app.get("/api/recipients", dependencies=[Depends(auth.require_admin)])
def list_recipients(
    search: str = Query(default=""),
    role: str = Query(default=""),
    status: str = Query(default=""),
) -> dict[str, Any]:
    items = database.list_recipients(search=search, role=role, status=status)
    return {"recipients": items, "count": len(items)}


@app.post("/api/recipients", status_code=201, dependencies=[Depends(auth.require_admin)])
def create_recipient(payload: RecipientCreate) -> dict[str, Any]:
    name = payload.name.strip()
    email = payload.email.strip().lower()

    if not name:
        raise HTTPException(status_code=400, detail="Name is required.")
    if not excel_service.is_valid_email(email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if database.get_recipient_by_email(email):
        raise HTTPException(
            status_code=409,
            detail=f"A recipient with email '{email}' already exists.",
        )

    try:
        created = database.create_recipient(name=name, email=email, role=payload.role)
    except sqlite3.IntegrityError:
        raise HTTPException(
            status_code=409,
            detail=f"A recipient with email '{email}' already exists.",
        )
    return {"recipient": created, "message": "Recipient added successfully."}


@app.put("/api/recipients/{recipient_id}", dependencies=[Depends(auth.require_admin)])
def update_recipient(recipient_id: int, payload: RecipientUpdate) -> dict[str, Any]:
    name = payload.name.strip()
    email = payload.email.strip().lower()

    if not name:
        raise HTTPException(status_code=400, detail="Name is required.")
    if not excel_service.is_valid_email(email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    existing = database.get_recipient_by_id(recipient_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Recipient not found.")

    other = database.get_recipient_by_email(email)
    if other and other["id"] != recipient_id:
        raise HTTPException(
            status_code=409,
            detail=f"Another recipient already uses '{email}'.",
        )

    updated = database.update_recipient(
        recipient_id=recipient_id,
        name=name,
        email=email,
        role=payload.role,
        status=payload.status,
    )
    return {"recipient": updated, "message": "Recipient updated successfully."}


@app.delete("/api/recipients/{recipient_id}", dependencies=[Depends(auth.require_admin)])
def delete_recipient(recipient_id: int) -> dict[str, Any]:
    deleted = database.delete_recipient(recipient_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Recipient not found.")
    return {"message": "Recipient deleted successfully."}


@app.get("/api/recipients/sample-excel", dependencies=[Depends(auth.require_admin)])
def download_sample_excel() -> FileResponse:
    if not config.SAMPLE_EXCEL_PATH.exists():
        excel_service.generate_sample_excel(config.SAMPLE_EXCEL_PATH)
    return FileResponse(
        path=str(config.SAMPLE_EXCEL_PATH),
        filename="aeora_sample_recipients.xlsx",
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


@app.post("/api/recipients/upload", dependencies=[Depends(auth.require_admin)])
async def upload_recipients_file(file: UploadFile = File(...)) -> dict[str, Any]:
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file was selected.")

    contents = await file.read()
    if not contents:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=400,
            detail="File is too large. Please upload a file smaller than 5 MB.",
        )

    existing = {r["email"].lower() for r in database.list_recipients()}

    try:
        parsed = excel_service.parse_recipient_upload(
            file_bytes=contents,
            filename=file.filename,
            existing_emails=existing,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    added = 0
    for row in parsed["valid_rows"]:
        try:
            database.create_recipient(
                name=row["name"],
                email=row["email"],
                role=row["role"],
            )
            added += 1
        except sqlite3.IntegrityError:
            parsed["skipped_rows"].append(
                {
                    "row": "-",
                    "name": row["name"],
                    "email": row["email"],
                    "reason": "Duplicate email address",
                }
            )
            parsed["summary"]["duplicate_count"] += 1

    return {
        "message": f"Import complete: {added} recipient(s) added.",
        "added_count": added,
        "skipped_count": len(parsed["skipped_rows"]),
        "skipped_rows": parsed["skipped_rows"],
        "summary": parsed["summary"],
    }


# ======================================================================
# EMAIL TEMPLATE
# ======================================================================
@app.get("/api/template", dependencies=[Depends(auth.require_admin)])
def get_email_template() -> dict[str, Any]:
    return {"template": database.get_template()}


@app.put("/api/template", dependencies=[Depends(auth.require_admin)])
def save_email_template(payload: TemplateUpdate) -> dict[str, Any]:
    subject = payload.subject.strip()
    body = payload.body.strip()
    if not subject:
        raise HTTPException(status_code=400, detail="Email subject cannot be empty.")
    if not body:
        raise HTTPException(status_code=400, detail="Email body cannot be empty.")

    saved = database.save_template(subject=subject, body=payload.body)
    return {"template": saved, "message": "Email template saved successfully."}


# ======================================================================
# EMAIL SENDING (PREVIEW + BACKGROUND JOB + STATUS POLLING)
# ======================================================================
def _resolve_target_recipients(
    category: str,
    test_mode: bool,
) -> tuple[list[dict[str, Any]], int]:
    all_in_category = database.get_recipients_by_category(category)
    if test_mode:
        # In Test Mode, simulate every recipient in the selected category.
        return all_in_category, 0

    # In Live Mode, skip recipients already marked Sent (duplicate protection).
    pending_or_failed = [r for r in all_in_category if r["status"] != "Sent"]
    already_sent_skipped = len(all_in_category) - len(pending_or_failed)
    return pending_or_failed, already_sent_skipped


def _resolve_test_email(override_email: str | None) -> str:
    candidate = (override_email or "").strip() or config.get_configured_test_email()
    return candidate


@app.post("/api/send/preview", dependencies=[Depends(auth.require_admin)])
def preview_send(payload: SendPreviewRequest) -> dict[str, Any]:
    template = database.get_template()
    targets, skipped_already_sent = _resolve_target_recipients(
        payload.category, payload.test_mode
    )
    resolved_test_email = (
        _resolve_test_email(payload.test_recipient_email) if payload.test_mode else ""
    )

    sample_name = targets[0]["name"] if targets else "Aarav Sharma"
    sample_role = targets[0]["role"] if targets else "Client"
    rendered_subject = email_service.render_template_text(
        template["subject"], sample_name, sample_role
    )

    return {
        "category": payload.category,
        "test_mode": payload.test_mode,
        "recipient_count": len(targets),
        "already_sent_skipped": skipped_already_sent,
        "max_batch_limit": config.MAX_EMAILS_PER_BATCH,
        "exceeds_batch_limit": len(targets) > config.MAX_EMAILS_PER_BATCH,
        "subject": f"[TEST] {template['subject']}" if payload.test_mode else template["subject"],
        "sample_rendered_subject": (
            f"[TEST] {rendered_subject}" if payload.test_mode else rendered_subject
        ),
        "delay_seconds": config.EMAIL_DELAY_SECONDS,
        "smtp_configured": config.is_email_configured(),
        "email_provider": config.get_email_provider(),
        "test_recipient_email_masked": (
            config.mask_email(resolved_test_email)
            if resolved_test_email and excel_service.is_valid_email(resolved_test_email)
            else ""
        ),
        "test_recipient_ready": bool(
            resolved_test_email and excel_service.is_valid_email(resolved_test_email)
        ),
        "recipients_preview": [
            {"id": r["id"], "name": r["name"], "role": r["role"]}
            for r in targets[:10]
        ],
    }


@app.post("/api/send", dependencies=[Depends(auth.require_admin)])
def start_send(payload: SendStartRequest) -> dict[str, Any]:
    if not payload.confirmed:
        raise HTTPException(
            status_code=400,
            detail="Explicit administrator confirmation is required before sending emails.",
        )

    if not payload.test_mode:
        # Extra guard for live bulk sending to real recipients.
        if (payload.confirmation_text or "").strip() != "SEND":
            raise HTTPException(
                status_code=400,
                detail="Please type SEND in capital letters to confirm live sending.",
            )

    if not config.is_email_configured():
        raise HTTPException(
            status_code=400,
            detail=(
                "No email provider is configured yet. Add BREVO_API_KEY (recommended "
                "for Render Free tier) or GMAIL_SENDER_EMAIL + GMAIL_APP_PASSWORD."
            ),
        )

    test_recipient = ""
    if payload.test_mode:
        test_recipient = _resolve_test_email(payload.test_recipient_email)
        if not test_recipient or not excel_service.is_valid_email(test_recipient):
            raise HTTPException(
                status_code=400,
                detail=(
                    "A valid test recipient email is required in Test Mode. "
                    "Set TEST_RECIPIENT_EMAIL in backend/.env or enter one in the dialog."
                ),
            )

    targets, skipped_already_sent = _resolve_target_recipients(
        payload.category, payload.test_mode
    )

    if not targets:
        raise HTTPException(
            status_code=400,
            detail=(
                f"No eligible recipients found for '{payload.category}'."
                + (
                    f" ({skipped_already_sent} already marked Sent and skipped.)"
                    if skipped_already_sent
                    else ""
                )
            ),
        )

    if len(targets) > config.MAX_EMAILS_PER_BATCH:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Batch has {len(targets)} recipients, which exceeds the safety limit "
                f"of {config.MAX_EMAILS_PER_BATCH}. Increase MAX_EMAILS_PER_BATCH in backend/.env if needed."
            ),
        )

    template = database.get_template()
    delay = (
        config.EMAIL_DELAY_SECONDS
        if payload.delay_seconds is None
        else payload.delay_seconds
    )

    try:
        job = email_service.start_send_job(
            category=payload.category,
            recipients=targets,
            subject_tpl=template["subject"],
            body_tpl=template["body"],
            test_mode=payload.test_mode,
            test_recipient_email=test_recipient,
            delay_seconds=delay,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))

    return {
        "job": job,
        "already_sent_skipped": skipped_already_sent,
        "message": (
            f"Started sending {len(targets)} test email(s) to {config.mask_email(test_recipient)}."
            if payload.test_mode
            else f"Started sending {len(targets)} individual email(s) to {payload.category}."
        ),
    }


@app.post("/api/send/direct", dependencies=[Depends(auth.require_admin)])
def start_direct_send(payload: DirectSendRequest) -> dict[str, Any]:
    """Send individual HTML or plain-text emails to addresses pasted directly."""
    if not config.is_email_configured():
        raise HTTPException(
            status_code=400,
            detail=(
                "No email provider is configured yet. Add BREVO_API_KEY "
                "(recommended on Render) or Gmail SMTP credentials on the backend."
            ),
        )

    subject = payload.subject.strip()
    body = payload.body.strip()
    if not subject:
        raise HTTPException(status_code=400, detail="Please enter an email subject.")
    if not body:
        raise HTTPException(status_code=400, detail="Please enter an email body.")

    unique_valid: list[str] = []
    seen: set[str] = set()
    invalid: list[str] = []
    for raw in payload.emails:
        cleaned = raw.strip()
        if not cleaned:
            continue
        if not excel_service.is_valid_email(cleaned):
            invalid.append(cleaned)
            continue
        key = cleaned.lower()
        if key not in seen:
            seen.add(key)
            unique_valid.append(cleaned)

    if not unique_valid:
        detail = "Please enter at least one valid email address."
        if invalid:
            detail = f"Invalid email address(es): {', '.join(invalid[:5])}"
        raise HTTPException(status_code=400, detail=detail)

    if len(unique_valid) > config.MAX_EMAILS_PER_BATCH:
        raise HTTPException(
            status_code=400,
            detail=(
                f"You entered {len(unique_valid)} recipients, which exceeds the limit "
                f"of {config.MAX_EMAILS_PER_BATCH}."
            ),
        )

    delay = (
        config.EMAIL_DELAY_SECONDS
        if payload.delay_seconds is None
        else payload.delay_seconds
    )

    try:
        job = email_service.start_direct_send_job(
            emails=unique_valid,
            subject=subject,
            body=payload.body,
            is_html=payload.is_html,
            delay_seconds=delay,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))

    return {
        "job": job,
        "invalid_skipped": invalid,
        "message": f"Sending {len(unique_valid)} individual email(s)...",
    }


@app.get("/api/send/active", dependencies=[Depends(auth.require_admin)])
def get_active_send_job() -> dict[str, Any]:
    return {"job": email_service.get_active_job()}


@app.get("/api/send/status/{job_id}", dependencies=[Depends(auth.require_admin)])
def get_send_status(job_id: str) -> dict[str, Any]:
    job = email_service.get_job_status(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Sending job not found.")
    return {"job": job}


# ======================================================================
# EMAIL LOGS
# ======================================================================
@app.get("/api/logs", dependencies=[Depends(auth.require_admin)])
def get_logs(
    mode: str = Query(default="production", pattern="^(production|test)$"),
    status: str = Query(default=""),
    search: str = Query(default=""),
    limit: int = Query(default=200, ge=1, le=1000),
) -> dict[str, Any]:
    is_test = mode == "test"
    rows = database.list_logs(
        test_mode=is_test,
        status=status,
        search=search,
        limit=limit,
    )
    return {"mode": mode, "logs": rows, "count": len(rows)}


@app.delete("/api/logs/test", dependencies=[Depends(auth.require_admin)])
def clear_test_logs() -> dict[str, Any]:
    removed = database.clear_test_logs()
    return {"removed": removed, "message": f"Cleared {removed} test log record(s)."}
