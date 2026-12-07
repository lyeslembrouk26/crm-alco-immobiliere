import { parseId } from "@/lib/params";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { installments, lots, priceHistory, residencePhases, residences, sales, salesCenters, users } from "@/db/schema";
import { addLots, revisePrices, savePhase, saveResidence, updateLot, uploadResidenceImage } from "@/app/actions/programmes";
import { requireUser } from "@/lib/auth";
import { LOT_STATUSES } from "@/lib/constants";
import { fmtDate, fmtDateTime, fmtDZD, fmtM, pct } from "@/lib/format";
import { can } from "@/lib/permissions";
import { getReferentials } from "@/lib/services";
import { getSettings } from "@/lib/settings";
import { Card, Empty, HBars, Kpi, LotStatusBadge, PageHeader, Progress, Tabs } from "@/components/ui";
import { ActionForm } from "@/components/fiche/client";
import { LotDelete } from "@/components/settings-client";

export default async function ProgrammePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const u = await requireUser();
  const id = parseId((await params).id);
  if (!id) notFound();
  const { tab = "apercu" } = await searchParams;
  const [r] = await db.select().from(residences).where(eq(residences.id, id));
  if (!r) notFound();
  const [lotList, phasesDb, refs, centers, { phases }, soldRows, history] = await Promise.all([
    db.select().from(lots).where(eq(lots.residenceId, id)).orderBy(asc(lots.building), asc(lots.numero)),
    db.select().from(residencePhases).where(eq(residencePhases.residenceId, id)),
    getReferentials(), db.select().from(salesCenters), getSettings(),
    db.select({ s: sales }).from(sales).innerJoin(lots, eq(lots.id, sales.lotId)).where(and(eq(lots.residenceId, id), inArray(sales.status, ["en_cours", "signe", "acte", "livre"]))),
    db.select({ h: priceHistory, lot: lots.numero, by: users.name }).from(priceHistory).innerJoin(lots, eq(lots.id, priceHistory.lotId)).leftJoin(users, eq(users.id, priceHistory.userId))
      .where(eq(lots.residenceId, id)).orderBy(desc(priceHistory.createdAt)).limit(30),
  ]);
  const manage = can(u, "manageStock");
  const count = (s?: string) => lotList.filter((l) => !s || l.status === s).length;
  const ca = soldRows.reduce((a, x) => a + x.s.netPrice, 0);
  const stockValue = lotList.filter((l) => l.status === "libre").reduce((a, l) => a + l.price, 0);
  const avgM2 = (() => { const v = lotList.filter((l) => l.surface && l.propertyType === "Appartement"); return v.length ? v.reduce((a, l) => a + l.price / Number(l.surface), 0) / v.length : null; })();
  const calledByPhase = soldRows.length ? await db.select({ phaseKey: installments.phaseKey }).from(installments)
    .where(and(inArray(installments.saleId, soldRows.map((x) => x.s.id)), isNotNull(installments.calledAt))) : [];
  const typologies = [...new Set(lotList.map((l) => l.typology))];

  return (
    <>
      <Link href="/programmes" className="text-sm text-muted hover:text-ink">← Programmes</Link>
      <PageHeader eyebrow={`Programme ${r.code || ""}`} title={r.name} sub={[r.address || r.commune, r.permitNumber && `Permis ${r.permitNumber}`].filter(Boolean).join(" · ")}>
        <Link href={`/stock?residence=${id}`} className="btn-secondary">Grille des disponibilités</Link>
        <a href={`/api/export?kind=stock&residence=${id}`} className="btn-secondary">Export lots</a>
      </PageHeader>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <Kpi label="Lots" value={count()} hint={`${count("libre")} libres`} />
        <Kpi label="Vendus" value={`${pct(count("vendu"), count())} %`} hint={`${count("vendu")} lots`} />
        <Kpi label="Options / réservés" value={count("option") + count("reserve")} />
        <Kpi label="CA signé (DZD)" value={fmtM(ca)} />
        <Kpi label="Stock libre valorisé" value={fmtM(stockValue)} />
        <Kpi label="Prix moyen m²" value={avgM2 ? fmtDZD(Math.round(avgM2)) : "—"} />
      </div>
      <Tabs active={tab} tabs={[{ key: "apercu", label: "Aperçu" }, { key: "avancement", label: "Avancement & appels de fonds" }, { key: "lots", label: "Lots & prix", count: count() }, { key: "stats", label: "Statistiques" }]} />

      {tab === "apercu" && (
        <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
          <Card title="Fiche programme">
            {manage ? (
              <ActionForm action={saveResidence.bind(null, id)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div><label className="label">Nom</label><input name="name" defaultValue={r.name} className="input" required /></div>
                <div><label className="label">Code</label><input name="code" defaultValue={r.code} className="input" /></div>
                <div><label className="label">Statut</label><select name="active" defaultValue={r.active ? "on" : "off"} className="input"><option value="on">En commercialisation</option><option value="off">Inactive</option></select></div>
                <div><label className="label">Commune</label><select name="commune" defaultValue={r.commune} className="input"><option value="">—</option>{refs.commune.map((c) => <option key={c}>{c}</option>)}</select></div>
                <div><label className="label">Wilaya</label><input name="wilaya" defaultValue={r.wilaya} className="input" /></div>
                <div><label className="label">N° permis de construire</label><input name="permitNumber" defaultValue={r.permitNumber} className="input" /></div>
                <div className="lg:col-span-3"><label className="label">Adresse</label><input name="address" defaultValue={r.address} className="input" /></div>
                <div><label className="label">Début des travaux</label><input type="date" name="worksStartDate" defaultValue={r.worksStartDate ?? ""} className="input" /></div>
                <div><label className="label">Livraison prévue</label><input type="date" name="deliveryDate" defaultValue={r.deliveryDate ?? ""} className="input" /></div>
                <div><label className="label">Avancement global (%)</label><input type="number" min={0} max={100} name="progress" defaultValue={r.progress} className="input" /></div>
                <div><label className="label">Sales center</label><select name="salesCenterId" defaultValue={r.salesCenterId ?? ""} className="input"><option value="">—</option>{centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                <div><label className="label">Lien brochure</label><input name="brochureUrl" defaultValue={r.brochureUrl} className="input" /></div>
                <div><label className="label">Lien Google Maps</label><input name="mapsUrl" defaultValue={r.mapsUrl} className="input" /></div>
                <div className="lg:col-span-3"><label className="label">Description commerciale</label><textarea name="description" defaultValue={r.description} rows={3} className="input" /></div>
              </ActionForm>
            ) : (
              <div className="space-y-2 text-[13px]"><p>{r.description || "—"}</p><p className="text-muted">Livraison prévue : {fmtDate(r.deliveryDate)} · Avancement : {r.progress} %</p>
                {r.brochureUrl && <a href={r.brochureUrl} target="_blank" className="font-semibold text-brand">Brochure</a>}</div>
            )}
          </Card>
          <div className="space-y-4">
            <Card title="Visuel">
              {r.imageName ? <img src={`/api/files/${r.imageName}`} alt="" className="mb-3 w-full rounded-lg object-cover" /> : <p className="mb-3 text-sm text-muted">Aucun visuel : un décor aux couleurs de la marque est affiché.</p>}
              {manage && <ActionForm action={uploadResidenceImage.bind(null, id)} className="grid gap-2" submit="Téléverser"><input type="file" name="image" accept="image/png,image/jpeg,image/webp" className="input" /></ActionForm>}
            </Card>
            <Card title="Avancement"><div className="mb-1 flex justify-between text-[13px]"><span>Travaux</span><b>{r.progress} %</b></div><Progress value={r.progress} />
              <ul className="mt-3 space-y-1 text-[13px]">{phases.map((p) => { const d = phasesDb.find((x) => x.phaseKey === p.key); return (
                <li key={p.key} className="flex justify-between"><span className={d?.reachedAt ? "font-semibold" : "text-muted"}>{d?.reachedAt ? "✓" : "○"} {p.label}</span><span className="text-xs text-muted">{d?.reachedAt ? fmtDate(d.reachedAt) : d?.plannedDate ? `prévu ${fmtDate(d.plannedDate)}` : ""}</span></li>
              ); })}</ul></Card>
          </div>
        </div>
      )}

      {tab === "avancement" && (
        <Card title="Phases du chantier" action={<span className="text-xs text-muted">Déclarer une phase atteinte émet automatiquement les appels de fonds de toutes les ventes de la résidence.</span>}>
          <div className="space-y-3">
            {phases.map((p, i) => {
              const d = phasesDb.find((x) => x.phaseKey === p.key);
              const called = calledByPhase.filter((x) => x.phaseKey === p.key).length;
              return (
                <div key={p.key} className={`rounded-xl border p-4 ${d?.reachedAt ? "border-brand/40 bg-brand/5" : "border-line bg-white"}`}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <b className="text-[14px]">{i + 1}. {p.label}</b>
                    <span className="flex items-center gap-3 text-xs text-muted">{d?.reachedAt ? <span className="badge bg-ok/10 text-ok">Atteinte le {fmtDate(d.reachedAt)}</span> : <span className="badge bg-black/5">À venir</span>}
                      {called > 0 && <>{called} appel(s) émis <a className="font-semibold text-brand" target="_blank" href={`/print/appels-fonds?residence=${id}&phase=${p.key}`}>Imprimer les lettres</a></>}</span>
                  </div>
                  {can(u, "managePhases") && (
                    <ActionForm action={savePhase.bind(null, id, p.key)} className="grid gap-2 sm:grid-cols-[1fr_1fr_2fr_auto]" submit="Enregistrer">
                      <div><label className="label">Date prévue</label><input type="date" name="plannedDate" defaultValue={d?.plannedDate ?? ""} className="input" /></div>
                      <div><label className="label">Date atteinte</label><input type="date" name="reachedAt" defaultValue={d?.reachedAt ?? ""} className="input" /></div>
                      <div><label className="label">Constat / notes</label><input name="notes" defaultValue={d?.notes ?? ""} className="input" placeholder="PV de constat, bureau de contrôle…" /></div>
                    </ActionForm>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {tab === "lots" && (
        <div className="space-y-4">
          {manage && (
            <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
              <Card title="Ajouter des lots">
                <p className="mb-3 text-xs text-muted">Un numéro seul crée un lot ; « de 101 à 120 » crée la série complète avec les mêmes caractéristiques.</p>
                <ActionForm action={addLots} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6" submit="Ajouter" resetOnOk>
                  <input type="hidden" name="residenceId" value={id} />
                  <input name="building" placeholder="Bloc (A, B…)" className="input" />
                  <input name="prefix" placeholder="Préfixe (ex. A-)" className="input" />
                  <input name="from" placeholder="N° (ou début)" className="input" required />
                  <input name="to" placeholder="Fin de série" className="input" />
                  <select name="propertyType" className="input">{refs.type_bien.map((t) => <option key={t}>{t}</option>)}</select>
                  <select name="typology" className="input"><option value="">Typologie</option>{refs.typologie.map((t) => <option key={t}>{t}</option>)}</select>
                  <input name="price" placeholder="Prix catalogue DZD" className="input" inputMode="numeric" required />
                  <input name="surface" placeholder="Surface m²" className="input" />
                  <input name="floor" placeholder="Étage" type="number" className="input" />
                  <input name="bedrooms" placeholder="Chambres" type="number" className="input" />
                  <select name="orientation" className="input"><option value="">Orientation</option>{refs.orientation.map((o) => <option key={o}>{o}</option>)}</select>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="hasBalcony" className="accent-[#2f6f5a]" /> Balcon</label>
                </ActionForm>
              </Card>
              <Card title="Révision des prix">
                <ActionForm action={revisePrices.bind(null, id)} className="grid gap-3" submit="Appliquer aux lots libres">
                  <div className="grid grid-cols-2 gap-2"><div><label className="label">Variation %</label><input name="pct" className="input" placeholder="ex. 3 ou -2" required /></div>
                    <div><label className="label">Typologie</label><select name="typology" className="input"><option value="">Toutes</option>{typologies.map((t) => <option key={t}>{t}</option>)}</select></div></div>
                  <div><label className="label">Motif</label><input name="reason" className="input" placeholder="Révision annuelle, avancement…" /></div>
                </ActionForm>
                <p className="mt-2 text-[11px] text-muted">Arrondi à 10 000 DZD. Les lots engagés ne changent pas de prix. Chaque variation est historisée.</p>
              </Card>
            </div>
          )}
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[1000px] text-[13px]">
              <thead><tr>{["Réf lot", "Bloc", "Type", "Typologie", "Surface", "Étage", "Orientation", "Prix catalogue", "Prix / m²", "Statut", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>{lotList.map((l) => (
                <tr key={l.id} className="hover:bg-cream/60">
                  <td className="td"><Link href={`/stock/lot/${l.id}`} className="font-mono text-xs font-semibold text-brand hover:underline">{r.name}-{l.typology}-{l.numero}</Link></td>
                  <td className="td">{l.building || "—"}</td><td className="td">{l.propertyType}</td>
                  {manage ? (
                    <td className="td" colSpan={8}>
                      <ActionForm action={updateLot.bind(null, l.id)} className="grid grid-cols-[110px_70px_60px_100px_130px_90px_110px_auto] items-center gap-1.5" submit="✓">
                        <select name="typology" defaultValue={l.typology} className="input !py-1">{refs.typologie.map((t) => <option key={t}>{t}</option>)}</select>
                        <input name="surface" defaultValue={l.surface ? Number(l.surface) : ""} className="input !py-1" />
                        <input name="floor" defaultValue={l.floor ?? ""} className="input !py-1" />
                        <select name="orientation" defaultValue={l.orientation} className="input !py-1"><option value="">—</option>{refs.orientation.map((o) => <option key={o}>{o}</option>)}</select>
                        <input name="price" defaultValue={l.price} className="input !py-1" title={fmtDZD(l.price)} />
                        <span className="text-xs text-muted">{l.surface ? fmtDZD(Math.round(l.price / Number(l.surface))) : "—"}</span>
                        <select name="status" defaultValue={l.status} className="input !py-1" style={{ color: LOT_STATUSES[l.status].color }}>
                          {Object.entries(LOT_STATUSES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                        </select>
                        {l.status === "libre" ? <LotDelete id={l.id} /> : <span />}
                      </ActionForm>
                    </td>
                  ) : (<>
                    <td className="td">{l.typology}</td><td className="td">{l.surface ? Number(l.surface) : "—"} m²</td><td className="td">{l.floor ?? "—"}</td><td className="td">{l.orientation || "—"}</td>
                    <td className="td">{fmtDZD(l.price)}</td><td className="td">{l.surface ? fmtDZD(Math.round(l.price / Number(l.surface))) : "—"}</td><td className="td"><LotStatusBadge s={l.status} /></td><td className="td" />
                  </>)}
                </tr>
              ))}</tbody>
            </table>
            {lotList.length === 0 && <Empty>Aucun lot dans cette résidence.</Empty>}
          </div>
          {history.length > 0 && (
            <Card title="Historique des prix" pad={false}>
              <table className="w-full text-[13px]"><thead><tr>{["Date", "Lot", "Ancien prix", "Nouveau prix", "Variation", "Motif", "Par"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
                <tbody>{history.map(({ h, lot, by }) => (
                  <tr key={h.id}><td className="td">{fmtDateTime(h.createdAt)}</td><td className="td">{lot}</td><td className="td">{fmtDZD(h.oldPrice)}</td><td className="td">{fmtDZD(h.newPrice)}</td>
                    <td className={`td font-semibold ${h.newPrice >= h.oldPrice ? "text-ok" : "text-bad"}`}>{(((h.newPrice - h.oldPrice) / h.oldPrice) * 100).toFixed(1)} %</td><td className="td">{h.reason}</td><td className="td">{by ?? "—"}</td></tr>
                ))}</tbody></table>
            </Card>
          )}
        </div>
      )}

      {tab === "stats" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Écoulement par typologie">
            <HBars rows={typologies.map((t) => ({ label: t, value: lotList.filter((l) => l.typology === t && l.status === "vendu").length, sub: `/ ${lotList.filter((l) => l.typology === t).length}` }))} />
          </Card>
          <Card title="Stock libre par typologie (valeur)">
            <HBars rows={typologies.map((t) => ({ label: t, value: lotList.filter((l) => l.typology === t && l.status === "libre").reduce((a, l) => a + l.price, 0) }))} format={(n) => fmtM(n)} />
          </Card>
          <Card title="Répartition du stock">
            <HBars rows={Object.entries(LOT_STATUSES).map(([k, v]) => ({ label: v.label, value: count(k) }))} />
          </Card>
        </div>
      )}
    </>
  );
}
