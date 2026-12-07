/**
 * Lecture sûre des paramètres d'URL : une adresse modifiée à la main (id non numérique,
 * valeur inconnue, page « abc »…) ne doit jamais provoquer d'erreur serveur.
 */
export const parseId = (v?: string | null): number | null => {
  if (!v || !/^\d{1,9}$/.test(v)) return null;
  const n = Number(v);
  return n > 0 ? n : null;
};
export const parsePage = (v?: string | null): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 100_000 ? n : 1;
};
export const parseNum = (v?: string | null): number | null => {
  if (v == null || v.trim() === "") return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
export const parseDay = (v?: string | null): string | null =>
  v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
export function oneOf<T extends string>(v: string | null | undefined, allowed: readonly T[]): T | null {
  return v && (allowed as readonly string[]).includes(v) ? (v as T) : null;
}
