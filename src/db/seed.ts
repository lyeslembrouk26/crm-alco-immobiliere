import "dotenv/config";
import bcrypt from "bcryptjs";
import { copyFile, mkdir } from "fs/promises";
import path from "path";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { count, eq, sql } from "drizzle-orm";
import * as s from "./schema";
import { DEFAULT_REFERENTIALS } from "../lib/constants";
import { computeVerdicts } from "../lib/stock";
import { computeScore } from "../lib/scoring";
import { splitAmounts } from "../lib/sales";

/**
 * Initialisation :
 *   npm run db:seed   → compte administrateur, référentiels, paramètres et modèles de messages (base vierge)
 *   npm run db:demo   → + jeu de démonstration complet (uniquement sur une base sans prospects)
 */
const DEMO = process.argv.includes("--demo");
const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL, options: `-c timezone=${process.env.APP_TIMEZONE || "Africa/Algiers"}` });
const db = drizzle(pool, { schema: s });
type DB = typeof db;

const PLAN = [
  { key: "t1", label: "Acompte à la signature", pct: 20, phaseKey: "signature" },
  { key: "t2", label: "Achèvement des fondations", pct: 15, phaseKey: "fondations" },
  { key: "t3", label: "Achèvement du gros œuvre", pct: 25, phaseKey: "gros_oeuvre" },
  { key: "t4", label: "Mise hors d'eau / hors d'air", pct: 15, phaseKey: "hors_eau" },
  { key: "t5", label: "Achèvement des finitions", pct: 15, phaseKey: "finitions" },
  { key: "t6", label: "Solde à la remise des clés", pct: 10, phaseKey: "livraison" },
];
const PHASES = ["signature", "fondations", "gros_oeuvre", "hors_eau", "finitions", "livraison"];

const TEMPLATES = [
  { name: "Bienvenue — premier contact", channel: "whatsapp", subject: "", body: "Bonjour {civilite} {nom}, je suis {commercial} de {societe}. Merci pour l'intérêt que vous portez à la {residence}. Quand pouvons-nous échanger quelques minutes pour mieux comprendre votre projet ?" },
  { name: "Confirmation de rendez-vous", channel: "whatsapp", subject: "", body: "Bonjour {prenom}, je vous confirme notre rendez-vous le {date_rdv} au {sales_center} ({adresse_sales_center}).\nItinéraire : {lien_maps}\nÀ très bientôt,\n{commercial} — {commercial_tel}" },
  { name: "Relance après visite", channel: "whatsapp", subject: "", body: "Bonjour {prenom}, merci encore pour votre visite. Avez-vous pu réfléchir au {typologie} de la {residence} ? Je reste disponible pour une simulation de financement ou une seconde visite." },
  { name: "Relance sans réponse", channel: "sms", subject: "", body: "{societe} : Bonjour {prenom}, nous avons essayé de vous joindre au sujet de votre projet immobilier. Rappelez-nous au {commercial_tel}." },
  { name: "Envoi de documentation", channel: "email", subject: "Votre documentation — {residence}", body: "Bonjour {civilite} {nom},\n\nComme convenu, vous trouverez ci-joint la documentation de la {residence} ainsi que les plans des appartements disponibles.\n\nJe reste à votre disposition pour organiser une visite de l'appartement témoin.\n\nBien cordialement,\n{commercial}\n{societe} — {telephone_societe}" },
  { name: "Rappel d'appel de fonds", channel: "email", subject: "Rappel — appel de fonds {residence}", body: "Bonjour {civilite} {nom},\n\nNous vous rappelons qu'un appel de fonds lié à l'avancement des travaux de la {residence} est en attente de règlement.\n\nNotre service administration des ventes reste à votre disposition pour toute question.\n\nCordialement,\n{societe}" },
  { name: "Félicitations pour votre acquisition", channel: "email", subject: "Bienvenue chez {societe}", body: "Bonjour {civilite} {nom},\n\nToute l'équipe de {societe} vous félicite pour l'acquisition de votre logement à la {residence}. Votre conseiller {commercial} reste votre interlocuteur privilégié.\n\nBien cordialement,\n{societe}" },
];

