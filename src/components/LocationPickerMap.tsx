import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair, MapPin, X } from "lucide-react";
import { getCurrentCoordinates, reverseGeocode, type Coordinates, type PickedLocation } from "../utils/location";

interface Props {
  initial?: Coordinates | null;
  onClose: () => void;
  onSelect: (value: PickedLocation) => void;
}

const DEFAULT_CENTER: [number, number] = [20.5937, 78.9629];
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export default function LocationPickerMap({ initial, onClose, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const initialRef = useRef(initial ?? null);
  const [picked, setPicked] = useState<Coordinates | null>(initial ?? null);
  const [label, setLabel] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [locating, setLocating] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  // Build the map once on mount.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;
    const start = initialRef.current;
    const center: [number, number] = start ? [start.latitude, start.longitude] : DEFAULT_CENTER;
    const map = L.map(container, {
      center,
      zoom: start ? 15 : 4,
      zoomControl: true,
      worldCopyJump: true,
      minZoom: 2,
    });
    L.tileLayer(TILE_URL, {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map);
    map.on("click", (event: L.LeafletMouseEvent) => {
      setStatus(null);
      setPicked({ latitude: event.latlng.lat, longitude: event.latlng.lng });
    });
    mapRef.current = map;
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 140);
    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Keep one marker on the map that follows the selected point.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!picked) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    const position: [number, number] = [picked.latitude, picked.longitude];
    if (!markerRef.current) {
      const icon = L.divIcon({
        className: "ft-map-pin",
        html: "<span></span>",
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      const marker = L.marker(position, { icon, draggable: true, keyboard: false }).addTo(map);
      marker.on("dragend", () => {
        const next = marker.getLatLng();
        setStatus(null);
        setPicked({ latitude: next.lat, longitude: next.lng });
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(position);
    }
    map.panTo(position, { animate: true });
  }, [picked]);

  // Look up a readable place name for the selected point.
  useEffect(() => {
    if (!picked) {
      setLabel("");
      setLookingUp(false);
      return;
    }
    let cancelled = false;
    setLookingUp(true);
    void reverseGeocode(picked.latitude, picked.longitude).then((name) => {
      if (cancelled) return;
      setLabel(name);
      setLookingUp(false);
    });
    return () => {
      cancelled = true;
    };
  }, [picked]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const findCurrentLocation = async () => {
    setLocating(true);
    setStatus(null);
    try {
      const coords = await getCurrentCoordinates();
      setPicked(coords);
      mapRef.current?.setView([coords.latitude, coords.longitude], 16, { animate: true });
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not get your location.");
    } finally {
      setLocating(false);
    }
  };

  const confirm = () => {
    if (!picked) return;
    onSelect({
      label: label || `${picked.latitude.toFixed(5)}, ${picked.longitude.toFixed(5)}`,
      latitude: picked.latitude,
      longitude: picked.longitude,
    });
  };

  return (
    <div
      className="ft-map-overlay"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section className="ft-map-dialog" role="dialog" aria-modal="true" aria-labelledby="ft-map-title">
        <header className="ft-map-header">
          <div>
            <span className="eyebrow">CHOOSE PLACE</span>
            <h2 id="ft-map-title">Pick expense location</h2>
            <p>Tap the map to drop a pin, or drag the pin to adjust it.</p>
          </div>
          <button type="button" className="close-button" onClick={onClose} aria-label="Close map">
            <X size={18} />
          </button>
        </header>

        <div className="ft-map-canvas-wrap">
          <div className="ft-map-canvas" ref={containerRef} />
          <button
            type="button"
            className="ft-map-locate"
            onClick={() => void findCurrentLocation()}
            disabled={locating}
          >
            <Crosshair size={15} /> {locating ? "Finding you…" : "Use current location"}
          </button>
        </div>

        <footer className="ft-map-footer">
          <div className="ft-map-picked">
            <MapPin size={15} />
            <span>
              {picked
                ? lookingUp
                  ? "Looking up this place…"
                  : label || `${picked.latitude.toFixed(4)}, ${picked.longitude.toFixed(4)}`
                : "No place selected yet. Tap the map to choose one."}
            </span>
          </div>
          {status && (
            <div className="ft-map-error" role="status">
              {status}
            </div>
          )}
          <div className="ft-map-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="primary-button" disabled={!picked || lookingUp} onClick={confirm}>
              Use this location
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
