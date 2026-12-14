"""
Symmetric encryption helpers for sensitive third-party credentials (e.g. Shopify tokens).
Supports transparent backward-compatibility with legacy unencrypted tokens prefixed without 'enc:'.
"""
from __future__ import annotations

import base64
import hashlib
import logging
import os

from cryptography.fernet import Fernet, InvalidToken

logger = logging.getLogger("dataagentx.crypto")

_ENC_PREFIX = "enc:"


def _get_fernet() -> Fernet | None:
    raw_key = (
        os.getenv("SHOPIFY_TOKEN_ENCRYPTION_KEY", "").strip()
        or os.getenv("TOKEN_ENCRYPTION_KEY", "").strip()
    )
    if not raw_key:
        # Derive a deterministic 32-byte Fernet key from SUPABASE_SERVICE_ROLE_KEY as fallback
        fallback_secret = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        if not fallback_secret:
            return None
        digest = hashlib.sha256(fallback_secret.encode("utf-8")).digest()
        raw_key = base64.urlsafe_b64encode(digest).decode("utf-8")

    try:
        return Fernet(raw_key.encode("utf-8"))
    except Exception as exc:
        logger.error("Invalid encryption key configuration: %s", exc)
        return None


def encrypt_token(plaintext: str) -> str:
    if not plaintext or plaintext.startswith(_ENC_PREFIX):
        return plaintext
    fernet = _get_fernet()
    if fernet is None:
        logger.warning("Encryption key unavailable; storing token unencrypted")
        return plaintext
    token = fernet.encrypt(plaintext.encode("utf-8")).decode("utf-8")
    return f"{_ENC_PREFIX}{token}"


def decrypt_token(ciphertext: str) -> str:
    if not ciphertext:
        return ""
    if not ciphertext.startswith(_ENC_PREFIX):
        # Legacy plaintext token — return as-is for seamless migration
        return ciphertext
    fernet = _get_fernet()
    if fernet is None:
        raise RuntimeError("Cannot decrypt token: encryption key is not configured")
    raw = ciphertext[len(_ENC_PREFIX):]
    try:
        return fernet.decrypt(raw.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise RuntimeError("Failed to decrypt stored token (invalid key or corrupted ciphertext)") from exc
