import { STAGES } from "./constants";
import { oneOf, parseId, parseNum } from "./params";
import { and, asc, desc, eq, gte, ilike, isNotNull, isNull, lte, or, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { contacts } from "@/db/schema";
import type { User } from "@/db/schema";
import { can } from "./permissions";

export type ListParams = Record<string, string | undefined>;

export function contactWhere(p: ListParams, u: User, isClient: boolean | null) {
  const w: (SQL | undefined)[] = [];
  if (isClient !== null) w.push(eq(contacts.isClient, isClient));
  w.push(p.archived === "1" ? isNotNull(contacts.archivedAt) : isNull(contacts.archivedAt));
  if (!can(u, "seeAllContacts")) w.push(or(eq(contacts.commercialId, u.id), isNull(contacts.commercialId)));
  if (p.q) {
    const q = `%${p.q.trim()}%`;
    w.push(or(ilike(contacts.lastName, q), ilike(contacts.firstName, q), ilike(contacts.email, q), ilike(contacts.phone, q), ilike(contacts.phoneNorm, `%${p.q.replace(/\D/g, "") || "§"}%`), ilike(contacts.ref, q), ilike(contacts.clientRef, q)));
  }
  // Valeurs d'URL contrôlées : un filtre invalide est simplement ignoré
  const commercial = parseId(p.commercial), residence = parseId(p.residence), campaign = parseId(p.campaign), partner = parseId(p.partner);
  const stage = oneOf(p.stage, STAGES.map((s) => s.key)), temperature = oneOf(p.temperature, ["froid", "moyen", "chaud"] as const);
  const bmin = parseNum(p.bmin), bmax = parseNum(p.bmax);
  if (p.commercial === "none") w.push(isNull(contacts.commercialId));
  else if (commercial) w.push(eq(contacts.commercialId, commercial));
  if (residence) w.push(eq(contacts.residenceId, residence));
  if (p.source) w.push(eq(contacts.source, p.source));
  if (campaign) w.push(eq(contacts.campaignId, campaign));
  if (partner) w.push(eq(contacts.partnerId, partner));
  if (stage) w.push(eq(contacts.stage, stage));
  if (p.priority) w.push(eq(contacts.priority, p.priority));
  if (temperature) w.push(eq(contacts.temperature, temperature));
  if (p.sla === "1") w.push(isNull(contacts.firstContactAt));
  if (bmin != null) w.push(gte(contacts.budget, Math.round(bmin * 1_000_000)));
  if (bmax != null) w.push(lte(contacts.budget, Math.round(bmax * 1_000_000)));
  return and(...w);
}

const SORTS = {
  nom: contacts.lastName, budget: contacts.budget, source: contacts.source, etape: contacts.stage,
  date: contacts.createdAt, interaction: contacts.lastInteractionAt, score: contacts.score,
} as const;

export function contactOrder(p: ListParams, commercialCol?: AnyPgColumn) {
  const col = p.sort === "commercial" && commercialCol ? commercialCol : SORTS[(p.sort as keyof typeof SORTS) ?? "date"] ?? contacts.createdAt;
  return p.dir === "asc" ? asc(col) : desc(col);
}
