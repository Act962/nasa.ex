"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect } from "react";
import { MapContainer, Marker, TileLayer, useMap } from "react-leaflet";

// Mapa da tela de marcação. Carregado só no navegador (dynamic com ssr: false).

const PIN_SIZE = 34;

function buildPinIcon() {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${PIN_SIZE}" height="${PIN_SIZE}" viewBox="0 0 32 32">
      <path fill="currentColor" stroke="white" stroke-width="2"
        d="M16 2C10 2 5 7 5 13c0 7.5 11 17 11 17s11-9.5 11-17c0-6-5-11-11-11z"/>
      <circle cx="16" cy="13" r="4.5" fill="white"/>
    </svg>`;
  return L.divIcon({
    className: "text-destructive",
    html: svg,
    iconSize: [PIN_SIZE, PIN_SIZE],
    iconAnchor: [PIN_SIZE / 2, PIN_SIZE],
  });
}

function FollowPosition({ position }: { position: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.setView(position, Math.max(map.getZoom(), 16));
  }, [map, position]);
  return null;
}

export default function PunchMap({ latitude, longitude }: { latitude: number; longitude: number }) {
  const position: [number, number] = [latitude, longitude];
  return (
    <MapContainer center={position} zoom={16} className="h-full w-full" scrollWheelZoom={false} zoomControl={false}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FollowPosition position={position} />
      <Marker position={position} icon={buildPinIcon()} />
    </MapContainer>
  );
}
