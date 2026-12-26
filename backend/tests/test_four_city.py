"""Coverage for the Mother's Day challenge travel date."""

import unittest
from datetime import date
from types import SimpleNamespace
from unittest.mock import patch

from app.config import four_city_travel_date
from app.four_city_routes import _compact, _fetch_all_flights, _find_for_route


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



def _leg(dep, arr, dep_t, arr_t, flight="1"):
    return SimpleNamespace(
        departure_airport=dep,
        arrival_airport=arr,
        departure_datetime=f"2027-05-09T{dep_t}:00",
        arrival_datetime=f"2027-05-09T{arr_t}:00",
        airline="DL",
        flight_number=flight,
        duration=60,
    )


class FourCityRoutesTest(unittest.TestCase):
    def test_hub_connection_is_kept_as_transit_booking(self):
        hub = SimpleNamespace(
            stops=1,
            price=200.0,
            duration=240,
            legs=[_leg("BNA", "ATL", "10:00", "12:00", "1"), _leg("ATL", "CHS", "12:45", "14:00", "2")],
        )

        def fake_search(from_airports, to_airports, **_):
            return [hub] if (from_airports, to_airports) == (["BNA"], ["CHS"]) else []

        with patch("app.four_city_routes._run_search_multi_airport", side_effect=fake_search):
            flights_by_origin, connections = _fetch_all_flights("2027-05-09")

        [booking] = flights_by_origin["BNA"]
        self.assertEqual((booking["origin"], booking["stop"], booking["destination"]), ("BNA", "ATL", "CHS"))
        self.assertIs(booking["stop_is_visit"], False)
        self.assertEqual(connections, {})

    def test_early_first_departure_is_left_to_the_frontend(self):
        def booking(o, d, dep, arr):
            return {"origin": o, "destination": d, "departure": f"2027-05-09T{dep}:00",
                    "arrival": f"2027-05-09T{arr}:00", "price": 100.0}

        flights = {
            "BNA": [booking("BNA", "CHS", "06:00", "08:00")],
            "CHS": [booking("CHS", "AUS", "10:00", "12:00")],
        }
        [solution] = _find_for_route(["BNA", "CHS", "AUS"], flights, {})
        self.assertEqual(solution["gaps"], [120])

    def test_compact_stores_each_booking_once(self):
        b1 = {"origin": "BNA", "destination": "CHS", "departure": "a", "arrival": "b"}
        b2 = {"origin": "CHS", "destination": "AUS", "departure": "c", "arrival": "d"}
        solutions = [
            {"route": ["BNA", "CHS", "AUS"], "bookings": [b1, b2], "gaps": [5], "total_price": 1.0},
            {"route": ["BNA", "CHS", "AUS"], "bookings": [dict(b1), b2], "gaps": [5], "total_price": 1.0},
        ]
        compact = _compact(solutions)
        self.assertEqual(compact["bookings"], [b1, b2])
        self.assertEqual([s["bookings"] for s in compact["solutions"]], [[0, 1], [0, 1]])


if __name__ == "__main__":
    unittest.main()
