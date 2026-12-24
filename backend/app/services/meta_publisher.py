"""
Meta Graph API (Instagram & Facebook) Content Publishing Service.
Compatible with Graph API v21.0 & v22.0.
Supports:
- Instagram Reels publishing (asynchronous container + status polling)
- Instagram Single Photo publishing
- Facebook Page Post publishing
- Token exchange (short-lived user token -> 60-day long-lived token)
- Instagram Business profile verification & details fetch
"""
from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import json
import logging
from pathlib import Path
from typing import Any

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

GRAPH_API_BASE = "https://graph.facebook.com"
GRAPH_VIDEO_API_BASE = "https://graph-video.facebook.com"


class MetaPublishingError(Exception):
    def __init__(self, message: str, meta_error: dict[str, Any] | None = None):
        super().__init__(message)
        self.message = message
        self.meta_error = meta_error or {}


class MetaPostNotFoundError(MetaPublishingError):
    """Raised when a post has been deleted on Facebook or Instagram."""
    pass


def _is_meta_post_deleted(data: dict[str, Any]) -> bool:
    """Helper to detect if Meta Graph API returned an error indicating a deleted or nonexistent post."""
    if not isinstance(data, dict):
        return False
    error = data.get("error")
    if not isinstance(error, dict):
        return False
    code = error.get("code")
    subcode = error.get("error_subcode")
    message = str(error.get("message", "")).lower()

    if subcode == 33:
        return True
    if code in (100, 803) and (
        "does not exist" in message
        or "cannot be loaded" in message
        or "unsupported get request" in message
    ):
        return True
    return False


def _get_api_version() -> str:
    return getattr(settings, "META_GRAPH_API_VERSION", "v22.0")


def format_meta_api_error(
    action_name: str,
    error_dict: dict[str, Any] | None,
    media_url: str | None = None,
) -> str:
    """
    Format Meta Graph API error dictionary into clear, human-readable guidance.
    Specializes handling for code 9004 / subcode 2207052 (media download failure / localhost)
    so users know immediately when their public base URL is unreachable.
    """
    if not isinstance(error_dict, dict):
        return f"{action_name} failed due to an unknown Meta error."

    code = error_dict.get("code")
    subcode = error_dict.get("error_subcode")
    raw_msg = str(error_dict.get("message", "")).strip()
    user_title = error_dict.get("error_user_title")
    user_msg = error_dict.get("error_user_msg")

    if subcode == 2207052 or "only photo or video" in raw_msg.lower():
        if media_url and any(h in media_url.lower() for h in ("localhost", "127.0.0.1", "0.0.0.0")):
            return (
                f"Cannot publish photo to Instagram: Meta servers cannot reach localhost ({media_url}). "
                "Instagram requires a publicly accessible HTTPS image URL. "
                "Start a public tunnel (e.g. 'cloudflared tunnel --url http://127.0.0.1:8000') "
                "and set PUBLIC_BASE_URL in your .env, or provide a public URL override."
            )
        target = f" from '{media_url}'" if media_url else ""
        detail = user_msg or raw_msg
        return (
            f"Instagram failed to download media{target}. "
            "Ensure the URL is publicly accessible via HTTPS and returns a valid image (JPEG in sRGB). "
            f"(Meta: {detail})"
        )

    if user_title and user_msg:
        return f"{action_name} failed: {user_title} — {user_msg}"
    if user_msg:
        return f"{action_name} failed: {user_msg}"
    if raw_msg:
        return f"{action_name} failed: {raw_msg}"
    return f"{action_name} failed with Meta error code {code}."


async def verify_instagram_account(access_token: str, instagram_business_id: str) -> dict[str, Any]:
    """
    Verify the Instagram Business ID and access token with Meta.
    Returns account details (id, username, name, profile_picture_url).
    """
    version = _get_api_version()
    url = f"{GRAPH_API_BASE}/{version}/{instagram_business_id}"
    params = {
        "fields": "id,username,name,profile_picture_url",
        "access_token": access_token,
    }
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.get(url, params=params)
        data = res.json()
        if res.status_code != 200 or "error" in data:
            err_msg = data.get("error", {}).get("message", "Failed to verify Instagram account.")
            raise MetaPublishingError(f"Meta API error: {err_msg}", data.get("error"))
        return data


async def exchange_code_for_user_token(
    code: str,
    redirect_uri: str,
    app_id: str | None = None,
    app_secret: str | None = None,
) -> dict[str, Any]:
    """
    Exchange a Meta OAuth authorization code for an initial user access token.
    """
    version = _get_api_version()
    effective_app_id = app_id or settings.META_APP_ID
    effective_app_secret = app_secret or settings.META_APP_SECRET
    if not effective_app_id or not effective_app_secret:
        raise MetaPublishingError("Meta App ID or App Secret is not configured.")

    url = f"{GRAPH_API_BASE}/{version}/oauth/access_token"
    params = {
        "client_id": effective_app_id,
        "redirect_uri": redirect_uri,
        "client_secret": effective_app_secret,
        "code": code,
    }
    async with httpx.AsyncClient(timeout=20.0) as client:
        res = await client.get(url, params=params)
        data = res.json()
        if res.status_code != 200 or "error" in data:
            err_msg = data.get("error", {}).get("message", "OAuth code exchange failed.")
            raise MetaPublishingError(f"OAuth code exchange error: {err_msg}", data.get("error"))
        return data


async def get_user_pages_and_instagram(user_access_token: str) -> list[dict[str, Any]]:
    """
    Fetch all Facebook Pages and connected Instagram Business accounts for an authenticated user.
    Uses resilient multi-tiered discovery:
    1. /me/accounts (classic & standard pages)
    2. /me/assigned_pages (New Pages Experience task assignments)
    3. /debug_token -> granular_scopes -> target_ids (explicit pages selected by user in OAuth popup)
    4. /me/businesses -> /{biz_id}/owned_pages, client_pages, pages, assigned_pages
    5. Direct node inspection for each discovered page (resolving Instagram Business / Connected IG)
    """
    version = _get_api_version()
    pages: list[dict[str, Any]] = []
    seen_page_ids: set[str] = set()

    def _add_page(page_dict: dict[str, Any]):
        pid = str(page_dict.get("id"))
        if pid and pid not in seen_page_ids:
            seen_page_ids.add(pid)
            if not page_dict.get("access_token"):
                page_dict["access_token"] = user_access_token
            pages.append(page_dict)

    async with httpx.AsyncClient(timeout=25.0) as client:
        # Tier 1: Query /me/accounts with full fields
        try:
            acc_res = await client.get(
                f"{GRAPH_API_BASE}/{version}/me/accounts",
                params={
                    "fields": "id,name,category,access_token,tasks,instagram_business_account{id,username,name,profile_picture_url},connected_instagram_account{id,username,name,profile_picture_url}",
                    "access_token": user_access_token,
                    "limit": 100,
                },
            )
            print(f"DEBUG: /me/accounts HTTP {acc_res.status_code}: {acc_res.json()}")
            if acc_res.status_code == 200:
                for p in acc_res.json().get("data", []):
                    _add_page(p)
        except Exception as e:
            print(f"DEBUG: Error fetching /me/accounts: {e}")

        # Tier 2: Query /me/assigned_pages (New Pages Experience)
        try:
            assign_res = await client.get(
                f"{GRAPH_API_BASE}/{version}/me/assigned_pages",
                params={
                    "fields": "id,name,category,access_token,tasks,instagram_business_account{id,username,name,profile_picture_url},connected_instagram_account{id,username,name,profile_picture_url}",
                    "access_token": user_access_token,
                    "limit": 100,
                },
            )
            print(f"DEBUG: /me/assigned_pages HTTP {assign_res.status_code}: {assign_res.json()}")
            if assign_res.status_code == 200:
                for p in assign_res.json().get("data", []):
                    _add_page(p)
        except Exception as e:
            print(f"DEBUG: Error fetching /me/assigned_pages: {e}")

        # Tier 3: Inspect Token via /debug_token for Granular Scopes & target_ids
        # When user checks specific pages in the OAuth popup, Meta embeds their IDs in granular_scopes.target_ids!
        app_id = settings.META_APP_ID
        app_secret = settings.META_APP_SECRET
        if app_id and app_secret:
            try:
                app_token = f"{app_id}|{app_secret}"
                debug_res = await client.get(
                    f"{GRAPH_API_BASE}/debug_token",
                    params={"input_token": user_access_token, "access_token": app_token},
                )
                print(f"DEBUG: /debug_token HTTP {debug_res.status_code}: {debug_res.json()}")
                if debug_res.status_code == 200:
                    token_data = debug_res.json().get("data", {})
                    granular_scopes = token_data.get("granular_scopes", [])
                    target_ids: set[str] = set()
                    for gs in granular_scopes:
                        for tid in gs.get("target_ids", []):
                            target_ids.add(str(tid))
                    print(f"DEBUG: Discovered target_ids from OAuth token: {target_ids}")
                    for tid in target_ids:
                        if tid not in seen_page_ids:
                            try:
                                page_res = await client.get(
                                    f"{GRAPH_API_BASE}/{version}/{tid}",
                                    params={
                                        "fields": "id,name,category,access_token,tasks,instagram_business_account{id,username,name,profile_picture_url},connected_instagram_account{id,username,name,profile_picture_url}",
                                        "access_token": user_access_token,
                                    },
                                )
                                print(f"DEBUG: Target page {tid} query HTTP {page_res.status_code}: {page_res.json()}")
                                if page_res.status_code == 200:
                                    _add_page(page_res.json())
                            except Exception as pe:
                                print(f"DEBUG: Error querying target page {tid}: {pe}")
            except Exception as e:
                print(f"DEBUG: Error calling /debug_token: {e}")

        # Tier 4: Query Business Portfolios (/me/businesses)
        try:
            biz_res = await client.get(
                f"{GRAPH_API_BASE}/{version}/me/businesses",
                params={"fields": "id,name", "access_token": user_access_token},
            )
            print(f"DEBUG: /me/businesses HTTP {biz_res.status_code}: {biz_res.json()}")
            if biz_res.status_code == 200:
                biz_list = biz_res.json().get("data", [])
                for b in biz_list:
                    biz_id = b.get("id")
                    if not biz_id:
                        continue
                    for edge in ("owned_pages", "client_pages", "pages", "assigned_pages"):
                        try:
                            edge_res = await client.get(
                                f"{GRAPH_API_BASE}/{version}/{biz_id}/{edge}",
                                params={
                                    "fields": "id,name,access_token,instagram_business_account{id,username,name,profile_picture_url},connected_instagram_account{id,username,name,profile_picture_url}",
                                    "access_token": user_access_token,
                                },
                            )
                            print(f"DEBUG: Business {biz_id}/{edge} HTTP {edge_res.status_code}: {edge_res.json()}")
                            if edge_res.status_code == 200:
                                for p in edge_res.json().get("data", []):
                                    _add_page(p)
                        except Exception as ee:
                            print(f"DEBUG: Error fetching {biz_id}/{edge}: {ee}")
        except Exception as e:
            print(f"DEBUG: Error querying businesses: {e}")

        # Tier 5: For any discovered page that doesn't have an instagram_business_account,
        # inspect connected_instagram_account or query Instagram endpoints
        for p in pages:
            if not p.get("instagram_business_account"):
                conn_ig = p.get("connected_instagram_account")
                if conn_ig and isinstance(conn_ig, dict) and conn_ig.get("id"):
                    ig_id = str(conn_ig["id"])
                    try:
                        ig_res = await client.get(
                            f"{GRAPH_API_BASE}/{version}/{ig_id}",
                            params={
                                "fields": "id,username,name,profile_picture_url",
                                "access_token": user_access_token,
                            },
                        )
                        if ig_res.status_code == 200:
                            p["instagram_business_account"] = ig_res.json()
                            print(f"DEBUG: Resolved linked IG from connected_instagram_account: {p['instagram_business_account']}")
                    except Exception as ige:
                        print(f"DEBUG: Error fetching connected IG {ig_id}: {ige}")

    print(f"DEBUG: Total resolved pages count: {len(pages)}")
    return pages