async function nextSeq(prefix: string, year: number) {
  const r = await db.execute(sql`INSERT INTO counters (key, value) VALUES (${`${prefix}-${year}`}, 1) ON CONFLICT (key) DO UPDATE SET value = counters.value + 1 RETURNING value`);
  return `${prefix}-${year}-${String((r.rows[0] as { value: number }).value).padStart(6, "0")}`;
}
const dayStr = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5);

async function base() {
  const adminEmail = (process.env.ADMIN_EMAIL || "admin@crm.local").trim().toLowerCase();
  const adminPass = process.env.ADMIN_PASSWORD || "Admin2026!";
  // Le compte administrateur initial n'est créé que si AUCUN administrateur n'existe :
  // relancer le seed (à chaque démarrage du conteneur) ne recrée jamais un accès connu.
  const [{ admins }] = await db.select({ admins: count() }).from(s.users).where(eq(s.users.role, "admin"));
  let adminCreated = false;
  if (!Number(admins)) {
    const r = await db.insert(s.users).values({
      name: "Administrateur", email: adminEmail, role: "admin", passwordHash: await bcrypt.hash(adminPass, 10),
      mustChangePassword: !DEMO, // en production, mot de passe à changer dès la première connexion
    }).onConflictDoNothing().returning({ id: s.users.id });
    adminCreated = r.length > 0;
  }
  for (const [kind, labels] of Object.entries(DEFAULT_REFERENTIALS)) {
    await db.insert(s.referentials).values(labels.map((label, i) => ({ kind, label, sortOrder: i }))).onConflictDoNothing();
  }
  await db.insert(s.settings).values([
    { key: "plan", value: PLAN },
    { key: "company", value: {
      name: process.env.COMPANY_NAME || "ALCO Immobilière", nameAr: "أملاك للترقية العقارية", legalName: process.env.COMPANY_LEGAL_NAME || "ALCO AMLAK Promotion Immobilière",
      tagline: "Promotion immobilière", address: "Ouled Fayet, Alger", phone: "", email: "", website: "", rc: "", nif: "", nis: "", ai: "", bank: "", rib: "", agrement: "",
    } },
  ]).onConflictDoNothing();
  const [{ n }] = await db.select({ n: count() }).from(s.templates);
  if (!Number(n)) await db.insert(s.templates).values(TEMPLATES);
  console.log(adminCreated ? `✓ Administrateur créé : ${adminEmail} (${DEMO ? `mot de passe : ${adminPass}` : "mot de passe : valeur de ADMIN_PASSWORD, à changer à la première connexion"})` : "ℹ Administrateur déjà présent : aucun compte créé");
  console.log("✓ Référentiels, échéancier type et modèles de messages prêts");
}

