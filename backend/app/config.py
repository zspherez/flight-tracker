from datetime import date, timedelta
from pathlib import Path

BASE_DIR = Path(__file__).parent.parent
DATA_DIR = BASE_DIR / "data"
DATABASE_PATH = DATA_DIR / "flights.db"
POLL_INTERVAL_MINUTES = 1

# 4-city route finder
FOUR_CITY_REFRESH_MINUTES = 360


def mothers_day(year: int) -> date:
    """US Mother's Day: the second Sunday in May."""
    may_first = date(year, 5, 1)
    first_sunday = may_first + timedelta(days=(6 - may_first.weekday()) % 7)
    return first_sunday + timedelta(days=7)


def four_city_travel_date(today: date | None = None) -> str:
    """The upcoming Mother's Day (today if it is Mother's Day)."""
    today = today or date.today()
    target = mothers_day(today.year)
    if target < today:
        target = mothers_day(today.year + 1)
    return target.isoformat()