async def exchange_long_lived_token(
    app_id: str,
    app_secret: str,
    short_lived_token: str,
) -> dict[str, Any]:
    """
    Exchange a short-lived user/page token for a 60-day long-lived token.
    """
    version = _get_api_version()
    url = f"{GRAPH_API_BASE}/{version}/oauth/access_token"
    params = {
        "grant_type": "fb_exchange_token",
        "client_id": app_id,
        "client_secret": app_secret,
        "fb_exchange_token": short_lived_token,
    }
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.get(url, params=params)
        data = res.json()
        if res.status_code != 200 or "error" in data:
            err_msg = data.get("error", {}).get("message", "Token exchange failed.")
            raise MetaPublishingError(f"Token exchange error: {err_msg}", data.get("error"))
        return data


def ensure_instagram_compatible_image(
    local_file_path: str | None,
    storage_key: str | None,
) -> tuple[str | None, str | None]:
    """
    Instagram Graph API strictly requires JPEG format in sRGB color space
    with an aspect ratio between 4:5 (0.8) and 1.91:1.
    If the image is a PNG, WebP, or non-JPEG, convert it to a compliant JPEG
    and pad aspect ratio if needed, storing it alongside the original asset.
    Returns: (new_local_file_path, new_storage_key)
    """
    if not local_file_path or not Path(local_file_path).is_file():
        return local_file_path, storage_key

    file_path = Path(local_file_path)
    suffix = file_path.suffix.lower()

    if suffix in (".mp4", ".mov", ".m4v", ".avi"):
        return local_file_path, storage_key

    try:
        from PIL import Image

        with Image.open(file_path) as img:
            is_rgb = img.mode == "RGB"
            needs_format_conversion = suffix not in (".jpg", ".jpeg") or not is_rgb
            ratio = img.width / max(1, img.height)
            needs_ratio_adjust = ratio < 0.79 or ratio > 1.92

            if not needs_format_conversion and not needs_ratio_adjust:
                if storage_key and local_file_path and Path(local_file_path).is_file():
                    try:
                        from app.services.storage_service import upload_local_file
                        upload_local_file(local_file_path, storage_key, content_type="image/jpeg")
                    except Exception:
                        pass
                return local_file_path, storage_key

            jpeg_name = f"{file_path.stem}_ig.jpg"
            jpeg_path = file_path.parent / jpeg_name
            jpeg_storage_key = None
            if storage_key:
                parent_key = str(Path(storage_key).parent).replace("\\", "/")
                jpeg_storage_key = f"{parent_key}/{jpeg_name}" if parent_key != "." else jpeg_name

            # 1. Color mode & transparency conversion (white background for transparency)
            if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                rgb_img = Image.new("RGB", img.size, (255, 255, 255))
                mask = img.split()[-1] if img.mode in ("RGBA", "LA") else img.convert("RGBA").split()[-1]
                rgb_img.paste(img.convert("RGBA"), mask=mask)
            elif img.mode != "RGB":
                rgb_img = img.convert("RGB")
            else:
                rgb_img = img.copy()

            # 2. Aspect ratio adjustment (pad if outside 4:5 to 1.91:1)
            if ratio < 0.8:
                # Too tall (e.g. 9:16 portrait): pad width to 4:5
                target_w = int(rgb_img.height * 0.8)
                new_canvas = Image.new("RGB", (target_w, rgb_img.height), (255, 255, 255))
                offset_x = (target_w - rgb_img.width) // 2
                new_canvas.paste(rgb_img, (offset_x, 0))
                rgb_img = new_canvas
            elif ratio > 1.91:
                # Too wide: pad height to 1.91:1
                target_h = int(rgb_img.width / 1.91)
                new_canvas = Image.new("RGB", (rgb_img.width, target_h), (255, 255, 255))
                offset_y = (target_h - rgb_img.height) // 2
                new_canvas.paste(rgb_img, (0, offset_y))
                rgb_img = new_canvas

            rgb_img.save(jpeg_path, "JPEG", quality=95, optimize=True)
            logger.info(f"Converted/adjusted asset '{file_path.name}' to Instagram-compliant JPEG: '{jpeg_name}'")

            target_storage_key = jpeg_storage_key or storage_key
            if target_storage_key:
                try:
                    from app.services.storage_service import upload_local_file
                    upload_local_file(str(jpeg_path), target_storage_key, content_type="image/jpeg")
                except Exception as ue:
                    logger.warning(f"Failed to upload converted Instagram JPEG to B2: {ue}")

            return str(jpeg_path), target_storage_key
    except Exception as e:
        logger.warning(f"Error checking/converting image for Instagram: {e}")
        return local_file_path, storage_key


async def publish_instagram_photo(
    access_token: str,
    instagram_business_id: str,
    image_url: str,
    caption: str = "",
) -> dict[str, Any]:
    """
    Publish a single photo to Instagram.
    Step 1: POST /{ig_user_id}/media (image_url, caption) -> creation_id
    Step 2: POST /{ig_user_id}/media_publish (creation_id) -> media_id
    Step 3: GET /{media_id}?fields=permalink -> live URL
    """
    # Pre-flight check: Prevent submitting unreachable localhost URLs to Meta
    if any(h in image_url.lower() for h in ("localhost", "127.0.0.1", "0.0.0.0")):
        raise MetaPublishingError(
            f"Cannot publish photo to Instagram: Meta servers cannot reach localhost ({image_url}). "
            "Instagram requires a publicly accessible HTTPS image URL. "
            "Start a public tunnel (e.g. 'cloudflared tunnel --url http://127.0.0.1:8000') "
            "and set PUBLIC_BASE_URL in your .env, or provide a public URL override."
        )

    version = _get_api_version()
    async with httpx.AsyncClient(timeout=30.0) as client:
        # Step 1: Create Container
        container_url = f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/media"
        container_payload = {
            "image_url": image_url,
            "caption": caption,
            "access_token": access_token,
        }
        res1 = await client.post(container_url, data=container_payload)
        data1 = res1.json()
        if res1.status_code != 200 or "id" not in data1:
            err_msg = format_meta_api_error("Instagram photo container creation", data1.get("error"), media_url=image_url)
            raise MetaPublishingError(err_msg, data1.get("error"))

        creation_id = data1["id"]

        # Step 2: Poll status to ensure image download is ready
        status_url = f"{GRAPH_API_BASE}/{version}/{creation_id}"
        waited = 0
        poll_interval = 2
        max_wait = 30
        while waited < max_wait:
            status_res = await client.get(
                status_url,
                params={"fields": "status_code,status", "access_token": access_token},
            )
            status_data = status_res.json()
            status_code = status_data.get("status_code", "").upper()
            if status_code == "FINISHED":
                break
            elif status_code == "ERROR":
                err_msg = status_data.get("status") or format_meta_api_error("Instagram photo processing", status_data.get("error"), media_url=image_url)
                raise MetaPublishingError(f"Instagram photo processing error: {err_msg}", status_data)
            await asyncio.sleep(poll_interval)
            waited += poll_interval

        # Step 3: Publish Container
        publish_url = f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/media_publish"
        publish_payload = {
            "creation_id": creation_id,
            "access_token": access_token,
        }
        res2 = await client.post(publish_url, data=publish_payload)
        data2 = res2.json()
        if res2.status_code != 200 or "id" not in data2:
            err_msg = format_meta_api_error("Instagram photo publishing", data2.get("error"), media_url=image_url)
            raise MetaPublishingError(err_msg, data2.get("error"))

        media_id = data2["id"]

        # Step 4: Fetch post permalink
        permalink = await _fetch_permalink(client, version, media_id, access_token)
        return {
            "media_id": media_id,
            "permalink": permalink,
            "creation_id": creation_id,
            "platform": "instagram",
        }


