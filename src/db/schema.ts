import {
  pgTable, serial, text, integer, bigint, boolean, timestamp, pgEnum, jsonb, numeric, date,
  uniqueIndex, index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const roleEnum = pgEnum("role", ["admin", "directeur", "marketing", "commercial", "hotesse", "adv", "sav"]);
export const stageEnum = pgEnum("stage", ["lead", "mql", "sql", "opportunite", "reservataire", "client", "perdu"]);
export const temperatureEnum = pgEnum("temperature", ["froid", "moyen", "chaud"]);
export const lotStatusEnum = pgEnum("lot_status", ["libre", "option", "reserve", "vendu"]);
export const reservationTypeEnum = pgEnum("reservation_type", ["option", "reservation"]);
export const reservationStatusEnum = pgEnum("reservation_status", ["active", "expiree", "annulee", "convertie"]);
export const activityTypeEnum = pgEnum("activity_type", [
  "appel", "whatsapp", "rdv", "doleance", "reclamation", "note", "email", "position", "sms", "proposition",
]);
export const docCategoryEnum = pgEnum("doc_category", ["identite", "financier", "contrat", "autre"]);
export const rdvStatusEnum = pgEnum("rdv_status", ["planifie", "honore", "annule"]);
export const discountStatusEnum = pgEnum("discount_status", ["aucune", "en_attente", "approuvee", "refusee"]);
export const saleStatusEnum = pgEnum("sale_status", ["en_cours", "signe", "acte", "livre", "desiste"]);
export const paymentMethodEnum = pgEnum("payment_method", ["virement", "cheque", "especes", "credit_bancaire", "versement", "autre"]);
export const ticketStatusEnum = pgEnum("ticket_status", ["ouvert", "en_cours", "en_attente", "resolu", "clos"]);
export const ticketPriorityEnum = pgEnum("ticket_priority", ["basse", "normale", "haute", "urgente"]);

const ts = (name: string) => timestamp(name, { withTimezone: true });
const day = (name: string) => date(name, { mode: "string" });

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone").notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull().default("commercial"),
  active: boolean("active").notNull().default(true),
  /** Disponible pour l'affectation automatique (congé, absence…) */
  available: boolean("available").notNull().default(true),
  /** Résidences couvertes par le commercial (vide = toutes) */
  residenceIds: jsonb("residence_ids").$type<number[]>().notNull().default([]),
  lastAssignedAt: ts("last_assigned_at"),
  commissionPct: numeric("commission_pct", { precision: 5, scale: 2 }),
  /** Mot de passe provisoire : changement obligatoire à la prochaine connexion */
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  passwordChangedAt: ts("password_changed_at"),
  lastLoginAt: ts("last_login_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Temps de connexion : secondes d'activité par utilisateur et par jour (heure d'Alger) */
export const userActivity = pgTable("user_activity", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  day: day("day").notNull(),
  seconds: integer("seconds").notNull().default(0),
  firstSeen: ts("first_seen").notNull().defaultNow(),
  lastSeen: ts("last_seen").notNull().defaultNow(),
}, (t) => [uniqueIndex("user_activity_user_day").on(t.userId, t.day)]);

/** Paramètres de l'entreprise (société, règles commerciales, échéancier type, phases…) */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** Référentiels simples paramétrables : typologies, sources, communes, personas, types de bien, catégories SAV */
export const referentials = pgTable("referentials", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(),
  label: text("label").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
}, (t) => [uniqueIndex("referentials_kind_label").on(t.kind, t.label)]);

export const salesCenters = pgTable("sales_centers", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  address: text("address").notNull().default(""),
  mapsUrl: text("maps_url").notNull().default(""),
  active: boolean("active").notNull().default(true),
});

export const residences = pgTable("residences", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  code: text("code").notNull().default(""),
  commune: text("commune").notNull().default(""),
  wilaya: text("wilaya").notNull().default(""),
  address: text("address").notNull().default(""),
  description: text("description").notNull().default(""),
  permitNumber: text("permit_number").notNull().default(""),
  worksStartDate: day("works_start_date"),
  deliveryDate: day("delivery_date"),
  progress: integer("progress").notNull().default(0),
  brochureUrl: text("brochure_url").notNull().default(""),
  mapsUrl: text("maps_url").notNull().default(""),
  imageName: text("image_name").notNull().default(""),
  salesCenterId: integer("sales_center_id").references(() => salesCenters.id, { onDelete: "set null" }),
  active: boolean("active").notNull().default(true),
});

