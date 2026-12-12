from datetime import datetime, timedelta, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class LocationShareStartIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    bus_number: str = Field(min_length=1, max_length=40)
    route_code: str = Field(min_length=1, max_length=40)

    @field_validator("bus_number")
    @classmethod
    def normalize_bus_number(cls, value: str) -> str:
        normalized = " ".join(value.split()).upper()
        if not normalized or not normalized[0].isalnum() or any(
            not (character.isalnum() or character in " -") for character in normalized
        ):
            raise ValueError("Enter a valid bus number.")
        return normalized

    @field_validator("route_code")
    @classmethod
    def normalize_route_code(cls, value: str) -> str:
        normalized = value.strip().upper()
        if not normalized:
            raise ValueError("Select a route.")
        return normalized


class LocationShareUpdateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    observed_at: datetime
    source: Literal["gps", "manual"]

    @field_validator("observed_at")
    @classmethod
    def validate_observed_at(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Location timestamp must include a timezone.")
        now = datetime.now(timezone.utc)
        timestamp = value.astimezone(timezone.utc)
        if timestamp > now + timedelta(seconds=30) or timestamp < now - timedelta(minutes=2):
            raise ValueError("Location timestamp must be current.")
        return timestamp