async def publish_instagram_story(
    access_token: str,
    instagram_business_id: str,
    media_url: str,
    is_video: bool = False,
) -> dict[str, Any]:
    """
    Publish an Instagram Story (image or video) via Meta Graph API.
    Step 1: POST /{ig_user_id}/media with media_type=STORIES + image_url or video_url -> creation_id
    Step 2: Poll /{creation_id}?fields=status_code,status until FINISHED
    Step 3: POST /{ig_user_id}/media_publish (creation_id) -> media_id
    """
    if any(h in media_url.lower() for h in ("localhost", "127.0.0.1", "0.0.0.0")):
        raise MetaPublishingError(
            f"Cannot publish story to Instagram: Meta servers cannot reach localhost ({media_url}). "
            "Instagram requires a publicly accessible HTTPS media URL."
        )

    version = _get_api_version()
    timeout = 60.0 if is_video else 30.0
    async with httpx.AsyncClient(timeout=timeout) as client:
        container_url = f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/media"
        container_payload: dict[str, Any] = {
            "media_type": "STORIES",
            "access_token": access_token,
        }
        if is_video:
            container_payload["video_url"] = media_url
        else:
            container_payload["image_url"] = media_url

        res1 = await client.post(container_url, data=container_payload)
        data1 = res1.json()
        if res1.status_code != 200 or "id" not in data1:
            err_msg = format_meta_api_error("Instagram story container creation", data1.get("error"), media_url=media_url)
            raise MetaPublishingError(err_msg, data1.get("error"))

        creation_id = data1["id"]

        status_url = f"{GRAPH_API_BASE}/{version}/{creation_id}"
        waited = 0
        poll_interval = 3 if is_video else 2
        max_wait = 120 if is_video else 30
        while waited < max_wait:
            status_res = await client.get(
                status_url,
                params={"fields": "status_code,status", "access_token": access_token},
            )
            status_data = status_res.json()
            status_code = status_data.get("status_code", "").upper()
            if status_code == "FINISHED":
                break
            elif status_code == "ERROR":
                err_msg = status_data.get("status") or format_meta_api_error(
                    "Instagram story processing", status_data.get("error"), media_url=media_url
                )
                raise MetaPublishingError(f"Instagram story processing error: {err_msg}", status_data)
            await asyncio.sleep(poll_interval)
            waited += poll_interval

        publish_url = f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/media_publish"
        publish_payload = {
            "creation_id": creation_id,
            "access_token": access_token,
        }
        res2 = await client.post(publish_url, data=publish_payload)
        data2 = res2.json()
        if res2.status_code != 200 or "id" not in data2:
            err_msg = format_meta_api_error("Instagram story publishing", data2.get("error"), media_url=media_url)
            raise MetaPublishingError(err_msg, data2.get("error"))

        media_id = data2["id"]
        permalink = await _fetch_permalink(client, version, media_id, access_token)
        return {
            "media_id": media_id,
            "permalink": permalink,
            "creation_id": creation_id,
            "platform": "instagram",
            "media_type": "STORIES",
        }


async def publish_instagram_carousel(
    access_token: str,
    instagram_business_id: str,
    items: list[dict[str, Any]],
    caption: str = "",
    max_wait_seconds: int = 180,
) -> dict[str, Any]:
    """
    Publish an Instagram Carousel (2 to 10 slides) supporting images, videos, or a mix of both.
    Each item in `items` is {"url": str, "is_video": bool}.
    Step 1: POST /{ig_user_id}/media with is_carousel_item=true for each slide & poll until FINISHED.
    Step 2: POST /{ig_user_id}/media with media_type=CAROUSEL, children=<comma-joined IDs>, caption.
    Step 3: Poll parent container until FINISHED, then POST /{ig_user_id}/media_publish.
    """
    if len(items) < 2 or len(items) > 10:
        raise MetaPublishingError("Instagram carousels require between 2 and 10 media items.")

    for item in items:
        url = str(item.get("url") or "")
        if not url or any(h in url.lower() for h in ("localhost", "127.0.0.1", "0.0.0.0")):
            raise MetaPublishingError(
                f"Cannot publish carousel to Instagram: Meta servers cannot reach '{url}'. "
                "All carousel images and videos must have publicly accessible HTTPS URLs."
            )

    version = _get_api_version()
    async with httpx.AsyncClient(timeout=60.0) as client:
        media_url_ep = f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/media"
        child_ids: list[str] = []

        async def _poll_container(cid: str, label: str, url_hint: str, timeout_s: int) -> None:
            status_url = f"{GRAPH_API_BASE}/{version}/{cid}"
            waited = 0
            poll_interval = 3
            while waited < timeout_s:
                s_res = await client.get(
                    status_url,
                    params={"fields": "status_code,status", "access_token": access_token},
                )
                s_data = s_res.json()
                code = str(s_data.get("status_code", "")).upper()
                if code == "FINISHED":
                    return
                if code == "ERROR":
                    err_msg = s_data.get("status") or format_meta_api_error(label, s_data.get("error"), media_url=url_hint)
                    raise MetaPublishingError(f"{label} error: {err_msg}", s_data)
                await asyncio.sleep(poll_interval)
                waited += poll_interval
            raise MetaPublishingError(f"{label} timed out after {timeout_s}s waiting for Meta container processing.")

        # Step 1: Create & poll each child container (images and/or videos)
        for idx, item in enumerate(items, start=1):
            m_url = str(item["url"])
            is_vid = bool(item.get("is_video"))
            child_payload: dict[str, Any] = {
                "is_carousel_item": "true",
                "access_token": access_token,
            }
            if is_vid:
                child_payload["media_type"] = "VIDEO"
                child_payload["video_url"] = m_url
            else:
                child_payload["image_url"] = m_url

            c_res = await client.post(media_url_ep, data=child_payload)
            c_data = c_res.json()
            if c_res.status_code != 200 or "id" not in c_data:
                err_msg = format_meta_api_error(
                    f"Instagram carousel slide {idx} ({'video' if is_vid else 'image'})",
                    c_data.get("error"),
                    media_url=m_url,
                )
                raise MetaPublishingError(err_msg, c_data.get("error"))

            child_id = c_data["id"]
            await _poll_container(
                child_id,
                f"Instagram carousel slide {idx}",
                m_url,
                max_wait_seconds if is_vid else 45,
            )
            child_ids.append(child_id)

        # Step 2: Create parent CAROUSEL container
        parent_payload = {
            "media_type": "CAROUSEL",
            "children": ",".join(child_ids),
            "caption": caption,
            "access_token": access_token,
        }
        p_res = await client.post(media_url_ep, data=parent_payload)
        p_data = p_res.json()
        if p_res.status_code != 200 or "id" not in p_data:
            err_msg = format_meta_api_error("Instagram carousel container creation", p_data.get("error"))
            raise MetaPublishingError(err_msg, p_data.get("error"))

        creation_id = p_data["id"]
        await _poll_container(creation_id, "Instagram carousel container", items[0]["url"], 60)

        # Step 3: Publish carousel container
        publish_url = f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/media_publish"
        pub_res = await client.post(
            publish_url,
            data={"creation_id": creation_id, "access_token": access_token},
        )
        pub_data = pub_res.json()
        if pub_res.status_code != 200 or "id" not in pub_data:
            err_msg = format_meta_api_error("Instagram carousel publishing", pub_data.get("error"))
            raise MetaPublishingError(err_msg, pub_data.get("error"))

        media_id = pub_data["id"]
        permalink = await _fetch_permalink(client, version, media_id, access_token)
        return {
            "media_id": media_id,
            "permalink": permalink,
            "creation_id": creation_id,
            "children_count": len(child_ids),
            "platform": "instagram",
        }


