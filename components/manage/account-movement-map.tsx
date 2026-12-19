"use client";

import { useEffect, useRef, useState } from "react";
import type Leaflet from "leaflet";
import { Skeleton } from "@neup/components/ui/skeleton";

type MovementPoint = {
  id: string;
  latitude: number;
  longitude: number;
  recordedAt: string;
  speedMetersPerSecond: number | null;
  activityType: string | null;
};
type StopGroup = { center: [number, number]; points: MovementPoint[] };

const LEAFLET_STYLESHEET_ID = "leaflet-stylesheet";
const STOP_RADIUS_METERS = 100;
const VEHICLE_SPEED_METERS_PER_SECOND = 5;

function ensureLeafletStylesheet() {
  if (document.getElementById(LEAFLET_STYLESHEET_ID)) return;
  const stylesheet = document.createElement("link");
  stylesheet.id = LEAFLET_STYLESHEET_ID;
  stylesheet.rel = "stylesheet";
  stylesheet.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
  document.head.appendChild(stylesheet);
}

function getDistanceMeters(start: [number, number], end: [number, number]) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = radians(end[0] - start[0]);
  const longitudeDelta = radians(end[1] - start[1]);
  const a = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(start[0])) * Math.cos(radians(end[0])) * Math.sin(longitudeDelta / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function groupNearbySamples(points: MovementPoint[]): StopGroup[] {
  const groups: StopGroup[] = [];
  for (const point of points) {
    const coordinate: [number, number] = [point.latitude, point.longitude];
    const latestGroup = groups.at(-1);
    if (latestGroup && getDistanceMeters(latestGroup.center, coordinate) <= STOP_RADIUS_METERS) {
      latestGroup.points.push(point);
      const positions = latestGroup.points.map(({ latitude, longitude }) => [latitude, longitude] as [number, number]);
      latestGroup.center = [
        positions.reduce((sum, position) => sum + position[0], 0) / positions.length,
        positions.reduce((sum, position) => sum + position[1], 0) / positions.length,
      ];
    } else {
      groups.push({ center: coordinate, points: [point] });
    }
  }
  return groups;
}

function getGroupDescription(group: StopGroup) {
  const start = new Date(group.points[0].recordedAt).toLocaleString();
  const end = new Date(group.points.at(-1)!.recordedAt).toLocaleString();
  const elapsedMinutes = Math.round((Date.parse(group.points.at(-1)!.recordedAt) - Date.parse(group.points[0].recordedAt)) / 60_000);
  return group.points.length > 1
    ? `Stayed within 100 m for about ${elapsedMinutes} minutes. ${start} – ${end}`
    : `Location sample: ${start}`;
}

// Render nearby samples as stays, unknown movement as a dashed path, and faster samples with vehicle markers.
export function AccountMovementMap({ points }: { points: MovementPoint[] }) {
  const mapElement = useRef<HTMLDivElement | null>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    ensureLeafletStylesheet();
    if (!mapElement.current || points.length === 0) return;
    let cancelled = false;
    let map: Leaflet.Map | null = null;
    void import("leaflet").then(({ default: L }) => {
      if (cancelled || !mapElement.current) return;
      map = L.map(mapElement.current, { scrollWheelZoom: false });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors", maxZoom: 19,
      }).addTo(map);
      const ordered = [...points].sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
      const groups = groupNearbySamples(ordered);
      const coordinates = ordered.map(({ latitude, longitude }) => [latitude, longitude] as [number, number]);

      groups.forEach((group) => {
        const stayedLongEnough = group.points.length > 1;
        const radius = stayedLongEnough
          ? Math.max(20, Math.min(100, Math.sqrt(group.points.length) * 18))
          : 8;
        L.circle(group.center, {
          radius,
          color: stayedLongEnough ? "#15803d" : "#64748b",
          weight: 2,
          fillColor: stayedLongEnough ? "#22c55e" : "#94a3b8",
          fillOpacity: stayedLongEnough ? 0.28 : 0.5,
        }).bindPopup(getGroupDescription(group)).addTo(map!);
      });

      for (let index = 1; index < ordered.length; index += 1) {
        const previous = ordered[index - 1];
        const current = ordered[index];
        const segment: [number, number][] = [
          [previous.latitude, previous.longitude],
          [current.latitude, current.longitude],
        ];
        const speed = current.speedMetersPerSecond ?? previous.speedMetersPerSecond;
        const activity = `${current.activityType ?? ""} ${previous.activityType ?? ""}`.toLowerCase();
        const isVehicle = (speed ?? 0) >= VEHICLE_SPEED_METERS_PER_SECOND
          || /vehicle|automotive|car|driving/.test(activity);
        const distance = getDistanceMeters(segment[0], segment[1]);
        if (distance > STOP_RADIUS_METERS) {
          L.polyline(segment, {
            color: isVehicle ? "#ea580c" : "#2563eb",
            weight: isVehicle ? 5 : 3,
            opacity: 0.85,
            dashArray: isVehicle ? undefined : "7 7",
          }).addTo(map!);
        }
        if (isVehicle) {
          const vehicleIcon = L.divIcon({
            className: "movement-vehicle-marker",
            html: '<span style="display:grid;place-items:center;width:30px;height:30px;border:2px solid white;border-radius:9999px;background:#ea580c;color:white;box-shadow:0 1px 5px #0005;font-size:16px">🚗</span>',
            iconSize: [30, 30],
            iconAnchor: [15, 15],
          });
          L.marker(segment[1], { icon: vehicleIcon })
            .bindPopup(`Vehicle movement${speed == null ? "" : ` · ${(speed * 3.6).toFixed(1)} km/h`} · ${new Date(current.recordedAt).toLocaleString()}`)
            .addTo(map!);
        }
      }
      map.fitBounds(coordinates, { padding: [24, 24], maxZoom: 15 });
      setIsReady(true);
    });
    return () => { cancelled = true; map?.remove(); };
  }, [points]);

  return (
    <div>
      <div className="relative h-[420px] overflow-hidden rounded-lg border bg-muted/30">
        {!isReady && <Skeleton className="absolute inset-0 h-full w-full" />}
        <div ref={mapElement} className="h-full w-full" />
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-green-500" />Stay within 100 m</span>
        <span><span className="mr-1 inline-block h-0.5 w-4 border-t-2 border-dashed border-blue-600 align-middle" />Unknown movement</span>
        <span>🚗 Vehicle speed (≥ 18 km/h)</span>
      </div>
    </div>
  );
}
