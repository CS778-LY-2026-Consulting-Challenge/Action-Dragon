import { useEffect, useState } from 'react';
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { findMatches, type LatLng, type Trader } from './matchApi';

const RADIUS_OPTIONS = [500, 2000, 5000, 10000, 25000] as const;
const FALLBACK_CENTER: LatLng = { lat: -36.8509, lng: 174.7645 }; // central Auckland

const formatRadius = (m: number) => (m < 1000 ? `${m} m` : `${m / 1000} km`);

// Red numbered pin: the number is how many wishlist cards that trader has.
const pinIcon = (count: number) =>
  L.divIcon({
    className: '',
    html: `<div style="width:36px;height:36px;border-radius:18px;background:#d6343a;color:#fff;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font:700 16px system-ui,sans-serif">${count}</div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });

// Zooms the map so the whole search circle is visible.
function FitToRadius({ center, radiusM }: { center: LatLng; radiusM: number }) {
  const map = useMap();
  useEffect(() => {
    const bounds = L.circle([center.lat, center.lng], { radius: radiusM }).getBounds();
    map.flyToBounds(bounds, { padding: [40, 40], duration: 0.6 });
  }, [map, center, radiusM]);
  return null;
}

export function MatchPage() {
  const [position, setPosition] = useState<LatLng | null>(null);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const [radius, setRadius] = useState<number>(RADIUS_OPTIONS[0]);
  const [traders, setTraders] = useState<Trader[]>([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Ask the browser for the user's location once, on first render.
  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setPosition(FALLBACK_CENTER);
      setLocationNote("Location isn't available in this browser. Showing central Auckland.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {
        setPosition(FALLBACK_CENTER);
        setLocationNote('Location access is off. Showing central Auckland.');
      },
      { enableHighAccuracy: false, timeout: 10_000 },
    );
  }, []);

  function handleRadiusChange(value: string) {
    setRadius(Number(value));
    setTraders([]); // old pins no longer match the new radius
    setSearched(false);
  }

  async function handleMatch() {
    if (!position || loading) return;
    setLoading(true);
    setError(null);
    try {
      setTraders(await findMatches(position, radius));
      setSearched(true);
    } catch {
      setError("Couldn't search for traders. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  const status = loading
    ? 'Searching…'
    : searched
      ? traders.length === 0
        ? `No traders with your wishlist cards within ${formatRadius(radius)}. Try a wider radius.`
        : `${traders.length} ${traders.length === 1 ? 'trader has' : 'traders have'} cards from your wishlist.`
      : null;

  return (
    <div className="relative h-screen w-full bg-stone-200">
      {position ? (
        <MapContainer
          center={[position.lat, position.lng]}
          zoom={14}
          className="h-full w-full"
          scrollWheelZoom
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitToRadius center={position} radiusM={radius} />
          <Circle
            center={[position.lat, position.lng]}
            radius={radius}
            pathOptions={{ color: '#1f5fbf', weight: 3, fillColor: '#1f6feb', fillOpacity: 0.1 }}
          />
          <CircleMarker
            center={[position.lat, position.lng]}
            radius={8}
            pathOptions={{ color: '#fff', weight: 3, fillColor: '#1f6feb', fillOpacity: 1 }}
          />
          {traders.map((t) => (
            <Marker key={t.id} position={[t.lat, t.lng]} icon={pinIcon(t.count)}>
              <Popup>
                {t.count} {t.count === 1 ? 'card' : 'cards'} from your wishlist
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      ) : (
        <div className="grid h-full place-items-center text-stone-700">Finding your location…</div>
      )}

      <div className="absolute left-4 top-4 z-[1100] flex w-80 max-w-[calc(100%-2rem)] flex-col gap-3 rounded-2xl bg-white p-4 shadow-lg">
        <h1 className="text-lg font-bold text-stone-900">Find traders</h1>

        <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
          Search radius
          <select
            value={radius}
            onChange={(e) => handleRadiusChange(e.target.value)}
            className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 text-base text-stone-900"
          >
            {RADIUS_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {formatRadius(m)}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={handleMatch}
          disabled={!position || loading}
          className="min-h-12 rounded-xl bg-red-600 px-4 text-base font-bold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? 'Searching…' : 'Match'}
        </button>

        <div aria-live="polite" className="text-sm text-stone-700">
          {error ? <p className="text-red-700">{error}</p> : status}
          {locationNote && <p className="mt-1 text-stone-600">{locationNote}</p>}
        </div>
      </div>
    </div>
  );
}
