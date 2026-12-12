from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

Period = Literal["morning", "afternoon", "evening", "night"]


class SavedRouteIn(BaseModel):
    source: str = Field(min_length=1, max_length=120)
    destination: str = Field(min_length=1, max_length=120)
    service_no: str = Field(default="", max_length=60)
    label: str = Field(default="", max_length=160)


class RecentSearchIn(BaseModel):
    source: str = Field(min_length=1, max_length=120)
    destination: str = Field(min_length=1, max_length=120)
    travel_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    period: Optional[Period] = None


class PreferencesIn(BaseModel):
    preferred_period: Optional[Period] = None
    direct_only: bool = False
    ranking: Literal["fastest", "fewest_transfers", "earliest", "cheapest"] = "fastest"
    max_duration_min: Optional[int] = Field(default=None, ge=30, le=2000)