/** Avancement du chantier : phases planifiées / atteintes (déclenchent les appels de fonds) */
export const residencePhases = pgTable("residence_phases", {
  id: serial("id").primaryKey(),
  residenceId: integer("residence_id").notNull().references(() => residences.id, { onDelete: "cascade" }),
  phaseKey: text("phase_key").notNull(),
  plannedDate: day("planned_date"),
  reachedAt: day("reached_at"),
  notes: text("notes").notNull().default(""),
}, (t) => [uniqueIndex("residence_phases_unique").on(t.residenceId, t.phaseKey)]);

export const lots = pgTable("lots", {
  id: serial("id").primaryKey(),
  residenceId: integer("residence_id").notNull().references(() => residences.id, { onDelete: "cascade" }),
  numero: text("numero").notNull(),
  building: text("building").notNull().default(""),
  propertyType: text("property_type").notNull().default("Appartement"),
  typology: text("typology").notNull().default(""),
  surface: numeric("surface", { precision: 8, scale: 2 }),
  floor: integer("floor"),
  bedrooms: integer("bedrooms"),
  hasBalcony: boolean("has_balcony").notNull().default(false),
  orientation: text("orientation").notNull().default(""),
  notes: text("notes").notNull().default(""),
  price: bigint("price", { mode: "number" }).notNull().default(0),
  status: lotStatusEnum("status").notNull().default("libre"),
}, (t) => [uniqueIndex("lots_residence_numero").on(t.residenceId, t.numero)]);

