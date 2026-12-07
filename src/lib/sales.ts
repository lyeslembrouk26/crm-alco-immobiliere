import type { Installment, Payment } from "@/db/schema";
import { todayStr } from "./dates";

export type InstallmentState = Installment & {
  paid: number; remaining: number;
  state: "payee" | "partielle" | "en_retard" | "exigible" | "a_venir";
};

export const INSTALLMENT_STATES = {
  payee: { label: "Payée", color: "#2F6F5A" },
  partielle: { label: "Partielle", color: "#B98A2E" },
  en_retard: { label: "En retard", color: "#B2453A" },
  exigible: { label: "Exigible", color: "#C2652F" },
  a_venir: { label: "À venir", color: "#8A8580" },
} as const;

/**
 * Imputation des encaissements sur les tranches, de la plus ancienne à la plus récente.
 * Une tranche est « exigible » dès qu'elle est appelée (appel de fonds) ou que son échéance est fixée,
 * « en retard » si l'échéance est dépassée sans paiement complet.
 */
export function allocate(insts: Installment[], pays: Pick<Payment, "amount" | "cancelledAt">[], today = todayStr()): InstallmentState[] {
  let pool = pays.filter((p) => !p.cancelledAt).reduce((a, p) => a + p.amount, 0);
  return [...insts].sort((a, b) => a.position - b.position).map((i) => {
    const paid = Math.min(pool, i.amount);
    pool -= paid;
    const remaining = i.amount - paid;
    let state: InstallmentState["state"] = "a_venir";
    if (remaining <= 0) state = "payee";
    else if (i.dueDate && i.dueDate < today) state = "en_retard";
    else if (paid > 0) state = "partielle";
    else if (i.calledAt || (i.dueDate && i.dueDate <= today)) state = "exigible";
    return { ...i, paid, remaining, state };
  });
}

export function saleTotals(states: InstallmentState[], netPrice: number) {
  const paid = states.reduce((a, s) => a + s.paid, 0);
  const overdue = states.filter((s) => s.state === "en_retard").reduce((a, s) => a + s.remaining, 0);
  const due = states.filter((s) => s.state === "exigible" || s.state === "partielle").reduce((a, s) => a + s.remaining, 0);
  return { paid, remaining: Math.max(0, netPrice - paid), overdue, due, paidPct: netPrice ? Math.round((paid / netPrice) * 100) : 0 };
}

/** Répartit un prix selon un échéancier en pourcentages (le dernier absorbe l'arrondi) */
export function splitAmounts(total: number, pcts: number[]) {
  const sum = pcts.reduce((a, b) => a + b, 0) || 100;
  const out = pcts.map((p) => Math.round((total * p) / sum));
  out[out.length - 1] += total - out.reduce((a, b) => a + b, 0);
  return out;
}
