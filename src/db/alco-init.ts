import "dotenv/config";
import bcrypt from "bcryptjs";
import { readFileSync } from "fs";
import path from "path";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { count, eq, inArray, notInArray, sql } from "drizzle-orm";
import * as s from "./schema";
import { DEFAULT_REFERENTIALS } from "../lib/constants";
import { normPhone } from "../lib/format";
import { computeScore } from "../lib/scoring";
import { computeVerdicts } from "../lib/stock";
import { PHASES, PLAN, TEMPLATES } from "./base-data";

/**
 * Mise en service ALCO (données réelles) — npm run db:alco
 *
 * Première exécution (une seule fois, repère « alco_init » dans les paramètres) :
 *   1. supprime toutes les données de démonstration (prospects, ventes, résidences fictives, comptes de démo…) ;
 *   2. crée les comptes de l'équipe (mot de passe collectif ALCO2027, à changer à la première connexion) ;
 *   3. crée les résidences Soléane, Océane, Auréane (Ouled Fayet) et les lots communiqués ;
 *   4. importe les 828 prospects de l'ancien CRM (export « Prospects par commercial »).
 * Exécutions suivantes (chaque déploiement) : ajoute seulement les comptes manquants, ne touche à aucune donnée.
 */
const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL, options: `-c timezone=${process.env.APP_TIMEZONE || "Africa/Algiers"}` });
const db = drizzle(pool, { schema: s });

const DEFAULT_PASSWORD = "ALCO2027";
type Role = (typeof s.roleEnum.enumValues)[number];
const TEAM: { name: string; email: string; role: Role; phone?: string; aliases?: string[] }[] = [
  { name: "Riad Birik Chaouch", email: "r.birikchaouch@alcoimmobiliere.com", role: "admin", aliases: ["Riad BC"] },
  { name: "Amina Amrane", email: "a.amrane@alcoimmobiliere.com", role: "admin", phone: "0560 13 73 64", aliases: ["AMINA AMRANE"] },
  { name: "Lyes Lembrouk", email: "l.lembrouk@alcoimmobiliere.com", role: "admin" },
  { name: "Racha Rebiai", email: "r.rebiai@alcoimmobiliere.com", role: "marketing" },
  { name: "Salim Said", email: "s.said@alcoimmobiliere.com", role: "marketing" },
  { name: "Aicha Benadjaoud", email: "a.benadjaoud@alcoimmobiliere.com", role: "commercial", phone: "0561 63 23 30", aliases: ["Aicha BENADJAOUD"] },
  { name: "Amina Mettai", email: "a.mettai@alcoimmobiliere.com", role: "commercial", phone: "0560 43 50 59", aliases: ["Amina METTAI"] },
  { name: "Ibtissem Belkadi", email: "i.belkadi@alcoimmobiliere.com", role: "commercial", phone: "0560 20 45 58", aliases: ["Ibtissem BELKADI"] },
  { name: "Malik Menadi", email: "m.menadi@alcoimmobiliere.com", role: "commercial", phone: "0560 25 11 80", aliases: ["Malik MENADI"] },
  { name: "Nour Sirtoual", email: "n.sirtoual@alcoimmobiliere.com", role: "commercial", phone: "0560 14 24 80", aliases: ["Nour SIRTOUAL"] },
  { name: "Said Mentouri", email: "s.mentouri@alcoimmobiliere.com", role: "commercial", phone: "0560 26 32 33", aliases: ["Said MENTOURI"] },
  { name: "Sihem Harfouche", email: "s.harfouche@alcoimmobiliere.com", role: "commercial", phone: "0560 03 76 18", aliases: ["Sihem HARFOUCHE"] },
  { name: "Zina Smail", email: "z.smail@alcoimmobiliere.com", role: "commercial", phone: "0560 87 56 04", aliases: ["Zina Smail"] },
];

