from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from .. import screen as screens
from ..db import get_conn
from ..schemas import ErrorBody, Screen, ScreenRequest

router = APIRouter(prefix="/v1/sites", tags=["sites"])

Conn = Annotated[object, Depends(get_conn)]


@router.post("/screen", response_model=Screen, responses={422: {"model": ErrorBody}})
def screen_site(conn: Conn, body: ScreenRequest) -> Screen:
    """The public record within 1 km of a point or boundary the user marks. POST keeps the location out
    of URLs and access logs; it is not stored, logged or cached."""
    try:
        return screens.screen(conn, body, date.today())
    except screens.Refused as refused:
        raise HTTPException(422, str(refused)) from None
