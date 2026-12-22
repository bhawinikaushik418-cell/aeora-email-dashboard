"""SQLite database layer for Aeora Email Management Dashboard.

Maintains separate tables for:
  - recipients       (master recipient list)
  - email_template   (editable common template with {{name}} placeholder)
  - email_logs       (production delivery records)
  - test_email_logs  (isolated Test Mode delivery records)
"""

from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
import sqlite3
from typing import Any, Generator

from config import DATABASE_PATH, VALID_ROLES

DEFAULT_TEMPLATE_SUBJECT = "Welcome to Aeora!"
DEFAULT_TEMPLATE_BODY = (
    "Hello {{name}},\n\n"
    "Thank you for connecting with Aeora.\n\n"
    "We are pleased to have you with us.\n\n"
    "Best regards,\n"
    "Team Aeora"
)

SAMPLE_RECIPIENTS = [
    ("Aarav Sharma", "aarav.sharma@example.com", "Client"),
    ("Meera Nair", "meera.nair@example.com", "Client"),
    ("Dr. Priya Verma", "priya.verma@example.com", "Therapist"),
    ("Dr. Rohan Mehta", "rohan.mehta@example.com", "Therapist"),
    ("Ananya Iyer", "ananya.iyer@example.com", "Trainee"),
    ("Kabir Joshi", "kabir.joshi@example.com", "Trainee"),
]


def _now_iso() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


