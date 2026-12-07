import type { Role } from "./constants";

/** Matrice des droits par rôle */
const MATRIX = {
  seeAllContacts: ["admin", "directeur", "marketing", "hotesse", "adv", "sav"],
  assignContacts: ["admin", "directeur", "marketing"],
  importContacts: ["admin", "directeur", "marketing", "commercial"],
  mergeContacts: ["admin", "directeur", "marketing"],
  anonymize: ["admin"],
  reserve: ["admin", "directeur", "marketing", "commercial", "adv"],
  approveDiscount: ["admin", "directeur"],
  extendOption: ["admin", "directeur", "adv"],
  viewSales: ["admin", "directeur", "marketing", "commercial", "adv", "sav"],
  manageSales: ["admin", "directeur", "adv"],
  recordPayments: ["admin", "directeur", "adv"],
  cancelPayments: ["admin", "directeur"],
  viewFinance: ["admin", "directeur", "adv"],
  manageStock: ["admin", "directeur"],
  managePhases: ["admin", "directeur", "adv"],
  viewDirection: ["admin", "directeur", "marketing"],
  manageCampaigns: ["admin", "directeur", "marketing"],
  manageTemplates: ["admin", "directeur", "marketing"],
  manageTickets: ["admin", "directeur", "sav", "adv"],
  manageTargets: ["admin", "directeur"],
  admin: ["admin", "directeur"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof MATRIX;
export const can = (u: { role: string } | null | undefined, p: Permission) => !!u && (MATRIX[p] as readonly string[]).includes(u.role);
export const rolesFor = (p: Permission) => [...MATRIX[p]] as Role[];
