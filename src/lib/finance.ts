/** Simulation de crédit immobilier à mensualités constantes */
export function simulateLoan(price: number, downPayment: number, ratePct: number, years: number, debtRatioPct = 30) {
  const principal = Math.max(0, price - downPayment);
  const n = Math.max(1, Math.round(years * 12));
  const r = ratePct / 100 / 12;
  const monthly = r === 0 ? principal / n : (principal * r) / (1 - Math.pow(1 + r, -n));
  const total = monthly * n;
  return {
    principal, months: n, monthly: Math.round(monthly), totalCost: Math.round(total), interest: Math.round(total - principal),
    minIncome: Math.round(monthly / (debtRatioPct / 100)), downPct: price ? Math.round((downPayment / price) * 100) : 0,
  };
}
/** Capacité d'emprunt à partir d'un revenu mensuel */
export function borrowingCapacity(income: number, ratePct: number, years: number, debtRatioPct = 30) {
  const monthly = income * (debtRatioPct / 100);
  const n = Math.round(years * 12), r = ratePct / 100 / 12;
  const capital = r === 0 ? monthly * n : (monthly * (1 - Math.pow(1 + r, -n))) / r;
  return { monthly: Math.round(monthly), capital: Math.round(capital) };
}