@contextmanager
def get_connection(db_path: Path | None = None) -> Generator[sqlite3.Connection, None, None]:
    """Yield a SQLite connection with Row factory and safe commit/rollback."""
    target = db_path or DATABASE_PATH
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target), timeout=15, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: Path | None = None) -> None:
    """Create database tables and seed default template & sample rows if empty."""
    with get_connection(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS recipients (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE COLLATE NOCASE,
                role TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Pending',
                last_sent_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS email_template (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                subject TEXT NOT NULL,
                body TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS email_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                recipient_name TEXT NOT NULL,
                recipient_email TEXT NOT NULL,
                recipient_role TEXT NOT NULL,
                subject TEXT NOT NULL,
                sent_at TEXT NOT NULL,
                status TEXT NOT NULL,
                error_message TEXT DEFAULT ''
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS test_email_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                recipient_name TEXT NOT NULL,
                recipient_email TEXT NOT NULL,
                recipient_role TEXT NOT NULL,
                delivered_to TEXT NOT NULL,
                subject TEXT NOT NULL,
                sent_at TEXT NOT NULL,
                status TEXT NOT NULL,
                error_message TEXT DEFAULT ''
            )
            """
        )

        # Seed default template if missing.
        tpl_row = conn.execute(
            "SELECT id FROM email_template WHERE id = 1"
        ).fetchone()
        if not tpl_row:
            conn.execute(
                "INSERT INTO email_template (id, subject, body, updated_at) VALUES (1, ?, ?, ?)",
                (DEFAULT_TEMPLATE_SUBJECT, DEFAULT_TEMPLATE_BODY, _now_iso()),
            )

        # Seed sample recipients ONLY on a brand-new empty DB.
        rec_count = conn.execute("SELECT COUNT(*) FROM recipients").fetchone()[0]
        if rec_count == 0:
            now = _now_iso()
            conn.executemany(
                """
                INSERT INTO recipients (name, email, role, status, created_at, updated_at)
                VALUES (?, ?, ?, 'Pending', ?, ?)
                """,
                [(n, e, r, now, now) for n, e, r in SAMPLE_RECIPIENTS],
            )


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return dict(row)


# ======================================================================
# RECIPIENTS CRUD
# ======================================================================
def list_recipients(
    search: str = "",
    role: str = "",
    status: str = "",
    db_path: Path | None = None,
) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []

    if search.strip():
        like = f"%{search.strip()}%"
        clauses.append("(name LIKE ? OR email LIKE ?)")
        params.extend([like, like])

    if role.strip() and role.strip().lower() != "all":
        clauses.append("LOWER(role) = LOWER(?)")
        params.append(role.strip())

    if status.strip() and status.strip().lower() != "all":
        clauses.append("LOWER(status) = LOWER(?)")
        params.append(status.strip())

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    query = f"SELECT * FROM recipients {where_sql} ORDER BY id DESC"

    with get_connection(db_path) as conn:
        rows = conn.execute(query, params).fetchall()
    return [_row_to_dict(r) for r in rows]


def get_recipient_by_id(recipient_id: int, db_path: Path | None = None) -> dict[str, Any] | None:
    with get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM recipients WHERE id = ?",
            (recipient_id,),
        ).fetchone()
    return _row_to_dict(row) if row else None


def get_recipient_by_email(email: str, db_path: Path | None = None) -> dict[str, Any] | None:
    with get_connection(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM recipients WHERE LOWER(email) = LOWER(?)",
            (email.strip(),),
        ).fetchone()
    return _row_to_dict(row) if row else None


def create_recipient(
    name: str,
    email: str,
    role: str,
    db_path: Path | None = None,
) -> dict[str, Any]:
    now = _now_iso()
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT INTO recipients (name, email, role, status, created_at, updated_at)
            VALUES (?, ?, ?, 'Pending', ?, ?)
            """,
            (name.strip(), email.strip().lower(), role.strip(), now, now),
        )
        row = conn.execute(
            "SELECT * FROM recipients WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()
    return _row_to_dict(row)


def update_recipient(
    recipient_id: int,
    name: str,
    email: str,
    role: str,
    status: str | None = None,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    now = _now_iso()
    with get_connection(db_path) as conn:
        existing = conn.execute(
            "SELECT * FROM recipients WHERE id = ?",
            (recipient_id,),
        ).fetchone()
        if not existing:
            return None

        new_status = status if status else existing["status"]
        conn.execute(
            """
            UPDATE recipients
            SET name = ?, email = ?, role = ?, status = ?, updated_at = ?
            WHERE id = ?
            """,
            (name.strip(), email.strip().lower(), role.strip(), new_status, now, recipient_id),
        )
        row = conn.execute(
            "SELECT * FROM recipients WHERE id = ?",
            (recipient_id,),
        ).fetchone()
    return _row_to_dict(row)


def delete_recipient(recipient_id: int, db_path: Path | None = None) -> bool:
    with get_connection(db_path) as conn:
        cursor = conn.execute(
            "DELETE FROM recipients WHERE id = ?",
            (recipient_id,),
        )
    return cursor.rowcount > 0


def set_recipient_status(
    recipient_id: int,
    status: str,
    mark_sent_time: bool = False,
    db_path: Path | None = None,
) -> None:
    now = _now_iso()
    with get_connection(db_path) as conn:
        if mark_sent_time:
            conn.execute(
                "UPDATE recipients SET status = ?, last_sent_at = ?, updated_at = ? WHERE id = ?",
                (status, now, now, recipient_id),
            )
        else:
            conn.execute(
                "UPDATE recipients SET status = ?, updated_at = ? WHERE id = ?",
                (status, now, recipient_id),
            )


def get_recipients_by_category(
    category: str,
    db_path: Path | None = None,
) -> list[dict[str, Any]]:
    role_map = {
        "Clients": "Client",
        "Therapists": "Therapist",
        "Trainees": "Trainee",
    }
    with get_connection(db_path) as conn:
        if category == "Everyone":
            rows = conn.execute("SELECT * FROM recipients ORDER BY id ASC").fetchall()
        else:
            role_name = role_map.get(category, category)
            rows = conn.execute(
                "SELECT * FROM recipients WHERE LOWER(role) = LOWER(?) ORDER BY id ASC",
                (role_name,),
            ).fetchall()
    return [_row_to_dict(r) for r in rows]


# ======================================================================
# DASHBOARD STATS
# ======================================================================
def get_dashboard_stats(db_path: Path | None = None) -> dict[str, Any]:
    with get_connection(db_path) as conn:
        total = conn.execute("SELECT COUNT(*) FROM recipients").fetchone()[0]
        sent = conn.execute(
            "SELECT COUNT(*) FROM recipients WHERE status = 'Sent'"
        ).fetchone()[0]
        pending = conn.execute(
            "SELECT COUNT(*) FROM recipients WHERE status = 'Pending'"
        ).fetchone()[0]
        failed = conn.execute(
            "SELECT COUNT(*) FROM recipients WHERE status = 'Failed'"
        ).fetchone()[0]

        role_counts = {role: 0 for role in VALID_ROLES}
        for row in conn.execute(
            "SELECT role, COUNT(*) as cnt FROM recipients GROUP BY role"
        ).fetchall():
            role_counts[row["role"]] = row["cnt"]

        prod_log_count = conn.execute("SELECT COUNT(*) FROM email_logs").fetchone()[0]
        test_log_count = conn.execute("SELECT COUNT(*) FROM test_email_logs").fetchone()[0]
        test_sent_count = conn.execute(
            "SELECT COUNT(*) FROM test_email_logs WHERE status = 'Test Sent'"
        ).fetchone()[0]

    return {
        "total_recipients": total,
        "total_sent": sent,
        "pending_emails": pending,
        "failed_emails": failed,
        "roles": {
            "Client": role_counts.get("Client", 0),
            "Therapist": role_counts.get("Therapist", 0),
            "Trainee": role_counts.get("Trainee", 0),
        },
        "production_logs_count": prod_log_count,
        "test_logs_count": test_log_count,
        "test_sent_count": test_sent_count,
    }


# ======================================================================
# TEMPLATE CRUD
# ======================================================================
def get_template(db_path: Path | None = None) -> dict[str, Any]:
    with get_connection(db_path) as conn:
        row = conn.execute("SELECT * FROM email_template WHERE id = 1").fetchone()
    if not row:
        return {
            "id": 1,
            "subject": DEFAULT_TEMPLATE_SUBJECT,
            "body": DEFAULT_TEMPLATE_BODY,
            "updated_at": _now_iso(),
        }
    return _row_to_dict(row)


def save_template(
    subject: str,
    body: str,
    db_path: Path | None = None,
) -> dict[str, Any]:
    now = _now_iso()
    with get_connection(db_path) as conn:
        conn.execute(
            """
            INSERT INTO email_template (id, subject, body, updated_at)
            VALUES (1, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                subject = excluded.subject,
                body = excluded.body,
                updated_at = excluded.updated_at
            """,
            (subject.strip(), body, now),
        )
        row = conn.execute("SELECT * FROM email_template WHERE id = 1").fetchone()
    return _row_to_dict(row)


# ======================================================================
# EMAIL LOGS (SEPARATE PRODUCTION & TEST TABLES)
# ======================================================================
def add_email_log(
    recipient_name: str,
    recipient_email: str,
    recipient_role: str,
    subject: str,
    status: str,
    error_message: str = "",
    test_mode: bool = False,
    delivered_to: str = "",
    db_path: Path | None = None,
) -> None:
    now = _now_iso()
    with get_connection(db_path) as conn:
        if test_mode:
            conn.execute(
                """
                INSERT INTO test_email_logs (
                    recipient_name, recipient_email, recipient_role,
                    delivered_to, subject, sent_at, status, error_message
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    recipient_name,
                    recipient_email,
                    recipient_role,
                    delivered_to,
                    subject,
                    now,
                    status,
                    error_message,
                ),
            )
        else:
            conn.execute(
                """
                INSERT INTO email_logs (
                    recipient_name, recipient_email, recipient_role,
                    subject, sent_at, status, error_message
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    recipient_name,
                    recipient_email,
                    recipient_role,
                    subject,
                    now,
                    status,
                    error_message,
                ),
            )


def list_logs(
    test_mode: bool = False,
    status: str = "",
    search: str = "",
    limit: int = 200,
    db_path: Path | None = None,
) -> list[dict[str, Any]]:
    table = "test_email_logs" if test_mode else "email_logs"
    clauses: list[str] = []
    params: list[Any] = []

    if status.strip() and status.strip().lower() != "all":
        clauses.append("LOWER(status) = LOWER(?)")
        params.append(status.strip())

    if search.strip():
        like = f"%{search.strip()}%"
        clauses.append(
            "(recipient_name LIKE ? OR recipient_email LIKE ? OR subject LIKE ?)"
        )
        params.extend([like, like, like])

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(max(1, min(limit, 1000)))
    query = f"SELECT * FROM {table} {where_sql} ORDER BY id DESC LIMIT ?"

    with get_connection(db_path) as conn:
        rows = conn.execute(query, params).fetchall()
    return [_row_to_dict(r) for r in rows]


def clear_test_logs(db_path: Path | None = None) -> int:
    with get_connection(db_path) as conn:
        cursor = conn.execute("DELETE FROM test_email_logs")
    return cursor.rowcount
