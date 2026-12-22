"""Excel/CSV parsing, email validation, role normalization, and sample file generation."""

from io import BytesIO
from pathlib import Path
import re
from typing import Any

import pandas as pd

from config import SAMPLE_EXCEL_PATH

EMAIL_REGEX = re.compile(
    r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$"
)

ROLE_ALIASES = {
    "client": "Client",
    "clients": "Client",
    "therapist": "Therapist",
    "therapists": "Therapist",
    "trainee": "Trainee",
    "trainees": "Trainee",
}


def is_valid_email(email: str) -> bool:
    """Validate email syntax strictly."""
    if not email:
        return False
    email = email.strip()
    if ".." in email or email.startswith(".") or email.endswith("."):
        return False
    if len(email) > 254:
        return False
    return bool(EMAIL_REGEX.match(email))


def normalize_role(raw_role: str) -> str | None:
    """Normalize singular/plural role names into Client, Therapist, or Trainee."""
    if not raw_role:
        return None
    return ROLE_ALIASES.get(raw_role.strip().lower())


def _clean_cell(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and pd.isna(value):
        return ""
    text = str(value).strip()
    return "" if text.lower() == "nan" else text


def parse_recipient_upload(
    file_bytes: bytes,
    filename: str,
    existing_emails: set[str],
) -> dict[str, Any]:
    """Parse an uploaded .xlsx, .xls, or .csv file into valid/skipped rows.

    Accepts flexible header names:
      - Name (or Full Name)
      - Email (or Email Address)
      - Role (or Category)
    """
    lower_name = filename.lower()
    buffer = BytesIO(file_bytes)

    try:
        if lower_name.endswith(".csv"):
            df = pd.read_csv(buffer, dtype=str)
        elif lower_name.endswith(".xlsx") or lower_name.endswith(".xls"):
            df = pd.read_excel(buffer, engine="openpyxl", dtype=str)
        else:
            raise ValueError(
                "Unsupported file type. Please upload an Excel (.xlsx) or CSV (.csv) file."
            )
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(
            f"Could not read '{filename}'. Please check that it is a valid Excel or CSV file."
        ) from exc

    header_lookup = {str(col).strip().lower(): col for col in df.columns}

    name_col = (
        header_lookup.get("name")
        or header_lookup.get("full name")
        or header_lookup.get("recipient name")
    )
    email_col = (
        header_lookup.get("email")
        or header_lookup.get("email address")
        or header_lookup.get("recipient email")
    )
    role_col = (
        header_lookup.get("role")
        or header_lookup.get("category")
        or header_lookup.get("type")
    )

    missing = []
    if not name_col:
        missing.append("Name")
    if not email_col:
        missing.append("Email")
    if not role_col:
        missing.append("Role (or Category)")
    if missing:
        raise ValueError(
            f"Missing required column(s): {', '.join(missing)}. "
            "Expected columns: Name, Email, Role."
        )

    valid_rows: list[dict[str, str]] = []
    skipped_rows: list[dict[str, Any]] = []
    seen_in_file: set[str] = set()
    existing_lower = {e.lower() for e in existing_emails}
    empty_rows = 0
    duplicate_count = 0
    invalid_count = 0

    for idx, row in df.iterrows():
        row_num = int(idx) + 2  # Excel header is row 1
        name = _clean_cell(row[name_col])
        email = _clean_cell(row[email_col])
        raw_role = _clean_cell(row[role_col])

        if not name and not email and not raw_role:
            empty_rows += 1
            continue

        if not name:
            invalid_count += 1
            skipped_rows.append(
                {"row": row_num, "name": "(Empty)", "email": email, "reason": "Missing name"}
            )
            continue

        if not email or not is_valid_email(email):
            invalid_count += 1
            skipped_rows.append(
                {
                    "row": row_num,
                    "name": name,
                    "email": email or "(Empty)",
                    "reason": "Missing or invalid email address",
                }
            )
            continue

        email_lower = email.lower()
        if email_lower in seen_in_file:
            duplicate_count += 1
            skipped_rows.append(
                {
                    "row": row_num,
                    "name": name,
                    "email": email,
                    "reason": "Duplicate email inside uploaded file",
                }
            )
            continue

        if email_lower in existing_lower:
            duplicate_count += 1
            skipped_rows.append(
                {
                    "row": row_num,
                    "name": name,
                    "email": email,
                    "reason": "Email already exists in dashboard",
                }
            )
            continue

        role = normalize_role(raw_role)
        if not role:
            invalid_count += 1
            skipped_rows.append(
                {
                    "row": row_num,
                    "name": name,
                    "email": email,
                    "reason": (
                        f"Invalid role '{raw_role or '(Empty)'}'. "
                        "Use Client, Therapist, or Trainee."
                    ),
                }
            )
            continue

        seen_in_file.add(email_lower)
        valid_rows.append({"name": name, "email": email_lower, "role": role})

    return {
        "valid_rows": valid_rows,
        "skipped_rows": skipped_rows,
        "summary": {
            "total_inspected": len(valid_rows) + len(skipped_rows),
            "empty_rows_ignored": empty_rows,
            "duplicate_count": duplicate_count,
            "invalid_count": invalid_count,
        },
    }


def generate_sample_excel(output_path: Path = SAMPLE_EXCEL_PATH) -> Path:
    """Create a sample Excel template file for administrators to download."""
    sample_data = [
        {"Name": "Neha Kapoor", "Email": "neha.kapoor@example.com", "Role": "Client"},
        {"Name": "Vikram Singh", "Email": "vikram.singh@example.com", "Role": "Client"},
        {"Name": "Dr. Kavita Rao", "Email": "kavita.rao@example.com", "Role": "Therapist"},
        {"Name": "Siddharth Jain", "Email": "siddharth.jain@example.com", "Role": "Trainee"},
    ]
    df = pd.DataFrame(sample_data, columns=["Name", "Email", "Role"])
    output_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_excel(output_path, index=False, engine="openpyxl")
    return output_path
