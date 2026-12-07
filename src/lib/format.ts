import { APP_TZ } from "./constants";

const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const toDate = (d: Date | string) => (isDay(d) ? new Date(d + "T12:00:00Z") : new Date(d));
const tzFor = (d: Date | string) => (isDay(d) ? "UTC" : APP_TZ);

export const fmtNum = (n?: number | null, digits = 0) =>
  n == null ? "—" : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits }).format(n).replace(/ | /g, " ");
export const fmtDZD = (n?: number | null) => (n == null ? "—" : fmtNum(n) + " DZD");
export const fmtM = (n?: number | null) =>
  n == null ? "—" : (n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " M";
export const fmtPct = (n?: number | null, digits = 0) => (n == null || isNaN(n) ? "—" : `${fmtNum(n, digits)} %`);
export const fmtDate = (d?: Date | string | null) =>
  d ? toDate(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: tzFor(d) }) : "—";
export const fmtDateLong = (d?: Date | string | null) =>
  d ? toDate(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: tzFor(d) }) : "—";
export const fmtDateTime = (d?: Date | string | null) =>
  d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: APP_TZ }) : "—";
export const fmtTime = (d?: Date | string | null) =>
  d ? new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: APP_TZ }) : "—";
export const fmtMinutes = (m?: number | null) => {
  if (m == null || isNaN(m)) return "—";
  const r = Math.round(m);
  return r < 60 ? `${r} min` : `${Math.floor(r / 60)} h ${String(r % 60).padStart(2, "0")}`;
};
export const fmtHours = (h?: number | null) => (h == null || isNaN(h) ? "—" : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} j`);
export const fullName = (c: { lastName: string; firstName?: string | null; civility?: string | null }) =>
  [c.lastName?.toUpperCase(), c.firstName].filter(Boolean).join(" ");
export const politeName = (c: { lastName: string; firstName?: string | null; civility?: string | null }) =>
  [c.civility, c.lastName?.toUpperCase(), c.firstName].filter(Boolean).join(" ");
export const initial = (s?: string | null) => (s?.trim()?.[0] ?? "?").toUpperCase();
export const normPhone = (p?: string | null) => {
  let d = (p ?? "").replace(/\D/g, "");
  if (d.startsWith("00213")) d = d.slice(5);
  else if (d.startsWith("213")) d = d.slice(3);
  if (d.length === 9) d = "0" + d;
  return d;
};
/** Numéro international pour wa.me / sms */
export const intlPhone = (p?: string | null) => {
  const n = normPhone(p);
  return n.startsWith("0") ? "213" + n.slice(1) : n;
};
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export const parseMoney = (v: FormDataEntryValue | string | number | null | undefined) => {
  const s = (typeof v === "string" || typeof v === "number" ? String(v) : "").replace(/[^\d]/g, "");
  return s ? Number(s) : null;
};
/** Montant en lettres (documents officiels) */
export function amountInWords(n: number): string {
  const units = ["", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"];
  const tens = ["", "dix", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt"];
  const below100 = (x: number): string => {
    if (x < 17) return units[x];
    if (x < 20) return "dix-" + units[x - 10];
    const t = Math.floor(x / 10), u = x % 10;
    if (t === 7 || t === 9) return tens[t] + (u === 1 && t === 7 ? "-et-" : "-") + below100(10 + u);
    if (u === 0) return t === 8 ? "quatre-vingts" : tens[t];
    return tens[t] + (u === 1 && t !== 8 ? "-et-un" : "-" + units[u]);
  };
  const below1000 = (x: number): string => {
    const c = Math.floor(x / 100), r = x % 100;
    const head = c === 0 ? "" : c === 1 ? "cent" : units[c] + "-cent" + (r === 0 ? "s" : "");
    return [head, r ? below100(r) : ""].filter(Boolean).join("-");
  };
  if (n === 0) return "zéro";
  const parts: string[] = [];
  const scales: [number, string, string][] = [[1e9, "milliard", "milliards"], [1e6, "million", "millions"], [1e3, "mille", "mille"]];
  let rest = Math.floor(n);
  for (const [v, s, p] of scales) {
    const q = Math.floor(rest / v);
    if (q) {
      const words = v === 1e3 ? below1000(q).replace(/(cent|vingt)s$/, "$1") : below1000(q);
      parts.push(v === 1e3 ? (q === 1 ? "mille" : `${words}-mille`) : `${words}-${q > 1 ? p : s}`);
      rest %= v;
    }
  }
  if (rest) parts.push(below1000(rest));
  return parts.join("-").replace(/-+/g, "-");
}
