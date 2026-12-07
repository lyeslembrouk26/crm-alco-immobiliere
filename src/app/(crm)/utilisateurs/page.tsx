import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { residences, users } from "@/db/schema";
import { saveUser } from "@/app/actions/settings";
import { requirePerm } from "@/lib/auth";
import { getBrand } from "@/lib/brand";
import { ROLES, roleLabel } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import { Card, PageHeader, Pill } from "@/components/ui";
import { ActionForm } from "@/components/fiche/client";
import { TempPasswordInput } from "@/components/temp-password";

export const metadata = { title: "Utilisateurs" };

const RIGHTS: Record<string, string> = {
  admin: "Tout, y compris paramètres, utilisateurs, journal d'audit et anonymisation",
  directeur: "Tout le commercial et la finance, validation des remises, stock et prix, paramètres",
  marketing: "Tous les prospects, campagnes, modèles, rapports, réservations",
  commercial: "Ses fiches (et les non attribuées), options/réservations, ses ventes, ses objectifs",
  hotesse: "Accueil des visiteurs, création de prospects, consultation du stock",
  adv: "Ventes, contrats, échéanciers, encaissements, appels de fonds, prolongation d'options",
  sav: "Tickets SAV et réserves à la livraison",
};

export default async function UsersPage() {
  await requirePerm("admin");
  const [list, resList, brand] = await Promise.all([db.select().from(users).orderBy(asc(users.role), asc(users.name)), db.select().from(residences).where(eq(residences.active, true)), getBrand()]);
  const Fields = ({ u }: { u?: (typeof list)[number] }) => (
    <>
      <input name="name" defaultValue={u?.name} placeholder="Nom complet" className="input" required />
      <input name="email" type="email" defaultValue={u?.email} placeholder="Email de connexion" className="input" required />
      <input name="phone" defaultValue={u?.phone} placeholder="Téléphone (affiché aux clients)" className="input" />
      <select name="role" defaultValue={u?.role ?? "commercial"} className="input">{ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>
      <TempPasswordInput required={!u} reset={!!u} company={brand.name} placeholder={u ? "Réinitialiser le mot de passe (facultatif)" : "Mot de passe provisoire"} />
      <select name="active" defaultValue={u?.active === false ? "off" : "on"} className="input"><option value="on">Compte actif</option><option value="off">Compte désactivé</option></select>
      <select name="available" defaultValue={u?.available === false ? "off" : "on"} className="input"><option value="on">Disponible (reçoit des leads)</option><option value="off">Absent (pas de nouveaux leads)</option></select>
      <input name="commissionPct" defaultValue={u?.commissionPct ?? ""} placeholder="Commission % (sinon défaut)" className="input" />
      <fieldset className="col-span-full rounded-lg border border-line bg-white px-3 py-2">
        <legend className="label !mb-0 px-1">Résidences couvertes (affectation automatique) — aucune case = toutes</legend>
        <div className="flex flex-wrap gap-4 text-[13px]">{resList.map((r) => (
          <label key={r.id} className="flex items-center gap-1.5"><input type="checkbox" name="residenceIds" value={r.id} defaultChecked={u?.residenceIds?.includes(r.id)} className="accent-[#2f6f5a]" />{r.name}</label>
        ))}</div>
      </fieldset>
    </>
  );
  return (
    <>
      <PageHeader eyebrow="Administration" title="Utilisateurs" sub="Équipe, rôles, disponibilité, secteurs et commissions" />
      <div className="mb-4 rounded-xl border border-line bg-card p-4 text-[13px]">
        <b>Créer un accès nominatif :</b> nom, email (identifiant de connexion), rôle, puis 🎲 pour générer un mot de passe provisoire et 📋 pour copier le message d'invitation à envoyer par WhatsApp ou email.
        <b> La personne devra choisir son propre mot de passe à sa première connexion.</b> Un compte par personne : ne partagez jamais un accès, chaque action est tracée au nom de son auteur.
        Mot de passe oublié : ouvrez sa fiche ci-dessous, 🎲 puis 📋, Enregistrer (ses sessions ouvertes sont fermées). Départ d'un collaborateur : « Compte désactivé » coupe l'accès immédiatement et conserve son historique.
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <Card title="Nouvel utilisateur"><ActionForm action={saveUser.bind(null, null)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" submit="Créer" resetOnOk><Fields /></ActionForm></Card>
          <div className="space-y-2">
            {list.map((u) => (
              <details key={u.id} className="card p-4">
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-[13px]">
                  <span><b>{u.name}</b> <span className="text-muted">· {u.email}</span></span>
                  <span className="flex items-center gap-2"><Pill color="#2F6F5A">{roleLabel(u.role)}</Pill>{!u.active && <Pill color="#B2453A">Désactivé</Pill>}
                    {u.active && u.mustChangePassword && <Pill color="#B07A1F">Mot de passe provisoire</Pill>}
                    <span className="text-xs text-muted">{u.lastLoginAt ? `vu le ${fmtDate(u.lastLoginAt)}` : "jamais connecté"}</span>
                    {u.role === "commercial" && !u.available && <Pill color="#B07A1F">Absent</Pill>}<span className="text-xs text-muted">depuis le {fmtDate(u.createdAt)}</span></span>
                </summary>
                <ActionForm action={saveUser.bind(null, u.id)} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" submit="Enregistrer"><Fields u={u} /></ActionForm>
              </details>
            ))}
          </div>
        </div>
        <Card title="Droits par rôle">
          <ul className="space-y-3 text-[13px]">{ROLES.map((r) => <li key={r.key}><b>{r.label}</b><div className="text-muted">{RIGHTS[r.key]}</div></li>)}</ul>
        </Card>
      </div>
    </>
  );
}
