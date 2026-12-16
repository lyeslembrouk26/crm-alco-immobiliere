"use client";
import { useEffect } from "react";

/** Mesure du temps de connexion : un signal par minute tant que l'onglet est visible */
export function Heartbeat() {
  useEffect(() => {
    const beat = () => { if (document.visibilityState === "visible") fetch("/api/heartbeat", { method: "POST", keepalive: true }).catch(() => undefined); };
    const t = setInterval(beat, 60_000);
    document.addEventListener("visibilitychange", beat);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", beat); };
  }, []);
  return null;
}