async def publish_instagram_reel(
    access_token: str,
    instagram_business_id: str,
    video_url: str | None = None,
    caption: str = "",
    share_to_feed: bool = True,
    cover_url: str | None = None,
    local_file_path: str | None = None,
    file_type: str | None = None,
    max_wait_seconds: int = 180,
) -> dict[str, Any]:
    """
    Publish a Reel to Instagram.
    Supports both direct resumable binary upload (avoids external fetch failures)
    and public video_url fallback.
    Step 1: POST /{ig_user_id}/media
            - If local_file_path: upload_type=resumable, then POST binary to rupload.facebook.com
            - Else: video_url
    Step 2: Poll GET /{creation_id}?fields=status_code until FINISHED
    Step 3: POST /{ig_user_id}/media_publish (creation_id)
    Step 4: GET /{media_id}?fields=permalink
    """
    version = _get_api_version()
    async with httpx.AsyncClient(timeout=180.0) as client:
        container_url = f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/media"
        # Prefer direct resumable binary upload (1 MB chunked streaming) when local_file_path
        # is available so Meta never fails to fetch presigned B2 URLs (error 2207076).
        use_resumable = bool(local_file_path and Path(local_file_path).is_file())

        if use_resumable:
            container_payload = {
                "media_type": "REELS",
                "upload_type": "resumable",
                "caption": caption,
                "share_to_feed": "true" if share_to_feed else "false",
                "access_token": access_token,
            }
        elif video_url:
            container_payload = {
                "media_type": "REELS",
                "video_url": video_url,
                "caption": caption,
                "share_to_feed": "true" if share_to_feed else "false",
                "access_token": access_token,
            }
        else:
            raise MetaPublishingError("Neither local video file nor public video URL provided for Instagram Reel.")

        if cover_url:
            container_payload["cover_url"] = cover_url

        res1 = await client.post(container_url, data=container_payload)
        data1 = res1.json()
        if res1.status_code != 200 or "id" not in data1:
            err_msg = data1.get("error", {}).get("message", "Failed to create Instagram Reel container.")
            raise MetaPublishingError(f"Reel container creation failed: {err_msg}", data1.get("error"))

        creation_id = data1["id"]

        # If using resumable upload, stream the binary content to Meta's rupload endpoint
        if use_resumable and local_file_path:
            upload_url = data1.get("uri") or f"https://rupload.facebook.com/ig-api-upload/{version}/{creation_id}"
            file_path = Path(local_file_path)
            file_size = file_path.stat().st_size

            # Meta rupload requires a video MIME type (video/mp4 or video/quicktime)
            effective_content_type = file_type
            if not effective_content_type or effective_content_type in ("application/octet-stream", "binary/octet-stream"):
                import mimetypes
                guessed, _ = mimetypes.guess_type(str(local_file_path))
                effective_content_type = guessed or "video/mp4"

            if not effective_content_type.startswith("video/"):
                suffix = file_path.suffix.lower()
                effective_content_type = "video/quicktime" if suffix in (".mov", ".qt") else "video/mp4"

            async def _stream_video_chunks(path: Path, start_offset: int, chunk_size: int = 1024 * 1024):
                import aiofiles
                async with aiofiles.open(path, "rb") as af:
                    if start_offset > 0:
                        await af.seek(start_offset)
                    while True:
                        chunk = await af.read(chunk_size)
                        if not chunk:
                            break
                        yield chunk

            upload_headers = {
                "Authorization": f"OAuth {access_token}",
                "offset": "0",
                "file_size": str(file_size),
                "Content-Type": effective_content_type,
            }
            logger.info(
                f"Initiating direct resumable video upload ({file_size} bytes, "
                f"Content-Type: {effective_content_type}) to {upload_url}"
            )

            current_offset = 0
            upload_success = False
            last_upload_err = ""
            max_upload_retries = 3

            for attempt in range(max_upload_retries):
                try:
                    upload_headers["offset"] = str(current_offset)
                    upload_headers["Content-Length"] = str(max(0, file_size - current_offset))
                    res_upload = await client.post(
                        upload_url,
                        headers=upload_headers,
                        content=_stream_video_chunks(file_path, current_offset),
                        timeout=180.0,
                    )
                    if res_upload.status_code in (200, 201, 204):
                        upload_success = True
                        logger.info(f"Direct resumable video upload succeeded on attempt {attempt + 1}")
                        break

                    try:
                        up_data = res_upload.json()
                        last_upload_err = (
                            up_data.get("debug_info", {}).get("message")
                            or (up_data.get("error", {}).get("message") if isinstance(up_data.get("error"), dict) else None)
                            or up_data.get("message")
                            or (up_data.get("error") if isinstance(up_data.get("error"), str) else None)
                            or f"HTTP {res_upload.status_code}"
                        )
                    except Exception:
                        last_upload_err = f"HTTP {res_upload.status_code}: {res_upload.text[:200]}"

                    logger.warning(
                        f"Direct video upload attempt {attempt + 1} returned {res_upload.status_code}: {last_upload_err}. "
                        "Querying Meta for current byte offset..."
                    )
                except (httpx.TimeoutException, httpx.NetworkError) as net_err:
                    last_upload_err = f"Network/timeout error: {str(net_err)}"
                    logger.warning(
                        f"Direct video upload attempt {attempt + 1} failed with {last_upload_err}. "
                        "Querying Meta for current byte offset..."
                    )

                # Query Meta rupload status to see how many bytes were received and resume
                await asyncio.sleep(2 * (attempt + 1))
                try:
                    res_check = await client.get(
                        upload_url,
                        headers={"Authorization": f"OAuth {access_token}"},
                        timeout=15.0,
                    )
                    if res_check.status_code == 200:
                        chk_data = res_check.json()
                        reported_offset = int(chk_data.get("offset", 0))
                        logger.info(f"Meta rupload reported received offset: {reported_offset}/{file_size}")
                        if reported_offset >= file_size:
                            upload_success = True
                            break
                        current_offset = reported_offset
                except Exception as chk_exc:
                    logger.warning(f"Failed to check resumable offset: {chk_exc}")

            if not upload_success:
                # Direct upload failed after retries. Only attempt video_url fallback IF video_url is a publicly routable URL!
                can_fallback_url = False
                if video_url:
                    lowered_url = video_url.lower()
                    if not any(h in lowered_url for h in ("localhost", "127.0.0.1", "0.0.0.0", "trycloudflare.com")):
                        can_fallback_url = True

                if can_fallback_url:
                    logger.warning(
                        f"Direct Instagram video binary upload failed ({last_upload_err}). "
                        f"Falling back to public video_url ingestion: {video_url}"
                    )
                    fallback_payload = {
                        "media_type": "REELS",
                        "video_url": video_url,
                        "caption": caption,
                        "share_to_feed": "true" if share_to_feed else "false",
                        "access_token": access_token,
                    }
                    if cover_url:
                        fallback_payload["cover_url"] = cover_url
                    res_fb = await client.post(container_url, data=fallback_payload)
                    fb_data = res_fb.json()
                    if res_fb.status_code == 200 and "id" in fb_data:
                        creation_id = fb_data["id"]
                    else:
                        raise MetaPublishingError(
                            f"Direct Instagram video upload failed ({last_upload_err}) and URL fallback failed: "
                            f"{fb_data.get('error', {}).get('message', 'Unknown error')}",
                            fb_data.get("error"),
                        )
                else:
                    raise MetaPublishingError(
                        f"Direct Instagram video binary upload failed after {max_upload_retries} attempts: {last_upload_err}. "
                        "Please verify your local network connection and video file integrity."
                    )

        # Step 2: Poll for video processing status
        status_url = f"{GRAPH_API_BASE}/{version}/{creation_id}"
        waited = 0
        poll_interval = 3
        while waited < max_wait_seconds:
            await asyncio.sleep(poll_interval)
            waited += poll_interval

            status_res = await client.get(
                status_url,
                params={"fields": "status_code,status", "access_token": access_token},
            )
            status_data = status_res.json()
            status_code = status_data.get("status_code", "").upper()

            if status_code == "FINISHED":
                break
            elif status_code == "ERROR":
                err_msg = status_data.get("status", "Meta processing error")
                raise MetaPublishingError(f"Instagram Reel video processing error: {err_msg}", status_data)
            elif status_code == "EXPIRED":
                raise MetaPublishingError("Instagram container expired before publishing.", status_data)

            logger.info(f"Reel container {creation_id} processing: {status_code} ({waited}s)")
        else:
            raise MetaPublishingError(
                f"Reel processing timed out on Meta after {max_wait_seconds} seconds. Try again later."
            )

        # Step 3: Publish Container
        publish_url = f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/media_publish"
        publish_payload = {
            "creation_id": creation_id,
            "access_token": access_token,
        }
        res3 = await client.post(publish_url, data=publish_payload)
        data3 = res3.json()
        if res3.status_code != 200 or "id" not in data3:
            err_msg = data3.get("error", {}).get("message", "Failed to publish Instagram Reel.")
            raise MetaPublishingError(f"Reel publishing failed: {err_msg}", data3.get("error"))

        media_id = data3["id"]

        # Step 4: Fetch post permalink
        permalink = await _fetch_permalink(client, version, media_id, access_token)
        return {
            "media_id": media_id,
            "permalink": permalink,
            "creation_id": creation_id,
            "platform": "instagram",
        }


async def publish_instagram_carousel(
    access_token: str,
    instagram_business_id: str,
    items: list[dict[str, Any]],
    caption: str = "",
    max_wait_seconds: int = 180,
) -> dict[str, Any]:
    """
    Publish an Instagram Carousel (2 to 10 slides) supporting images, videos, or a mix of both.
    Each item in `items` is {"url": str, "is_video": bool}.
    Step 1: POST /{ig_user_id}/media with is_carousel_item=true for each slide & poll until FINISHED.
    Step 2: POST /{ig_user_id}/media with media_type=CAROUSEL, children=<comma-joined IDs>, caption.
    Step 3: Poll parent container until FINISHED, then POST /{ig_user_id}/media_publish.
    """
    if len(items) < 2 or len(items) > 10:
        raise MetaPublishingError("Instagram carousels require between 2 and 10 media items.")

    for item in items:
        url = str(item.get("url") or "")
        if not url or any(h in url.lower() for h in ("localhost", "127.0.0.1", "0.0.0.0")):
            raise MetaPublishingError(
                f"Cannot publish carousel to Instagram: Meta servers cannot reach '{url}'. "
                "All carousel images and videos must have publicly accessible HTTPS URLs."
            )

    version = _get_api_version()
    async with httpx.AsyncClient(timeout=60.0) as client:
        media_url_ep = f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/media"
        child_ids: list[str] = []

        async def _poll_container(cid: str, label: str, url_hint: str, timeout_s: int) -> None:
            status_url = f"{GRAPH_API_BASE}/{version}/{cid}"
            waited = 0
            poll_interval = 3
            while waited < timeout_s:
                s_res = await client.get(
                    status_url,
                    params={"fields": "status_code,status", "access_token": access_token},
                )
                s_data = s_res.json()
                code = str(s_data.get("status_code", "")).upper()
                if code == "FINISHED":
                    return
                if code == "ERROR":
                    err_msg = s_data.get("status") or format_meta_api_error(label, s_data.get("error"), media_url=url_hint)
                    raise MetaPublishingError(f"{label} error: {err_msg}", s_data)
                await asyncio.sleep(poll_interval)
                waited += poll_interval
            raise MetaPublishingError(f"{label} timed out after {timeout_s}s waiting for Meta container processing.")

        # Step 1: Create & poll each child container (images and/or videos)
        for idx, item in enumerate(items, start=1):
            m_url = str(item["url"])
            is_vid = bool(item.get("is_video"))
            child_payload: dict[str, Any] = {
                "is_carousel_item": "true",
                "access_token": access_token,
            }
            if is_vid:
                child_payload["media_type"] = "VIDEO"
                child_payload["video_url"] = m_url
            else:
                child_payload["image_url"] = m_url

            c_res = await client.post(media_url_ep, data=child_payload)
            c_data = c_res.json()
            if c_res.status_code != 200 or "id" not in c_data:
                err_msg = format_meta_api_error(
                    f"Instagram carousel slide {idx} ({'video' if is_vid else 'image'})",
                    c_data.get("error"),
                    media_url=m_url,
                )
                raise MetaPublishingError(err_msg, c_data.get("error"))

            child_id = c_data["id"]
            await _poll_container(
                child_id,
                f"Instagram carousel slide {idx}",
                m_url,
                max_wait_seconds if is_vid else 45,
            )
            child_ids.append(child_id)

        # Step 2: Create parent CAROUSEL container
        parent_payload = {
            "media_type": "CAROUSEL",
            "children": ",".join(child_ids),
            "caption": caption,
            "access_token": access_token,
        }
        p_res = await client.post(media_url_ep, data=parent_payload)
        p_data = p_res.json()
        if p_res.status_code != 200 or "id" not in p_data:
            err_msg = format_meta_api_error("Instagram carousel container creation", p_data.get("error"))
            raise MetaPublishingError(err_msg, p_data.get("error"))

        creation_id = p_data["id"]
        await _poll_container(creation_id, "Instagram carousel container", items[0]["url"], 60)

        # Step 3: Publish carousel container
        publish_url = f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/media_publish"
        pub_res = await client.post(
            publish_url,
            data={"creation_id": creation_id, "access_token": access_token},
        )
        pub_data = pub_res.json()
        if pub_res.status_code != 200 or "id" not in pub_data:
            err_msg = format_meta_api_error("Instagram carousel publishing", pub_data.get("error"))
            raise MetaPublishingError(err_msg, pub_data.get("error"))

        media_id = pub_data["id"]
        permalink = await _fetch_permalink(client, version, media_id, access_token)
        return {
            "media_id": media_id,
            "permalink": permalink,
            "creation_id": creation_id,
            "children_count": len(child_ids),
            "platform": "instagram",
        }


