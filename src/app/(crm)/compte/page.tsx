import { requireAccountUser } from "@/lib/auth";
import { roleLabel } from "@/lib/constants";
import { fmtDateTime } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui";
import { OwnPasswordForm, OwnProfileForm } from "./forms";

export const metadata = { title: "Mon compte" };

export default async function ComptePage({ searchParams }: { searchParams: Promise<{ premiere?: string }> }) {
  const u = await requireAccountUser();
  const first = (await searchParams).premiere === "1" || u.mustChangePassword;
  return (
    <>
      <PageHeader eyebrow="Mon espace" title="Mon compte" sub={`${u.name} · ${roleLabel(u.role)} · ${u.email}`} />
      {first && (
        <div className="mb-5 rounded-xl border border-brand/30 bg-brand/5 p-4 text-[13px]">
          <b className="text-brand-dark">Bienvenue !</b> Votre compte a été créé avec un mot de passe provisoire. Choisissez votre propre mot de passe pour accéder au CRM.
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={first ? "Choisir mon mot de passe" : "Changer mon mot de passe"}>
          <OwnPasswordForm />
          <p className="mt-3 text-[11px] text-muted">10 caractères minimum, avec des lettres et des chiffres. Ne le communiquez à personne : chaque action dans le CRM est enregistrée à votre nom.</p>
        </Card>
        {!first && (
          <Card title="Mon profil">
            <OwnProfileForm phone={u.phone} />
            <dl className="mt-4 space-y-1.5 text-[13px]">
              <div className="flex justify-between"><dt className="text-muted">Identifiant</dt><dd className="font-medium">{u.email}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Rôle</dt><dd className="font-medium">{roleLabel(u.role)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Dernière connexion</dt><dd className="font-medium">{fmtDateTime(u.lastLoginAt)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Mot de passe changé le</dt><dd className="font-medium">{fmtDateTime(u.passwordChangedAt)}</dd></div>
            </dl>
          </Card>
        )}
      </div>
    </>
  );
}
