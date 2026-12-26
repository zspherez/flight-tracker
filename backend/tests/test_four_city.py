"""Coverage for the Mother's Day challenge travel date."""

import unittest
from datetime import date

from app.config import four_city_travel_date


class FourCityTravelDateTest(unittest.TestCase):
    def test_rolls_to_next_year_after_mothers_day(self):
        self.assertEqual(four_city_travel_date(date(2026, 12, 25)), "2027-05-09")

    def test_uses_this_year_before_and_on_mothers_day(self):
        self.assertEqual(four_city_travel_date(date(2026, 1, 1)), "2026-05-10")
        self.assertEqual(four_city_travel_date(date(2026, 5, 10)), "2026-05-10")
        self.assertEqual(four_city_travel_date(date(2026, 5, 11)), "2027-05-09")

    def test_may_first_sunday(self):
        # May 1, 2022 was a Sunday, so Mother's Day was May 8.
        self.assertEqual(four_city_travel_date(date(2022, 4, 1)), "2022-05-08")


if __name__ == "__main__":
    unittest.main()
