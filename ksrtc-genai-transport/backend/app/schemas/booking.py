from datetime import date
import json
import re

from pydantic import BaseModel, Field, field_validator, model_validator


class BookingRequestIn(BaseModel):
    passenger_name: str = Field(min_length=2, max_length=100)
    phone: str = Field(min_length=8, max_length=20)
    source: str = Field(min_length=1, max_length=120)
    destination: str = Field(min_length=1, max_length=120)
    travel_date: date
    passenger_count: int = Field(ge=1, le=7)
    selected_seats: list[str] = Field(min_length=1, max_length=7)

    @field_validator("passenger_name", "source", "destination")
    @classmethod
    def strip_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field is required.")
        return value

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        value = value.strip()
        digits = re.sub(r"\D", "", value)
        if not re.fullmatch(r"[+\d][\d\s().-]{6,18}\d", value) or not 8 <= len(digits) <= 15:
            raise ValueError("Enter a valid phone number.")
        return value

    @field_validator("selected_seats")
    @classmethod
    def validate_selected_seats(cls, value: list[str]) -> list[str]:
        if any(not re.fullmatch(r"(?:[1-9]|10)[ABCDE]|11[ABCDEFG]", seat) for seat in value):
            raise ValueError("Choose seats from the displayed sample seat map.")
        if len(set(value)) != len(value):
            raise ValueError("A seat cannot be selected more than once.")
        return value

    @model_validator(mode="after")
    def validate_journey(self):
        if self.source.casefold() == self.destination.casefold():
            raise ValueError("Starting point and destination must be different.")
        if self.travel_date < date.today():
            raise ValueError("Travel date must be today or later.")
        if len(self.selected_seats) != self.passenger_count:
            raise ValueError("Select one seat for each passenger.")
        return self

    def to_record(self) -> dict:
        record = self.model_dump(exclude={"selected_seats"})
        record["travel_date"] = self.travel_date.isoformat()
        record["selected_seats_json"] = json.dumps(self.selected_seats)
        return record
