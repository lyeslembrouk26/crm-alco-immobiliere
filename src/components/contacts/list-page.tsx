import { parsePage } from "@/lib/params";
import Link from "next/link";
import { aliasedTable, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { campaigns, contacts, lots, residences, users } from "@/db/schema";
import type { User } from "@/db/schema";
import { contactOrder, contactWhere, type ListParams } from "@/lib/contact-query";
import { PAGE_SIZE, STAGES } from "@/lib/constants";
import { fmtDate, fmtDZD, fullName } from "@/lib/format";
import { can } from "@/lib/permissions";
import { getLookups } from "@/lib/services";
import { Avatar, Empty, PageHeader, PriorityBadge, SortLink, StageBadge } from "@/components/ui";
import { CreateProspectButton } from "./create-prospect";
import { ImportButton } from "./import-button";
import { BulkBar, SelectAll } from "./bulk";
import { Kanban } from "@/components/kanban";

export async function ContactsListPage({ kind, params, user }: { kind: "prospects" | "clients"; params: ListParams; user: User }) {
  const isClient = kind === "clients";
  const base = `/${kind}`;
  const view = params.view ?? "table";
  const page = parsePage(params.page);
  const where = contactWhere(params, user, isClient);
  const com = aliasedTable(users, "com");

  const limit = view === "pipeline" ? 400 : PAGE_SIZE;
  const [rows, [{ n: total }], lookups, stock] = await Promise.all([
    db.select({ c: contacts, residence: residences.name, commercial: com.name, campaign: campaigns.name })
      .from(contacts).leftJoin(residences, eq(residences.id, contacts.residenceId)).leftJoin(com, eq(com.id, contacts.commercialId))
      .leftJoin(campaigns, eq(campaigns.id, contacts.campaignId))
      .where(where).orderBy(contactOrder(params, com.name)).limit(limit).offset(view === "pipeline" ? 0 : (page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(contacts).where(where),
    getLookups(),
    db.select({ residenceId: lots.residenceId, typology: lots.typology, propertyType: lots.propertyType, status: lots.status }).from(lots),
  ]);
  const pages = Math.max(1, Math.ceil(Number(total) / PAGE_SIZE));
  const qs = (extra: Record<string, string | undefined>) =>
    "?" + new URLSearchParams(Object.entries({ ...params, ...extra }).filter(([, v]) => v) as [string, string][]).toString();
  const exportQs = new URLSearchParams(Object.entries({ ...params, kind }).filter(([, v]) => v)).toString();
  const archived = params.archived === "1";
  const filtered = ["q", "commercial", "residence", "source", "stage", "campaign", "sla", "temperature", "priority"].some((k) => params[k]);

  return (
    <>
      <PageHeader eyebrow="Commercial" title={isClient ? "Fichier Clients" : "Gestion des Prospects"}
        sub={isClient ? "Dossiers d'achat et clients convertis" : "Attribution, déduplication et scoring commercial des prospects"}>
        <div className="inline-flex rounded-lg border border-line bg-white p-0.5">
          {[["table", "Tableau"], ["cards", "Cartes"], ["pipeline", "Pipeline"]].map(([k, l]) => (
            <Link key={k} href={qs({ view: k, page: undefined })} className={`rounded-md px-3 py-1.5 text-[12px] font-semibold ${view === k ? "bg-brand text-white" : "text-muted hover:text-ink"}`}>{l}</Link>
          ))}
        </div>
        <a href={`/api/export?${exportQs}`} className="btn-secondary">Export Excel</a>
        {!isClient && can(user, "importContacts") && <ImportButton />}
        {!isClient && (
          <CreateProspectButton lookups={{ refs: lookups.refs, residences: lookups.residences, commercials: lookups.commercials, campaigns: lookups.campaigns, partners: lookups.partners, stock }}
            isCommercial={user.role === "commercial"} autoOpen={params.new === "1"} />
        )}
      </PageHeader>

      <form className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6" action={base}>
        <input type="hidden" name="view" value={view} />
        {archived && <input type="hidden" name="archived" value="1" />}
        <input name="q" defaultValue={params.q} placeholder="Rechercher nom, email, téléphone, réf…" className="input lg:col-span-2" />
        {can(user, "seeAllContacts") ? (
          <select name="commercial" defaultValue={params.commercial ?? ""} className="input">
            <option value="">Tous les commerciaux</option><option value="none">Non attribué</option>
            {lookups.commercials.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        ) : <span className="hidden lg:block" />}
        <select name="residence" defaultValue={params.residence ?? ""} className="input">
          <option value="">Toutes les résidences</option>
          {lookups.residences.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select name="source" defaultValue={params.source ?? ""} className="input">
          <option value="">Toutes les sources</option>
          {lookups.refs.source.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select name="stage" defaultValue={params.stage ?? ""} className="input">
          <option value="">Toutes les étapes</option>
          {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <select name="campaign" defaultValue={params.campaign ?? ""} className="input">
          <option value="">Toutes les campagnes</option>
          {lookups.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select name="temperature" defaultValue={params.temperature ?? ""} className="input">
          <option value="">Toutes températures</option><option value="chaud">Chaud</option><option value="moyen">Moyen</option><option value="froid">Froid</option>
        </select>
        <select name="priority" defaultValue={params.priority ?? ""} className="input">
          <option value="">Toutes priorités</option>{["Haute", "Moyen", "Basse"].map((p) => <option key={p}>{p}</option>)}
        </select>
        <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="sla" value="1" defaultChecked={params.sla === "1"} className="accent-[#2f6f5a]" /> Jamais contactés</label>
        <div className="flex justify-end gap-2 lg:col-span-2">
          {filtered && <Link href={`${base}?view=${view}${archived ? "&archived=1" : ""}`} className="btn-ghost">Réinitialiser</Link>}
          <button className="btn-primary">Filtrer</button>
        </div>
      </form>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted">
        <span><b className="text-ink">{Number(total)}</b> {isClient ? "client(s)" : "prospect(s)"}{archived ? " archivé(s)" : ""}
          <Link href={qs({ archived: archived ? undefined : "1", page: undefined })} className="ml-3 font-semibold text-brand">{archived ? "← Fiches actives" : "Voir les archives"}</Link></span>
        {view !== "pipeline" && rows.length > 0 && <BulkBar commercials={lookups.commercials} canAssign={can(user, "assignContacts")} archived={archived} />}
      </div>

      {rows.length === 0 && <div className="card"><Empty>Aucune fiche ne correspond à ces critères.</Empty></div>}

      {view === "table" && rows.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[1150px] text-[13px]">
            <thead><tr>
              <th className="th w-8"><SelectAll /></th>
              <th className="th"><SortLink col="nom" label="Nom & Prénom" params={params} base={base} /></th>
              <th className="th">Coordonnées</th>
              <th className="th"><SortLink col="budget" label="Budget" params={params} base={base} /></th>
              <th className="th">Résidence d'intérêt</th>
              <th className="th"><SortLink col="source" label="Source" params={params} base={base} /></th>
              <th className="th"><SortLink col="commercial" label="Commercial" params={params} base={base} /></th>
              <th className="th"><SortLink col="etape" label="Étape pipeline" params={params} base={base} /></th>
              <th className="th"><SortLink col="score" label="Score" params={params} base={base} /></th>
              <th className="th"><SortLink col="date" label="Date création" params={params} base={base} /></th>
              <th className="th">Mail bienvenue</th>
              <th className="th">Fiche 360°</th>
            </tr></thead>
            <tbody>
              {rows.map(({ c, residence, commercial, campaign }) => (
                <tr key={c.id} className="hover:bg-cream/60">
                  <td className="td"><input type="checkbox" name="ids" value={c.id} form="bulk-form" className="size-4 accent-[#2f6f5a]" /></td>
                  <td className="td"><div className="flex items-center gap-2.5"><Avatar name={c.lastName} />
                    <div><Link href={`/fiche/${c.id}`} className="font-semibold hover:text-brand">{fullName(c)}</Link><div className="ref">{isClient ? c.clientRef : c.ref}</div></div></div></td>
                  <td className="td"><div>{c.phone || "—"}</div><div className="text-xs text-muted">{c.email || "—"}</div></td>
                  <td className="td whitespace-nowrap">{fmtDZD(c.budget)}</td>
                  <td className="td">{residence ?? "—"}</td>
                  <td className="td">{c.source || "—"}{campaign && <div className="text-[11px] text-muted">{campaign}</div>}</td>
                  <td className="td">{commercial ?? <span className="text-muted">Non attribué</span>}</td>
                  <td className="td"><StageBadge stage={c.stage} />{!c.firstContactAt && !isClient && ["lead", "mql"].includes(c.stage) && <div className="mt-1 text-[10px] font-semibold text-warn">À contacter</div>}</td>
                  <td className="td"><span className="font-mono text-xs">{c.score}</span> <PriorityBadge p={c.priority} /></td>
                  <td className="td whitespace-nowrap">{fmtDate(c.createdAt)}</td>
                  <td className="td">{c.welcomeMailSentAt ? <span className="badge bg-ok/10 text-ok">Envoyé</span> : <span className="badge bg-black/5 text-muted">Non envoyé</span>}</td>
                  <td className="td"><Link href={`/fiche/${c.id}`} className="btn-secondary btn-sm">Ouvrir</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === "cards" && rows.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ c, residence, commercial }) => (
            <div key={c.id} className="card relative p-4 transition hover:border-brand/50">
              <input type="checkbox" name="ids" value={c.id} form="bulk-form" className="absolute right-3 top-3 size-4 accent-[#2f6f5a]" aria-label="Sélectionner" />
              <Link href={`/fiche/${c.id}`} className="block">
                <div className="flex items-start gap-3 pr-6"><Avatar name={c.lastName} size={40} />
                  <div className="min-w-0 flex-1"><div className="truncate font-semibold">{fullName(c)}</div><div className="ref">{isClient ? c.clientRef : c.ref}</div></div>
                  <StageBadge stage={c.stage} /></div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div><div className="label !mb-0">Téléphone</div>{c.phone || "—"}</div>
                  <div><div className="label !mb-0">Budget</div>{fmtDZD(c.budget)}</div>
                  <div><div className="label !mb-0">Résidence</div>{residence ?? "—"}</div>
                  <div><div className="label !mb-0">Commercial</div>{commercial ?? "Non attribué"}</div>
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-muted"><span>{c.source || "—"} · {fmtDate(c.createdAt)}</span><PriorityBadge p={c.priority} /></div>
              </Link>
            </div>
          ))}
        </div>
      )}

      {view === "pipeline" && rows.length > 0 && (
        <Kanban items={rows.map(({ c, commercial }) => ({
          id: c.id, name: fullName(c), ref: isClient ? c.clientRef ?? c.ref : c.ref, stage: c.stage, priority: c.priority,
          phone: c.phone, budget: c.budget, commercial: commercial ?? null,
        }))} />
      )}

      {view !== "pipeline" && pages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-[13px]">
          {page > 1 ? <Link className="btn-secondary" href={qs({ page: String(page - 1) })}>← Précédent</Link> : <span className="btn-secondary opacity-40">← Précédent</span>}
          <span className="text-muted">Page {page} / {pages}</span>
          {page < pages ? <Link className="btn-secondary" href={qs({ page: String(page + 1) })}>Suivant →</Link> : <span className="btn-secondary opacity-40">Suivant →</span>}
        </div>
      )}
    </>
  );
}
