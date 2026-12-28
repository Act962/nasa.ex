"use client";

import dynamic from "next/dynamic";

// O aparelho lê a chave guardada no navegador: carrega só no cliente.
const DeviceHomeApp = dynamic(() => import("./device-home-app").then((module) => module.DeviceHomeApp), { ssr: false });

export function DeviceHomeClient() {
  return <DeviceHomeApp />;
}
