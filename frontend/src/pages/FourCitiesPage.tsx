import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchFourCityRoutes } from '../api';
import type { FourCityBooking, FourCitySolution } from '../types';

// Default MCTs (minutes), per city. Airport-level MCT is derived from the city.
const DEFAULT_MCT: Record<string, number> = {
  NYC: 180,
  ORD: 150,
  CHS: 90,
  AUS: 90,
  BNA: 90,
};

const MCT_CITIES = ['NYC', 'ORD', 'CHS', 'AUS', 'BNA'];

const CITY_LABELS: Record<string, string> = {
  NYC: 'New York City',
  ORD: 'Chicago',
  CHS: 'Charleston',
  AUS: 'Austin',
  BNA: 'Nashville',
};

const AIRLINE_LABELS: Record<string, string> = {
  UA: 'United',
  DL: 'Delta',
  AA: 'American',
  WN: 'Southwest',
  B6: 'JetBlue',
  AS: 'Alaska',
  F9: 'Frontier',
  NK: 'Spirit',
};

function carriersOf(b: FourCityBooking): string[] {
  return b.carriers && b.carriers.length > 0 ? b.carriers : [b.carrier];
}

function solutionCarriers(s: FourCitySolution): Set<string> {
  const set = new Set<string>();
  for (const b of s.bookings) for (const c of carriersOf(b)) set.add(c);
  return set;
}

const NYC_AIRPORTS = new Set(['LGA', 'JFK', 'EWR']);
const CHICAGO_AIRPORTS = new Set(['ORD', 'MDW']);

function cityFromAirport(code: string): string {
  if (NYC_AIRPORTS.has(code)) return 'NYC';
  if (CHICAGO_AIRPORTS.has(code)) return 'ORD';
  return code;
}

type SortMode =
  | 'cheapest'
  | 'expensive'
  | 'shortest'
  | 'longest'
  | 'earliest_NYC'
  | 'earliest_CHS'
  | 'earliest_BNA'
  | 'earliest_ORD'
  | 'earliest_AUS';

const SORT_OPTIONS: { value: SortMode; label: string }[] = [
  { value: 'cheapest', label: 'Cheapest → most expensive' },
  { value: 'expensive', label: 'Most expensive → cheapest' },
  { value: 'shortest', label: 'Shortest → longest duration' },
  { value: 'longest', label: 'Longest → shortest duration' },
  { value: 'earliest_NYC', label: 'Hit NYC earlier' },
  { value: 'earliest_CHS', label: 'Hit CHS earlier' },
  { value: 'earliest_BNA', label: 'Hit BNA earlier' },
  { value: 'earliest_ORD', label: 'Hit ORD earlier' },
  { value: 'earliest_AUS', label: 'Hit AUS earlier' },
];

