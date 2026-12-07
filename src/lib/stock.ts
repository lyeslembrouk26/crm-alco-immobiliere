import type { Lot, Project, Residence } from "@/db/schema";

export type Verdicts = {
  residence: "Non qualifié" | "Définie" | "Compatible" | "Incompatible";
  typologie: "Non qualifié" | "Disponible" | "Compatible" | "Incompatible";
  localisation: "Non qualifié" | "Recherchée" | "Convenable" | "Incompatible";
  budget: "Non qualifié" | "Compatible" | "Proche" | "Incompatible" | "Inconnu";
  matchingLots: number;
  minPrice: number | null;
  stockLine: string;
};

/**
 * Confronte le besoin exprimé (projet) au stock réel.
 * - Résidence : définie, avec lots libres (Compatible) ou sans (Incompatible)
 * - Typologie : libre dans la résidence choisie (Disponible), ailleurs (Compatible), nulle part (Incompatible)
 * - Localisation : commune de la résidence choisie (Convenable), une résidence existe dans la commune (Recherchée), aucune (Incompatible)
 * - Budget : comparé au prix mini des lots correspondants (Compatible ≥ prix, Proche ≥ 90 %)
 */
export function computeVerdicts(p: Partial<Project> | null | undefined, lots: Lot[], residences: Residence[]): Verdicts {
  const free = lots.filter((l) => l.status === "libre");
  const res = p?.residenceId ? residences.find((r) => r.id === p.residenceId) : undefined;

  let residence: Verdicts["residence"] = "Non qualifié";
  if (res) {
    const inRes = free.filter((l) => l.residenceId === res.id);
    residence = !p?.typology && !p?.propertyType ? (inRes.length ? "Compatible" : "Définie") : inRes.length ? "Compatible" : "Incompatible";
  }

  let typologie: Verdicts["typologie"] = "Non qualifié";
  if (p?.typology) {
    const same = free.filter((l) => l.typology === p.typology);
    if (res && same.some((l) => l.residenceId === res.id)) typologie = "Disponible";
    else typologie = same.length ? "Compatible" : "Incompatible";
  }

  let localisation: Verdicts["localisation"] = "Non qualifié";
  if (p?.location) {
    const loc = p.location.trim().toLowerCase();
    if (res && res.commune.toLowerCase() === loc) localisation = "Convenable";
    else if (residences.some((r) => r.commune.toLowerCase() === loc)) localisation = "Recherchée";
    else localisation = "Incompatible";
  }

  const matching = free.filter(
    (l) =>
      (!res || l.residenceId === res.id) &&
      (!p?.typology || l.typology === p.typology) &&
      (!p?.propertyType || l.propertyType === p.propertyType),
  );
  const minPrice = matching.length ? Math.min(...matching.map((l) => l.price)) : null;

  let budget: Verdicts["budget"] = "Non qualifié";
  if (p?.budget) {
    if (minPrice == null) budget = res || p.typology ? "Incompatible" : "Non qualifié";
    else if (p.budget >= minPrice) budget = "Compatible";
    else if (p.budget >= minPrice * 0.9) budget = "Proche";
    else budget = "Incompatible";
  } else if (res || p?.typology) budget = "Inconnu";

  const totalSameScope = lots.filter(
    (l) => (!res || l.residenceId === res.id) && (!p?.typology || l.typology === p.typology),
  ).length;

  return {
    residence, typologie, localisation, budget,
    matchingLots: matching.length, minPrice,
    stockLine: `${matching.length} disponible(s) sur ${totalSameScope}`,
  };
}

export const verdictTone = (v: string) =>
  ["Compatible", "Disponible", "Convenable"].includes(v) ? "ok"
  : ["Proche", "Définie", "Recherchée"].includes(v) ? "warn"
  : v === "Incompatible" ? "bad" : "muted";