const SOLEANE = `Résidence Soléane — Ouled Fayet, face au Parc Dounia. Signée Amlak en partenariat avec Alco Immobilière.
292 appartements · superficie totale 7 141 m² · RDC + 13 étages + attique · blocs A1, A2, B1, B2, C1, C2 · 2 ascenseurs par palier · 3 niveaux de parking en sous-sol.
Simplex F3 à F7, duplex F4 à F8 (dont souplex). Bloc A : vue galerie marchande, orientation Sud-Nord. Bloc B : vue esplanade, Est-Ouest. Bloc C : vue esplanade, Nord, 3 appartements par palier.
Prestations : séparation jour / nuit, cuisine semi-équipée, suite parentale, isolation phonique et thermique, chauffage centralisé, menuiseries aluminium à volets électriques, porte blindée, détection incendie, bâche à eau, digicode, poste de garde, gardiennage 24 h/24 et télésurveillance, espaces verts, aires de jeux, salle de sport.
Vente sur plan · livraison 36 mois.`;
const AUREANE = `Résidence Auréane — Ouled Fayet. Signée Amlak en partenariat avec Alco Immobilière.
132 appartements · RDC + 12 étages · blocs G et H · 2 ascenseurs par palier · 3 niveaux de parking en sous-sol.
Simplex F3, F4, F5 et quadruplex F6 à F9 au dernier niveau. Superficies susceptibles d'évoluer à la sortie de l'EDD.
Prestations : séparation jour / nuit, cuisine semi-équipée (éléments, four, plaque, hotte), suite parentale, chauffage et climatisation centralisés, menuiseries aluminium à volets électriques, porte blindée, détection incendie, bâche à eau, digicode, poste de garde, gardiennage 24 h/24, espaces verts.
Vente sur plan · livraison 36 mois à partir d'août 2026.`;
const OCEANE = `Résidence Océane — Ouled Fayet. Signée Amlak en partenariat avec Alco Immobilière.
Appartements F3, F4, F5 et duplex · 2 ascenseurs par palier.
Prestations : isolation phonique et thermique renforcée, chauffage et climatisation centralisés, menuiseries aluminium à volets électriques, porte blindée, détection incendie, bâche à eau.`;

const RESIDENCES = [
  { name: "Résidence Soléane", short: "Soléane", code: "SOL", progress: 65, description: SOLEANE, worksStartDate: null, deliveryDate: null },
  { name: "Résidence Océane", short: "Océane", code: "OCE", progress: 0, description: OCEANE, worksStartDate: null, deliveryDate: null },
  { name: "Résidence Auréane", short: "Auréane", code: "AUR", progress: 2, description: AUREANE, worksStartDate: "2026-08-01", deliveryDate: "2029-08-01" },
];

/** Lots communiqués (prix TTC catalogue ; prix remisé indiqué en note) */
const LOTS = [
  { res: "AUR", numero: "55", building: "G", code: "F5G01", typology: "F5", floor: 10, surface: 153.07, m2: 330000, price: 50513100, m2r: 315000, remise: 48217050 },
  { res: "SOL", numero: "115", building: "C2", code: "F6T01SPLX", typology: "F6 Simplex", floor: 13, surface: 226.73, m2: 460000, price: 104295800, m2r: 440000, remise: 99761200 },
  { res: "SOL", numero: "117", building: "C2", code: "F8T01DPLX", typology: "F8 Duplex", floor: 14, floorLabel: "Attique 1", surface: 461.92, m2: 435000, price: 200935200, m2r: 380000, remise: 175529600 },
  { res: "SOL", numero: "100", building: "C2", code: "F4T03", typology: "F4", floor: 8, surface: 121.91, m2: 420000, price: 51202200, m2r: 410000, remise: 49983100 },
  { res: "SOL", numero: "54", building: "A1", code: "F4T01 DPLX", typology: "F4 Duplex", floor: 13, surface: 173.08, m2: 430000, price: 74424400, m2r: 430000, remise: 74424400 },
];

type Row = { stage: string; name: string; ref: string; phone: string; budget: string | null; commercial: string; residence: string; temperature: string; next: string | null; last: string | null };

const STAGE: Record<string, (typeof s.stageEnum.enumValues)[number]> = { Lead: "lead", MQL: "mql", SQL: "sql", "Opportunité": "opportunite", "Réservataire": "reservataire", Client: "client", Perdu: "perdu" };
const TEMP: Record<string, (typeof s.temperatureEnum.enumValues)[number]> = { Froid: "froid", "Tiède": "moyen", Chaud: "chaud" };
const IMPORT_DAY = new Date("2026-12-16T12:00:00+01:00");

function lastInteraction(v: string | null) {
  if (!v) return null;
  if (/aujourd/i.test(v)) return IMPORT_DAY;
  if (/^hier/i.test(v)) return new Date(IMPORT_DAY.getTime() - 864e5);
  const m = v.match(/(\d+)\s*j/);
  return m ? new Date(IMPORT_DAY.getTime() - Number(m[1]) * 864e5) : null;
}
function splitName(full: string) {
  const parts = full.replace(/\s+/g, " ").trim().split(" ");
  return parts.length > 1 ? { lastName: parts[0], firstName: parts.slice(1).join(" ") } : { lastName: parts[0] || "Sans nom", firstName: "" };
}
function parseNext(v: string | null) {
  if (!v) return null;
  const m = v.match(/^(.*?)\s*Pour le\s*:\s*(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}:\d{2}))?/);
  if (!m) return { title: v.slice(0, 200), dueAt: IMPORT_DAY };
  return { title: m[1].trim() || "Relance", dueAt: new Date(`${m[2]}T${(m[3] ?? "09:00").padStart(5, "0")}:00+01:00`) };
}

