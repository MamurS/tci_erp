"""The rating of a company in the database (migration 0152).

The browser names a statement. The database, asked with the PERSON's token,
checks that they may rate and composes everything the engine is told; we
calculate; the database, asked with our own key, stores the result — if the
figures are still the same. So a stored «calculated» rating is always the
engine's answer to what the database holds.
"""

from __future__ import annotations

import datetime as dt
import logging
import re
from typing import Annotated, Any
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.compute import compute_limit, compute_rating
from app.fx import _store, fetch_day
from app.hardening import throttle_compute
from app.schemas import CreditLimitRequest, CreditLimitResponse, RatingResponse, StatementPayload
from app.supabase_admin import SupabaseAdmin, SupabaseAdminError, SupabaseConfigError

logger = logging.getLogger(__name__)
router = APIRouter(tags=["rating"], dependencies=[Depends(throttle_compute)])


class RateRequest(BaseModel):
    statement_id: UUID


class RateResponse(BaseModel):
    #: None: too little data for a grade, nothing was stored.
    assessment_id: str | None
    rating: RatingResponse
    limit: CreditLimitResponse | None


def _refusal(exc: SupabaseAdminError) -> HTTPException:
    """The database's own refusal by its code; anything else is not explained
    to the caller, only logged."""
    if exc.status == 401:
        return HTTPException(401, {"code": "no_session", "message": "invalid or expired access token"})
    code = re.match(r"(rating_[a-z_]+):", exc.detail)
    if code:
        return HTTPException(403 if exc.status == 403 else 409, {"code": code[1], "message": exc.detail})
    if exc.status == 403:
        return HTTPException(403, {"code": "rating_not_allowed", "message": "not permitted"})
    logger.error("rating: database answered %s: %s", exc.status, exc.detail)
    return HTTPException(502, {"code": "database_unavailable", "message": "database unavailable"})


async def _take_rates(admin: SupabaseAdmin, day: str) -> None:
    """The Central Bank's rates of the statement's day, once. A failure is not
    the end: the inputs are asked again and say what is missing."""
    try:
        await _store(admin, await fetch_day(dt.date.fromisoformat(day)))
    except (HTTPException, SupabaseAdminError, httpx.HTTPError) as exc:
        logger.warning("rating: rates of %s not taken: %s", day, getattr(exc, "detail", exc))


@router.post("/rate", response_model=RateResponse)
async def rate(
    body: RateRequest, authorization: Annotated[str | None, Header()] = None
) -> RateResponse:
    scheme, _, token = (authorization or "").partition(" ")
    token = token.strip()
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(401, {"code": "no_session", "message": "missing bearer token"})
    try:
        admin = SupabaseAdmin()
    except SupabaseConfigError as exc:
        raise HTTPException(503, "the database is not configured") from exc

    statement = str(body.statement_id)
    ask = {"p_statement": statement}
    try:
        told: dict[str, Any] = await admin.rpc_as_caller(token, "rating_inputs", ask)
        if told["rate_missing"]:
            await _take_rates(admin, told["day"])
            told = await admin.rpc_as_caller(token, "rating_inputs", ask)
        if told["rate_missing"]:
            raise HTTPException(
                409, {"code": "rating_rate_missing", "message": f"no exchange rate on {told['day']}"}
            )

        inputs = told["inputs"]
        rating = await run_in_threadpool(compute_rating, StatementPayload.model_validate(inputs))
        if rating.score is None:
            return RateResponse(assessment_id=None, rating=rating, limit=None)
        limit = await run_in_threadpool(
            compute_limit, CreditLimitRequest.model_validate({**inputs, "rating_score": rating.score})
        )
        stored = await admin.rpc(
            "record_engine_rating",
            {
                "p_statement": statement,
                "p_person": told["person"],
                "p_fingerprint": told["fingerprint"],
                "p_rating": rating.model_dump(mode="json"),
                "p_limit": limit.model_dump(mode="json"),
            },
        )
    except SupabaseAdminError as exc:
        raise _refusal(exc) from exc
    except httpx.HTTPError as exc:
        logger.error("rating: database not reached: %s", exc)
        raise HTTPException(502, {"code": "database_unavailable", "message": "database unavailable"}) from exc
    return RateResponse(assessment_id=str(stored), rating=rating, limit=limit)