function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function formatLayover(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatTimeOfDay(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function totalDurationMinutes(s: FourCitySolution): number {
  return Math.round((new Date(s.arrival_time).getTime() - new Date(s.departure_time).getTime()) / 60000);
}

/** First arrival time at the target city, or null if it isn't visited. */
function earliestArrivalAtCity(s: FourCitySolution, city: string): number | null {
  for (const b of s.bookings) {
    if (isVisitStop(b) && b.stop && cityFromAirport(b.stop) === city && b.stop_arrival) {
      return new Date(b.stop_arrival).getTime();
    }
    if (cityFromAirport(b.destination) === city) {
      return new Date(b.arrival).getTime();
    }
  }
  // Origin city counts at trip start (departure time).
  if (s.bookings.length > 0 && cityFromAirport(s.bookings[0].origin) === city) {
    return new Date(s.bookings[0].departure).getTime();
  }
  return null;
}

// 2026 rules: Charleston was required because it opened that year.
const DEFAULT_REQUIRED_CITY = 'CHS';

// Earliest first departure (local hour). Leaving earlier only works if you
// can visit the start city's bar before the flight, e.g. just after midnight.
const DEFAULT_EARLIEST_DEPARTURE = 9;
const EARLIEST_DEPARTURE_OPTIONS = [0, 5, 6, 7, 8, 9, 10, 11, 12];

const PAGE_SIZE = 50;

function hourLabel(h: number): string {
  if (h === 0) return 'Any time';
  if (h === 12) return '12:00 PM';
  return h < 12 ? `${h}:00 AM` : `${h - 12}:00 PM`;
}

/** Local hour of an ISO-like timestamp, read from the string to avoid timezone shifts. */
function localHour(iso: string): number {
  return Number(iso.slice(11, 13));
}

function matchesCityChoices(
  s: FourCitySolution,
  required: string,
  start: string,
  end: string,
): boolean {
  if (required && !s.route.includes(required)) return false;
  if (start && s.route[0] !== start) return false;
  if (end && s.route[s.route.length - 1] !== end) return false;
  return true;
}

function isVisitStop(b: FourCityBooking): boolean {
  return b.is_connection && b.stop_is_visit !== false;
}

function isSolutionValid(s: FourCitySolution, mct: Record<string, number>): boolean {
  // gaps[i] is the gap after bookings[i]; the relevant city is bookings[i].destination's city
  for (let i = 0; i < s.gaps.length; i++) {
    const city = cityFromAirport(s.bookings[i].destination);
    const min = mct[city] ?? 60;
    if (s.gaps[i] < min) return false;
  }
  // Layovers that double as a city visit must satisfy that city's MCT
  for (const b of s.bookings) {
    if (isVisitStop(b) && b.stop && b.stop_layover != null) {
      const city = cityFromAirport(b.stop);
      const min = mct[city] ?? 60;
      if (b.stop_layover < min) return false;
    }
  }
  return true;
}

export default function FourCitiesPage() {
  const [mct, setMct] = useState<Record<string, number>>({ ...DEFAULT_MCT });
  const [sort, setSort] = useState<SortMode>('cheapest');
  const [airline, setAirline] = useState<string>('');  // '' means any
  const [numCities, setNumCities] = useState<3 | 4 | 5>(4);
  // '' means no preference for each of these.
  const [requiredCity, setRequiredCity] = useState<string>(DEFAULT_REQUIRED_CITY);
  const [startCity, setStartCity] = useState<string>('');
  const [endCity, setEndCity] = useState<string>('');
  const [earliestDeparture, setEarliestDeparture] = useState<number>(DEFAULT_EARLIEST_DEPARTURE);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  useEffect(() => {
    const prev = document.title;
    document.title = "Mother's Day Challenge Routes ✈️";
    return () => { document.title = prev; };
  }, []);

  const { data, isLoading, error } = useQuery({
    queryKey: ['four-city-routes'],
    queryFn: fetchFourCityRoutes,
  });

  const routeMatches = useMemo(() => {
    return (data?.solutions ?? []).filter(
      (s) =>
        s.route.length === numCities &&
        matchesCityChoices(s, requiredCity, startCity, endCity) &&
        localHour(s.departure_time) >= earliestDeparture,
    );
  }, [data, numCities, requiredCity, startCity, endCity, earliestDeparture]);

  const availableAirlines = useMemo(() => {
    const set = new Set<string>();
    for (const s of routeMatches) {
      for (const c of solutionCarriers(s)) set.add(c);
    }
    return [...set].sort();
  }, [routeMatches]);

  const filteredSorted = useMemo(() => {
    let filtered = routeMatches.filter((s) => isSolutionValid(s, mct));
    if (airline) {
      filtered = filtered.filter((s) => {
        const cs = solutionCarriers(s);
        return cs.size === 1 && cs.has(airline);
      });
    }

    const sorter: Record<SortMode, (a: FourCitySolution, b: FourCitySolution) => number> = {
      cheapest: (a, b) => a.total_price - b.total_price,
      expensive: (a, b) => b.total_price - a.total_price,
      shortest: (a, b) => totalDurationMinutes(a) - totalDurationMinutes(b),
      longest: (a, b) => totalDurationMinutes(b) - totalDurationMinutes(a),
      earliest_NYC: (a, b) => byEarliest(a, b, 'NYC'),
      earliest_CHS: (a, b) => byEarliest(a, b, 'CHS'),
      earliest_BNA: (a, b) => byEarliest(a, b, 'BNA'),
      earliest_ORD: (a, b) => byEarliest(a, b, 'ORD'),
      earliest_AUS: (a, b) => byEarliest(a, b, 'AUS'),
    };

    return [...filtered].sort(sorter[sort]);
  }, [routeMatches, mct, sort, airline]);

  // Start from the first page whenever the result set changes.
  const [pagedList, setPagedList] = useState(filteredSorted);
  if (pagedList !== filteredSorted) {
    setPagedList(filteredSorted);
    setVisibleCount(PAGE_SIZE);
  }

  const totalForCount = routeMatches.length;

  const routeSummary = [
    requiredCity ? `${CITY_LABELS[requiredCity]} required` : 'No required city',
    `start ${startCity ? `in ${CITY_LABELS[startCity]}` : 'anywhere'}`,
    `end ${endCity ? `in ${CITY_LABELS[endCity]}` : 'anywhere'}`,
    earliestDeparture ? `first flight ${hourLabel(earliestDeparture)} or later` : 'first flight any time',
  ].join(' · ');

  return (
    <div>
      <div className="mb-4 rounded-md border border-amber-700/50 bg-amber-900/20 px-4 py-3 text-sm text-amber-200">
        Showing live schedules for the upcoming Mother's Day using the 2026 challenge requirements. Airline schedules this far out can still shift, and the route rules will be updated once Mother's Ruin announces the next challenge.
      </div>
      <div className="flex items-baseline justify-between mb-1 flex-wrap gap-2 text-sm text-gray-400">
        <span>
          {numCities} of 5 cities · {routeSummary}
          {data?.travel_date && <> · Travel date: <span className="text-gray-200">{data.travel_date}</span></>}
        </span>
        <span>
          Snapshot from{' '}
          <span className="text-gray-200 font-medium" title={data?.refreshed_at ?? ''}>
            {data?.refreshed_at ? new Date(data.refreshed_at).toLocaleDateString() : '—'}
          </span>
        </span>
      </div>
      <p className="text-xs text-gray-500 mb-6 italic">
        Basic economy excluded for flexibility on challenge day.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6">
        <aside className="space-y-6">
          <div className="bg-gray-800 rounded-lg p-4 space-y-3">
            <h2 className="text-sm font-semibold">Cities</h2>
            <CitySelect
              label="Required city"
              value={requiredCity}
              onChange={setRequiredCity}
              anyLabel="No required city"
            />
            <CitySelect
              label="Start city"
              value={startCity}
              onChange={setStartCity}
              anyLabel="Any start"
              exclude={endCity}
            />
            <CitySelect
              label="End city"
              value={endCity}
              onChange={setEndCity}
              anyLabel="Any end"
              exclude={startCity}
            />
            <label className="block text-sm">
              <span className="block text-gray-300 mb-1">Earliest first flight</span>
              <select
                value={earliestDeparture}
                onChange={(e) => setEarliestDeparture(Number(e.target.value))}
                className="w-full bg-gray-700 border border-gray-600 rounded px-2 py-2 text-sm"
              >
                {EARLIEST_DEPARTURE_OPTIONS.map((h) => (
                  <option key={h} value={h}>{hourLabel(h)}</option>
                ))}
              </select>
              <span className="block text-xs text-gray-500 mt-1">
                You need to visit the start city's bar before this flight.
              </span>
            </label>
            <button
              className="w-full text-xs bg-gray-700 hover:bg-gray-600 py-1.5 rounded"
              onClick={() => {
                setRequiredCity(DEFAULT_REQUIRED_CITY);
                setStartCity('');
                setEndCity('');
                setEarliestDeparture(DEFAULT_EARLIEST_DEPARTURE);
              }}
            >
              Reset to 2026 rules
            </button>
          </div>

          <div className="bg-gray-800 rounded-lg p-4">
            <h2 className="text-sm font-semibold mb-3">Minimum Connection Times (min)</h2>
            <div className="space-y-1.5">
              {MCT_CITIES.map((city) => (
                <label key={city} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-gray-300 whitespace-nowrap">{CITY_LABELS[city] ?? city}</span>
                  <input
                    type="number"
                    min={0}
                    step={5}
                    value={mct[city]}
                    onChange={(e) =>
                      setMct((prev) => ({ ...prev, [city]: Number(e.target.value) || 0 }))
                    }
                    className="w-16 bg-gray-700 border border-gray-600 rounded px-2 py-1 text-right shrink-0"
                  />
                </label>
              ))}
            </div>
            <button
              className="mt-3 w-full text-xs bg-gray-700 hover:bg-gray-600 py-1.5 rounded"
              onClick={() => setMct({ ...DEFAULT_MCT })}
            >
              Reset to defaults
            </button>
          </div>

          <div className="bg-gray-800 rounded-lg p-4">
            <h2 className="text-sm font-semibold mb-3">Route length</h2>
            <div className="flex rounded-md overflow-hidden border border-gray-700">
              {([3, 4, 5] as const).map((n) => (
                <button
                  key={n}
                  onClick={() => setNumCities(n)}
                  className={`flex-1 py-1.5 text-sm transition-colors ${
                    numCities === n
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                  }`}
                >
                  {n} cities
                </button>
              ))}
            </div>
          </div>

          <div className="bg-gray-800 rounded-lg p-4 space-y-3">
            <div>
              <label className="block text-sm font-semibold mb-2">Sort</label>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortMode)}
                className="w-full bg-gray-700 border border-gray-600 rounded px-2 py-2 text-sm"
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold mb-2">Airline</label>
              <select
                value={airline}
                onChange={(e) => setAirline(e.target.value)}
                className="w-full bg-gray-700 border border-gray-600 rounded px-2 py-2 text-sm"
              >
                <option value="">Any airline</option>
                {availableAirlines.map((code) => (
                  <option key={code} value={code}>
                    {AIRLINE_LABELS[code] ?? code} only
                  </option>
                ))}
              </select>
            </div>
          </div>
        </aside>

        <main>
          {isLoading && <p className="text-gray-400">Loading…</p>}
          {error && <p className="text-red-400">Failed to load: {String(error)}</p>}
          {data && data.solutions.length === 0 && (
            <p className="text-gray-400">No cached routes available for this snapshot.</p>
          )}
          {data && data.solutions.length > 0 && (
            <>
              <p className="text-sm text-gray-400 mb-4">
                {filteredSorted.length} of {totalForCount} {numCities}-city solutions match current filters
              </p>
              <div className="space-y-4">
                {filteredSorted.slice(0, visibleCount).map((s, i) => (
                  <SolutionCard key={i} solution={s} index={i + 1} />
                ))}
              </div>
              {visibleCount < filteredSorted.length && (
                <button
                  className="mt-4 w-full text-sm bg-gray-700 hover:bg-gray-600 py-2 rounded"
                  onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                >
                  Show {Math.min(PAGE_SIZE, filteredSorted.length - visibleCount)} more
                </button>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function CitySelect({
  label,
  value,
  onChange,
  anyLabel,
  exclude,
}: {
  label: string;
  value: string;
  onChange: (city: string) => void;
  anyLabel: string;
  exclude?: string;
}) {
  return (
    <label className="block text-sm">
      <span className="block text-gray-300 mb-1">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-gray-700 border border-gray-600 rounded px-2 py-2 text-sm"
      >
        <option value="">{anyLabel}</option>
        {MCT_CITIES.filter((c) => c !== exclude).map((c) => (
          <option key={c} value={c}>{CITY_LABELS[c]}</option>
        ))}
      </select>
    </label>
  );
}

function byEarliest(a: FourCitySolution, b: FourCitySolution, city: string): number {
  const ta = earliestArrivalAtCity(a, city);
  const tb = earliestArrivalAtCity(b, city);
  if (ta == null && tb == null) return 0;
  if (ta == null) return 1;
  if (tb == null) return -1;
  return ta - tb;
}

function SolutionCard({ solution, index }: { solution: FourCitySolution; index: number }) {
  const dur = totalDurationMinutes(solution);
  const route = solution.route.map((c) => CITY_LABELS[c] ?? c).join(' → ');
  return (
    <div className="bg-gray-800 rounded-lg p-4">
      <div className="flex items-baseline justify-between mb-3 flex-wrap gap-2">
        <div className="font-semibold">
          <span className="text-gray-500 mr-2">{index}.</span>
          {route}
        </div>
        <div className="text-sm text-gray-400">
          ${solution.total_price.toFixed(2)} · {formatDuration(dur)}
        </div>
      </div>
      <div className="space-y-2">
        {solution.bookings.map((b, i) => (
          <BookingRow key={i} booking={b} gap={solution.gaps[i]} />
        ))}
      </div>
    </div>
  );
}

function BookingRow({ booking, gap }: { booking: FourCityBooking; gap: number | undefined }) {
  const dep = formatTimeOfDay(booking.departure);
  const arr = formatTimeOfDay(booking.arrival);
  const flightDur = Math.round(
    (new Date(booking.arrival).getTime() - new Date(booking.departure).getTime()) / 60000
  );

  return (
    <div className="text-sm">
      {booking.is_connection && booking.stop_is_visit === false ? (
        <div>
          <span className="font-medium">
            {booking.origin} → {booking.destination}
          </span>{' '}
          <span className="text-gray-400">
            ({booking.carrier} {booking.flight_number})
          </span>{' '}
          | {dep} – {arr} ({formatDuration(flightDur)}) | ${booking.price.toFixed(2)}{' '}
          <span className="text-gray-400">
            · 1 stop: {formatLayover(booking.stop_layover ?? 0)} connection in {booking.stop}
          </span>
        </div>
      ) : booking.is_connection ? (
        <div>
          <span className="font-medium">
            {booking.origin} → {booking.stop} → {booking.destination}
          </span>{' '}
          <span className="text-gray-400">
            ({booking.carrier} {booking.flight_number})
          </span>{' '}
          | {dep} – {arr} ({formatDuration(flightDur)}) | ${booking.price.toFixed(2)}{' '}
          <span className="text-blue-400">
            ✈ Book as one flight with {formatLayover(booking.stop_layover ?? 0)} layover in {booking.stop}
          </span>
        </div>
      ) : (
        <div>
          <span className="font-medium">
            {booking.origin} → {booking.destination}
          </span>{' '}
          <span className="text-gray-400">
            ({booking.carrier} {booking.flight_number})
          </span>{' '}
          | {dep} – {arr} ({formatDuration(flightDur)}) | ${booking.price.toFixed(2)}
        </div>
      )}
      {gap != null && (
        <div className="text-xs text-gray-500 ml-4 mt-0.5">
          ⏱ Gap before next booking: {formatLayover(gap)} at {booking.destination}
        </div>
      )}
    </div>
  );
}
