/** Nom par défaut (le nom affiché se règle dans Paramètres → Société) */
export const COMPANY = process.env.COMPANY_NAME || process.env.NEXT_PUBLIC_COMPANY_NAME || "ALCO Immobilière";
export const APP_TZ = process.env.APP_TIMEZONE || "Africa/Algiers";

export type Stage = "lead" | "mql" | "sql" | "opportunite" | "reservataire" | "client" | "perdu";
export type Role = "admin" | "directeur" | "marketing" | "commercial" | "hotesse" | "adv" | "sav";

export const STAGES: { key: Stage; label: string; proba: number; color: string }[] = [
  { key: "lead", label: "Lead", proba: 5, color: "#3B6FB6" },
  { key: "mql", label: "MQL", proba: 15, color: "#2E8FA3" },
  { key: "sql", label: "SQL", proba: 35, color: "#B98A2E" },
  { key: "opportunite", label: "Opportunité", proba: 60, color: "#C2652F" },
  { key: "reservataire", label: "Réservataire", proba: 90, color: "#7A4FA0" },
  { key: "client", label: "Client", proba: 100, color: "#2F6F5A" },
  { key: "perdu", label: "Perdu", proba: 0, color: "#8A8580" },
];
export const stageOf = (k: string) => STAGES.find((s) => s.key === k) ?? STAGES[0];
export const STAGE_ORDER = ["lead", "mql", "sql", "opportunite", "reservataire", "client"];

export const ROLES: { key: Role; label: string }[] = [
  { key: "admin", label: "Administrateur" },
  { key: "directeur", label: "Directeur" },
  { key: "marketing", label: "Responsable marketing" },
  { key: "commercial", label: "Commercial" },
  { key: "hotesse", label: "Hôtesse d'accueil" },
  { key: "adv", label: "Administration des ventes" },
  { key: "sav", label: "Service après-vente" },
];
export const roleLabel = (r: string) => ROLES.find((x) => x.key === r)?.label ?? r;

export const CIVILITIES = ["M.", "Mme", "Mlle"];
export const HORIZONS = [
  { key: "moins_1_mois", label: "Moins d'un mois" },
  { key: "2_6_mois", label: "2 à 6 mois" },
  { key: "6_12_mois", label: "6 à 12 mois" },
  { key: "12_18_mois", label: "12 à 18 mois" },
  { key: "plus_18_mois", label: "Plus de 18 mois" },
  { key: "abandonne", label: "Projet abandonné" },
];
export const FINANCINGS = [
  { key: "autofinancement", label: "Autofinancement" },
  { key: "credit_apport", label: "Crédit avec apport" },
  { key: "credit_sans_apport", label: "Crédit sans apport" },
  { key: "credit_envisage", label: "Crédit envisagé" },
  { key: "inconnu", label: "Inconnu" },
];
export const TEMPERATURES = [
  { key: "froid", label: "Froid" },
  { key: "moyen", label: "Moyen" },
  { key: "chaud", label: "Chaud" },
];
export const FAMILY = ["Célibataire", "Marié(e)", "Marié(e) avec enfants", "Divorcé(e)", "Veuf(ve)"];
export const LOST_REASONS = ["Budget insuffisant", "A acheté ailleurs", "Projet reporté", "Financement refusé", "Localisation", "Injoignable", "Autre"];

export const ACTIVITY_TYPES = [
  { key: "appel", label: "Appel" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "sms", label: "SMS" },
  { key: "email", label: "Email" },
  { key: "rdv", label: "RDV" },
  { key: "doleance", label: "Doléance" },
  { key: "reclamation", label: "Réclamation" },
  { key: "note", label: "Note" },
] as const;
export const activityLabel = (k: string) =>
  k === "position" ? "Position envoyée" : k === "proposition" ? "Proposition commerciale" : ACTIVITY_TYPES.find((a) => a.key === k)?.label ?? k;
/** Activités qui comptent comme un contact sortant (SLA de premier contact) */
export const CONTACT_ACTIVITIES = ["appel", "whatsapp", "sms", "email", "rdv", "position", "proposition"];

export const DOC_CATEGORIES = [
  { key: "identite", label: "Identité (CNI / Passeport)" },
  { key: "financier", label: "Financier (fiches de paie, relevés)" },
  { key: "contrat", label: "Contrats & Réservations" },
  { key: "autre", label: "Commercial & Autres" },
] as const;

