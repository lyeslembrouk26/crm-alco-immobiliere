"use client";
import { useTransition } from "react";
import { setWaitlistStatus } from "@/app/actions/marketing";

export function WaitlistActions({ id, status }: { id: number; status: string }) {
  const [pending, start] = useTransition();
  if (status === "satisfait" || status === "annule") {
    return <button disabled={pending} className="text-xs font-semibold text-brand" onClick={() => start(() => setWaitlistStatus(id, "active"))}>Réactiver</button>;
  }
  return (
    <span className="flex gap-3 text-xs">
      <button disabled={pending} className="font-semibold text-ok" onClick={() => start(() => setWaitlistStatus(id, "satisfait"))}>Satisfait</button>
      <button disabled={pending} className="text-bad" onClick={() => start(() => setWaitlistStatus(id, "annule"))}>Retirer</button>
    </span>
  );
}
