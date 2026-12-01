"""
Authentication tests.
"""
from __future__ import annotations

from datetime import timedelta

import pytest
from httpx import AsyncClient

from app.core.security import create_access_token


REGISTER_URL = "/auth/register"
LOGIN_URL = "/auth/login"
ME_URL = "/auth/me"


@pytest.mark.asyncio
async def test_register_and_login(anon_client: AsyncClient):
    """Full happy-path: register → login → /auth/me returns the user."""
    email = "happy_user@example.com"
    password = "StrongPass!99"
    full_name = "Happy User"

    # Register
    reg_resp = await anon_client.post(
        REGISTER_URL,
        json={"email": email, "password": password, "full_name": full_name},
    )
    assert reg_resp.status_code == 201, reg_resp.text
    user_data = reg_resp.json()
    assert user_data["email"] == email

    # Login
    login_resp = await anon_client.post(
        LOGIN_URL,
        json={"email": email, "password": password},
    )
    assert login_resp.status_code == 200, login_resp.text
    token_data = login_resp.json()
    assert "access_token" in token_data

    # /auth/me
    me_resp = await anon_client.get(
        ME_URL,
        headers={"Authorization": f"Bearer {token_data['access_token']}"},
    )
    assert me_resp.status_code == 200, me_resp.text
    me = me_resp.json()
    assert me["email"] == email
    assert me["full_name"] == full_name


@pytest.mark.asyncio
async def test_invalid_password_rejected(anon_client: AsyncClient):
    """Login with the wrong password must return 401."""
    email = "wrong_pass@example.com"
    # Register first
    await anon_client.post(
        REGISTER_URL,
        json={"email": email, "password": "CorrectPass!1", "full_name": "Wrong Pass"},
    )

    login_resp = await anon_client.post(
        LOGIN_URL,
        json={"email": email, "password": "WrongPassword!"},
    )
    assert login_resp.status_code == 401, login_resp.text


@pytest.mark.asyncio
async def test_expired_token_rejected(anon_client: AsyncClient):
    """A JWT that is already expired must be rejected with 401."""
    import uuid

    expired_token = create_access_token(
        data={"sub": str(uuid.uuid4())},
        expires_delta=timedelta(seconds=-1),  # already expired
    )
    me_resp = await anon_client.get(
        ME_URL,
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert me_resp.status_code == 401, me_resp.text


@pytest.mark.asyncio
async def test_verify_email_reset_password_and_delete_account(anon_client: AsyncClient):
    """Test email verification, password reset, and account deletion lifecycle."""
    email = "lifecycle_user@example.com"
    old_pw = "InitialPass!1"
    new_pw = "UpdatedPass!2"

    reg = await anon_client.post(
        REGISTER_URL,
        json={"email": email, "password": old_pw, "full_name": "Lifecycle User"},
    )
    assert reg.status_code == 201
    user_id = reg.json()["id"]
    assert reg.json()["is_verified"] is False

    # 1. Verify email
    verify_tok = create_access_token(
        data={"sub": user_id, "purpose": "email_verify"},
        expires_delta=timedelta(hours=1),
    )
    v_res = await anon_client.post("/auth/verify-email", json={"token": verify_tok})
    assert v_res.status_code == 200

    # 2. Forgot password + Reset password
    f_res = await anon_client.post("/auth/forgot-password", json={"email": email})
    assert f_res.status_code == 200

    reset_tok = create_access_token(
        data={"sub": user_id, "purpose": "password_reset"},
        expires_delta=timedelta(minutes=15),
    )
    r_res = await anon_client.post(
        "/auth/reset-password",
        json={"token": reset_tok, "new_password": new_pw},
    )
    assert r_res.status_code == 200

    # Login with new password succeeds and shows is_verified=True
    login_res = await anon_client.post(LOGIN_URL, json={"email": email, "password": new_pw})
    assert login_res.status_code == 200
    access_token = login_res.json()["access_token"]

    me_res = await anon_client.get(ME_URL, headers={"Authorization": f"Bearer {access_token}"})
    assert me_res.status_code == 200
    assert me_res.json()["is_verified"] is True

    # 3. Delete account (wrong password rejected, right password succeeds)
    bad_del = await anon_client.request(
        "DELETE",
        ME_URL,
        json={"password": "WrongPassword"},
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert bad_del.status_code == 403

    good_del = await anon_client.request(
        "DELETE",
        ME_URL,
        json={"password": new_pw},
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert good_del.status_code == 200

    # Subsequent login fails
    post_del_login = await anon_client.post(LOGIN_URL, json={"email": email, "password": new_pw})
    assert post_del_login.status_code == 401