export const SALE_STATUSES = [
  { key: "en_cours", label: "Dossier ouvert", color: "#3B6FB6" },
  { key: "signe", label: "Contrat signé", color: "#B98A2E" },
  { key: "acte", label: "Acte notarié", color: "#7A4FA0" },
  { key: "livre", label: "Livré", color: "#2F6F5A" },
  { key: "desiste", label: "Désistement", color: "#8A8580" },
] as const;
export const saleStatusOf = (k: string) => SALE_STATUSES.find((s) => s.key === k) ?? SALE_STATUSES[0];

export const PAYMENT_METHODS = [
  { key: "virement", label: "Virement" },
  { key: "cheque", label: "Chèque" },
  { key: "versement", label: "Versement bancaire" },
  { key: "credit_bancaire", label: "Déblocage crédit bancaire" },
  { key: "especes", label: "Espèces" },
  { key: "autre", label: "Autre" },
] as const;
export const paymentMethodLabel = (k: string) => PAYMENT_METHODS.find((m) => m.key === k)?.label ?? k;

export const TICKET_STATUSES = [
  { key: "ouvert", label: "Ouvert", color: "#B2453A" },
  { key: "en_cours", label: "En cours", color: "#B98A2E" },
  { key: "en_attente", label: "En attente", color: "#3B6FB6" },
  { key: "resolu", label: "Résolu", color: "#2F6F5A" },
  { key: "clos", label: "Clos", color: "#8A8580" },
] as const;
export const TICKET_PRIORITIES = [
  { key: "basse", label: "Basse", color: "#8A8580", hours: 240 },
  { key: "normale", label: "Normale", color: "#3B6FB6", hours: 120 },
  { key: "haute", label: "Haute", color: "#C2652F", hours: 48 },
  { key: "urgente", label: "Urgente", color: "#B2453A", hours: 24 },
] as const;

export const LOT_STATUSES = {
  libre: { label: "Libre", color: "#2F6F5A", bg: "#E3F0EA" },
  option: { label: "Option", color: "#B98A2E", bg: "#F7EDD6" },
  reserve: { label: "Réservé", color: "#7A4FA0", bg: "#EEE5F5" },
  vendu: { label: "Vendu", color: "#6E6A66", bg: "#E7E4DF" },
} as const;

export const PARTNER_KINDS = [
  { key: "particulier", label: "Particulier" },
  { key: "client", label: "Client parrain" },
  { key: "agence", label: "Agence immobilière" },
  { key: "entreprise", label: "Entreprise / CE" },
  { key: "salarie", label: "Salarié" },
];

/** Valeurs par défaut des référentiels (modifiables dans Paramètres) */
export const DEFAULT_REFERENTIALS: Record<string, string[]> = {
  source: [
    "WhatsApp", "Facebook", "Instagram", "TikTok", "LinkedIn", "Site web", "Standard", "Salon immobilier",
    "Connaissances du patron", "Recommandation grand public", "Apporteur d'affaires", "Passage ou présence sans RDV",
  ],
  type_bien: ["Appartement", "Villa", "Parking", "Boxe", "Cellier", "Local commercial", "Bureau administratif"],
  typologie: [
    "F2", "F3", "F4", "F4 Duplex", "F5", "F5 Duplex", "F5 Simplex", "F6 Duplex", "F6 Simplex",
    "F7 Duplex", "F7 Simplex", "F8 Duplex", "Box / Dépôt",
  ],
  persona: ["Jeune couple", "Investisseur", "Parents investisseurs", "Père ou mère de famille", "Diaspora"],
  commune: ["Ouled Fayet", "Chéraga", "Dely Ibrahim", "Hydra", "El Achour", "Draria", "Staouéli", "Ben Aknoun"],
  banque: ["CNEP Banque", "BEA", "BNA", "CPA", "BADR", "BDL", "AGB", "Société Générale Algérie", "BNP Paribas El Djazaïr", "Al Salam Bank", "Al Baraka"],
  sav_categorie: ["Réclamation", "Réserve à la livraison", "Défaut technique", "Administratif / documents", "Paiement", "Autre"],
  orientation: ["Nord", "Sud", "Est", "Ouest", "Nord-Est", "Nord-Ouest", "Sud-Est", "Sud-Ouest", "Traversant"],
};
export const REFERENTIAL_KINDS = [
  { key: "source", label: "Sources d'acquisition" },
  { key: "type_bien", label: "Types de bien" },
  { key: "typologie", label: "Typologies" },
  { key: "persona", label: "Personas" },
  { key: "commune", label: "Communes" },
  { key: "banque", label: "Banques" },
  { key: "sav_categorie", label: "Catégories SAV" },
  { key: "orientation", label: "Orientations" },
];

export const PAGE_SIZE = 20;
