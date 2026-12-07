import Link from "next/link";
import { asc, count, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { lots, residences, sales } from "@/db/schema";
import { saveResidence } from "@/app/actions/programmes";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtM, pct } from "@/lib/format";
import { can } from "@/lib/permissions";
import { getReferentials } from "@/lib/services";
import { ArcDecor } from "@/components/brand";
import { Empty, PageHeader, Progress } from "@/components/ui";
import { ActionForm } from "@/components/fiche/client";
import { ModalButton } from "@/components/reservation-actions";

export const metadata = { title: "Programmes" };

export default async function ProgrammesPage() {
  const u = await requireUser();
  const [list, stats, ca, refs] = await Promise.all([
    db.select().from(residences).orderBy(asc(residences.name)),
    db.select({ rid: lots.residenceId, status: lots.status, n: count(), value: sql<number>`sum(${lots.price})::bigint` }).from(lots).groupBy(lots.residenceId, lots.status),
    db.select({ rid: lots.residenceId, total: sql<number>`sum(${sales.netPrice})::bigint` }).from(sales).innerJoin(lots, eq(lots.id, sales.lotId))
      .where(inArray(sales.status, ["en_cours", "signe", "acte", "livre"])).groupBy(lots.residenceId),
    getReferentials(),
  ]);
  const st = (rid: number, s?: string) => stats.filter((x) => x.rid === rid && (!s || x.status === s)).reduce((a, x) => a + Number(x.n), 0);
  return (
    <>
      <PageHeader eyebrow="Produit" title="Programmes" sub="Résidences, avancement des travaux, livraison et commercialisation">
        {can(u, "manageStock") && (
          <ModalButton label="+ Nouvelle résidence" title="Nouvelle résidence">
            <ActionForm action={saveResidence.bind(null, null)} className="grid gap-3 sm:grid-cols-2" submit="Créer">
              <div className="sm:col-span-2"><label className="label">Nom *</label><input name="name" className="input" required /></div>
              <div><label className="label">Code (réf. courte)</label><input name="code" className="input" maxLength={6} /></div>
              <div><label className="label">Commune</label><select name="commune" className="input"><option value="">—</option>{refs.commune.map((c) => <option key={c}>{c}</option>)}</select></div>
              <div><label className="label">Début des travaux</label><input type="date" name="worksStartDate" className="input" /></div>
              <div><label className="label">Livraison prévue</label><input type="date" name="deliveryDate" className="input" /></div>
            </ActionForm>
          </ModalButton>
        )}
      </PageHeader>
      {list.length === 0 && <div className="card"><Empty>Aucune résidence. Créez votre premier programme.</Empty></div>}
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {list.map((r) => {
          const total = st(r.id), sold = st(r.id, "vendu"), free = st(r.id, "libre");
          const revenue = Number(ca.find((x) => x.rid === r.id)?.total ?? 0);
          return (
            <Link key={r.id} href={`/programmes/${r.id}`} className="card group overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
              <div className="relative h-40 overflow-hidden" style={{ background: "linear-gradient(135deg, #164b43, #0d3a35 60%, #082420)" }}>
                {r.imageName ? <img src={`/api/files/${r.imageName}`} alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_30%] transition duration-700 group-hover:scale-105" />
                  : <><ArcDecor className="absolute -bottom-10 -left-10 w-[460px]" lines={6} /><img src="/brand/emblem-white.png" alt="" className="absolute right-5 top-5 h-12 opacity-40" /></>}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-4 text-white">
                  <div className="font-serif text-2xl font-semibold">{r.name}</div>
                  <div className="text-xs text-white/80">{[r.commune, r.wilaya].filter(Boolean).join(", ")}{r.code && ` · ${r.code}`}{!r.active && " · inactive"}</div>
                </div>
              </div>
              <div className="space-y-3 p-4 text-[13px]">
                <div><div className="flex justify-between"><span className="text-muted">Avancement des travaux</span><b>{r.progress} %</b></div><Progress value={r.progress} className="mt-1" /></div>
                <div><div className="flex justify-between"><span className="text-muted">Commercialisation</span><b>{pct(sold, total)} % vendus</b></div><Progress value={pct(sold, total)} className="mt-1" /></div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-cream py-2"><div className="font-serif text-xl font-semibold text-brand-dark">{free}</div><div className="text-[10px] text-muted">libres / {total}</div></div>
                  <div className="rounded-lg bg-cream py-2"><div className="font-serif text-xl font-semibold text-brand-dark">{st(r.id, "option") + st(r.id, "reserve")}</div><div className="text-[10px] text-muted">options & résa</div></div>
                  <div className="rounded-lg bg-cream py-2"><div className="font-serif text-xl font-semibold text-brand-dark">{fmtM(revenue)}</div><div className="text-[10px] text-muted">CA signé</div></div>
                </div>
                <div className="text-xs text-muted">Livraison prévue : <b className="text-ink">{fmtDate(r.deliveryDate)}</b></div>
              </div>
            </Link>
          );
        })}
      </div>
    </>
  );
}
