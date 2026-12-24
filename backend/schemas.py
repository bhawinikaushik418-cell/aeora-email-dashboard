"""Pydantic request and response schemas for Aeora Email Management Dashboard."""

from typing import Literal, Optional
from pydantic import BaseModel, Field

RoleType = Literal["Client", "Therapist", "Trainee"]
CategoryTarget = Literal["Clients", "Therapists", "Trainees", "Everyone"]


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=100)
    password: str = Field(..., min_length=1, max_length=256)


class RecipientCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=254)
    role: RoleType


class RecipientUpdate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=254)
    role: RoleType
    status: Optional[Literal["Pending", "Sent", "Failed"]] = None


class TemplateUpdate(BaseModel):
    subject: str = Field(..., min_length=1, max_length=200)
    body: str = Field(..., min_length=1, max_length=20000)


class SendPreviewRequest(BaseModel):
    category: CategoryTarget
    test_mode: bool = True
    test_recipient_email: Optional[str] = None


class SendStartRequest(BaseModel):
    category: CategoryTarget
    test_mode: bool = True
    confirmed: bool = False
    confirmation_text: Optional[str] = None
    test_recipient_email: Optional[str] = None
    delay_seconds: Optional[float] = Field(default=None, ge=0.0, le=30.0)


class DirectSendRequest(BaseModel):
    emails: list[str] = Field(..., min_length=1, max_length=500)
    subject: str = Field(..., min_length=1, max_length=200)
    body: str = Field(..., min_length=1, max_length=50000)
    is_html: bool = True
    delay_seconds: Optional[float] = Field(default=None, ge=0.0, le=30.0)
