import { after } from "next/server";
import { and, count, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { contacts, notifications, reservations, tickets } from "@/db/schema";
import { requireAccountUser } from "@/lib/auth";
import { getBrand } from "@/lib/brand";
import { roleLabel } from "@/lib/constants";
import { runMaintenance } from "@/lib/maintenance";
import { touchActivity } from "@/lib/activity";
import { Heartbeat } from "@/components/heartbeat";
import { can } from "@/lib/permissions";
import { Shell, type NavGroup } from "@/components/sidebar";

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const u = await requireAccountUser();
  await runMaintenance().catch((e) => console.error("maintenance", e));
  after(() => touchActivity(u.id).catch((e) => console.error("activité", e)));
  const [list, [{ n }], brand, [{ pending }], [{ open }], [{ uncontacted }]] = await Promise.all([
    db.select().from(notifications).where(eq(notifications.userId, u.id)).orderBy(desc(notifications.createdAt)).limit(25),
    db.select({ n: count() }).from(notifications).where(and(eq(notifications.userId, u.id), eq(notifications.read, false))),
    getBrand(),
    can(u, "approveDiscount")
      ? db.select({ pending: count() }).from(reservations).where(and(eq(reservations.status, "active"), eq(reservations.discountStatus, "en_attente")))
      : Promise.resolve([{ pending: 0 }]),
    db.select({ open: count() }).from(tickets).where(and(inArray(tickets.status, ["ouvert", "en_cours"]), can(u, "manageTickets") ? undefined : eq(tickets.assignedToId, u.id))),
    db.select({ uncontacted: count() }).from(contacts).where(and(isNull(contacts.firstContactAt), isNull(contacts.archivedAt), inArray(contacts.stage, ["lead", "mql"]),
      u.role === "commercial" ? or(eq(contacts.commercialId, u.id), isNull(contacts.commercialId)) : sql`true`)),
  ]);

  const g = (title: string, items: (NavGroup["items"][number] | false)[]): NavGroup => ({ title, items: items.filter(Boolean) as NavGroup["items"] });
  const groups = [
    g("Pilotage", [
      { href: "/", label: "Tableau de bord", icon: "home" },
      can(u, "viewDirection") && { href: "/direction", label: "Direction & rapports", icon: "chart" },
      { href: "/agenda", label: "Agenda", icon: "calendar" },
    ]),
    g("Commercial", [
      { href: "/prospects", label: "Prospects / Leads", icon: "user", badge: Number(uncontacted) },
      { href: "/clients", label: "Fichier Clients", icon: "folder" },
      { href: "/pipeline", label: "Pipeline Commercial", icon: "kanban" },
      u.role !== "hotesse" && { href: "/reservations", label: "Réservations & Options", icon: "bookmark", badge: Number(pending) },
      can(u, "viewSales") && { href: "/ventes", label: "Ventes & Contrats", icon: "contract" },
      can(u, "viewFinance") && { href: "/encaissements", label: "Encaissements", icon: "money" },
    ]),
    g("Produit", [
      { href: "/programmes", label: "Programmes", icon: "building" },
      { href: "/stock", label: "Disponibilités", icon: "grid" },
      u.role !== "sav" && { href: "/attente", label: "Liste d'attente", icon: "hourglass" },
    ]),
    g("Marketing", [
      can(u, "manageCampaigns") && { href: "/campagnes", label: "Campagnes & apporteurs", icon: "megaphone" },
      can(u, "manageTemplates") && { href: "/modeles", label: "Modèles de messages", icon: "message" },
    ]),
    g("Après-vente", [u.role !== "hotesse" && { href: "/sav", label: "SAV & réclamations", icon: "wrench", badge: Number(open) }]),
    g("Administration", [
      !["hotesse", "sav"].includes(u.role) && { href: "/objectifs", label: "Objectifs & commissions", icon: "target" },
      can(u, "admin") && { href: "/utilisateurs", label: "Utilisateurs", icon: "users" },
      can(u, "admin") && { href: "/parametres", label: "Paramètres", icon: "settings" },
      can(u, "admin") && { href: "/audit", label: "Journal d'audit", icon: "shield" },
    ]),
  ].filter((x) => x.items.length && !u.mustChangePassword);

  return (
    <Shell user={{ name: u.name, role: roleLabel(u.role) }} groups={groups} unread={Number(n)} restricted={u.mustChangePassword}
      brand={{ markDark: brand.markDark, emblem: brand.emblem, name: brand.name, nameAr: brand.nameAr, custom: brand.custom }}
      notifs={list.map((x) => ({ ...x, createdAt: x.createdAt.toISOString() }))}>
      <Heartbeat />
      {children}
    </Shell>
  );
}
