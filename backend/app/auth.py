import os
from functools import lru_cache
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient
from app.db import get_db_conn

bearer_scheme = HTTPBearer(auto_error=False)


@lru_cache(maxsize=1)
def _get_jwks_client(jwks_url: str) -> PyJWKClient:
    return PyJWKClient(jwks_url)


def get_current_user_id(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> str:
    """Verifies Clerk Bearer JWT via JWKS and returns the Clerk userId (sub)."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Authorization Bearer token",
        )

    jwks_url = os.getenv("CLERK_JWKS_URL")
    if not jwks_url:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="CLERK_JWKS_URL is not configured",
        )

    try:
        signing_key = _get_jwks_client(jwks_url).get_signing_key_from_jwt(
            credentials.credentials
        )
        issuer = os.getenv("CLERK_ISSUER")
        decode_kwargs: dict = {
            "algorithms": ["RS256"],
            "options": {"verify_aud": False},
            "leeway": 15,
        }
        if issuer:
            decode_kwargs["issuer"] = issuer
        payload = jwt.decode(
            credentials.credentials, signing_key.key, **decode_kwargs
        )
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token missing sub claim",
            )
        return str(user_id)
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid Clerk token: {exc}",
        ) from exc


def assert_order_access(
    order_id: str,
    user_id: str,
    required_role: str | None = None,
) -> dict:
    """Fetches job_order and enforces jeweller_id / karigar_id ownership."""
    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM job_orders WHERE id = %s", (order_id,))
            order = cur.fetchone()

    if not order:
        raise HTTPException(status_code=404, detail="Job order not found")

    is_jeweller = order["jeweller_id"] == user_id
    is_karigar = order["karigar_id"] == user_id
    if not is_jeweller and not is_karigar:
        raise HTTPException(status_code=403, detail="Forbidden: not order owner")
    if required_role == "JEWELLER" and not is_jeweller:
        raise HTTPException(status_code=403, detail="Forbidden: Jeweller role required")
    if required_role == "KARIGAR" and not is_karigar:
        raise HTTPException(status_code=403, detail="Forbidden: Karigar role required")
    return dict(order)
