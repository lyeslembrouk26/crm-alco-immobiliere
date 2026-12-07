"use client";
import { useTransition } from "react";
import { setStage } from "@/app/actions/contacts";
import { STAGES, type Stage } from "@/lib/constants";

export function InlineStage({ id, stage }: { id: number; stage: string }) {
  const [pending, start] = useTransition();
  return (
    <select className="input !w-36 !py-1" defaultValue={stage} disabled={pending}
      onChange={(e) => start(async () => { try { await setStage(id, e.target.value as Stage); } catch (err) { alert((err as Error).message); } })}>
      {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
    </select>
  );
}