async function demo(db: DB) {
  const [{ n }] = await db.select({ n: count() }).from(s.contacts);
  if (Number(n) > 0) { console.log("ℹ La base contient déjà des prospects : données de démonstration non ajoutées."); return; }
  const pass = await bcrypt.hash("Demo2026!", 10);

  await db.insert(s.salesCenters).values([
    { name: "Sales center Ouled Fayet", address: "Route nationale n° 36, Ouled Fayet, Alger", mapsUrl: "https://maps.google.com/?q=Ouled+Fayet+Alger" },
    { name: "Bureau de vente Chéraga", address: "Boulevard Mohamed Boudiaf, Chéraga, Alger", mapsUrl: "https://maps.google.com/?q=Cheraga+Alger" },
  ]);
  const centers = await db.select().from(s.salesCenters);

  const resDefs = [
    { name: "Résidence Océane", code: "OCE", commune: "Ouled Fayet", progress: 62, start: daysAgo(540), delivery: daysAgo(-300), reached: 3 },
    { name: "Résidence Auréane", code: "AUR", commune: "Chéraga", progress: 30, start: daysAgo(260), delivery: daysAgo(-620), reached: 2 },
    { name: "Résidence Soléane", code: "SOL", commune: "Dely Ibrahim", progress: 92, start: daysAgo(900), delivery: daysAgo(-60), reached: 5 },
  ];
  for (const r of resDefs) {
    await db.insert(s.residences).values({
      name: r.name, code: r.code, commune: r.commune, wilaya: "Alger", address: `${r.commune}, Alger`, progress: r.progress,
      worksStartDate: dayStr(r.start), deliveryDate: dayStr(r.delivery), permitNumber: `PC 16/${r.code}/2024`,
      description: "Résidence fermée et sécurisée, parkings en sous-sol, espaces verts, finitions haut de gamme.",
      salesCenterId: centers[r.code === "AUR" ? 1 : 0].id,
    });
  }
  const res = await db.select().from(s.residences);
  // Visuel réel de la Résidence Océane pour la démonstration
  const oce = res.find((r) => r.code === "OCE");
  if (oce) {
    const dir = path.resolve(process.env.UPLOAD_DIR || "./uploads");
    const file = `res-${oce.id}-oceane.jpg`;
    try {
      await mkdir(dir, { recursive: true });
      await copyFile(path.resolve("public/brand/oceane.jpg"), path.join(dir, file));
      await db.update(s.residences).set({ imageName: file }).where(eq(s.residences.id, oce.id));
    } catch (e) { console.warn("Visuel Océane non copié :", (e as Error).message); }
  }
  for (const r of res) {
    const def = resDefs.find((d) => d.name === r.name)!;
    await db.insert(s.residencePhases).values(PHASES.map((k, i) => ({
      residenceId: r.id, phaseKey: k,
      plannedDate: dayStr(new Date(def.start.getTime() + i * 150 * 864e5)),
      reachedAt: i < def.reached ? dayStr(new Date(def.start.getTime() + i * 140 * 864e5)) : null,
    })));
  }

  const team = [
    { name: "Karim Benali", email: "karim@demo.dz", role: "commercial" as const, phone: "0550 10 20 30", residenceIds: [] as number[] },
    { name: "Sara Meziane", email: "sara@demo.dz", role: "commercial" as const, phone: "0550 11 22 33", residenceIds: [] },
    { name: "Yanis Haddad", email: "yanis@demo.dz", role: "commercial" as const, phone: "0550 44 55 66", residenceIds: [] },
    { name: "Nadia Ouali", email: "nadia@demo.dz", role: "hotesse" as const, phone: "", residenceIds: [] },
    { name: "Directeur Général", email: "dg@demo.dz", role: "directeur" as const, phone: "", residenceIds: [] },
    { name: "Responsable Marketing", email: "marketing@demo.dz", role: "marketing" as const, phone: "", residenceIds: [] },
    { name: "Samia ADV", email: "adv@demo.dz", role: "adv" as const, phone: "", residenceIds: [] },
    { name: "Rafik SAV", email: "sav@demo.dz", role: "sav" as const, phone: "", residenceIds: [] },
  ];
  await db.insert(s.users).values(team.map((t) => ({ ...t, passwordHash: pass }))).onConflictDoNothing();
  const allUsers = await db.select().from(s.users);
  const coms = allUsers.filter((u) => u.role === "commercial");
  const hostess = allUsers.find((u) => u.role === "hotesse")!;
  const adv = allUsers.find((u) => u.role === "adv")!;
  const savUser = allUsers.find((u) => u.role === "sav")!;

  // Lots : 2 blocs × 5 étages × 4 lots + parkings
  const typos = [
    { t: "F3", price: 18_500_000, surf: 88, bed: 2 }, { t: "F4", price: 26_000_000, surf: 118, bed: 3 },
    { t: "F4", price: 27_200_000, surf: 122, bed: 3 }, { t: "F5 Duplex", price: 41_000_000, surf: 182, bed: 4 },
  ];
  const orient = ["Sud", "Est", "Ouest", "Traversant"];
  for (const r of res) {
    const values: (typeof s.lots.$inferInsert)[] = [];
    for (const b of ["A", "B"]) for (let floor = 1; floor <= 5; floor++) typos.forEach((ty, k) => {
      if (ty.t === "F5 Duplex" && floor % 2 === 0) return;
      values.push({
        residenceId: r.id, building: b, numero: `${b}${floor}${k + 1}`, propertyType: "Appartement", typology: ty.t,
        surface: String(ty.surf + floor), floor, bedrooms: ty.bed, hasBalcony: k !== 1, orientation: orient[k],
        price: ty.price + floor * 350_000 + (r.code === "OCE" ? 1_500_000 : r.code === "SOL" ? 3_000_000 : 0),
      });
    });
    for (let p = 1; p <= 6; p++) values.push({ residenceId: r.id, building: "Parking", numero: `P${String(p).padStart(2, "0")}`, propertyType: "Parking", typology: "Box / Dépôt", surface: "14", floor: -1, price: 1_600_000 });
    await db.insert(s.lots).values(values);
  }
  const allLots = await db.select().from(s.lots);

  await db.insert(s.campaigns).values([
    { name: "Lancement Auréane — Facebook", channel: "Facebook", residenceId: res.find((r) => r.code === "AUR")!.id, startDate: dayStr(daysAgo(150)), endDate: dayStr(daysAgo(-30)), budget: 850_000, utm: "aureane-fb", status: "active" },
    { name: "Instagram Océane — Reels", channel: "Instagram", residenceId: res.find((r) => r.code === "OCE")!.id, startDate: dayStr(daysAgo(120)), endDate: dayStr(daysAgo(10)), budget: 600_000, utm: "oceane-ig", status: "terminee" },
    { name: "Salon SIMB 2026", channel: "Salon immobilier", startDate: dayStr(daysAgo(70)), endDate: dayStr(daysAgo(65)), budget: 1_200_000, utm: "simb-2026", status: "terminee" },
  ]);
  const camps = await db.select().from(s.campaigns);
  await db.insert(s.partners).values([
    { name: "Agence Immo Prestige", kind: "agence", phone: "0560 12 34 56", commissionPct: "2" },
    { name: "Mourad Chikhi (client parrain)", kind: "client", phone: "0661 98 76 54", commissionPct: "0.5" },
  ]);
  const parts = await db.select().from(s.partners);

  const first = ["Amine", "Lina", "Walid", "Meriem", "Sofiane", "Imane", "Rachid", "Yasmine", "Fares", "Selma", "Mourad", "Ines", "Hakim", "Rym", "Omar", "Dalila", "Nassim", "Kenza", "Bilal", "Asma", "Reda", "Hiba", "Samir", "Lamia", "Anis", "Nour", "Khaled", "Souad", "Mehdi", "Amira"];
  const last = ["Belkacem", "Brahimi", "Cherif", "Djebbar", "Ferhat", "Ghezali", "Hamidi", "Kaci", "Larbi", "Mansouri", "Rahmani", "Saidi", "Tahar", "Yahiaoui", "Zerrouki"];
  const sources = DEFAULT_REFERENTIALS.source;
  const stages = ["lead", "lead", "lead", "mql", "mql", "sql", "sql", "opportunite", "reservataire", "client", "perdu"] as const;
  const fin = ["autofinancement", "credit_apport", "credit_envisage", "inconnu"];
  const hor = ["moins_1_mois", "2_6_mois", "6_12_mois", "12_18_mois"];
  const now = Date.now();
  const contactIds: { id: number; stage: string; residenceId: number; commercialId: number; typology: string }[] = [];
  for (let i = 0; i < 72; i++) {
    const created = new Date(now - Math.floor((i * 37) % 210) * 864e5 - (i % 9) * 36e5);
    const r = res[i % res.length];
    const ty = typos[i % typos.length];
    const stage = stages[i % stages.length];
    const isClient = stage === "client";
    const year = created.getFullYear();
    const ref = await nextSeq("LEAD", year);
    const clientRef = isClient ? await nextSeq("CLI", year) : null;
    const phone = `05${String(50000000 + i * 7919).slice(0, 8)}`;
    const budget = ty.price + ((i % 5) - 2) * 2_000_000;
    const camp = camps.find((c) => c.residenceId === r.id && i % 3 === 0) ?? (i % 11 === 4 ? camps[2] : undefined);
    const partner = i % 13 === 6 ? parts[i % 2] : undefined;
    const contacted = stage !== "lead" || i % 2 === 0;
    const [c] = await db.insert(s.contacts).values({
      ref, clientRef, isClient, convertedAt: isClient ? created : null, civility: i % 2 ? "Mme" : "M.",
      lastName: last[i % last.length], firstName: first[i % first.length],
      phone, phoneNorm: phone, email: i % 4 === 0 ? "" : `${first[i % first.length].toLowerCase()}.${i}@exemple.dz`,
      stage, commercialId: coms[i % coms.length].id, source: partner ? "Apporteur d'affaires" : camp ? camp.channel : sources[i % sources.length],
      campaignId: camp?.id ?? null, partnerId: partner?.id ?? null,
      temperature: (["froid", "moyen", "chaud"] as const)[i % 3], financing: fin[i % fin.length], purchaseHorizon: hor[i % hor.length],
      persona: DEFAULT_REFERENTIALS.persona[i % 5], budget, residenceId: r.id, monthlyIncome: 150_000 + (i % 6) * 40_000,
      consentWhatsapp: i % 3 !== 2, consentEmail: i % 4 !== 0, consentSms: i % 5 === 0, consentAt: created,
      lostReason: stage === "perdu" ? "Budget insuffisant" : "",
      firstContactAt: contacted ? new Date(created.getTime() + (2 + (i % 30)) * 36e5) : null,
      createdAt: created, updatedAt: created, lastInteractionAt: new Date(created.getTime() + 3 * 864e5 > now ? created.getTime() : created.getTime() + 3 * 864e5),
    }).returning();
    contactIds.push({ id: c.id, stage, residenceId: r.id, commercialId: c.commercialId!, typology: ty.t });
    await db.insert(s.projects).values({ contactId: c.id, isPrimary: true, propertyType: "Appartement", residenceId: r.id, typology: ty.t, location: r.commune, budget });
    await db.insert(s.events).values({ contactId: c.id, kind: "creation", label: "Fiche créée (démonstration)", important: true, createdAt: created });
    if (contacted) await db.insert(s.activities).values({ contactId: c.id, type: "appel", content: "Premier appel de qualification", userId: c.commercialId, createdAt: c.firstContactAt! });
    if (i % 3 === 0) {
      const arr = new Date(now - (i % 10) * 864e5 - 3 * 36e5);
      await db.insert(s.visits).values({
        contactId: c.id, salesCenterId: centers[i % centers.length].id, hostessId: hostess.id,
        arrivalAt: arr, takenAt: new Date(arr.getTime() + (5 + (i % 20)) * 60e3), departureAt: new Date(arr.getTime() + (45 + i) * 60e3),
      });
    }
    if (i % 4 === 1) await db.insert(s.tasks).values({ contactId: c.id, title: "Rappeler pour qualification", kind: "appel", dueAt: new Date(now + ((i % 3) - 1) * 864e5), assignedToId: c.commercialId });
    if (i % 5 === 2) await db.insert(s.appointments).values({ contactId: c.id, scheduledAt: new Date(new Date().setHours(9 + (i % 8), 0, 0, 0) + ((i % 5) - 1) * 864e5), salesCenterId: centers[0].id, userId: c.commercialId, notes: "Visite de l'appartement témoin" });
  }

  // Réservations, ventes, échéanciers, encaissements
  const year = new Date().getFullYear();
  const usedLots = new Set<number>();
  const pickLot = (residenceId: number, typology: string) => {
    const l = allLots.find((x) => x.residenceId === residenceId && x.typology === typology && !usedLots.has(x.id) && x.propertyType === "Appartement")
      ?? allLots.find((x) => x.residenceId === residenceId && !usedLots.has(x.id) && x.propertyType === "Appartement")!;
    usedLots.add(l.id);
    return l;
  };
  const phasesByRes = new Map<number, Map<string, string | null>>();
  for (const p of await db.select().from(s.residencePhases)) {
    if (!phasesByRes.has(p.residenceId)) phasesByRes.set(p.residenceId, new Map());
    phasesByRes.get(p.residenceId)!.set(p.phaseKey, p.reachedAt);
  }
  let k = 0, nonSale = 0;
  for (const c of contactIds.filter((x) => x.stage === "client" || x.stage === "reservataire")) {
    const lot = pickLot(c.residenceId, c.typology);
    const discount = k % 3 === 0 ? 500_000 : 0;
    const isSale = c.stage === "client" || k % 4 === 0;
    const createdAt = daysAgo(120 - k * 7);
    const rRef = await nextSeq("RSV", year);
    if (!isSale) {
      const isOption = nonSale % 3 !== 1;
      const pending = nonSale === 0 ? Math.round(lot.price * 0.05) : 0;
      nonSale++;
      await db.insert(s.reservations).values({
        ref: rRef, contactId: c.id, lotId: lot.id, type: isOption ? "option" : "reservation", catalogPrice: lot.price,
        discount: pending || discount, netPrice: lot.price - (pending || discount), discountStatus: pending ? "en_attente" : discount ? "approuvee" : "aucune",
        status: "active", expiresAt: isOption ? new Date(now + (nonSale === 3 ? 0.6 : 1 + (k % 6)) * 864e5) : null, createdById: c.commercialId, createdAt: daysAgo(k % 6),
      });
      await db.update(s.lots).set({ status: isOption ? "option" : "reserve" }).where(eq(s.lots.id, lot.id));
      await db.insert(s.events).values({ contactId: c.id, kind: "reservation", label: `${isOption ? "Option" : "Réservation"} ${rRef}`, important: true });
      k++;
      continue;
    }
    const [rsv] = await db.insert(s.reservations).values({
      ref: rRef, contactId: c.id, lotId: lot.id, type: "reservation", catalogPrice: lot.price, discount, netPrice: lot.price - discount,
      discountStatus: discount ? "approuvee" : "aucune", status: "convertie", createdById: c.commercialId, createdAt,
    }).returning();
    const contractDate = dayStr(new Date(createdAt.getTime() + 10 * 864e5));
    const netPrice = lot.price - discount;
    const partnerId = k % 4 === 2 ? parts[0].id : null;
    const [sale] = await db.insert(s.sales).values({
      ref: await nextSeq("VTE", year), contactId: c.id, lotId: lot.id, reservationId: rsv.id, catalogPrice: lot.price, discount, netPrice,
      status: k % 5 === 4 ? "acte" : "signe", contractDate, notary: "Maître Benamar, notaire à Chéraga",
      financing: k % 2 ? "credit_apport" : "autofinancement", bankName: k % 2 ? "CNEP Banque" : "", loanAmount: k % 2 ? Math.round(netPrice * 0.6) : null,
      commercialId: c.commercialId, partnerId, commissionPct: "1", partnerCommissionPct: partnerId ? "2" : "0", createdById: adv.id, createdAt,
    }).returning();
    await db.update(s.lots).set({ status: "vendu" }).where(eq(s.lots.id, lot.id));
    await db.update(s.contacts).set({ stage: "client", isClient: true, clientRef: sql`coalesce(${s.contacts.clientRef}, ${await nextSeq("CLI", year)})`, convertedAt: createdAt }).where(eq(s.contacts.id, c.id));
    const amounts = splitAmounts(netPrice, PLAN.map((p) => p.pct));
    const reached = phasesByRes.get(c.residenceId)!;
    const inst = PLAN.map((p, idx) => {
      const ph = p.phaseKey === "signature" ? contractDate : reached.get(p.phaseKey);
      const due = ph ? dayStr(new Date(Math.max(new Date(ph).getTime(), new Date(contractDate).getTime()) + 15 * 864e5)) : null;
      return { saleId: sale.id, position: idx + 1, label: p.label, phaseKey: p.phaseKey, pct: String(p.pct), amount: amounts[idx], dueDate: due, calledAt: due ? new Date(due) : null };
    });
    await db.insert(s.installments).values(inst);
    // encaissements : tout ce qui est exigible est payé, sauf quelques retards volontaires
    const dueTotal = inst.filter((x) => x.dueDate && x.dueDate <= dayStr(new Date())).reduce((a, x) => a + x.amount, 0);
    const toPay = k % 4 === 3 ? Math.max(0, dueTotal - inst[inst.length > 2 ? 2 : 1].amount) : dueTotal;
    if (toPay > 0) {
      const halves = k % 2 ? [Math.round(toPay * 0.4), toPay - Math.round(toPay * 0.4)] : [toPay];
      for (const [j, amount] of halves.entries()) {
        await db.insert(s.payments).values({
          ref: await nextSeq("ENC", year), saleId: sale.id, amount, paidAt: dayStr(new Date(Math.min(Date.now() - 864e5, new Date(contractDate).getTime() + (j * 40 + 5) * 864e5))),
          method: j ? "credit_bancaire" : "virement", reference: `VIR-${sale.id}${j}`, bank: "CNEP Banque", createdById: adv.id,
        });
      }
    }
    await db.insert(s.events).values({ contactId: c.id, kind: "sale", label: `Vente ${sale.ref} — contrat signé`, important: true });
    if (k % 5 === 0) {
      await db.insert(s.tickets).values({
        ref: await nextSeq("SAV", year), contactId: c.id, saleId: sale.id, lotId: lot.id, category: k % 2 ? "Administratif / documents" : "Réclamation",
        priority: k % 3 ? "normale" : "haute", status: k % 2 ? "en_cours" : "ouvert", title: k % 2 ? "Demande de copie du contrat" : "Question sur le délai de livraison",
        description: "Demande reçue par téléphone.", assignedToId: savUser.id, dueAt: new Date(now + (k % 2 ? 2 : -1) * 864e5), createdById: c.commercialId,
      });
    }
    k++;
  }

  // Liste d'attente
  const waiting = contactIds.filter((c) => c.stage === "sql" || c.stage === "opportunite").slice(0, 4);
  for (const c of waiting) await db.insert(s.waitlist).values({ contactId: c.id, residenceId: c.residenceId, typology: "F5 Duplex", budgetMax: 48_000_000, createdById: c.commercialId });

  // Objectifs du mois
  const month = new Date().toISOString().slice(0, 7);
  for (const u of coms) await db.insert(s.targets).values({ userId: u.id, month, leads: 25, rdv: 12, sales: 2, revenue: 50_000_000 }).onConflictDoNothing();

  // Historique de prix
  const someLot = allLots[3];
  await db.insert(s.priceHistory).values({ lotId: someLot.id, oldPrice: someLot.price - 1_000_000, newPrice: someLot.price, reason: "Révision annuelle de la grille" });

  // Scoring initial
  const [lotsNow, allRes, allProjects, allContacts, allVisits, allRdv, allDocs] = await Promise.all([
    db.select().from(s.lots), db.select().from(s.residences), db.select().from(s.projects), db.select().from(s.contacts),
    db.select().from(s.visits), db.select().from(s.appointments), db.select().from(s.documents),
  ]);
  for (const c of allContacts) {
    const v = computeVerdicts(allProjects.find((p) => p.contactId === c.id && p.isPrimary), lotsNow, allRes);
    const r = computeScore({
      contact: c, verdicts: v, docCategories: allDocs.filter((d) => d.contactId === c.id).map((d) => d.category), activities30d: 1,
      hasVisit: allVisits.some((x) => x.contactId === c.id), hasRdv: allRdv.some((x) => x.contactId === c.id),
    });
    await db.update(s.contacts).set({ score: r.score, scoreLevel: r.level, priority: r.priority, scoredAt: new Date() }).where(eq(s.contacts.id, c.id));
    await db.insert(s.scoreHistory).values({ contactId: c.id, score: r.score, level: r.level, breakdown: r.breakdown, penalty: r.penalty, rules: r.rules, qualification: r.qualification });
  }
  console.log("✓ Démonstration : 3 résidences, " + lotsNow.length + " lots, 72 prospects, ventes, échéanciers, encaissements, SAV, campagnes");
  console.log("  Équipe (mot de passe Demo2026!) : karim@ sara@ yanis@ (commerciaux), nadia@ (hôtesse), dg@, marketing@, adv@, sav@ — domaine demo.dz");
}

async function main() {
  await base();
  if (DEMO) await demo(db);
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
