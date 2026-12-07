import "server-only";
import { cache } from "react";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { COMPANY } from "./constants";

export type CompanySettings = {
  name: string; nameAr: string; legalName: string; tagline: string; address: string; phone: string; email: string; website: string;
  rc: string; nif: string; nis: string; ai: string; bank: string; rib: string; agrement: string;
};
export type RulesSettings = {
  optionDays: number;            // durée d'une option bloquante
  optionReminderHours: number;   // alerte avant expiration
  discountApprovalPct: number;   // au-delà : validation direction
  commissionPct: number;         // commission commerciale par défaut
  slaFirstContactHours: number;  // délai max avant premier contact
  assignmentMode: "charge" | "tour";
  proposalValidityDays: number;
  fundsCallDays: number;         // délai de paiement d'un appel de fonds
  debtRatio: number;             // taux d'endettement max (simulateur)
  defaultRate: number;           // taux bancaire par défaut (simulateur)
  defaultYears: number;
};
export type PlanStep = { key: string; label: string; pct: number; phaseKey: string };
export type Phase = { key: string; label: string };
/** loginImage / loginCaption / loginWordmark : page de connexion (vide = valeurs par défaut de la marque) */
export type BrandingSettings = { logo: string; logoDark: string; loginImage: string; loginCaption: string; loginWordmark: string };

export const DEFAULT_COMPANY: CompanySettings = {
  name: COMPANY, nameAr: "أملاك للترقية العقارية", legalName: "ALCO AMLAK Promotion Immobilière", tagline: "Promotion immobilière",
  address: "Ouled Fayet, Alger", phone: "", email: "", website: "", rc: "", nif: "", nis: "", ai: "", bank: "", rib: "", agrement: "",
};
export const DEFAULT_RULES: RulesSettings = {
  optionDays: 7, optionReminderHours: 24, discountApprovalPct: 3, commissionPct: 1, slaFirstContactHours: 24,
  assignmentMode: "charge", proposalValidityDays: 15, fundsCallDays: 15, debtRatio: 30, defaultRate: 6.5, defaultYears: 20,
};
/** Phases de chantier (VSP) — les appels de fonds sont rattachés à ces phases */
export const DEFAULT_PHASES: Phase[] = [
  { key: "signature", label: "Signature du contrat" },
  { key: "fondations", label: "Achèvement des fondations" },
  { key: "gros_oeuvre", label: "Achèvement du gros œuvre" },
  { key: "hors_eau", label: "Mise hors d'eau / hors d'air" },
  { key: "finitions", label: "Achèvement des finitions" },
  { key: "livraison", label: "Remise des clés" },
];
/** Échéancier type indicatif (5 à 6 tranches selon l'avancement) — modifiable */
export const DEFAULT_PLAN: PlanStep[] = [
  { key: "t1", label: "Acompte à la signature", pct: 20, phaseKey: "signature" },
  { key: "t2", label: "Achèvement des fondations", pct: 15, phaseKey: "fondations" },
  { key: "t3", label: "Achèvement du gros œuvre", pct: 25, phaseKey: "gros_oeuvre" },
  { key: "t4", label: "Mise hors d'eau / hors d'air", pct: 15, phaseKey: "hors_eau" },
  { key: "t5", label: "Achèvement des finitions", pct: 15, phaseKey: "finitions" },
  { key: "t6", label: "Solde à la remise des clés", pct: 10, phaseKey: "livraison" },
];
const DEFAULTS = {
  company: DEFAULT_COMPANY, rules: DEFAULT_RULES, phases: DEFAULT_PHASES, plan: DEFAULT_PLAN, branding: { logo: "", logoDark: "", loginImage: "", loginCaption: "", loginWordmark: "" },
};
export type SettingsMap = typeof DEFAULTS;

/** Tous les paramètres, fusionnés avec les valeurs par défaut (mis en cache par requête) */
export const getSettings = cache(async (): Promise<SettingsMap> => {
  const rows = await db.select().from(settings);
  const m = new Map(rows.map((r) => [r.key, r.value]));
  return {
    company: { ...DEFAULT_COMPANY, ...((m.get("company") as object) ?? {}) },
    rules: { ...DEFAULT_RULES, ...((m.get("rules") as object) ?? {}) },
    phases: (m.get("phases") as Phase[] | undefined)?.length ? (m.get("phases") as Phase[]) : DEFAULT_PHASES,
    plan: (m.get("plan") as PlanStep[] | undefined)?.length ? (m.get("plan") as PlanStep[]) : DEFAULT_PLAN,
    branding: { ...DEFAULTS.branding, ...((m.get("branding") as object) ?? {}) },
  };
});

export async function saveSetting<K extends keyof SettingsMap>(key: K, value: SettingsMap[K]) {
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}
