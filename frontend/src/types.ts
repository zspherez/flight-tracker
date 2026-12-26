export interface Leg {
  airline: string;
  flight_number: string;
  departure_airport: string;
  arrival_airport: string;
  departure_datetime: string;
  arrival_datetime: string;
  duration: number;
}

export interface FlightResult {
  origin: string;
  destination: string;
  flight_codes: string;
  departure_time: string;
  arrival_time: string;
  price: number;
  stops: number;
  duration: number;
  legs: Leg[];
}

export interface SearchParams {
  origin: string;
  destination: string;
  travel_date: string;
  max_stops: string;
  adults?: number;
  seat_type?: string;
  airlines?: string[];
  layover_airports?: string[];
  departure_from?: number;
  departure_to?: number;
  exclude_basic_economy?: boolean;
}

export interface TrackedFlight {
  id: string;
  origin: string;
  destination: string;
  travel_date: string;
  flight_codes: string;
  departure_time: string;
  arrival_time: string;
  stops: number;
  duration: number | null;
  adults: number;
  label: string | null;
  is_active: boolean;
  created_at: string;
  latest_price: number | null;
  baseline_price: number | null;
  price_change: number | null;
}

export interface PricePoint {
  price: number;
  checked_at: string;
}

export interface Notification {
  id: number;
  tracked_flight_id: string;
  message: string;
  old_price: number;
  new_price: number;
  created_at: string;
  is_read: boolean;
}

export interface AirportOption {
  code: string;
  name: string;
}

export interface FourCityBooking {
  origin: string;
  destination: string;
  departure: string;
  arrival: string;
  carrier: string;
  carriers?: string[];  // newer payload: full carrier list across all legs in this booking
  flight_number: string;
  duration: number;
  price: number;
  is_connection: boolean;
  // connection-only:
  stop?: string;
  stop_arrival?: string;
  stop_departure?: string;
  stop_layover?: number;
  // false: the stop is only a connection, not a challenge-city visit (absent on older payloads = visit)
  stop_is_visit?: boolean;
  origin_city?: string;
  stop_city?: string;
  dest_city?: string;
}

export interface FourCitySolution {
  route: string[];
  bookings: FourCityBooking[];
  gaps: number[];
  total_price: number;
  departure_time: string;
  arrival_time: string;
}

export interface FourCityRoutesResponse {
  travel_date: string | null;
  solutions: FourCitySolution[];
  refreshed_at: string | null;
}

/** Wire format: each booking is sent once and solutions reference it by index. */
export interface FourCityRoutesPayload {
  travel_date: string | null;
  bookings: FourCityBooking[];
  solutions: { route: string[]; bookings: number[]; gaps: number[]; total_price: number }[];
  refreshed_at: string | null;
}
