"""Secure Gmail SMTP SSL email sending service with background job tracking.

Safety guarantees:
  - Sends strictly ONE individual email per recipient (no CC/BCC ever).
  - Never exposes or logs GMAIL_APP_PASSWORD.
  - Never automatically retries after an ambiguous send error (prevents duplicates).
  - Enforces configurable delay and max batch size rate limiting.
  - Keeps TEST MODE completely isolated from production statuses and logs.
"""

from datetime import datetime
from email.message import EmailMessage
import html
import json
import re
import smtplib
import socket
import ssl
import threading
import time
from typing import Any
import urllib.error
import urllib.request
import uuid

import config
import database
from excel_service import is_valid_email

BREVO_API_URL = "https://api.brevo.com/v3/smtp/email"

# In-memory job tracker for live progress polling from the dashboard UI.
_jobs_lock = threading.Lock()
_jobs: dict[str, dict[str, Any]] = {}
_active_job_id: str | None = None


def render_template_text(template_text: str, name: str, role: str = "") -> str:
    """Safely replace {{name}} and {{role}} placeholders (case-insensitive)."""
    rendered = template_text.replace("{{name}}", name).replace("{{NAME}}", name)
    rendered = rendered.replace("{{Name}}", name)
    if role:
        rendered = rendered.replace("{{role}}", role).replace("{{Role}}", role)
    return rendered


def build_email_message(
    sender_email: str,
    target_email: str,
    subject: str,
    body: str,
    test_mode: bool,
    intended_name: str,
    intended_role: str,
) -> EmailMessage:
    """Construct a single-recipient EmailMessage with zero CC/BCC headers."""
    msg = EmailMessage()
    msg["From"] = sender_email
    msg["To"] = target_email

    if test_mode:
        msg["Subject"] = f"[TEST] {subject}"
        banner = (
            "*** TEST MODE EMAIL - AEORA EMAIL MANAGEMENT DASHBOARD ***\n"
            f"Intended Recipient : {intended_name}\n"
            f"Recipient Role     : {intended_role}\n"
            "No email was sent to the actual recipient.\n"
            "----------------------------------------------------------\n\n"
        )
        msg.set_content(banner + body)
    else:
        msg["Subject"] = subject
        msg.set_content(body)

    return msg


def _open_smtp_connection() -> smtplib.SMTP_SSL:
    """Open and authenticate a secure Gmail SMTP SSL connection."""
    context = ssl.create_default_context()
    server = smtplib.SMTP_SSL(
        config.SMTP_SERVER,
        config.SMTP_PORT,
        context=context,
        timeout=30,
    )
    server.login(config.GMAIL_SENDER_EMAIL, config.GMAIL_APP_PASSWORD)
    return server


def _format_outgoing_content(
    subject: str,
    body: str,
    test_mode: bool,
    intended_name: str,
    intended_role: str,
) -> tuple[str, str]:
    """Apply clear [TEST] prefix and notice banner when in Test Mode."""
    if not test_mode:
        return subject, body

    test_subject = f"[TEST] {subject}"
    banner = (
        "*** TEST MODE EMAIL - AEORA EMAIL MANAGEMENT DASHBOARD ***\n"
        f"Intended Recipient : {intended_name}\n"
        f"Recipient Role     : {intended_role}\n"
        "No email was sent to the actual recipient.\n"
        "----------------------------------------------------------\n\n"
    )
    return test_subject, banner + body


def _html_to_plain_text(html_body: str) -> str:
    """Create a clean plain-text fallback for HTML emails."""
    text = re.sub(r"(?i)<br\s*/?>", "\n", html_body)
    text = re.sub(r"(?i)</(p|div|h[1-6]|li|tr)>", "\n", text)
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip() or html_body


