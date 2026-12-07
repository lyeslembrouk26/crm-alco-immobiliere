import type { Contact } from "@/db/schema";
import type { Verdicts } from "./stock";

export type Suggestion = { tone: "info" | "warn" | "ok"; text: string; action?: string };

/** Prochaine action conseillée selon l'état de la fiche (moteur de règles) */
export function suggestNext(c: Contact, v: Verdicts, ctx: { docs: string[]; nextRdv?: Date | null; openTasks: number; daysSinceContact: number }): Suggestion[] {
  const s: Suggestion[] = [];
  if (!c.phone && !c.email) s.push({ tone: "warn", text: "Aucun moyen de contact : compléter téléphone ou email." });
  else if (!c.email) s.push({ tone: "info", text: "Email manquant : le demander au prochain échange pour envoyer le mail de bienvenue.", action: "email" });
  if (c.stage === "lead" && ctx.daysSinceContact >= 1) s.push({ tone: "warn", text: "Lead non qualifié : passer un premier appel de qualification.", action: "call" });
  if (v.residence === "Non qualifié") s.push({ tone: "info", text: "Résidence d'intérêt inconnue : présenter les programmes disponibles." });
  if (v.budget === "Inconnu" || v.budget === "Non qualifié") s.push({ tone: "info", text: "Budget à qualifier avant de proposer un lot." });
  if (v.budget === "Proche") s.push({ tone: "ok", text: "Budget proche du prix catalogue : étudier une remise ou un échéancier." });
  if (v.budget === "Incompatible" || v.typologie === "Incompatible") s.push({ tone: "warn", text: "Besoin non couvert par le stock : proposer une typologie ou une résidence alternative." });
  if (["sql", "opportunite"].includes(c.stage) && !ctx.nextRdv) s.push({ tone: "ok", text: "Prospect qualifié sans RDV : planifier une visite en sales center.", action: "rdv" });
  if (["opportunite", "reservataire"].includes(c.stage) && !ctx.docs.includes("identite")) s.push({ tone: "warn", text: "Pièce d'identité manquante pour constituer le dossier." });
  if (c.stage === "reservataire" && !ctx.docs.includes("financier")) s.push({ tone: "warn", text: "Justificatifs financiers à collecter avant contrat." });
  if (c.stage === "opportunite" && v.matchingLots > 0) s.push({ tone: "ok", text: `${v.matchingLots} lot(s) correspondent : poser une option bloquante de 7 jours.` });
  if (ctx.daysSinceContact > 14 && !["client", "perdu"].includes(c.stage)) s.push({ tone: "warn", text: `Aucun contact depuis ${ctx.daysSinceContact} jours : relancer par WhatsApp.`, action: "whatsapp" });
  if (!ctx.openTasks && !["client", "perdu"].includes(c.stage)) s.push({ tone: "info", text: "Aucune relance programmée : créer une tâche de suivi." });
  if (!s.length) s.push({ tone: "ok", text: "Dossier à jour. Maintenir le contact selon le calendrier prévu." });
  return s.slice(0, 4);
}