async function ensureAccounts(hash: string) {
  const existing = await db.select({ email: s.users.email }).from(s.users);
  const have = new Set(existing.map((u) => u.email));
  const missing = TEAM.filter((t) => !have.has(t.email));
  if (missing.length) {
    await db.insert(s.users).values(missing.map((t) => ({ name: t.name, email: t.email, role: t.role, phone: t.phone ?? "", passwordHash: hash, mustChangePassword: true })));
  }
  return missing.length;
}

async function main() {
  const hash = await bcrypt.hash(DEFAULT_PASSWORD, 10);
  await db.insert(s.referentials).values(Object.entries(DEFAULT_REFERENTIALS).flatMap(([kind, labels]) => labels.map((label, i) => ({ kind, label, sortOrder: i })))).onConflictDoNothing();

  const [done] = await db.select().from(s.settings).where(eq(s.settings.key, "alco_init"));
  if (done) {
    const n = await ensureAccounts(hash);
    console.log(`ℹ Mise en service ALCO déjà effectuée — ${n} compte(s) ajouté(s), aucune donnée modifiée.`);
    return;
  }

  // 1. Suppression de toutes les données de démonstration
  await db.execute(sql`TRUNCATE contacts, projects, activities, visits, documents, tasks, appointments, events, score_history, reservations, sales, installments, payments,
    tickets, ticket_comments, targets, waitlist, notifications, audit_logs, campaigns, partners, lots, price_history, residence_phases, residences, sales_centers, user_activity, counters
    RESTART IDENTITY CASCADE`);
  await db.delete(s.users).where(notInArray(s.users.email, TEAM.map((t) => t.email)));
  await db.delete(s.referentials).where(sql`kind = 'commune' AND label NOT IN ('Ouled Fayet')`);
  await db.insert(s.settings).values([
    { key: "plan", value: PLAN },
    { key: "company", value: {
      name: "ALCO Immobilière", nameAr: "أملاك للترقية العقارية", legalName: "ALCO AMLAK Promotion Immobilière", tagline: "Promotion immobilière",
      address: "Ouled Fayet, Alger", phone: "", email: "", website: "https://alcoimmobiliere.com", rc: "", nif: "", nis: "", ai: "", bank: "", rib: "", agrement: "",
    } },
  ]).onConflictDoNothing();
  const [{ n: nTpl }] = await db.select({ n: count() }).from(s.templates);
  if (!Number(nTpl)) await db.insert(s.templates).values(TEMPLATES);

  // 2. Comptes de l'équipe
  await ensureAccounts(hash);
  const team = await db.select().from(s.users);
  const byAlias = new Map<string, number>();
  for (const t of TEAM) {
    const id = team.find((u) => u.email === t.email)!.id;
    byAlias.set(t.name.toLowerCase(), id);
    for (const a of t.aliases ?? []) byAlias.set(a.toLowerCase(), id);
  }

  // 3. Sales center, résidences, phases, lots
  const [center] = await db.insert(s.salesCenters).values({ name: "Sales center Ouled Fayet", address: "Ouled Fayet, Alger", mapsUrl: "https://maps.google.com/?q=Ouled+Fayet+Alger" }).returning();
  const resIds = new Map<string, number>();
  for (const r of RESIDENCES) {
    const [row] = await db.insert(s.residences).values({
      name: r.name, code: r.code, commune: "Ouled Fayet", wilaya: "Alger", address: "Ouled Fayet, Alger", description: r.description, progress: r.progress,
      worksStartDate: r.worksStartDate, deliveryDate: r.deliveryDate, salesCenterId: center.id,
    }).returning();
    resIds.set(r.code, row.id);
    resIds.set(r.short.toLowerCase(), row.id);
    await db.insert(s.residencePhases).values(PHASES.map((phaseKey) => ({ residenceId: row.id, phaseKey })));
  }
  await db.insert(s.lots).values(LOTS.map((l) => ({
    residenceId: resIds.get(l.res)!, numero: l.numero, building: l.building, propertyType: "Appartement", typology: l.typology, surface: String(l.surface), floor: l.floor,
    price: l.price, status: "libre" as const,
    notes: [`Code plan ${l.code}`, l.floorLabel ?? "", `Prix m² ${l.m2.toLocaleString("fr-FR")} DA`, l.remise !== l.price ? `Prix remisé ${l.remise.toLocaleString("fr-FR")} DA (${l.m2r.toLocaleString("fr-FR")} DA/m²)` : ""].filter(Boolean).join(" · "),
  })));

  // 4. Prospects de l'ancien CRM
  const rows: Row[] = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/db/data/alco-prospects.json"), "utf8"));
  let maxSeq = 0, tasksN = 0;
  // Date de création estimée : un prospect n'a pu être créé qu'avant la dernière activité de tous les prospects créés après lui
  // (références chronologiques) → minimum glissant des dernières activités, en partant des références les plus récentes.
  const seqOf = (r: Row) => Number(r.ref.split("-").pop());
  const created = new Map<string, Date>();
  let floor = IMPORT_DAY;
  for (const r of [...rows].sort((a, b) => seqOf(b) - seqOf(a))) {
    const l = lastInteraction(r.last);
    if (l && l < floor) floor = l;
    created.set(r.ref, floor);
  }
  for (const r of rows) {
    const seq = Number(r.ref.split("-").pop());
    if (seq > maxSeq) maxSeq = seq;
    const { lastName, firstName } = splitName(r.name);
    const last = lastInteraction(r.last);
    const budget = r.budget && /\d/.test(r.budget) ? Number(r.budget.replace(/\D/g, "")) || null : null;
    const residenceId = resIds.get((r.residence ?? "").toLowerCase()) ?? null;
    const commercialId = byAlias.get((r.commercial ?? "").toLowerCase()) ?? null;
    const stage = STAGE[r.stage] ?? "lead";
    const [c] = await db.insert(s.contacts).values({
      ref: r.ref, lastName, firstName, phone: r.phone, phoneNorm: normPhone(r.phone), stage, commercialId,
      temperature: TEMP[r.temperature] ?? "froid", budget, residenceId, origin: "import", source: "",
      isClient: stage === "client", convertedAt: stage === "client" ? IMPORT_DAY : null,
      histCommercial: commercialId ? "" : r.commercial === "Non affecté" ? "" : r.commercial,
      lastInteractionAt: last, firstContactAt: last,
      // pas d'alerte « premier contact en retard » pour l'historique importé
      slaNotifiedAt: last ? null : IMPORT_DAY,
      createdAt: created.get(r.ref) ?? IMPORT_DAY, updatedAt: IMPORT_DAY,
    }).returning();
    await db.insert(s.projects).values({ contactId: c.id, isPrimary: true, propertyType: "Appartement", residenceId, budget, location: "Ouled Fayet",
      otherCriteria: r.residence === "Tour Solem" ? "Intérêt : Tour Solem" : "" });
    await db.insert(s.events).values({ contactId: c.id, kind: "import", label: `Importé depuis l'ancien CRM (${r.ref}${r.commercial && !commercialId && r.commercial !== "Non affecté" ? ` · commercial : ${r.commercial}` : ""})` });
    const nx = parseNext(r.next);
    if (nx) {
      await db.insert(s.tasks).values({ contactId: c.id, title: nx.title, kind: /visite/i.test(nx.title) ? "rappel" : "relance", dueAt: nx.dueAt,
        assignedToId: commercialId, notifiedAt: nx.dueAt < IMPORT_DAY ? IMPORT_DAY : null });
      tasksN++;
    }
  }
  await db.insert(s.counters).values({ key: "LEAD-2026", value: maxSeq }).onConflictDoUpdate({ target: s.counters.key, set: { value: maxSeq } });

  // Clients importés : référence client
  const clients = await db.select().from(s.contacts).where(eq(s.contacts.isClient, true));
  let cli = 0;
  for (const c of clients) await db.update(s.contacts).set({ clientRef: `CLI-2026-${String(++cli).padStart(6, "0")}` }).where(eq(s.contacts.id, c.id));
  if (cli) await db.insert(s.counters).values({ key: "CLI-2026", value: cli });

  // Scoring initial
  const [all, prj, lotsNow, resNow] = await Promise.all([db.select().from(s.contacts), db.select().from(s.projects), db.select().from(s.lots), db.select().from(s.residences)]);
  for (const c of all) {
    const v = computeVerdicts(prj.find((p) => p.contactId === c.id), lotsNow, resNow);
    const sc = computeScore({ contact: c, verdicts: v, docCategories: [], activities30d: c.lastInteractionAt && c.lastInteractionAt > new Date(IMPORT_DAY.getTime() - 30 * 864e5) ? 1 : 0, hasVisit: false, hasRdv: false });
    await db.update(s.contacts).set({ score: sc.score, scoreLevel: sc.level, priority: sc.priority, scoredAt: new Date() }).where(eq(s.contacts.id, c.id));
  }

  await db.insert(s.settings).values({ key: "alco_init", value: { at: new Date().toISOString(), prospects: rows.length } });
  const [{ n }] = await db.select({ n: count() }).from(s.contacts).where(inArray(s.contacts.stage, ["lead", "mql", "sql"]));
  console.log(`✓ Mise en service ALCO : ${TEAM.length} comptes (mot de passe initial ${DEFAULT_PASSWORD}), 3 résidences, ${LOTS.length} lots, ${rows.length} prospects (${n} actifs), ${tasksN} tâche(s) reprise(s).`);
}

main().then(() => pool.end()).catch(async (e) => { console.error(e); await pool.end(); process.exit(1); });