async def publish_facebook_page_post(
    access_token: str,
    page_id: str,
    media_url: str | None = None,
    caption: str = "",
    is_video: bool = False,
    local_file_path: str | None = None,
    file_name: str | None = None,
    file_type: str | None = None,
) -> dict[str, Any]:
    """
    Publish a post, photo, or video to a Facebook Page.
    Automatically resolves Page Access Token from user token if necessary.
    Uses direct binary multipart upload via 'source' when local_file_path is available,
    avoiding external fetch failures on Meta's end.
    For videos, routes to https://graph-video.facebook.com as required by Meta.
    """
    version = _get_api_version()
    async with httpx.AsyncClient(timeout=120.0) as client:
        # Resolve Page Access Token if User Access Token was provided
        page_token = access_token
        try:
            pt_res = await client.get(
                f"{GRAPH_API_BASE}/{version}/{page_id}",
                params={"fields": "access_token", "access_token": access_token},
            )
            pt_data = pt_res.json()
            if pt_data.get("access_token"):
                page_token = pt_data["access_token"]
        except Exception:
            pass

        if is_video:
            video_url = f"{GRAPH_VIDEO_API_BASE}/{version}/{page_id}/videos"
            if local_file_path and Path(local_file_path).is_file():
                with open(local_file_path, "rb") as f:
                    mime = file_type or "video/mp4"
                    fname = file_name or Path(local_file_path).name
                    files = {"source": (fname, f, mime)}
                    data = {
                        "description": caption,
                        "access_token": page_token,
                    }
                    res = await client.post(video_url, data=data, files=files)
            elif media_url:
                payload = {
                    "file_url": media_url,
                    "description": caption,
                    "access_token": page_token,
                }
                res = await client.post(video_url, data=payload)
            else:
                raise MetaPublishingError("No video file or URL provided for Facebook video post.")

        elif (local_file_path and Path(local_file_path).is_file()) or media_url:
            photo_url = f"{GRAPH_API_BASE}/{version}/{page_id}/photos"
            if local_file_path and Path(local_file_path).is_file():
                with open(local_file_path, "rb") as f:
                    mime = file_type or "image/jpeg"
                    fname = file_name or Path(local_file_path).name
                    files = {"source": (fname, f.read(), mime)}
                    data = {
                        "caption": caption,
                        "access_token": page_token,
                    }
                    res = await client.post(photo_url, data=data, files=files)
            else:
                payload = {
                    "url": media_url,
                    "caption": caption,
                    "access_token": page_token,
                }
                res = await client.post(photo_url, data=payload)

        else:
            url = f"{GRAPH_API_BASE}/{version}/{page_id}/feed"
            payload = {
                "message": caption,
                "access_token": page_token,
            }
            res = await client.post(url, data=payload)

        data = res.json()
        if res.status_code != 200 or "id" not in data:
            err_msg = data.get("error", {}).get("message", "Failed to publish to Facebook Page.")
            raise MetaPublishingError(f"Facebook publishing failed: {err_msg}", data.get("error"))

        post_id = str(data.get("post_id") or data.get("id"))
        if is_video:
            permalink = f"https://www.facebook.com/watch/?v={post_id}"
        else:
            permalink = f"https://www.facebook.com/{post_id}"

        try:
            p_res = await client.get(
                f"{GRAPH_API_BASE}/{version}/{post_id}",
                params={"fields": "permalink_url", "access_token": page_token},
            )
            p_data = p_res.json()
            if "permalink_url" in p_data:
                permalink = p_data["permalink_url"]
        except Exception:
            pass

        return {
            "post_id": post_id,
            "permalink": permalink,
            "platform": "facebook",
        }


async def publish_facebook_carousel(
    access_token: str,
    page_id: str,
    items: list[dict[str, Any]],
    caption: str = "",
) -> dict[str, Any]:
    """
    Publish a multi-photo album post to a Facebook Page via attached_media.
    """
    if len(items) < 2:
        raise MetaPublishingError("Carousel requires at least 2 media items.")

    image_items = [it for it in items if not it.get("is_video")]
    if len(image_items) < 2:
        raise MetaPublishingError(
            "Facebook Page multi-item posts support 2+ photos in attached_media; mixed video+photo carousels are supported on Instagram only."
        )

    version = _get_api_version()
    async with httpx.AsyncClient(timeout=60.0) as client:
        page_token = access_token
        try:
            pt_res = await client.get(
                f"{GRAPH_API_BASE}/{version}/{page_id}",
                params={"fields": "access_token", "access_token": access_token},
            )
            pt_data = pt_res.json()
            if pt_data.get("access_token"):
                page_token = pt_data["access_token"]
        except Exception:
            pass

        attached: list[dict[str, str]] = []
        photo_url = f"{GRAPH_API_BASE}/{version}/{page_id}/photos"
        for it in image_items[:10]:
            res = await client.post(
                photo_url,
                data={"url": str(it["url"]), "published": "false", "access_token": page_token},
            )
            data = res.json()
            if res.status_code != 200 or "id" not in data:
                err_msg = data.get("error", {}).get("message", "Failed to upload Facebook carousel photo.")
                raise MetaPublishingError(f"Facebook carousel photo upload failed: {err_msg}", data.get("error"))
            attached.append({"media_fbid": str(data["id"])})

        feed_res = await client.post(
            f"{GRAPH_API_BASE}/{version}/{page_id}/feed",
            data={
                "message": caption,
                "attached_media": json.dumps(attached),
                "access_token": page_token,
            },
        )
        feed_data = feed_res.json()
        if feed_res.status_code != 200 or "id" not in feed_data:
            err_msg = feed_data.get("error", {}).get("message", "Failed to publish Facebook multi-photo post.")
            raise MetaPublishingError(f"Facebook carousel publishing failed: {err_msg}", feed_data.get("error"))

        post_id = str(feed_data["id"])
        permalink = f"https://www.facebook.com/{post_id}"
        try:
            p_res = await client.get(
                f"{GRAPH_API_BASE}/{version}/{post_id}",
                params={"fields": "permalink_url", "access_token": page_token},
            )
            p_data = p_res.json()
            if "permalink_url" in p_data:
                permalink = p_data["permalink_url"]
        except Exception:
            pass

        return {
            "post_id": post_id,
            "permalink": permalink,
            "children_count": len(attached),
            "platform": "facebook",
        }


async def sync_facebook_metrics(
    access_token: str,
    post_id: str,
    page_id: str | None = None,
) -> dict[str, int]:
    """
    Query Meta Graph API to fetch live likes, comments, views, and shares
    for a published Facebook Page post. Automatically resolves Page Access Token
    if a user access token was provided.
    """
    version = _get_api_version()
    metrics = {
        "likes_count": 0,
        "comments_count": 0,
        "views_count": 0,
        "shares_count": 0,
    }
    async with httpx.AsyncClient(timeout=15.0) as client:
        # Resolve Page Access Token from User Access Token if necessary
        page_token = access_token
        target_page_id = page_id or (post_id.split("_")[0] if "_" in post_id else None)
        if target_page_id:
            try:
                pt_res = await client.get(
                    f"{GRAPH_API_BASE}/{version}/{target_page_id}",
                    params={"fields": "access_token", "access_token": access_token},
                )
                if pt_res.status_code == 200:
                    pt_data = pt_res.json()
                    if pt_data.get("access_token"):
                        page_token = pt_data["access_token"]
            except Exception as e:
                logger.warning(f"Failed to resolve Page Access Token for {target_page_id}: {e}")

        # 1. Fetch likes, reactions, comments, shares
        try:
            url = f"{GRAPH_API_BASE}/{version}/{post_id}"
            res = await client.get(
                url,
                params={
                    "fields": "shares,likes.summary(true).limit(0),reactions.summary(true).limit(0),comments.summary(true).limit(0)",
                    "access_token": page_token,
                },
            )
            data = res.json()
            if res.status_code == 200:
                likes = int(data.get("likes", {}).get("summary", {}).get("total_count", 0))
                reactions = int(data.get("reactions", {}).get("summary", {}).get("total_count", 0))
                metrics["likes_count"] = max(likes, reactions)
                metrics["comments_count"] = int(data.get("comments", {}).get("summary", {}).get("total_count", 0))
                metrics["shares_count"] = int(data.get("shares", {}).get("count", 0))
            elif _is_meta_post_deleted(data):
                raise MetaPostNotFoundError(f"Facebook post {post_id} was deleted.")
        except MetaPostNotFoundError:
            raise
        except Exception as e:
            logger.warning(f"Error fetching Facebook post metrics for {post_id}: {e}")

        # 2. Fetch video views / impressions via post_video_views insights
        try:
            ins_res = await client.get(
                f"{GRAPH_API_BASE}/{version}/{post_id}/insights/post_video_views",
                params={"access_token": page_token},
            )
            if ins_res.status_code == 200:
                ins_data = ins_res.json()
                for item in ins_data.get("data", []):
                    if item.get("name") == "post_video_views":
                        vals = item.get("values", [])
                        if vals:
                            metrics["views_count"] = max(metrics["views_count"], int(vals[0].get("value", 0)))
        except Exception:
            pass

        # 3. Fallback to direct views field if present
        try:
            url = f"{GRAPH_API_BASE}/{version}/{post_id}"
            res = await client.get(
                url,
                params={"fields": "views", "access_token": page_token},
            )
            if res.status_code == 200:
                data = res.json()
                if "views" in data:
                    metrics["views_count"] = max(metrics["views_count"], int(data.get("views") or 0))
        except Exception:
            pass

    return metrics


