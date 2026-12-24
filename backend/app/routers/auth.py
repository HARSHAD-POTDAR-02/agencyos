from __future__ import annotations

import secrets
import urllib.parse
import uuid
from datetime import timedelta

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from fastapi.responses import RedirectResponse
from jose import JWTError
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.core.security import create_access_token, decode_token, hash_password, verify_password
from app.dependencies import get_current_user
from app.models.user import Membership, User
from app.schemas.auth import (
    DeleteAccountRequest,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserOut,
    VerifyEmailRequest,
)
from app.services.auth_service import authenticate_user, register_user
from app.services.email_service import (
    is_email_configured,
    send_magic_login_email,
    send_password_reset_email,
    send_verification_email,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _frontend_base_url() -> str:
    return (settings.FRONTEND_URL or "http://localhost:3000").rstrip("/")


@router.post(
    "/register",
    response_model=UserOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit(max_requests=5, window_seconds=60, scope="auth_register"))],
)
async def register(
    payload: RegisterRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    """Register a new user account and dispatch email verification."""
    user = await register_user(
        email=payload.email,
        password=payload.password,
        full_name=payload.full_name,
        db=db,
    )
    if is_email_configured():
        verify_token = create_access_token(
            data={"sub": str(user.id), "purpose": "email_verify"},
            expires_delta=timedelta(hours=24),
        )
        verify_url = f"{_frontend_base_url()}/verify-email?token={verify_token}"
        background_tasks.add_task(
            send_verification_email,
            to_email=user.email,
            full_name=user.full_name or user.email,
            verify_url=verify_url,
        )
    return UserOut.model_validate(user)


@router.post(
    "/login",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit(max_requests=10, window_seconds=60, scope="auth_login"))],
)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    """Authenticate and return a JWT access token."""
    user = await authenticate_user(payload.email, payload.password, db)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = create_access_token(data={"sub": str(user.id)})
    return TokenResponse(access_token=token)


@router.post(
    "/magic-link/request",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit(max_requests=6, window_seconds=60, scope="auth_magic_req"))],
)
async def request_magic_login_link(
    payload: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Send a 15-minute passwordless sign-in link to the user's email."""
    res = await db.execute(select(User).where(User.email == payload.email.lower().strip()))
    user = res.scalar_one_or_none()
    if user and user.is_active and is_email_configured():
        magic_token = create_access_token(
            data={"sub": str(user.id), "purpose": "magic_login"},
            expires_delta=timedelta(minutes=15),
        )
        login_url = f"{_frontend_base_url()}/login?magic_token={magic_token}"
        background_tasks.add_task(
            send_magic_login_email,
            to_email=user.email,
            full_name=user.full_name or user.email,
            login_url=login_url,
        )
    return MessageResponse(
        message="If an account with that email exists, a sign-in link has been sent to your inbox."
    )


@router.post(
    "/magic-link/verify",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit(max_requests=10, window_seconds=60, scope="auth_magic_verify"))],
)
async def verify_magic_login_link(
    payload: VerifyEmailRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    """Exchange a valid 15-minute magic login token for a normal session JWT."""
    try:
        claims = decode_token(payload.token)
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This sign-in link is invalid or has expired. Please request a new one.",
        )
    if claims.get("purpose") != "magic_login" or not claims.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid sign-in link.",
        )
    user = await db.get(User, uuid.UUID(str(claims["sub"])))
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account not found or inactive.",
        )
    token = create_access_token(data={"sub": str(user.id)})
    return TokenResponse(access_token=token)


def _google_redirect_uri(request: Request) -> str:
    base = str(request.base_url).rstrip("/")
    # Behind OCI/reverse proxy, ensure https for breiva.in
    if "api.breiva.in" in base and base.startswith("http://"):
        base = base.replace("http://", "https://", 1)
    return f"{base}/auth/google/callback"


@router.get("/google/login")
async def google_login(request: Request) -> RedirectResponse:
    """Redirect the user to Google OAuth for one-click sign-in."""
    client_id = (settings.GOOGLE_LOGIN_CLIENT_ID or settings.GOOGLE_CLIENT_ID or "").strip()
    if not client_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Sign-In is not configured on the backend.",
        )
    redirect_uri = _google_redirect_uri(request)
    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "prompt": "select_account",
    }
    url = f"https://accounts.google.com/o/oauth2/v2/auth?{urllib.parse.urlencode(params)}"
    return RedirectResponse(url=url)


