import { asc } from "drizzle-orm";
import { db } from "@/db";
import { templates } from "@/db/schema";
import { saveTemplate } from "@/app/actions/marketing";
import { requirePerm } from "@/lib/auth";
import { TEMPLATE_VARIABLES } from "@/lib/templates";
import { Card, Empty, PageHeader, Pill } from "@/components/ui";
import { ActionForm } from "@/components/fiche/client";
import { DeleteTemplate } from "@/components/settings-client";

export const metadata = { title: "Modèles de messages" };
const CH = { whatsapp: ["WhatsApp", "#2F6F5A"], email: ["Email", "#3B6FB6"], sms: ["SMS", "#B07A1F"] } as const;

export default async function ModelesPage() {
  await requirePerm("manageTemplates");
  const list = await db.select().from(templates).orderBy(asc(templates.channel), asc(templates.name));
  const Fields = ({ t }: { t?: (typeof list)[number] }) => (<>
    <div className="sm:col-span-2"><label className="label">Nom</label><input name="name" defaultValue={t?.name} className="input" required /></div>
    <div><label className="label">Canal</label><select name="channel" defaultValue={t?.channel ?? "whatsapp"} className="input"><option value="whatsapp">WhatsApp</option><option value="email">Email</option><option value="sms">SMS</option></select></div>
    <div><label className="label">Statut</label><select name="active" defaultValue={t?.active === false ? "off" : "on"} className="input"><option value="on">Actif</option><option value="off">Inactif</option></select></div>
    <div className="sm:col-span-2"><label className="label">Objet (email)</label><input name="subject" defaultValue={t?.subject} className="input" /></div>
    <div className="sm:col-span-2"><label className="label">Texte</label><textarea name="body" defaultValue={t?.body} rows={6} className="input" required /></div>
  </>);
  return (
    <>
      <PageHeader eyebrow="Marketing" title="Modèles de messages" sub="Messages types WhatsApp, email et SMS, personnalisés automatiquement depuis la fiche 360°" />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          {list.length === 0 && <div className="card"><Empty>Aucun modèle.</Empty></div>}
          {list.map((t) => (
            <details key={t.id} className={`card p-4 ${t.active ? "" : "opacity-60"}`}>
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2"><Pill color={CH[t.channel as keyof typeof CH]?.[1] ?? "#8A8580"}>{CH[t.channel as keyof typeof CH]?.[0] ?? t.channel}</Pill><b>{t.name}</b>{!t.active && <span className="text-xs text-muted">inactif</span>}</span>
                <span className="max-w-xl truncate text-xs text-muted">{t.body}</span>
              </summary>
              <div className="mt-4"><ActionForm action={saveTemplate.bind(null, t.id)} className="grid gap-3 sm:grid-cols-2" cancel={<DeleteTemplate id={t.id} />}><Fields t={t} /></ActionForm></div>
            </details>
          ))}
        </div>
        <div className="space-y-4">
          <Card title="Nouveau modèle"><ActionForm action={saveTemplate.bind(null, null)} className="grid gap-3 sm:grid-cols-2" submit="Créer" resetOnOk><Fields /></ActionForm></Card>
          <Card title="Variables disponibles">
            <ul className="space-y-1 text-[12px]">{TEMPLATE_VARIABLES.map(([v, l]) => <li key={v} className="flex justify-between"><code className="text-brand">{v}</code><span className="text-muted">{l}</span></li>)}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}