async def _fetch_permalink(
    client: httpx.AsyncClient,
    version: str,
    media_id: str,
    access_token: str,
) -> str:
    """Best-effort attempt to get the public permalink for a published post."""
    try:
        url = f"{GRAPH_API_BASE}/{version}/{media_id}"
        res = await client.get(url, params={"fields": "permalink", "access_token": access_token})
        data = res.json()
        return data.get("permalink", f"https://www.instagram.com/p/{media_id}")
    except Exception:
        return f"https://www.instagram.com/p/{media_id}"


async def sync_instagram_metrics(
    access_token: str,
    media_id: str,
) -> dict[str, int]:
    """
    Query Meta Graph API v22.0 to fetch live likes, comments, views, and shares
    for a published Instagram post or Reel.
    """
    version = _get_api_version()
    metrics = {
        "likes_count": 0,
        "comments_count": 0,
        "views_count": 0,
        "shares_count": 0,
    }

    async with httpx.AsyncClient(timeout=15.0) as client:
        # 1. Basic node fields (likes & comments count + detect Story media type)
        is_story = False
        try:
            url = f"{GRAPH_API_BASE}/{version}/{media_id}"
            res = await client.get(
                url,
                params={
                    "fields": "like_count,comments_count,media_type,media_product_type",
                    "access_token": access_token,
                },
            )
            data = res.json()
            if res.status_code == 200:
                metrics["likes_count"] = int(data.get("like_count") or 0)
                metrics["comments_count"] = int(data.get("comments_count") or 0)
                is_story = str(data.get("media_product_type") or "").upper() == "STORY"
            elif _is_meta_post_deleted(data):
                raise MetaPostNotFoundError(f"Instagram media {media_id} was deleted.")
        except MetaPostNotFoundError:
            raise
        except Exception as e:
            logger.warning(f"Error fetching basic media fields for {media_id}: {e}")

        # 2. Insights fields (Stories reject `total_interactions` and use `replies` / `reach` / `views` / `shares`)
        metric_candidates = (
            ("reach,views,replies,shares", "reach,replies,shares", "reach,impressions,replies")
            if is_story
            else ("views,shares,total_interactions", "reach,views,shares", "reach,impressions,replies")
        )
        try:
            insights_url = f"{GRAPH_API_BASE}/{version}/{media_id}/insights"
            for m_query in metric_candidates:
                ins_res = await client.get(
                    insights_url,
                    params={
                        "metric": m_query,
                        "access_token": access_token,
                    },
                )
                if ins_res.status_code == 200:
                    ins_data = ins_res.json()
                    total_interactions = 0
                    found_views = 0
                    found_reach = 0
                    for item in ins_data.get("data", []):
                        name = item.get("name")
                        values = item.get("values", [])
                        val = int((values[0].get("value", 0) if values else 0) or 0)
                        if name == "views":
                            found_views = val
                        elif name == "impressions" and found_views == 0:
                            found_views = val
                        elif name == "reach":
                            found_reach = val
                        elif name == "shares":
                            metrics["shares_count"] = val
                        elif name == "replies":
                            metrics["comments_count"] = max(metrics["comments_count"], val)
                        elif name == "total_interactions":
                            total_interactions = val

                    metrics["views_count"] = found_views or found_reach

                    # If Meta insights hasn't completed granular aggregation for shares yet,
                    # deduce remaining interaction counts from total_interactions:
                    if not is_story and total_interactions > (metrics["likes_count"] + metrics["comments_count"]):
                        deduced = total_interactions - (metrics["likes_count"] + metrics["comments_count"])
                        metrics["shares_count"] = max(metrics["shares_count"], deduced)
                    break
        except Exception as e:
            logger.info(f"Insights not available yet for {media_id}: {e}")

    return metrics


async def fetch_live_meta_telemetry(
    access_token: str,
    instagram_business_id: str | None = None,
    facebook_page_id: str | None = None,
) -> dict[str, Any]:
    """
    Fetch comprehensive live social telemetry across connected Instagram Business Profile
    and Facebook Page using Meta Graph API v22.0 Standard Access endpoints.
    Collects real profiles, follower counts, media counts, and recent published posts
    with verified like counts, comments, reactions, and media thumbnails.
    """
    version = _get_api_version()
    result: dict[str, Any] = {
        "instagram": None,
        "facebook": None,
        "posts": [],
        "total_audience": 0,
        "total_likes": 0,
        "total_comments": 0,
        "total_shares": 0,
        "total_reach": 0,
        "total_views": 0,
        "total_saves": 0,
        "video_count": 0,
        "image_count": 0,
        "carousel_count": 0,
    }

    async with httpx.AsyncClient(timeout=15.0) as client:
        # 1. Instagram Profile & Posts
        if instagram_business_id:
            try:
                prof_res = await client.get(
                    f"{GRAPH_API_BASE}/{version}/{instagram_business_id}",
                    params={
                        "fields": "id,username,name,profile_picture_url,followers_count,follows_count,media_count,biography,website",
                        "access_token": access_token,
                    },
                )
                if prof_res.status_code == 200:
                    ig_data = prof_res.json()
                    followers = int(ig_data.get("followers_count") or 0)
                    result["instagram"] = {
                        "connected": True,
                        "id": ig_data.get("id"),
                        "username": ig_data.get("username"),
                        "name": ig_data.get("name"),
                        "profile_picture_url": ig_data.get("profile_picture_url"),
                        "followers_count": followers,
                        "follows_count": int(ig_data.get("follows_count") or 0),
                        "media_count": int(ig_data.get("media_count") or 0),
                        "biography": ig_data.get("biography"),
                        "website": ig_data.get("website"),
                        "account_reach_30d": 0,
                        "profile_views_30d": 0,
                        "website_clicks_30d": 0,
                        "accounts_engaged_30d": 0,
                    }
                    result["total_audience"] += followers

                    # Fetch 30-day account-level Instagram Insights (unlocked by instagram_manage_insights)
                    try:
                        now_ts = int(datetime.now(timezone.utc).timestamp())
                        since_ts = now_ts - (30 * 86400)
                        acc_ins_res = await client.get(
                            f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/insights",
                            params={
                                "metric": "reach,profile_views,website_clicks,accounts_engaged",
                                "metric_type": "total_value",
                                "period": "day",
                                "since": since_ts,
                                "until": now_ts,
                                "access_token": access_token,
                            },
                        )
                        if acc_ins_res.status_code == 200:
                            for m in acc_ins_res.json().get("data", []):
                                name = m.get("name")
                                val = 0
                                if isinstance(m.get("total_value"), dict):
                                    val = int(m["total_value"].get("value") or 0)
                                elif m.get("values"):
                                    val = sum(int(v.get("value") or 0) for v in m["values"])
                                if name == "reach":
                                    result["instagram"]["account_reach_30d"] = val
                                elif name == "profile_views":
                                    result["instagram"]["profile_views_30d"] = val
                                elif name == "website_clicks":
                                    result["instagram"]["website_clicks_30d"] = val
                                elif name == "accounts_engaged":
                                    result["instagram"]["accounts_engaged_30d"] = val
                    except Exception as ins_err:
                        logger.info(f"Account-level Instagram insights unavailable: {ins_err}")
            except Exception as e:
                logger.warning(f"Error fetching Instagram profile telemetry: {e}")

            try:
                media_res = await client.get(
                    f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/media",
                    params={
                        "fields": "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count",
                        "access_token": access_token,
                        "limit": 50,
                    },
                )
                if media_res.status_code == 200:
                    media_items = media_res.json().get("data", [])

                    # Concurrently fetch real-time post insights from Meta v22.0
                    async def _fetch_post_insights(p_id: str, m_type: str) -> dict[str, int]:
                        base_metrics = "reach,saved,shares,total_interactions"
                        metrics_list = base_metrics + (",views" if m_type == "VIDEO" else "")
                        fallback_list = "reach,saved,total_interactions" + (",views" if m_type == "VIDEO" else "")
                        for m_query in (metrics_list, fallback_list):
                            try:
                                ins_resp = await client.get(
                                    f"{GRAPH_API_BASE}/{version}/{p_id}/insights",
                                    params={"metric": m_query, "access_token": access_token},
                                )
                                if ins_resp.status_code == 200:
                                    d_list = ins_resp.json().get("data", [])
                                    return {
                                        m["name"]: (
                                            m.get("values", [{}])[0].get("value", 0)
                                            if m.get("values")
                                            else 0
                                        )
                                        for m in d_list
                                    }
                            except Exception:
                                pass
                        return {}

                    insights_results = await asyncio.gather(
                        *(_fetch_post_insights(item["id"], item.get("media_type") or "IMAGE") for item in media_items),
                        return_exceptions=True,
                    )

                    for idx, item in enumerate(media_items):
                        m_type = item.get("media_type") or "IMAGE"
                        if m_type == "VIDEO":
                            result["video_count"] += 1
                        elif m_type == "CAROUSEL_ALBUM":
                            result["carousel_count"] += 1
                        else:
                            result["image_count"] += 1

                        likes = int(item.get("like_count") or 0)
                        comments = int(item.get("comments_count") or 0)
                        result["total_likes"] += likes
                        result["total_comments"] += comments

                        # Extract post-level insights
                        post_ins = insights_results[idx] if idx < len(insights_results) and isinstance(insights_results[idx], dict) else {}
                        p_reach = int(post_ins.get("reach", 0))
                        p_views = int(post_ins.get("views", 0))
                        p_saved = int(post_ins.get("saved", 0))
                        p_shares = int(post_ins.get("shares", 0))

                        result["total_reach"] += p_reach
                        result["total_views"] += p_views
                        result["total_saves"] += p_saved
                        result["total_shares"] += p_shares

                        thumb = item.get("thumbnail_url") or item.get("media_url")
                        result["posts"].append({
                            "id": item.get("id"),
                            "platform": "instagram",
                            "caption": item.get("caption"),
                            "media_type": m_type,
                            "media_url": thumb,
                            "permalink": item.get("permalink") or f"https://www.instagram.com/p/{item.get('id')}",
                            "timestamp": item.get("timestamp"),
                            "likes_count": likes,
                            "comments_count": comments,
                            "shares_count": p_shares,
                            "reach_count": p_reach,
                            "views_count": p_views,
                            "saved_count": p_saved,
                        })
            except Exception as e:
                logger.warning(f"Error fetching Instagram media telemetry: {e}")

        # 2. Facebook Page & Posts
        if facebook_page_id:
            try:
                fb_res = await client.get(
                    f"{GRAPH_API_BASE}/{version}/{facebook_page_id}",
                    params={
                        "fields": "id,name,fan_count,followers_count,talking_about_count,link,picture{url}",
                        "access_token": access_token,
                    },
                )
                if fb_res.status_code == 200:
                    fb_data = fb_res.json()
                    fb_followers = int(fb_data.get("followers_count") or fb_data.get("fan_count") or 0)
                    avatar = fb_data.get("picture", {}).get("data", {}).get("url") if isinstance(fb_data.get("picture"), dict) else None
                    result["facebook"] = {
                        "connected": True,
                        "id": fb_data.get("id"),
                        "page_name": fb_data.get("name"),
                        "fan_count": int(fb_data.get("fan_count") or 0),
                        "followers_count": fb_followers,
                        "talking_about_count": int(fb_data.get("talking_about_count") or 0),
                        "link": fb_data.get("link") or f"https://www.facebook.com/{facebook_page_id}",
                        "avatar_url": avatar,
                    }
                    result["total_audience"] += fb_followers
            except Exception as e:
                logger.warning(f"Error fetching Facebook page telemetry: {e}")

            try:
                feed_res = await client.get(
                    f"{GRAPH_API_BASE}/{version}/{facebook_page_id}/feed",
                    params={
                        "fields": "id,message,created_time,permalink_url,full_picture,shares,reactions.summary(true),comments.summary(true)",
                        "access_token": access_token,
                        "limit": 50,
                    },
                )
                if feed_res.status_code == 200:
                    feed_items = feed_res.json().get("data", [])
                    for post in feed_items:
                        reactions = int(post.get("reactions", {}).get("summary", {}).get("total_count", 0))
                        comments = int(post.get("comments", {}).get("summary", {}).get("total_count", 0))
                        shares = int(post.get("shares", {}).get("count", 0))

                        result["total_likes"] += reactions
                        result["total_comments"] += comments
                        result["total_shares"] += shares

                        result["posts"].append({
                            "id": post.get("id"),
                            "platform": "facebook",
                            "caption": post.get("message"),
                            "media_type": "STATUS",
                            "media_url": post.get("full_picture"),
                            "permalink": post.get("permalink_url") or f"https://www.facebook.com/{post.get('id')}",
                            "timestamp": post.get("created_time"),
                            "likes_count": reactions,
                            "comments_count": comments,
                            "shares_count": shares,
                        })
            except Exception as e:
                logger.warning(f"Error fetching Facebook feed telemetry: {e}")

    def _parse_time(p: dict[str, Any]) -> str:
        return str(p.get("timestamp") or "")

    result["posts"].sort(key=_parse_time, reverse=True)
    return result


