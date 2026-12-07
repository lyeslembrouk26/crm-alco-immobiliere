import type { Contact } from "@/db/schema";
import type { Verdicts } from "./stock";
import { stageOf } from "./constants";

export type ScoreInput = {
  contact: Contact;
  verdicts: Verdicts;
  docCategories: string[];
  activities30d: number;
  hasVisit: boolean;
  hasRdv: boolean;
};

export type ScoreResult = {
  score: number;
  level: "COLD" | "WARM" | "HOT";
  priority: "Haute" | "Moyen" | "Basse";
  breakdown: Record<string, number>;
  penalty: number;
  rules: { label: string; points: number }[];
  qualification: string;
};

const STAGE_PTS: Record<string, number> = { lead: 3, mql: 8, sql: 13, opportunite: 18, reservataire: 23, client: 25, perdu: 0 };
const FIN_PTS: Record<string, number> = { autofinancement: 12, credit_apport: 9, credit_envisage: 5, credit_sans_apport: 4, inconnu: 0 };
const HORIZON_PTS: Record<string, number> = { moins_1_mois: 11, "2_6_mois": 8, "6_12_mois": 5, "12_18_mois": 3, plus_18_mois: 1, abandonne: 0 };

export const COMPONENTS = [
  { key: "profil", label: "Profil & Pièces", max: 20 },
  { key: "interet", label: "Intérêt & Étape", max: 25 },
  { key: "financier", label: "Financier", max: 20 },
  { key: "urgence", label: "Urgence", max: 15 },
  { key: "activite", label: "Activité", max: 15 },
  { key: "surMesure", label: "Sur mesure", max: 5 },
] as const;

export function computeScore(i: ScoreInput): ScoreResult {
  const c = i.contact;
  const rules: { label: string; points: number }[] = [];
  const add = (label: string, points: number) => { if (points) rules.push({ label, points }); return points; };

  let profil = 0;
  profil += add("Téléphone renseigné", c.phone ? 3 : 0);
  profil += add("Email renseigné", c.email ? 3 : 0);
  profil += add("Persona identifié", c.persona ? 2 : 0);
  profil += add("Activité / situation renseignée", c.activity || c.familySituation ? 2 : 0);
  profil += add("Pièce d'identité fournie", i.docCategories.includes("identite") ? 5 : 0);
  profil += add("Justificatif financier fourni", i.docCategories.includes("financier") ? 5 : 0);
  profil = Math.min(profil, 20);

  let interet = add(`Étape ${stageOf(c.stage).label}`, STAGE_PTS[c.stage] ?? 0);
  interet += add("Résidence d'intérêt définie", c.residenceId ? 2 : 0);
  interet = Math.min(interet, 25);

  let financier = add("Mode de financement", FIN_PTS[c.financing] ?? 0);
  financier += add("Budget connu", c.budget ? 4 : 0);
  financier += add("Budget compatible avec le stock", i.verdicts.budget === "Compatible" ? 4 : i.verdicts.budget === "Proche" ? 2 : 0);
  financier = Math.min(financier, 20);

  let urgence = add("Horizon d'achat", HORIZON_PTS[c.purchaseHorizon] ?? 0);
  urgence += add("Température", c.temperature === "chaud" ? 4 : c.temperature === "moyen" ? 2 : 0);
  urgence = Math.min(urgence, 15);

  let activite = add("Interactions sur 30 jours", Math.min(i.activities30d * 2, 8));
  activite += add("Visite en sales center", i.hasVisit ? 4 : 0);
  activite += add("RDV planifié ou honoré", i.hasRdv ? 3 : 0);
  activite = Math.min(activite, 15);

  const surMesure = Math.max(0, Math.min(c.customBonus ?? 0, 5));
  add("Bonus sur mesure", surMesure);

  let penalty = 0;
  const pen = (cond: boolean, label: string, pts: number) => { if (cond) { penalty += pts; rules.push({ label, points: -pts }); } };
  pen(i.verdicts.localisation === "Incompatible", "Hors zone recherchée", 10);
  pen(i.verdicts.budget === "Incompatible", "Budget clairement incompatible", 8);
  pen(i.verdicts.residence === "Incompatible", "Plus de stock dans la résidence souhaitée", 5);
  pen(i.verdicts.typologie === "Incompatible", "Typologie indisponible", 5);
  pen(c.purchaseHorizon === "abandonne", "Projet abandonné", 15);
  const last = c.lastInteractionAt ?? c.createdAt;
  pen(Date.now() - new Date(last).getTime() > 30 * 864e5, "Aucune interaction depuis 30 jours", 5);

  const breakdown = { profil, interet, financier, urgence, activite, surMesure };
  const raw = profil + interet + financier + urgence + activite + surMesure - penalty;
  const score = Math.max(0, Math.min(100, raw));
  const level = score >= 70 ? "HOT" : score >= 40 ? "WARM" : "COLD";
  const priority = score >= 70 ? "Haute" : score >= 40 ? "Moyen" : "Basse";
  const qualification = score >= 40 ? "MQL" : "À développer";
  return { score, level, priority, breakdown, penalty, rules, qualification };
}
