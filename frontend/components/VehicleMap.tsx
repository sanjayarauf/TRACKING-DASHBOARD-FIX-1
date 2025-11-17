"use client";

import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";

/* TYPES */
interface VehiclePosition {
  id: number;
  name: string;
  driver: string;
  route: string;
  latitude: number | null;
  longitude: number | null;
  speed: number;
  timestamp: string | null;
}

interface RouteCoordinates {
  lat: number;
  lng: number;
}

/* DEFAULT ICON */
const defaultIcon = L.icon({
  iconUrl:
    "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

export default function VehicleMap() {
  const [positions, setPositions] = useState<VehiclePosition[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // FIX: gunakan Record<number, RouteCoordinates[]>
  const [routeCache, setRouteCache] = useState<
    Record<number, RouteCoordinates[]>
  >({});

  /* =======================================================
      FETCH POSISI
  ======================================================== */
  useEffect(() => {
    const fetchPositions = async () => {
      try {
        const res = await fetch("http://localhost:3001/api/vehicles/latest");
        const data: VehiclePosition[] = await res.json();
        setPositions(data);

        // Ambil rute untuk tiap kendaraan
        data.forEach((v) => {
          if (typeof v.latitude === "number" && typeof v.longitude === "number") {
            fetchRouteForVehicle(v);
          }
        });
      } catch (err) {
        console.error("Failed to fetch positions:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchPositions();
    const interval = setInterval(fetchPositions, 10000);

    return () => clearInterval(interval);
  }, []);

  /* =======================================================
      FETCH RUTE DARI OSRM VIA BACKEND
  ======================================================== */
  const fetchRouteForVehicle = async (v: VehiclePosition) => {
    if (typeof v.latitude !== "number" || typeof v.longitude !== "number") return;

    // FIX: cek cache secara strict
    if (routeCache[v.id]) return;

    try {
      const res = await fetch(
        `http://localhost:3001/api/route?origin=${v.latitude},${v.longitude}&destination=${getRouteDestination(
          v.route
        )}`
      );

      const data: { coords: RouteCoordinates[] } = await res.json();

      if (data.coords) {
        setRouteCache((prev) => ({
          ...prev,
          [v.id]: data.coords,
        }));
      }
    } catch (err) {
      console.error("Failed fetching OSRM route:", err);
    }
  };

  /* =======================================================
      TUJUAN RUTE OTOMATIS
  ======================================================== */
  const getRouteDestination = (routeName: string): string => {
    switch (routeName) {
      case "Jakarta-Bandung":
        return "-6.9140,107.609";
      case "Bandung-Jakarta":
        return "-6.2000,106.816";
      default:
        return "-6.2000,106.816";
    }
  };

  const validPositions = positions.filter(
    (p) =>
      typeof p.latitude === "number" &&
      typeof p.longitude === "number"
  );

  return (
    <div className="w-full h-[400px] rounded-lg overflow-hidden shadow">
      {loading && (
        <div className="text-center p-4 text-gray-500">Loading map...</div>
      )}

      <MapContainer
        center={[-6.5, 107.0]}
        zoom={8}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          attribution="&copy; OpenStreetMap"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {/* =======================================================
            FIXED: Render polyline tanpa error TS7015
        ======================================================== */}
        {Object.entries(routeCache).map(([id, coords]) => (
          <Polyline
            key={`route-${id}`}
            positions={coords}
            pathOptions={{ weight: 4 }}
          />
        ))}

        {/* MARKER */}
        {validPositions.map((pos) => (
          <Marker
            key={pos.id}
            position={[pos.latitude!, pos.longitude!]}
            icon={defaultIcon}
          >
            <Popup>
              <div className="text-sm">
                <p><strong>{pos.name}</strong></p>
                <p>Driver: {pos.driver}</p>
                <p>Route: {pos.route}</p>
                <p>Speed: {pos.speed} km/h</p>
                <p>
                  Updated:{" "}
                  {pos.timestamp
                    ? new Date(pos.timestamp).toLocaleString()
                    : "Unknown"}
                </p>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* NO DATA */}
        {validPositions.length === 0 && !loading && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-gray-500">
            No vehicle positions available
          </div>
        )}
      </MapContainer>
    </div>
  );
}
