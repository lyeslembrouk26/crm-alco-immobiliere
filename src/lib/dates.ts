import { APP_TZ } from "./constants";

/** Décalage (ms) du fuseau de l'application à un instant donné */
function tzOffset(at: number, tz = APP_TZ) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(at));
  const v = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"), v("second")) - Math.floor(at / 1000) * 1000;
}

/** "2026-11-25" + "10:30" saisis par l'utilisateur → instant exact (fuseau de l'agence, pas celui du serveur) */
export function zoned(dateStr: string, timeStr = "00:00") {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [h, mi] = (timeStr || "00:00").split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h || 0, mi || 0);
  return new Date(guess - tzOffset(guess - tzOffset(guess)));
}

/** Instant → "YYYY-MM-DDTHH:mm" pour un champ datetime-local */
export function toInputDateTime(d?: Date | null) {
  if (!d) return "";
  const local = new Date(d.getTime() + tzOffset(d.getTime()));
  return local.toISOString().slice(0, 16);
}

/** Date du jour "YYYY-MM-DD" dans le fuseau de l'agence */
export function todayStr(offsetDays = 0) {
  const now = Date.now() + offsetDays * 864e5;
  return new Date(now + tzOffset(now)).toISOString().slice(0, 10);
}
export function monthStr(offsetMonths = 0) {
  const [y, m] = todayStr().split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + offsetMonths, 1));
  return d.toISOString().slice(0, 7);
}
export const addDays = (dateStr: string, days: number) => {
  const d = new Date(dateStr + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) => Math.round((new Date(b + "T12:00:00Z").getTime() - new Date(a + "T12:00:00Z").getTime()) / 864e5);

/** « Bonjour » / « Bonsoir » selon l'heure de l'agence */
export function greetingNow(at = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: APP_TZ }).format(at));
  return h >= 5 && h < 18 ? "Bonjour" : "Bonsoir";
}
/** « lundi 24 novembre » */
export function todayLabel(at = new Date()) {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: APP_TZ }).format(at);
}