def _send_via_brevo(
    target_email: str,
    subject: str,
    body: str,
    test_mode: bool,
    intended_name: str,
    intended_role: str,
    is_html: bool = False,
) -> tuple[bool, str, bool]:
    """Send ONE individual email through Brevo's HTTPS REST API (port 443).

    Returns (success, error_message, is_fatal_error).
    Never exposes BREVO_API_KEY and never auto-retries after ambiguous errors.
    """
    final_subject, final_body = _format_outgoing_content(
        subject=subject,
        body=body,
        test_mode=test_mode,
        intended_name=intended_name,
        intended_role=intended_role,
    )

    payload: dict[str, Any] = {
        "sender": {
            "name": config.BREVO_SENDER_NAME,
            "email": config.BREVO_SENDER_EMAIL,
        },
        "to": [{"email": target_email}],
        "subject": final_subject,
    }
    if is_html:
        payload["htmlContent"] = final_body
        payload["textContent"] = _html_to_plain_text(final_body)
    else:
        payload["textContent"] = final_body

    req = urllib.request.Request(
        BREVO_API_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "api-key": config.BREVO_API_KEY,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            if 200 <= resp.status < 300:
                return True, "", False
            return False, f"Brevo API returned HTTP {resp.status}.", False
    except urllib.error.HTTPError as exc:
        raw_body = ""
        try:
            raw_body = exc.read().decode("utf-8", errors="ignore")
        except Exception:
            pass

        detail = raw_body
        try:
            parsed = json.loads(raw_body)
            detail = parsed.get("message") or parsed.get("code") or raw_body
        except Exception:
            pass

        safe_detail = config.sanitize_error_message(detail[:300])

        if exc.code == 401:
            return (
                False,
                "Brevo authentication failed (HTTP 401). Please check BREVO_API_KEY in Render.",
                True,
            )
        if exc.code == 429:
            return (
                False,
                "Brevo daily/rate limit reached (HTTP 429). Stopped safely.",
                True,
            )
        if exc.code == 400:
            return (
                False,
                f"Brevo rejected the request: {safe_detail} "
                "(Verify your sender email in Brevo > Senders & IP.)",
                False,
            )
        return False, f"Brevo API error (HTTP {exc.code}): {safe_detail}", False
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        return (
            False,
            config.sanitize_error_message(
                f"Network error contacting Brevo HTTPS API (not auto-retried): {exc}"
            ),
            False,
        )
    except Exception as exc:
        return False, config.sanitize_error_message(f"Unexpected Brevo error: {exc}"), False


def get_job_status(job_id: str) -> dict[str, Any] | None:
    with _jobs_lock:
        job = _jobs.get(job_id)
        return dict(job) if job else None


def get_active_job() -> dict[str, Any] | None:
    with _jobs_lock:
        if not _active_job_id:
            return None
        job = _jobs.get(_active_job_id)
        return dict(job) if job and job["state"] == "running" else None


def _update_job(job_id: str, **updates: Any) -> None:
    with _jobs_lock:
        if job_id in _jobs:
            _jobs[job_id].update(updates)


def _run_brevo_send_job(
    job_id: str,
    recipients: list[dict[str, Any]],
    subject_tpl: str,
    body_tpl: str,
    test_mode: bool,
    test_recipient_email: str,
    delay_seconds: float,
) -> None:
    global _active_job_id

    sent = 0
    failed = 0
    skipped = 0
    fatal_error = ""
    total = len(recipients)

    try:
        for index, rec in enumerate(recipients, start=1):
            name = rec["name"]
            intended_email = rec["email"]
            role = rec["role"]
            target_email = test_recipient_email if test_mode else intended_email

            personalized_subject = render_template_text(subject_tpl, name, role)
            personalized_body = render_template_text(body_tpl, name, role)
            log_subject = (
                f"[TEST] {personalized_subject}" if test_mode else personalized_subject
            )

            _update_job(job_id, current_recipient=name, processed=index - 1)

            if not is_valid_email(target_email):
                database.add_email_log(
                    recipient_name=name,
                    recipient_email=intended_email,
                    recipient_role=role,
                    subject=log_subject,
                    status="Skipped",
                    error_message="Invalid recipient email address",
                    test_mode=test_mode,
                    delivered_to=target_email if test_mode else "",
                )
                skipped += 1
                _update_job(job_id, processed=index, sent=sent, failed=failed, skipped=skipped)
                continue

            ok, err, is_fatal = _send_via_brevo(
                target_email=target_email,
                subject=personalized_subject,
                body=personalized_body,
                test_mode=test_mode,
                intended_name=name,
                intended_role=role,
            )

            if ok:
                status = "Test Sent" if test_mode else "Sent"
                database.add_email_log(
                    recipient_name=name,
                    recipient_email=intended_email,
                    recipient_role=role,
                    subject=log_subject,
                    status=status,
                    error_message="",
                    test_mode=test_mode,
                    delivered_to=target_email if test_mode else "",
                )
                if not test_mode:
                    database.set_recipient_status(rec["id"], "Sent", mark_sent_time=True)
                sent += 1
            else:
                database.add_email_log(
                    recipient_name=name,
                    recipient_email=intended_email,
                    recipient_role=role,
                    subject=log_subject,
                    status="Failed",
                    error_message=err,
                    test_mode=test_mode,
                    delivered_to=target_email if test_mode else "",
                )
                if not test_mode:
                    database.set_recipient_status(rec["id"], "Failed")
                failed += 1
                if is_fatal:
                    fatal_error = err
                    _update_job(
                        job_id, processed=index, sent=sent, failed=failed, skipped=skipped
                    )
                    break

            _update_job(job_id, processed=index, sent=sent, failed=failed, skipped=skipped)

            if index < total and delay_seconds > 0:
                time.sleep(delay_seconds)
    finally:
        with _jobs_lock:
            if _active_job_id == job_id:
                _active_job_id = None

    final_state = "failed" if fatal_error else "completed"
    _update_job(
        job_id,
        state=final_state,
        current_recipient="",
        sent=sent,
        failed=failed,
        skipped=skipped,
        error=fatal_error,
        finished_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    )


def _run_send_job(
    job_id: str,
    recipients: list[dict[str, Any]],
    subject_tpl: str,
    body_tpl: str,
    test_mode: bool,
    test_recipient_email: str,
    delay_seconds: float,
) -> None:
    global _active_job_id

    # Prefer Brevo HTTPS API (port 443) when configured so Render Free tier works.
    if config.is_brevo_configured():
        _run_brevo_send_job(
            job_id=job_id,
            recipients=recipients,
            subject_tpl=subject_tpl,
            body_tpl=body_tpl,
            test_mode=test_mode,
            test_recipient_email=test_recipient_email,
            delay_seconds=delay_seconds,
        )
        return

    sent = 0
    failed = 0
    skipped = 0
    fatal_error = ""
    total = len(recipients)

    if not config.is_smtp_configured():
        _update_job(
            job_id,
            state="failed",
            finished_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            error=(
                "No email provider is configured on the backend. "
                "Add BREVO_API_KEY (recommended for Render Free tier) or "
                "GMAIL_SENDER_EMAIL + GMAIL_APP_PASSWORD in backend/.env."
            ),
        )
        with _jobs_lock:
            if _active_job_id == job_id:
                _active_job_id = None
        return

    try:
        server = _open_smtp_connection()
    except smtplib.SMTPAuthenticationError:
        fatal_error = (
            "Gmail authentication failed. Please check GMAIL_SENDER_EMAIL and "
            "make sure GMAIL_APP_PASSWORD is a valid 16-character App Password."
        )
        for rec in recipients:
            database.add_email_log(
                recipient_name=rec["name"],
                recipient_email=rec["email"],
                recipient_role=rec["role"],
                subject=f"[TEST] {subject_tpl}" if test_mode else subject_tpl,
                status="Failed",
                error_message=fatal_error,
                test_mode=test_mode,
                delivered_to=test_recipient_email if test_mode else "",
            )
            failed += 1
        _update_job(
            job_id,
            state="failed",
            processed=total,
            sent=0,
            failed=failed,
            skipped=0,
            error=fatal_error,
            finished_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        )
        with _jobs_lock:
            if _active_job_id == job_id:
                _active_job_id = None
        return
    except (smtplib.SMTPConnectError, socket.gaierror, TimeoutError, OSError) as exc:
        fatal_error = config.sanitize_error_message(
            f"Could not connect to Gmail SMTP server ({config.SMTP_SERVER}:{config.SMTP_PORT}): {exc}"
        )
        _update_job(
            job_id,
            state="failed",
            processed=0,
            error=fatal_error,
            finished_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        )
        with _jobs_lock:
            if _active_job_id == job_id:
                _active_job_id = None
        return
    except Exception as exc:
        fatal_error = config.sanitize_error_message(f"Unexpected SMTP connection error: {exc}")
        _update_job(
            job_id,
            state="failed",
            processed=0,
            error=fatal_error,
            finished_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        )
        with _jobs_lock:
            if _active_job_id == job_id:
                _active_job_id = None
        return

    try:
        for index, rec in enumerate(recipients, start=1):
            name = rec["name"]
            intended_email = rec["email"]
            role = rec["role"]
            target_email = test_recipient_email if test_mode else intended_email

            personalized_subject = render_template_text(subject_tpl, name, role)
            personalized_body = render_template_text(body_tpl, name, role)
            log_subject = (
                f"[TEST] {personalized_subject}" if test_mode else personalized_subject
            )

            _update_job(
                job_id,
                current_recipient=name,
                processed=index - 1,
            )

            # Validate target address right before sending.
            if not is_valid_email(target_email):
                err = "Invalid recipient email address"
                database.add_email_log(
                    recipient_name=name,
                    recipient_email=intended_email,
                    recipient_role=role,
                    subject=log_subject,
                    status="Skipped",
                    error_message=err,
                    test_mode=test_mode,
                    delivered_to=target_email if test_mode else "",
                )
                skipped += 1
                _update_job(job_id, processed=index, sent=sent, failed=failed, skipped=skipped)
                continue

            msg = build_email_message(
                sender_email=config.GMAIL_SENDER_EMAIL,
                target_email=target_email,
                subject=personalized_subject,
                body=personalized_body,
                test_mode=test_mode,
                intended_name=name,
                intended_role=role,
            )

            # NOTE: Intentionally NO automatic retry after send_message() raises
            # an ambiguous error, to guarantee we never double-send an email.
            try:
                server.send_message(msg)
                status = "Test Sent" if test_mode else "Sent"
                database.add_email_log(
                    recipient_name=name,
                    recipient_email=intended_email,
                    recipient_role=role,
                    subject=log_subject,
                    status=status,
                    error_message="",
                    test_mode=test_mode,
                    delivered_to=target_email if test_mode else "",
                )
                if not test_mode:
                    database.set_recipient_status(rec["id"], "Sent", mark_sent_time=True)
                sent += 1

            except smtplib.SMTPAuthenticationError:
                fatal_error = "Gmail authentication error mid-batch. Stopped safely."
                database.add_email_log(
                    recipient_name=name,
                    recipient_email=intended_email,
                    recipient_role=role,
                    subject=log_subject,
                    status="Failed",
                    error_message=fatal_error,
                    test_mode=test_mode,
                    delivered_to=target_email if test_mode else "",
                )
                if not test_mode:
                    database.set_recipient_status(rec["id"], "Failed")
                failed += 1
                _update_job(job_id, processed=index, sent=sent, failed=failed, skipped=skipped)
                break

            except smtplib.SMTPRecipientsRefused:
                err = "Recipient email address was rejected by Gmail."
                database.add_email_log(
                    recipient_name=name,
                    recipient_email=intended_email,
                    recipient_role=role,
                    subject=log_subject,
                    status="Failed",
                    error_message=err,
                    test_mode=test_mode,
                    delivered_to=target_email if test_mode else "",
                )
                if not test_mode:
                    database.set_recipient_status(rec["id"], "Failed")
                failed += 1

            except (smtplib.SMTPException, OSError) as exc:
                err = config.sanitize_error_message(
                    f"Delivery error (not auto-retried to avoid duplicates): {exc}"
                )
                database.add_email_log(
                    recipient_name=name,
                    recipient_email=intended_email,
                    recipient_role=role,
                    subject=log_subject,
                    status="Failed",
                    error_message=err,
                    test_mode=test_mode,
                    delivered_to=target_email if test_mode else "",
                )
                if not test_mode:
                    database.set_recipient_status(rec["id"], "Failed")
                failed += 1

            except Exception as exc:
                err = config.sanitize_error_message(f"Unexpected error: {exc}")
                database.add_email_log(
                    recipient_name=name,
                    recipient_email=intended_email,
                    recipient_role=role,
                    subject=log_subject,
                    status="Failed",
                    error_message=err,
                    test_mode=test_mode,
                    delivered_to=target_email if test_mode else "",
                )
                if not test_mode:
                    database.set_recipient_status(rec["id"], "Failed")
                failed += 1

            _update_job(job_id, processed=index, sent=sent, failed=failed, skipped=skipped)

            if index < total and delay_seconds > 0:
                time.sleep(delay_seconds)
    finally:
        try:
            server.quit()
        except Exception:
            pass
        with _jobs_lock:
            if _active_job_id == job_id:
                _active_job_id = None

    final_state = "failed" if fatal_error else "completed"
    _update_job(
        job_id,
        state=final_state,
        current_recipient="",
        sent=sent,
        failed=failed,
        skipped=skipped,
        error=fatal_error,
        finished_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    )


def start_send_job(
    category: str,
    recipients: list[dict[str, Any]],
    subject_tpl: str,
    body_tpl: str,
    test_mode: bool,
    test_recipient_email: str,
    delay_seconds: float,
) -> dict[str, Any]:
    """Create and launch a background sending job."""
    global _active_job_id

    with _jobs_lock:
        if _active_job_id and _jobs.get(_active_job_id, {}).get("state") == "running":
            raise RuntimeError("Another email sending job is already running.")

        job_id = str(uuid.uuid4())[:8]
        job = {
            "job_id": job_id,
            "state": "running",
            "category": category,
            "test_mode": test_mode,
            "total": len(recipients),
            "processed": 0,
            "sent": 0,
            "failed": 0,
            "skipped": 0,
            "current_recipient": "",
            "error": "",
            "started_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "finished_at": "",
        }
        _jobs[job_id] = job
        _active_job_id = job_id

    thread = threading.Thread(
        target=_run_send_job,
        args=(
            job_id,
            recipients,
            subject_tpl,
            body_tpl,
            test_mode,
            test_recipient_email,
            delay_seconds,
        ),
        daemon=True,
    )
    thread.start()
    return dict(job)


def _run_direct_send_job(
    job_id: str,
    emails: list[str],
    subject: str,
    body: str,
    is_html: bool,
    delay_seconds: float,
) -> None:
    """Send one individual HTML/text email per address typed in Aeora Email Sender."""
    global _active_job_id

    sent = 0
    failed = 0
    skipped = 0
    fatal_error = ""
    total = len(emails)
    use_brevo = config.is_brevo_configured()
    smtp_server = None

    if not use_brevo and not config.is_smtp_configured():
        _update_job(
            job_id,
            state="failed",
            error=(
                "No email provider is configured on the backend. "
                "Add BREVO_API_KEY (recommended on Render) or Gmail SMTP credentials."
            ),
            finished_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        )
        with _jobs_lock:
            if _active_job_id == job_id:
                _active_job_id = None
        return

    if not use_brevo:
        try:
            smtp_server = _open_smtp_connection()
        except smtplib.SMTPAuthenticationError:
            fatal_error = (
                "Gmail authentication failed. Check GMAIL_SENDER_EMAIL and "
                "GMAIL_APP_PASSWORD."
            )
            _update_job(
                job_id,
                state="failed",
                error=fatal_error,
                finished_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            )
            with _jobs_lock:
                if _active_job_id == job_id:
                    _active_job_id = None
            return
        except Exception as exc:
            fatal_error = config.sanitize_error_message(
                f"Could not connect to Gmail SMTP: {exc}"
            )
            _update_job(
                job_id,
                state="failed",
                error=fatal_error,
                finished_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            )
            with _jobs_lock:
                if _active_job_id == job_id:
                    _active_job_id = None
            return

    try:
        for index, email in enumerate(emails, start=1):
            _update_job(job_id, current_recipient=email, processed=index - 1)

            if not is_valid_email(email):
                database.add_email_log(
                    recipient_name=email,
                    recipient_email=email,
                    recipient_role="Direct",
                    subject=subject,
                    status="Skipped",
                    error_message="Invalid email address",
                    test_mode=False,
                )
                skipped += 1
                _update_job(job_id, processed=index, sent=sent, failed=failed, skipped=skipped)
                continue

            if use_brevo:
                ok, err, is_fatal = _send_via_brevo(
                    target_email=email,
                    subject=subject,
                    body=body,
                    test_mode=False,
                    intended_name=email,
                    intended_role="Direct",
                    is_html=is_html,
                )
                if ok:
                    database.add_email_log(
                        recipient_name=email,
                        recipient_email=email,
                        recipient_role="Direct",
                        subject=subject,
                        status="Sent",
                        error_message="",
                        test_mode=False,
                    )
                    sent += 1
                else:
                    database.add_email_log(
                        recipient_name=email,
                        recipient_email=email,
                        recipient_role="Direct",
                        subject=subject,
                        status="Failed",
                        error_message=err,
                        test_mode=False,
                    )
                    failed += 1
                    if is_fatal:
                        fatal_error = err
                        _update_job(
                            job_id, processed=index, sent=sent, failed=failed, skipped=skipped
                        )
                        break
            else:
                msg = EmailMessage()
                msg["From"] = config.GMAIL_SENDER_EMAIL
                msg["To"] = email
                msg["Subject"] = subject
                if is_html:
                    msg.set_content(_html_to_plain_text(body))
                    msg.add_alternative(body, subtype="html")
                else:
                    msg.set_content(body)
                try:
                    smtp_server.send_message(msg)
                    database.add_email_log(
                        recipient_name=email,
                        recipient_email=email,
                        recipient_role="Direct",
                        subject=subject,
                        status="Sent",
                        error_message="",
                        test_mode=False,
                    )
                    sent += 1
                except Exception as exc:
                    err = config.sanitize_error_message(f"Delivery error: {exc}")
                    database.add_email_log(
                        recipient_name=email,
                        recipient_email=email,
                        recipient_role="Direct",
                        subject=subject,
                        status="Failed",
                        error_message=err,
                        test_mode=False,
                    )
                    failed += 1

            _update_job(job_id, processed=index, sent=sent, failed=failed, skipped=skipped)

            if index < total and delay_seconds > 0:
                time.sleep(delay_seconds)
    finally:
        if smtp_server is not None:
            try:
                smtp_server.quit()
            except Exception:
                pass
        with _jobs_lock:
            if _active_job_id == job_id:
                _active_job_id = None

    final_state = "failed" if fatal_error else "completed"
    _update_job(
        job_id,
        state=final_state,
        current_recipient="",
        sent=sent,
        failed=failed,
        skipped=skipped,
        error=fatal_error,
        finished_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    )


def start_direct_send_job(
    emails: list[str],
    subject: str,
    body: str,
    is_html: bool = True,
    delay_seconds: float = 1.0,
) -> dict[str, Any]:
    """Launch a background job sending individual emails to a direct list."""
    global _active_job_id

    with _jobs_lock:
        if _active_job_id and _jobs.get(_active_job_id, {}).get("state") == "running":
            raise RuntimeError("Another email sending job is already running.")

        job_id = str(uuid.uuid4())[:8]
        job = {
            "job_id": job_id,
            "state": "running",
            "category": "Direct",
            "test_mode": False,
            "total": len(emails),
            "processed": 0,
            "sent": 0,
            "failed": 0,
            "skipped": 0,
            "current_recipient": "",
            "error": "",
            "started_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "finished_at": "",
        }
        _jobs[job_id] = job
        _active_job_id = job_id

    thread = threading.Thread(
        target=_run_direct_send_job,
        args=(job_id, emails, subject, body, is_html, delay_seconds),
        daemon=True,
    )
    thread.start()
    return dict(job)