async def get_token_permissions(access_token: str) -> dict[str, Any]:
    """
    Check granted and declined OAuth scopes for an access token via Meta Graph API /me/permissions.
    """
    version = _get_api_version()
    granted: list[str] = []
    declined: list[str] = []

    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            res = await client.get(
                f"{GRAPH_API_BASE}/{version}/me/permissions",
                params={"access_token": access_token},
            )
            if res.status_code == 200:
                data = res.json().get("data", [])
                for item in data:
                    perm = item.get("permission")
                    status = item.get("status")
                    if status == "granted":
                        granted.append(perm)
                    elif status == "declined":
                        declined.append(perm)
        except Exception as e:
            logger.warning(f"Failed to check token permissions: {e}")

    return {
        "has_manage_comments": "instagram_manage_comments" in granted or "instagram_business_manage_comments" in granted,
        "has_manage_messages": "instagram_manage_messages" in granted or "instagram_business_manage_messages" in granted or "pages_messaging" in granted,
        "has_manage_engagement": "instagram_manage_engagement" in granted or "pages_manage_engagement" in granted,
        "has_manage_insights": "instagram_manage_insights" in granted or "instagram_business_manage_insights" in granted,
        "granted_scopes": granted,
        "declined_scopes": declined,
    }


async def fetch_instagram_media_comments(
    access_token: str,
    media_id: str,
    limit: int = 50,
) -> list[dict[str, Any]]:
    """
    Fetch top-level comments and nested replies for an Instagram Media object (Post or Reel).
    Endpoint: GET /{media_id}/comments?fields=id,text,timestamp,username,like_count,hidden,replies{id,text,timestamp,username,like_count}
    """
    version = _get_api_version()
    async with httpx.AsyncClient(timeout=15.0) as client:
        try:
            res = await client.get(
                f"{GRAPH_API_BASE}/{version}/{media_id}/comments",
                params={
                    "fields": "id,text,timestamp,username,like_count,hidden,user{id,username,profile_picture_url},replies{id,text,timestamp,username,like_count}",
                    "access_token": access_token,
                    "limit": limit,
                },
            )
            if res.status_code == 200:
                return res.json().get("data", [])
            else:
                logger.warning(f"Failed to fetch comments for media {media_id}: {res.text}")
                return []
        except Exception as e:
            logger.error(f"Error calling Meta comments API for {media_id}: {e}")
            return []


async def reply_to_instagram_comment(
    access_token: str,
    comment_id: str,
    message: str,
) -> dict[str, Any]:
    """
    Publish a reply to an Instagram comment.
    Endpoint: POST /{comment_id}/replies?message={message}
    """
    version = _get_api_version()
    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.post(
            f"{GRAPH_API_BASE}/{version}/{comment_id}/replies",
            data={
                "message": message,
                "access_token": access_token,
            },
        )
        data = res.json()
        if res.status_code != 200 or "error" in data:
            err_msg = data.get("error", {}).get("message", "Failed to reply to comment.")
            raise MetaPublishingError(f"Meta API error: {err_msg}", data.get("error"))
        return data


async def like_instagram_comment(
    access_token: str,
    comment_id: str,
) -> bool:
    """
    Like an Instagram comment using instagram_manage_engagement permission.
    Endpoint: POST /{comment_id}/likes
    """
    version = _get_api_version()
    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            res = await client.post(
                f"{GRAPH_API_BASE}/{version}/{comment_id}/likes",
                data={"access_token": access_token},
            )
            data = res.json()
            if res.status_code == 200 and data.get("success", False):
                return True
            logger.warning(f"Meta like_instagram_comment rejected ({res.status_code}): {data}")
            return False
        except Exception as e:
            logger.warning(f"Failed to like Instagram comment: {e}")
            return False


async def hide_instagram_comment(
    access_token: str,
    comment_id: str,
    hide: bool = True,
) -> bool:
    """
    Hide or unhide an offensive/spam comment on Instagram.
    Endpoint: POST /{comment_id}?hide={true|false}
    """
    version = _get_api_version()
    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            res = await client.post(
                f"{GRAPH_API_BASE}/{version}/{comment_id}",
                data={
                    "hide": "true" if hide else "false",
                    "access_token": access_token,
                },
            )
            data = res.json()
            if res.status_code == 200 and data.get("success", False):
                return True
            logger.warning(f"Meta like_instagram_comment rejected ({res.status_code}): {data}")
            return False
        except Exception as e:
            logger.warning(f"Failed to hide Instagram comment: {e}")
            return False