@router.get("/google/callback")
async def google_callback(
    request: Request,
    code: str | None = None,
    error: str | None = None,
    db: AsyncSession = Depends(get_db),
) -> RedirectResponse:
    """Handle Google OAuth callback, upsert user by email, and redirect with session JWT."""
    frontend = _frontend_base_url()
    if error or not code:
        return RedirectResponse(url=f"{frontend}/login?google_error=cancelled")

    client_id = (settings.GOOGLE_LOGIN_CLIENT_ID or settings.GOOGLE_CLIENT_ID or "").strip()
    client_secret = (settings.GOOGLE_LOGIN_CLIENT_SECRET or settings.GOOGLE_CLIENT_SECRET or "").strip()
    redirect_uri = _google_redirect_uri(request)

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            tok_res = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": code,
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                },
            )
            if tok_res.status_code != 200:
                return RedirectResponse(url=f"{frontend}/login?google_error=token_exchange")
            access_tok = tok_res.json().get("access_token")
            if not access_tok:
                return RedirectResponse(url=f"{frontend}/login?google_error=no_token")

            info_res = await client.get(
                "https://www.googleapis.com/oauth2/v3/userinfo",
                headers={"Authorization": f"Bearer {access_tok}"},
            )
            if info_res.status_code != 200:
                return RedirectResponse(url=f"{frontend}/login?google_error=userinfo")
            info = info_res.json()
    except Exception:
        return RedirectResponse(url=f"{frontend}/login?google_error=network")

    email = str(info.get("email") or "").lower().strip()
    if not email:
        return RedirectResponse(url=f"{frontend}/login?google_error=no_email")
    full_name = str(info.get("name") or email.split("@")[0]).strip()[:255]

    res = await db.execute(select(User).where(User.email == email))
    user = res.scalar_one_or_none()
    if user is None:
        user = User(
            id=uuid.uuid4(),
            email=email,
            full_name=full_name,
            hashed_password=hash_password(secrets.token_urlsafe(32)),
            is_active=True,
            is_verified=True,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
    elif not user.is_active:
        return RedirectResponse(url=f"{frontend}/login?google_error=inactive")

    jwt_token = create_access_token(data={"sub": str(user.id)})
    return RedirectResponse(url=f"{frontend}/login?google_token={jwt_token}")


@router.get("/me", response_model=UserOut)
async def get_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    """Return the currently authenticated user with client role detection."""
    from app.models.client_reviewer import ClientReviewer
    from app.models.user import RoleEnum

    rev_res = await db.execute(
        select(ClientReviewer.id).where(ClientReviewer.user_id == current_user.id).limit(1)
    )
    is_reviewer = rev_res.scalar_one_or_none() is not None

    mem_res = await db.execute(
        select(Membership.role).where(
            Membership.user_id == current_user.id,
            Membership.is_active.is_(True),
        )
    )
    roles = set(mem_res.scalars().all())
    is_agency_staff = bool(roles & {RoleEnum.owner, RoleEnum.account_manager, RoleEnum.strategist, RoleEnum.designer})
    is_client = is_reviewer or (RoleEnum.client in roles and not is_agency_staff)

    out = UserOut.model_validate(current_user)
    out.is_client = is_client
    return out


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit(max_requests=5, window_seconds=60, scope="auth_forgot"))],
)
async def forgot_password(
    payload: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Send a password reset link if the account exists. Always returns 200 to prevent enumeration."""
    res = await db.execute(select(User).where(User.email == payload.email.lower().strip()))
    user = res.scalar_one_or_none()
    if user and user.is_active and is_email_configured():
        reset_token = create_access_token(
            data={"sub": str(user.id), "purpose": "password_reset"},
            expires_delta=timedelta(minutes=30),
        )
        reset_url = f"{_frontend_base_url()}/reset-password?token={reset_token}"
        background_tasks.add_task(
            send_password_reset_email,
            to_email=user.email,
            full_name=user.full_name or user.email,
            reset_url=reset_url,
        )
    return MessageResponse(
        message="If an account with that email exists, a password reset link has been sent."
    )


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password(
    payload: ResetPasswordRequest,
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Verify a password reset JWT and update the user's password."""
    if len(payload.new_password) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be at least 8 characters.",
        )
    try:
        decoded = decode_token(payload.token)
        if decoded.get("purpose") != "password_reset" or not decoded.get("sub"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired reset token.")
        user_id = uuid.UUID(str(decoded["sub"]))
    except (JWTError, ValueError):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired reset token.")

    res = await db.execute(select(User).where(User.id == user_id, User.is_active.is_(True)))
    user = res.scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    user.hashed_password = hash_password(payload.new_password)
    await db.commit()
    return MessageResponse(message="Password updated successfully. You can now sign in.")


@router.post("/verify-email", response_model=MessageResponse)
async def verify_email(
    payload: VerifyEmailRequest,
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """Verify a user's email address using their signed verification token."""
    try:
        decoded = decode_token(payload.token)
        if decoded.get("purpose") != "email_verify" or not decoded.get("sub"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired verification token.")
        user_id = uuid.UUID(str(decoded["sub"]))
    except (JWTError, ValueError):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired verification token.")

    res = await db.execute(select(User).where(User.id == user_id, User.is_active.is_(True)))
    user = res.scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    user.is_verified = True
    await db.commit()
    return MessageResponse(message="Email verified successfully.")


@router.post(
    "/resend-verification",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit(max_requests=5, window_seconds=60, scope="auth_verify_resend"))],
)
async def resend_verification(
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
) -> MessageResponse:
    """Re-send email verification link to the current user."""
    if current_user.is_verified:
        return MessageResponse(message="Your email is already verified.")
    if not is_email_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email delivery is not configured on this server.",
        )
    verify_token = create_access_token(
        data={"sub": str(current_user.id), "purpose": "email_verify"},
        expires_delta=timedelta(hours=24),
    )
    verify_url = f"{_frontend_base_url()}/verify-email?token={verify_token}"
    background_tasks.add_task(
        send_verification_email,
        to_email=current_user.email,
        full_name=current_user.full_name or current_user.email,
        verify_url=verify_url,
    )
    return MessageResponse(message="Verification email sent.")


@router.delete("/me", response_model=MessageResponse)
async def delete_my_account(
    payload: DeleteAccountRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    """
    Permanently deactivate the current user's account after verifying their password.
    Revokes all active agency memberships and anonymizes the email so the address can be reused.
    """
    if not verify_password(payload.password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Incorrect password. Account deletion cancelled.",
        )

    await db.execute(
        update(Membership)
        .where(Membership.user_id == current_user.id)
        .values(is_active=False)
    )
    current_user.is_active = False
    current_user.email = f"deleted_{current_user.id.hex}@deleted.local"
    current_user.full_name = "Deleted User"
    await db.commit()
    return MessageResponse(message="Your account has been deleted.")