export const priceHistory = pgTable("price_history", {
  id: serial("id").primaryKey(),
  lotId: integer("lot_id").notNull().references(() => lots.id, { onDelete: "cascade" }),
  oldPrice: bigint("old_price", { mode: "number" }).notNull(),
  newPrice: bigint("new_price", { mode: "number" }).notNull(),
  reason: text("reason").notNull().default(""),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const campaigns = pgTable("campaigns", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  channel: text("channel").notNull().default(""),
  residenceId: integer("residence_id").references(() => residences.id, { onDelete: "set null" }),
  startDate: day("start_date"),
  endDate: day("end_date"),
  budget: bigint("budget", { mode: "number" }).notNull().default(0),
  utm: text("utm").notNull().default(""),
  status: text("status").notNull().default("active"), // planifiee | active | terminee
  notes: text("notes").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Apporteurs d'affaires / parrains */
export const partners = pgTable("partners", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("particulier"), // particulier | agence | entreprise | salarie | client
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  commissionPct: numeric("commission_pct", { precision: 5, scale: 2 }).notNull().default("1"),
  active: boolean("active").notNull().default(true),
  notes: text("notes").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const contacts = pgTable("contacts", {
  id: serial("id").primaryKey(),
  ref: text("ref").notNull().unique(),
  clientRef: text("client_ref").unique(),
  isClient: boolean("is_client").notNull().default(false),
  convertedAt: ts("converted_at"),
  civility: text("civility").notNull().default(""),
  lastName: text("last_name").notNull(),
  firstName: text("first_name").notNull().default(""),
  phone: text("phone").notNull().default(""),
  phoneNorm: text("phone_norm").notNull().default(""),
  phone2: text("phone2").notNull().default(""),
  email: text("email").notNull().default(""),
  address: text("address").notNull().default(""),
  activity: text("activity").notNull().default(""),
  employer: text("employer").notNull().default(""),
  persona: text("persona").notNull().default(""),
  familySituation: text("family_situation").notNull().default(""),
  // identité (contrat)
  birthDate: day("birth_date"),
  birthPlace: text("birth_place").notNull().default(""),
  nationality: text("nationality").notNull().default(""),
  idNumber: text("id_number").notNull().default(""),
  status: text("status").notNull().default("Actif"),
  stage: stageEnum("stage").notNull().default("lead"),
  commercialId: integer("commercial_id").references(() => users.id, { onDelete: "set null" }),
  source: text("source").notNull().default(""),
  campaignId: integer("campaign_id").references(() => campaigns.id, { onDelete: "set null" }),
  partnerId: integer("partner_id").references(() => partners.id, { onDelete: "set null" }),
  temperature: temperatureEnum("temperature").notNull().default("froid"),
  purchaseHorizon: text("purchase_horizon").notNull().default(""),
  financing: text("financing").notNull().default("inconnu"),
  monthlyIncome: bigint("monthly_income", { mode: "number" }),
  lostReason: text("lost_reason").notNull().default(""),
  // miroir du projet principal (tri / filtres rapides)
  budget: bigint("budget", { mode: "number" }),
  residenceId: integer("residence_id").references(() => residences.id, { onDelete: "set null" }),
  // scoring
  score: integer("score").notNull().default(0),
  scoreLevel: text("score_level").notNull().default("COLD"),
  priority: text("priority").notNull().default("Basse"),
  scoredAt: ts("scored_at"),
  customBonus: integer("custom_bonus").notNull().default(0),
  // origine
  origin: text("origin").notNull().default("manuel"), // manuel | site | import
  webLabel: text("web_label").notNull().default(""),
  welcomeMailSentAt: ts("welcome_mail_sent_at"),
  // consentements (loi 18-07 relative à la protection des données personnelles)
  consentWhatsapp: boolean("consent_whatsapp").notNull().default(false),
  consentEmail: boolean("consent_email").notNull().default(false),
  consentSms: boolean("consent_sms").notNull().default(false),
  consentAt: ts("consent_at"),
  // données historiques importées
  histRef: text("hist_ref").notNull().default(""),
  histClientType: text("hist_client_type").notNull().default(""),
  histSituation: text("hist_situation").notNull().default(""),
  histIncome: text("hist_income").notNull().default(""),
  histCommune: text("hist_commune").notNull().default(""),
  histCommercial: text("hist_commercial").notNull().default(""),
  // suivi SLA
  firstContactAt: ts("first_contact_at"),
  slaNotifiedAt: ts("sla_notified_at"),
  lastInteractionAt: ts("last_interaction_at"),
  archivedAt: ts("archived_at"),
  createdById: integer("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [
  index("contacts_phone_norm").on(t.phoneNorm),
  index("contacts_email").on(t.email),
  index("contacts_stage").on(t.stage),
  index("contacts_commercial").on(t.commercialId),
  index("contacts_campaign").on(t.campaignId),
]);

/** Projets immobiliers (besoins) — plusieurs par fiche, un principal */
export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  isPrimary: boolean("is_primary").notNull().default(false),
  propertyType: text("property_type").notNull().default(""),
  residenceId: integer("residence_id").references(() => residences.id, { onDelete: "set null" }),
  typology: text("typology").notNull().default(""),
  location: text("location").notNull().default(""),
  budget: bigint("budget", { mode: "number" }),
  surfaceMin: integer("surface_min"),
  floor: text("floor").notNull().default(""),
  bedrooms: integer("bedrooms"),
  balcony: boolean("balcony").notNull().default(false),
  otherCriteria: text("other_criteria").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const activities = pgTable("activities", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  type: activityTypeEnum("type").notNull(),
  content: text("content").notNull().default(""),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("activities_contact").on(t.contactId)]);

/** Accueil des visiteurs en sales center */
export const visits = pgTable("visits", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  salesCenterId: integer("sales_center_id").references(() => salesCenters.id, { onDelete: "set null" }),
  hostessId: integer("hostess_id").references(() => users.id, { onDelete: "set null" }),
  arrivalAt: ts("arrival_at").notNull(),
  takenAt: ts("taken_at"),
  departureAt: ts("departure_at"),
});

export const documents = pgTable("documents", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  category: docCategoryEnum("category").notNull().default("autre"),
  filename: text("filename").notNull(),
  storedName: text("stored_name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  uploadedById: integer("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  kind: text("kind").notNull().default("relance"), // appel | relance | autre
  dueAt: ts("due_at").notNull(),
  done: boolean("done").notNull().default(false),
  assignedToId: integer("assigned_to_id").references(() => users.id, { onDelete: "set null" }),
  /** Rappel envoyé au commercial à l'échéance (une seule fois) */
  notifiedAt: ts("notified_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const appointments = pgTable("appointments", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  scheduledAt: ts("scheduled_at").notNull(),
  salesCenterId: integer("sales_center_id").references(() => salesCenters.id, { onDelete: "set null" }),
  notes: text("notes").notNull().default(""),
  status: rdvStatusEnum("status").notNull().default("planifie"),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Timeline + audit (important = changement d'étape, de commercial, conversion…) */
export const events = pgTable("events", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  label: text("label").notNull(),
  details: jsonb("details").$type<Record<string, unknown>>(),
  important: boolean("important").notNull().default(false),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("events_contact").on(t.contactId)]);

export const scoreHistory = pgTable("score_history", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  score: integer("score").notNull(),
  level: text("level").notNull(),
  breakdown: jsonb("breakdown").$type<Record<string, number>>().notNull(),
  penalty: integer("penalty").notNull().default(0),
  rules: jsonb("rules").$type<{ label: string; points: number }[]>().notNull(),
  qualification: text("qualification").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const reservations = pgTable("reservations", {
  id: serial("id").primaryKey(),
  ref: text("ref").notNull().unique(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "restrict" }),
  lotId: integer("lot_id").notNull().references(() => lots.id, { onDelete: "restrict" }),
  type: reservationTypeEnum("type").notNull(),
  catalogPrice: bigint("catalog_price", { mode: "number" }).notNull(),
  discount: bigint("discount", { mode: "number" }).notNull().default(0),
  netPrice: bigint("net_price", { mode: "number" }).notNull(),
  discountStatus: discountStatusEnum("discount_status").notNull().default("aucune"),
  approvedById: integer("approved_by_id").references(() => users.id, { onDelete: "set null" }),
  approvedAt: ts("approved_at"),
  status: reservationStatusEnum("status").notNull().default("active"),
  expiresAt: ts("expires_at"),
  reminderSentAt: ts("reminder_sent_at"),
  notes: text("notes").notNull().default(""),
  createdById: integer("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
  cancelledAt: ts("cancelled_at"),
}, (t) => [
  // Garantie contre la double réservation : un seul engagement actif par lot
  uniqueIndex("reservations_one_active_per_lot").on(t.lotId).where(sql`status = 'active'`),
]);

/** Dossiers de vente (contrat VSP → acte → livraison) */
export const sales = pgTable("sales", {
  id: serial("id").primaryKey(),
  ref: text("ref").notNull().unique(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "restrict" }),
  lotId: integer("lot_id").notNull().references(() => lots.id, { onDelete: "restrict" }),
  reservationId: integer("reservation_id").references(() => reservations.id, { onDelete: "set null" }),
  catalogPrice: bigint("catalog_price", { mode: "number" }).notNull(),
  discount: bigint("discount", { mode: "number" }).notNull().default(0),
  netPrice: bigint("net_price", { mode: "number" }).notNull(),
  status: saleStatusEnum("status").notNull().default("en_cours"),
  contractDate: day("contract_date"),
  deedDate: day("deed_date"),
  notary: text("notary").notNull().default(""),
  financing: text("financing").notNull().default("autofinancement"),
  bankName: text("bank_name").notNull().default(""),
  loanAmount: bigint("loan_amount", { mode: "number" }),
  deliveredAt: day("delivered_at"),
  commercialId: integer("commercial_id").references(() => users.id, { onDelete: "set null" }),
  partnerId: integer("partner_id").references(() => partners.id, { onDelete: "set null" }),
  commissionPct: numeric("commission_pct", { precision: 5, scale: 2 }).notNull().default("0"),
  partnerCommissionPct: numeric("partner_commission_pct", { precision: 5, scale: 2 }).notNull().default("0"),
  notes: text("notes").notNull().default(""),
  cancelReason: text("cancel_reason").notNull().default(""),
  cancelledAt: ts("cancelled_at"),
  createdById: integer("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
}, (t) => [
  // Un lot ne peut être vendu qu'une fois (hors désistement)
  uniqueIndex("sales_one_per_lot").on(t.lotId).where(sql`status <> 'desiste'`),
  index("sales_contact").on(t.contactId),
]);

/** Échéancier : tranches liées aux phases du chantier (VSP) */
export const installments = pgTable("installments", {
  id: serial("id").primaryKey(),
  saleId: integer("sale_id").notNull().references(() => sales.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  label: text("label").notNull(),
  phaseKey: text("phase_key").notNull().default(""),
  pct: numeric("pct", { precision: 6, scale: 3 }).notNull().default("0"),
  amount: bigint("amount", { mode: "number" }).notNull(),
  dueDate: day("due_date"),
  calledAt: ts("called_at"),
  overdueNotifiedAt: ts("overdue_notified_at"),
}, (t) => [index("installments_sale").on(t.saleId)]);

/** Encaissements — imputés automatiquement sur les tranches les plus anciennes */
export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  ref: text("ref").notNull().unique(),
  saleId: integer("sale_id").notNull().references(() => sales.id, { onDelete: "cascade" }),
  amount: bigint("amount", { mode: "number" }).notNull(),
  paidAt: day("paid_at").notNull(),
  method: paymentMethodEnum("method").notNull().default("virement"),
  reference: text("reference").notNull().default(""),
  bank: text("bank").notNull().default(""),
  notes: text("notes").notNull().default(""),
  createdById: integer("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
  cancelledAt: ts("cancelled_at"),
  cancelReason: text("cancel_reason").notNull().default(""),
}, (t) => [index("payments_sale").on(t.saleId)]);

/** Service après-vente : réclamations, réserves à la livraison, demandes */
export const tickets = pgTable("tickets", {
  id: serial("id").primaryKey(),
  ref: text("ref").notNull().unique(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  saleId: integer("sale_id").references(() => sales.id, { onDelete: "set null" }),
  lotId: integer("lot_id").references(() => lots.id, { onDelete: "set null" }),
  category: text("category").notNull().default("Réclamation"),
  priority: ticketPriorityEnum("priority").notNull().default("normale"),
  status: ticketStatusEnum("status").notNull().default("ouvert"),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  assignedToId: integer("assigned_to_id").references(() => users.id, { onDelete: "set null" }),
  dueAt: ts("due_at"),
  resolvedAt: ts("resolved_at"),
  overdueNotifiedAt: ts("overdue_notified_at"),
  createdById: integer("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const ticketComments = pgTable("ticket_comments", {
  id: serial("id").primaryKey(),
  ticketId: integer("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  content: text("content").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Modèles de messages WhatsApp / Email / SMS */
export const templates = pgTable("templates", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  channel: text("channel").notNull().default("whatsapp"), // whatsapp | email | sms
  subject: text("subject").notNull().default(""),
  body: text("body").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Objectifs mensuels par commercial */
export const targets = pgTable("targets", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  month: text("month").notNull(), // YYYY-MM
  leads: integer("leads").notNull().default(0),
  rdv: integer("rdv").notNull().default(0),
  sales: integer("sales").notNull().default(0),
  revenue: bigint("revenue", { mode: "number" }).notNull().default(0),
}, (t) => [uniqueIndex("targets_user_month").on(t.userId, t.month)]);

/** Liste d'attente : prévenir dès qu'un lot correspondant se libère */
export const waitlist = pgTable("waitlist", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  residenceId: integer("residence_id").references(() => residences.id, { onDelete: "set null" }),
  typology: text("typology").notNull().default(""),
  budgetMax: bigint("budget_max", { mode: "number" }),
  status: text("status").notNull().default("active"), // active | notifie | satisfait | annule
  notifiedAt: ts("notified_at"),
  notes: text("notes").notNull().default(""),
  createdById: integer("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Journal d'audit des actions hors fiche (stock, prix, paramètres, utilisateurs, ventes…) */
export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: integer("entity_id"),
  label: text("label").notNull(),
  details: jsonb("details").$type<Record<string, unknown>>(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("audit_created").on(t.createdAt)]);

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  link: text("link").notNull().default(""),
  read: boolean("read").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("notifications_user").on(t.userId, t.read)]);

export const counters = pgTable("counters", {
  key: text("key").primaryKey(),
  value: integer("value").notNull().default(0),
});

export type User = typeof users.$inferSelect;
export type Contact = typeof contacts.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Lot = typeof lots.$inferSelect;
export type Residence = typeof residences.$inferSelect;
export type Sale = typeof sales.$inferSelect;
export type Installment = typeof installments.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type Ticket = typeof tickets.$inferSelect;