async def fetch_instagram_conversations(
    access_token: str,
    instagram_business_id: str,
    facebook_page_id: str | None = None,
    limit: int = 25,
) -> tuple[list[dict[str, Any]], str | None]:
    """
    Fetch direct message conversations for an Instagram Business Account.
    Tries /{facebook_page_id}/conversations?platform=instagram first if available,
    falling back to /{instagram_business_id}/conversations?platform=instagram.
    Returns (conversations_list, error_notice_or_none).
    """
    version = _get_api_version()
    endpoints = []
    if facebook_page_id:
        endpoints.append(f"{GRAPH_API_BASE}/{version}/{facebook_page_id}/conversations")
    if instagram_business_id:
        endpoints.append(f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/conversations")

    async with httpx.AsyncClient(timeout=15.0) as client:
        last_error_msg = None
        for endpoint in endpoints:
            try:
                res = await client.get(
                    endpoint,
                    params={
                        "platform": "instagram",
                        "fields": "id,updated_time,participants,unread_count,messages{id,message,created_time,from}",
                        "access_token": access_token,
                        "limit": limit,
                    },
                )
                if res.status_code == 200:
                    return res.json().get("data", []), None
                else:
                    err_json = res.json().get("error", {})
                    err_msg = err_json.get("message", "")
                    subcode = err_json.get("error_subcode")
                    if subcode == 2534041 or "disabled access" in err_msg.lower():
                        last_error_msg = (
                            "Instagram message access is disabled in the Instagram app. "
                            "Go to Settings & Privacy > Messages and story replies > Message controls > "
                            "Connected tools > Turn ON 'Allow access to messages'."
                        )
                    else:
                        last_error_msg = err_msg
                    logger.info(f"Instagram conversations query status {res.status_code} on {endpoint}: {res.text}")
            except Exception as e:
                logger.warning(f"Error fetching Instagram conversations on {endpoint}: {e}")
                last_error_msg = str(e)

        return [], last_error_msg


async def send_instagram_dm(
    access_token: str,
    page_or_ig_id: str,
    recipient_id: str,
    message: str,
    use_human_agent_tag: bool = True,
) -> dict[str, Any]:
    """
    Send an Instagram Direct Message using standard 24-hour messaging or Human Agent Tag fallback.
    Endpoint: POST /{page_id}/messages
    """
    version = _get_api_version()
    endpoint_url = f"{GRAPH_API_BASE}/{version}/{page_or_ig_id}/messages"

    async with httpx.AsyncClient(timeout=15.0) as client:
        # 1. First attempt: Standard 24-hour messaging payload (preferred for apps without Advanced Human Agent approval)
        standard_payload: dict[str, Any] = {
            "recipient": {"id": recipient_id},
            "message": {"text": message},
            "access_token": access_token,
        }
        res = await client.post(endpoint_url, json=standard_payload)
        data = res.json()
        if res.status_code == 200 and "error" not in data:
            return data

        # 2. If standard failed and human agent tag is enabled, attempt with HUMAN_AGENT message tag
        data_tagged: dict[str, Any] = {}
        if use_human_agent_tag:
            tagged_payload: dict[str, Any] = {
                "recipient": {"id": recipient_id},
                "message": {"text": message},
                "messaging_type": "MESSAGE_TAG",
                "tag": "HUMAN_AGENT",
                "access_token": access_token,
            }
            res_tagged = await client.post(endpoint_url, json=tagged_payload)
            data_tagged = res_tagged.json()
            if res_tagged.status_code == 200 and "error" not in data_tagged:
                return data_tagged
            logger.warning(
                "Instagram DM HUMAN_AGENT fallback failed (status=%s): %s",
                res_tagged.status_code,
                data_tagged.get("error"),
            )

        # If both attempts failed, raise descriptive error including HUMAN_AGENT failure detail
        std_err = data.get("error", {}) if isinstance(data, dict) else {}
        tagged_err = data_tagged.get("error", {}) if isinstance(data_tagged, dict) else {}
        err_msg = std_err.get("message", "Failed to send Instagram DM.")
        err_subcode = std_err.get("error_subcode")
        if err_subcode == 2534022:
            base_msg = (
                "Outside 24-hour messaging window (last inbound user message is over 24 hours old). "
                "Ask the user to send a fresh DM to reopen the 24-hour window"
            )
            tagged_msg = tagged_err.get("message")
            if tagged_msg:
                err_msg = f"{base_msg}. 7-day HUMAN_AGENT tag was also rejected by Meta: {tagged_msg}"
            else:
                err_msg = f"{base_msg}."
        elif tagged_err.get("message"):
            err_msg = f"{err_msg} (HUMAN_AGENT fallback: {tagged_err['message']})"
        raise MetaPublishingError(f"Meta API error: {err_msg}", std_err or tagged_err)


async def delete_facebook_page_post(
    access_token: str,
    post_id: str,
) -> bool:
    """
    Delete a published post from a Facebook Page via Meta Graph API
    (`DELETE /{post-id}`). Requires `pages_manage_posts`.

    Returns True if the post was deleted or was already absent on Meta.
    Raises MetaPublishingError if Meta rejects the deletion.
    """
    version = _get_api_version()
    url = f"{GRAPH_API_BASE}/{version}/{post_id}"
    async with httpx.AsyncClient(timeout=20.0) as client:
        res = await client.delete(url, params={"access_token": access_token})
        try:
            data = res.json()
        except Exception:
            data = {}

        if res.status_code == 200 and data.get("success") is True:
            return True

        if _is_meta_post_deleted(data):
            logger.info(f"Facebook post {post_id} was already deleted on Meta.")
            return True

        err_msg = format_meta_api_error(data, fallback=f"Failed to delete Facebook post {post_id}.")
        raise MetaPublishingError(err_msg, data.get("error") if isinstance(data, dict) else None)


async def fetch_instagram_competitor_profile(
    access_token: str,
    instagram_business_id: str,
    target_username: str,
) -> dict[str, Any]:
    """
    Use Meta Graph API `business_discovery` (via `instagram_basic` Advanced Access)
    to fetch public stats and recent posts for any public Instagram Business/Creator handle.
    """
    clean_handle = target_username.strip().lstrip("@").lower()
    if not clean_handle:
        raise MetaPublishingError("Please enter a valid Instagram username.")

    version = _get_api_version()
    fields = (
        f"business_discovery.username({clean_handle})"
        "{id,username,name,biography,website,profile_picture_url,followers_count,follows_count,media_count,"
        "media.limit(12){id,caption,media_type,permalink,timestamp,like_count,comments_count}}"
    )
    async with httpx.AsyncClient(timeout=20.0) as client:
        res = await client.get(
            f"{GRAPH_API_BASE}/{version}/{instagram_business_id}",
            params={"fields": fields, "access_token": access_token},
        )
        try:
            data = res.json()
        except Exception:
            data = {}

        if res.status_code != 200 or "error" in data:
            err_msg = format_meta_api_error(
                data,
                fallback=f"Could not find public Business/Creator profile @{clean_handle}.",
            )
            raise MetaPublishingError(err_msg, data.get("error") if isinstance(data, dict) else None)

        bd = data.get("business_discovery")
        if not bd:
            raise MetaPublishingError(f"No public Business/Creator data returned for @{clean_handle}.")

        followers = int(bd.get("followers_count") or 0)
        media_items = (bd.get("media") or {}).get("data") or []
        total_likes = 0
        total_comments = 0
        recent_posts: list[dict[str, Any]] = []
        for item in media_items:
            likes = int(item.get("like_count") or 0)
            comments = int(item.get("comments_count") or 0)
            total_likes += likes
            total_comments += comments
            recent_posts.append({
                "id": item.get("id"),
                "caption": (item.get("caption") or "")[:180],
                "media_type": item.get("media_type") or "IMAGE",
                "permalink": item.get("permalink"),
                "timestamp": item.get("timestamp"),
                "likes_count": likes,
                "comments_count": comments,
            })

        post_count = len(recent_posts)
        avg_likes = round(total_likes / post_count, 1) if post_count > 0 else 0.0
        avg_comments = round(total_comments / post_count, 1) if post_count > 0 else 0.0
        avg_eng = round((total_likes + total_comments) / post_count, 1) if post_count > 0 else 0.0
        est_erf = round((avg_eng / followers) * 100, 2) if followers > 0 and avg_eng > 0 else 0.0

        return {
            "username": bd.get("username") or clean_handle,
            "name": bd.get("name"),
            "biography": bd.get("biography"),
            "website": bd.get("website"),
            "profile_picture_url": bd.get("profile_picture_url"),
            "followers_count": followers,
            "follows_count": int(bd.get("follows_count") or 0),
            "media_count": int(bd.get("media_count") or 0),
            "sample_size": post_count,
            "avg_likes": avg_likes,
            "avg_comments": avg_comments,
            "avg_engagement": avg_eng,
            "estimated_erf_pct": est_erf,
            "recent_posts": recent_posts[:6],
        }


async def fetch_instagram_audience_insights(
    access_token: str,
    instagram_business_id: str,
) -> dict[str, Any]:
    """
    Fetch Instagram audience demographics (city, country, age/gender) and
    `online_followers` peak activity hours via `instagram_manage_insights`.
    Meta requires 100+ followers for demographic breakdowns.
    """
    version = _get_api_version()
    out: dict[str, Any] = {
        "available": False,
        "demographics_note": None,
        "top_cities": [],
        "top_countries": [],
        "age_gender": [],
        "peak_hours_utc": [],
        "hourly_activity": [],
    }

    async with httpx.AsyncClient(timeout=20.0) as client:
        # 1. Follower demographics (city, country, age,gender)
        def _extract_breakdown(payload: dict[str, Any]) -> list[dict[str, Any]]:
            items: list[dict[str, Any]] = []
            for metric_obj in payload.get("data", []):
                tv = metric_obj.get("total_value") or {}
                for br in tv.get("breakdowns", []):
                    for res_item in br.get("results", []):
                        keys = res_item.get("dimension_values") or []
                        label = " · ".join(str(k) for k in keys if k)
                        val = int(res_item.get("value") or 0)
                        if label and val > 0:
                            items.append({"label": label, "value": val})
            items.sort(key=lambda x: x["value"], reverse=True)
            return items

        for key_name, breakdown in (
            ("top_cities", "city"),
            ("top_countries", "country"),
            ("age_gender", "age,gender"),
        ):
            try:
                res = await client.get(
                    f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/insights",
                    params={
                        "metric": "follower_demographics",
                        "period": "lifetime",
                        "metric_type": "total_value",
                        "breakdown": breakdown,
                        "access_token": access_token,
                    },
                )
                if res.status_code == 200:
                    parsed = _extract_breakdown(res.json())
                    if parsed:
                        out[key_name] = parsed[:6]
                        out["available"] = True
            except Exception as exc:
                logger.info(f"follower_demographics ({breakdown}) unavailable: {exc}")

        # 2. Online followers (best time to post)
        try:
            of_res = await client.get(
                f"{GRAPH_API_BASE}/{version}/{instagram_business_id}/insights",
                params={
                    "metric": "online_followers",
                    "period": "lifetime",
                    "access_token": access_token,
                },
            )
            if of_res.status_code == 200:
                data_list = of_res.json().get("data", [])
                if data_list and data_list[0].get("values"):
                    # Meta returns a dict mapping "0".."23" (UTC hours) -> follower count
                    latest_val = data_list[0]["values"][-1].get("value") or {}
                    if isinstance(latest_val, dict) and latest_val:
                        hourly = []
                        for h_str, cnt in latest_val.items():
                            try:
                                h = int(h_str)
                                hourly.append({"hour": h, "count": int(cnt or 0)})
                            except Exception:
                                continue
                        hourly.sort(key=lambda x: x["hour"])
                        out["hourly_activity"] = hourly
                        top_sorted = sorted(hourly, key=lambda x: x["count"], reverse=True)[:3]
                        out["peak_hours_utc"] = [
                            f"{t['hour']:02d}:00 UTC" for t in top_sorted if t["count"] > 0
                        ]
                        if out["peak_hours_utc"]:
                            out["available"] = True
        except Exception as exc:
            logger.info(f"online_followers unavailable: {exc}")

        if not out["available"]:
            out["demographics_note"] = (
                "Meta unlocks audience demographics and online follower hours once an "
                "Instagram Business account reaches 100+ followers and has enough activity."
            )

    return out




