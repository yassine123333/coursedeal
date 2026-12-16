"""Data shapes passed between adapters and the pipeline."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

PriceKind = Literal["list", "advertised", "verified"]


class PriceObservation(BaseModel):
    """One price fact reported by a source. Mirrors a row of price_history."""

    model_config = ConfigDict(frozen=True)

    kind: PriceKind
    amount: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    region: str | None = None
    coupon_code: str | None = Field(default=None, max_length=64)
    coupon_expires_at: datetime | None = None
    verified_at: datetime | None = None
    verification_method: str | None = None

    @model_validator(mode="after")
    def _check_rules(self) -> PriceObservation:
        # Same rules as the database constraints, so bad data fails early with a clear message.
        if self.kind == "verified" and not (self.verified_at and self.verification_method):
            raise ValueError("verified price needs verified_at and verification_method")
        if self.kind != "verified" and self.verified_at is not None:
            raise ValueError("only verified prices may carry verified_at")
        if self.coupon_code and self.coupon_expires_at is None:
            raise ValueError("a coupon needs an expiry date (coupon_expires_at)")
        if self.kind == "list" and self.coupon_code:
            raise ValueError("list prices cannot carry a coupon")
        if self.kind == "advertised" and self.coupon_expires_at is None:
            # Without an expiry we could never stop showing a stale offer.
            raise ValueError("an advertised price needs coupon_expires_at")
        for name in ("coupon_expires_at", "verified_at"):
            value = getattr(self, name)
            if value is not None and value.tzinfo is None:
                raise ValueError(f"{name} must include a timezone")
        return self


class RawListing(BaseModel):
    """A course as reported by one source, before normalisation."""

    model_config = ConfigDict(str_strip_whitespace=True)

    source_course_ref: str = Field(min_length=1)  # source's own id/slug for this listing
    source_url: str = Field(pattern=r"^https://")  # where the source shows the course
    course_url: str = Field(pattern=r"^https://")  # the course on its platform (Udemy, ...)
    platform: str = Field(pattern=r"^[a-z0-9-]+$")
    platform_course_id: str | None = None
    title: str = Field(min_length=1, max_length=300)
    summary: str | None = Field(default=None, max_length=2000)
    instructors: list[str] = Field(default_factory=list)
    language: str | None = Field(default=None, pattern=r"^[a-z]{2}(-[A-Z]{2})?$")
    source_category: str | None = None
    rating: Decimal | None = Field(default=None, ge=0, le=5)
    rating_count: int | None = Field(default=None, ge=0)
    image_url: str | None = Field(default=None, pattern=r"^https://")
    image_license: str | None = None
    prices: list[PriceObservation] = Field(default_factory=list)

    @field_validator("instructors")
    @classmethod
    def _clean_instructors(cls, value: list[str]) -> list[str]:
        seen: dict[str, None] = {}
        for name in value:
            name = " ".join(name.split())
            if name:
                seen.setdefault(name, None)
        return list(seen)

    @model_validator(mode="after")
    def _image_needs_license(self) -> RawListing:
        # We only keep an image URL when the source says why we may show it.
        if self.image_url and not self.image_license:
            raise ValueError("image_url requires image_license (why we may display it)")
        return self


class PriceHistoryPoint(BaseModel):
    """One observation read back for the course-page price chart. Read model, not written."""

    kind: PriceKind
    amount: Decimal
    currency: str
    coupon_code: str | None = None
    coupon_expires_at: datetime | None = None
    verified_at: datetime | None = None
    observed_at: datetime
    source_name: str


class UpsertOutcome(BaseModel):
    action: Literal["inserted", "updated", "unchanged"]
    course_id: str
    prices_added: int = 0
    possible_duplicate_of: str | None = None
    unmapped_category: str | None = None
