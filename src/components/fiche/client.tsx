"use client";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { useFormAction } from "@/components/use-form-action";
import { anonymizeContact, convertToClient, mergeContacts, revertToLead, setArchived, setCommercial, setStage } from "@/app/actions/contacts";
import {
  addToWaitlist, deleteDocument, deleteProject, logNote, logPositionSent, logProposal, quickLog, recomputeScore, setAppointmentStatus,
  setPrimaryProject, toggleTask, visitStep, welcomeMail, type ActionState,
} from "@/app/actions/fiche";
import { LOST_REASONS, STAGES, type Stage } from "@/lib/constants";
import { simulateLoan, borrowingCapacity } from "@/lib/finance";
import { fmtDZD, fmtNum, intlPhone } from "@/lib/format";
import { renderTemplate } from "@/lib/templates";
import { Modal } from "@/components/modal";

type Act = (state: ActionState, fd: FormData) => Promise<ActionState>;

/** Formulaire générique branché sur une server action, avec message de retour */
export function ActionForm({ action, children, className, submit = "Enregistrer", resetOnOk, cancel, danger }: {
  action: Act; children: React.ReactNode; className?: string; submit?: string; resetOnOk?: boolean; cancel?: React.ReactNode; danger?: boolean;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, onSubmit, pending] = useFormAction(async (s: ActionState, fd: FormData) => {
    const r = await action(s, fd);
    if (r?.ok && resetOnOk) ref.current?.reset();
    return r;
  }, null);
  return (
    <form ref={ref} onSubmit={onSubmit} className={className}>
      {children}
      <div className="col-span-full flex flex-wrap items-center justify-end gap-3 pt-1">
        {state?.error && <span className="mr-auto text-sm text-bad">{state.error}</span>}
        {state?.ok && <span className="mr-auto text-sm text-ok">✓ {state.ok}</span>}
        {cancel}
        <button className={danger ? "btn-danger" : "btn-primary"} disabled={pending}>{pending ? "…" : submit}</button>
      </div>
    </form>
  );
}

export function useAct() {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const run = (fn: () => Promise<unknown>) => start(async () => {
    try { setErr(""); const r = (await fn()) as ActionState | undefined; if (r?.error) setErr(r.error); } catch (e) { setErr((e as Error).message); }
  });
  return { pending, err, run };
}

export function HeaderControls({ id, stage, commercialId, commercials, canAssign, isClient }: {
  id: number; stage: string; commercialId: number | null; commercials: { id: number; name: string }[]; canAssign: boolean; isClient: boolean;
}) {
  const { pending, err, run } = useAct();
  const [lost, setLost] = useState(false);
  const [reason, setReason] = useState(LOST_REASONS[0]);
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div><label className="label">Étape</label>
        <select className="input !w-44" value={stage} disabled={pending} onChange={(e) => e.target.value === "perdu" ? setLost(true) : run(() => setStage(id, e.target.value as Stage))}>
          {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select></div>
      <div><label className="label">Commercial</label>
        <select className="input !w-48" value={commercialId ?? ""} disabled={pending || !canAssign} onChange={(e) => run(() => setCommercial(id, e.target.value ? Number(e.target.value) : null))}>
          <option value="">Non attribué</option>{commercials.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></div>
      {isClient ? (
        <button className="btn-secondary" disabled={pending} title="Corriger : repasser ce client en lead"
          onClick={() => confirm("Repasser ce client en lead ?") && run(() => revertToLead(id))}>Rendre lead</button>
      ) : (
        <button className="btn-primary" disabled={pending} onClick={() => confirm("Convertir cette fiche en client ?") && run(() => convertToClient(id))}>Convertir en client</button>
      )}
      {err && <span className="w-full text-sm text-bad">{err}</span>}
      <Modal open={lost} onClose={() => setLost(false)} title="Marquer comme perdu">
        <label className="label">Motif de perte</label>
        <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>{LOST_REASONS.map((r) => <option key={r}>{r}</option>)}</select>
        <div className="mt-4 flex justify-end gap-2"><button className="btn-secondary" onClick={() => setLost(false)}>Annuler</button>
          <button className="btn-danger" onClick={() => { setLost(false); run(() => setStage(id, "perdu", reason)); }}>Confirmer</button></div>
      </Modal>
    </div>
  );
}

type Tpl = { id: number; name: string; channel: string; subject: string; body: string };
type Consent = { whatsapp: boolean; email: boolean; sms: boolean };

export function QuickActions({ id, phone, email, name, hasWelcome, templates, vars, consent }: {
  id: number; phone: string; email: string; name: string; hasWelcome: boolean; templates: Tpl[]; vars: Record<string, string>; consent: Consent;
}) {
  const { pending, err, run } = useAct();
  const [tplOpen, setTplOpen] = useState(false);
  const wa = intlPhone(phone);
  const btn = "btn-secondary flex-1 min-w-[118px]";
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <a className={btn} href={phone ? `tel:${phone}` : undefined} onClick={() => phone && run(() => quickLog(id, "appel", "Appel sortant"))}>📞 Appeler</a>
        <a className={btn} target="_blank" rel="noreferrer" href={phone ? `https://wa.me/${wa}` : undefined} onClick={() => phone && run(() => quickLog(id, "whatsapp", "Conversation WhatsApp"))}>💬 WhatsApp</a>
        <a className={btn} href={email ? `mailto:${email}` : undefined} onClick={() => email && run(() => quickLog(id, "email", "Email envoyé"))}>✉️ Email</a>
        <button className={btn} onClick={() => setTplOpen(true)}>📝 Message type</button>
        <a className={btn} href="?tab=rdv">📅 RDV</a>
        <a className={btn} href="?tab=taches">🔁 Relancer</a>
        <a className={btn} href="?tab=documents">📎 Ajouter Doc</a>
        {!hasWelcome && email && <button className={btn} disabled={pending} onClick={() => run(() => welcomeMail(id))}>👋 Mail de bienvenue</button>}
      </div>
      {err && <p className="mt-2 text-sm text-bad">{err}</p>}
      {!phone && <p className="mt-2 text-xs text-muted">Aucun téléphone pour {name}.</p>}
      <TemplateModal open={tplOpen} onClose={() => setTplOpen(false)} id={id} phone={phone} email={email} templates={templates} vars={vars} consent={consent} />
    </div>
  );
}

function TemplateModal({ open, onClose, id, phone, email, templates, vars, consent }: {
  open: boolean; onClose: () => void; id: number; phone: string; email: string; templates: Tpl[]; vars: Record<string, string>; consent: Consent;
}) {
  const [tid, setTid] = useState(templates[0]?.id ?? 0);
  const tpl = templates.find((t) => t.id === tid);
  const [text, setText] = useState("");
  const { run } = useAct();
  const rendered = useMemo(() => (tpl ? renderTemplate(tpl.body, vars) : ""), [tpl, vars]);
  const subject = tpl ? renderTemplate(tpl.subject, vars) : "";
  const body = text || rendered;
  const channel = tpl?.channel ?? "whatsapp";
  const allowed = channel === "whatsapp" ? consent.whatsapp : channel === "email" ? consent.email : consent.sms;
  const missing = (body.match(/\{[a-z_]+\}/g) ?? []).join(", ");
  const href = channel === "whatsapp" ? (phone ? `https://wa.me/${intlPhone(phone)}?text=${encodeURIComponent(body)}` : undefined)
    : channel === "email" ? (email ? `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` : undefined)
    : phone ? `sms:+${intlPhone(phone)}?body=${encodeURIComponent(body)}` : undefined;
  return (
    <Modal open={open} onClose={onClose} title="Envoyer un message type" wide>
      {templates.length === 0 ? <p className="text-sm text-muted">Aucun modèle actif. Créez-en dans Marketing → Modèles de messages.</p> : (
        <div className="grid gap-4 md:grid-cols-[240px_1fr]">
          <div className="space-y-1">
            {templates.map((t) => (
              <button key={t.id} onClick={() => { setTid(t.id); setText(""); }} className={`block w-full rounded-lg px-3 py-2 text-left text-[13px] ${t.id === tid ? "bg-brand text-white" : "hover:bg-cream"}`}>
                <div className="font-semibold">{t.name}</div><div className={`text-[11px] uppercase ${t.id === tid ? "text-white/70" : "text-muted"}`}>{t.channel}</div>
              </button>
            ))}
          </div>
          <div className="space-y-3">
            {!allowed && <p className="rounded-lg bg-warn/10 p-2.5 text-xs text-warn">⚠️ Le contact n'a pas donné son consentement pour le canal {channel}. Vérifiez avant d'envoyer.</p>}
            {subject && <div><label className="label">Objet</label><input className="input" readOnly value={subject} /></div>}
            <div><label className="label">Message (modifiable)</label><textarea className="input font-[inherit]" rows={9} value={body} onChange={(e) => setText(e.target.value)} /></div>
            {missing && <p className="text-xs text-warn">Variables non renseignées : {missing}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn-secondary" onClick={() => navigator.clipboard?.writeText(body)}>Copier</button>
              <a className={`btn-primary ${href ? "" : "pointer-events-none opacity-50"}`} href={href} target="_blank" rel="noreferrer"
                onClick={() => { run(() => quickLog(id, channel as "whatsapp", tpl ? `[${tpl.name}] ${body}` : body)); onClose(); }}>
                Ouvrir {channel === "whatsapp" ? "WhatsApp" : channel === "email" ? "l'email" : "les SMS"}
              </a>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Menu « Plus » : proposition, liste d'attente, impression, fusion, archivage, anonymisation */
export function MoreMenu({ id, archived, canMerge, canAnonymize, duplicates, residences, typologies, freeLots, defaults }: {
  id: number; archived: boolean; canMerge: boolean; canAnonymize: boolean;
  duplicates: { id: number; label: string }[]; residences: { id: number; name: string }[]; typologies: string[];
  freeLots: { id: number; residenceId: number; label: string; price: number }[];
  defaults: { residenceId: number | null; typology: string; budget: number | null; rate: number; years: number; validity: number };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [modal, setModal] = useState<"" | "proposal" | "waitlist" | "merge">("");
  const { pending, err, run } = useAct();
  const item = "block w-full px-3 py-2 text-left text-[13px] hover:bg-cream";
  return (
    <div className="relative">
      <button className="btn-secondary" onClick={() => setOpen(!open)}>Plus ▾</button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-1 w-64 rounded-xl border border-line bg-white py-1 shadow-xl" onMouseLeave={() => setOpen(false)}>
          <button className={item} onClick={() => { setModal("proposal"); setOpen(false); }}>📄 Proposition commerciale</button>
          <button className={item} onClick={() => { setModal("waitlist"); setOpen(false); }}>⏳ Ajouter en liste d'attente</button>
          <a className={item} href={`/print/fiche/${id}`} target="_blank">🖨️ Imprimer la fiche</a>
          {canMerge && <button className={item} onClick={() => { setModal("merge"); setOpen(false); }}>🔗 Fusionner un doublon</button>}
          <button className={item} onClick={() => confirm(archived ? "Restaurer cette fiche ?" : "Archiver cette fiche ?") && run(() => setArchived(id, !archived))}>{archived ? "♻️ Restaurer" : "🗄️ Archiver"}</button>
          {canAnonymize && <button className={`${item} text-bad`} onClick={() => confirm("Anonymiser définitivement cette fiche (droit à l'effacement) ?") && run(() => anonymizeContact(id))}>🛡️ Anonymiser (droit à l'effacement)</button>}
        </div>
      )}
      {err && <p className="absolute right-0 top-full mt-1 w-64 text-xs text-bad">{err}</p>}
      <ProposalModal open={modal === "proposal"} onClose={() => setModal("")} id={id} residences={residences} freeLots={freeLots} defaults={defaults} />
      <Modal open={modal === "waitlist"} onClose={() => setModal("")} title="Ajouter en liste d'attente">
        <p className="mb-3 text-sm text-muted">Le commercial sera notifié dès qu'un lot correspondant se libère (option expirée, annulation, désistement, nouveau lot).</p>
        <ActionForm action={addToWaitlist.bind(null, id)} className="grid gap-3 sm:grid-cols-2" submit="Ajouter">
          <div><label className="label">Résidence</label><select name="residenceId" defaultValue={defaults.residenceId ?? ""} className="input"><option value="">Toutes</option>{residences.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
          <div><label className="label">Typologie</label><select name="typology" defaultValue={defaults.typology} className="input"><option value="">Toutes</option>{typologies.map((t) => <option key={t}>{t}</option>)}</select></div>
          <div><label className="label">Budget maximum (DZD)</label><input name="budgetMax" defaultValue={defaults.budget ?? ""} className="input" /></div>
          <div><label className="label">Note</label><input name="notes" className="input" /></div>
        </ActionForm>
      </Modal>
      <Modal open={modal === "merge"} onClose={() => setModal("")} title="Fusionner un doublon dans cette fiche">
        <p className="mb-3 text-sm text-muted">L'historique, les documents, tâches, RDV, réservations et ventes du doublon sont rattachés à cette fiche, puis le doublon est supprimé.</p>
        <MergeForm id={id} duplicates={duplicates} onDone={() => { setModal(""); router.refresh(); }} />
        {pending && <p className="text-xs text-muted">…</p>}
      </Modal>
    </div>
  );
}

function MergeForm({ id, duplicates, onDone }: { id: number; duplicates: { id: number; label: string }[]; onDone: () => void }) {
  const [other, setOther] = useState(duplicates[0] ? String(duplicates[0].id) : "");
  const { pending, err, run } = useAct();
  return (
    <div className="space-y-3">
      {duplicates.length > 0 && <div><label className="label">Doublons détectés</label>
        <select className="input" value={other} onChange={(e) => setOther(e.target.value)}>{duplicates.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></div>}
      <div><label className="label">…ou numéro interne de la fiche à absorber</label><input className="input" value={other} onChange={(e) => setOther(e.target.value.replace(/\D/g, ""))} placeholder="ex. 128" /></div>
      {err && <p className="text-sm text-bad">{err}</p>}
      <div className="flex justify-end"><button className="btn-danger" disabled={pending || !other}
        onClick={() => confirm("Confirmer la fusion ? Cette action est définitive.") && run(async () => { await mergeContacts(id, Number(other)); onDone(); })}>Fusionner</button></div>
    </div>
  );
}

function ProposalModal({ open, onClose, id, residences, freeLots, defaults }: {
  open: boolean; onClose: () => void; id: number; residences: { id: number; name: string }[];
  freeLots: { id: number; residenceId: number; label: string; price: number }[];
  defaults: { residenceId: number | null; rate: number; years: number; validity: number };
}) {
  const [res, setRes] = useState(defaults.residenceId ? String(defaults.residenceId) : "");
  const [lot, setLot] = useState("");
  const [discount, setDiscount] = useState("");
  const [down, setDown] = useState("");
  const [rate, setRate] = useState(String(defaults.rate));
  const [years, setYears] = useState(String(defaults.years));
  const [withLoan, setWithLoan] = useState(true);
  const { pending, run } = useAct();
  const avail = freeLots.filter((l) => !res || l.residenceId === Number(res));
  const sel = freeLots.find((l) => l.id === Number(lot));
  const open_ = () => {
    if (!sel) return;
    const q = new URLSearchParams({ lot: String(sel.id), remise: discount.replace(/\D/g, "") || "0", ...(withLoan ? { apport: down.replace(/\D/g, "") || "0", taux: rate, duree: years } : {}) });
    run(async () => { await logProposal(id, `${sel.label} — ${fmtDZD(sel.price - (Number(discount.replace(/\D/g, "")) || 0))}`); window.open(`/print/proposition/${id}?${q}`, "_blank"); onClose(); });
  };
  return (
    <Modal open={open} onClose={onClose} title="Proposition commerciale" wide>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Résidence</label><select className="input" value={res} onChange={(e) => { setRes(e.target.value); setLot(""); }}><option value="">Toutes</option>{residences.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
        <div><label className="label">Lot proposé (libre)</label><select className="input" value={lot} onChange={(e) => setLot(e.target.value)}><option value="">Choisir…</option>{avail.map((l) => <option key={l.id} value={l.id}>{l.label} — {fmtDZD(l.price)}</option>)}</select></div>
        <div><label className="label">Remise proposée (DZD)</label><input className="input" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" /></div>
        <div><label className="label">Validité</label><input className="input bg-cream" readOnly value={`${defaults.validity} jours`} /></div>
        <label className="flex items-center gap-2 text-[13px] sm:col-span-2"><input type="checkbox" checked={withLoan} onChange={(e) => setWithLoan(e.target.checked)} className="accent-[#2f6f5a]" /> Inclure une simulation de financement</label>
        {withLoan && <>
          <div><label className="label">Apport (DZD)</label><input className="input" value={down} onChange={(e) => setDown(e.target.value)} placeholder="ex. 6 000 000" /></div>
          <div className="grid grid-cols-2 gap-2"><div><label className="label">Taux annuel %</label><input className="input" value={rate} onChange={(e) => setRate(e.target.value)} /></div>
            <div><label className="label">Durée (ans)</label><input className="input" value={years} onChange={(e) => setYears(e.target.value)} /></div></div>
        </>}
      </div>
      <p className="mt-3 text-xs text-muted">Le document reprend l'échéancier type, le prix net et la simulation ; il est tracé dans les activités de la fiche.</p>
      <div className="mt-4 flex justify-end"><button className="btn-primary" disabled={!sel || pending} onClick={open_}>Générer la proposition</button></div>
    </Modal>
  );
}

/** Simulateur de financement (crédit immobilier) */
export function LoanSimulator({ id, price, income, rate, years, debtRatio }: { id: number; price: number; income: number; rate: number; years: number; debtRatio: number }) {
  const [p, setP] = useState(String(price || ""));
  const [down, setDown] = useState(String(Math.round((price || 0) * 0.2) || ""));
  const [r, setR] = useState(String(rate));
  const [y, setY] = useState(String(years));
  const [inc, setInc] = useState(String(income || ""));
  const [saved, setSaved] = useState(false);
  const { pending, run } = useAct();
  const num = (s: string) => Number(s.replace(/[^\d.,]/g, "").replace(",", ".")) || 0;
  const sim = simulateLoan(num(p), num(down), num(r), num(y), debtRatio);
  const cap = num(inc) ? borrowingCapacity(num(inc), num(r), num(y), debtRatio) : null;
  const ok = cap ? cap.monthly >= sim.monthly : null;
  const summary = `Simulation : prix ${fmtDZD(num(p))}, apport ${fmtDZD(num(down))} (${sim.downPct} %), ${num(y)} ans à ${num(r)} % → mensualité ${fmtDZD(sim.monthly)}, revenu minimum ${fmtDZD(sim.minIncome)}`;
  return (
    <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
      <div className="card space-y-3 p-5">
        <h3 className="text-lg font-semibold">Paramètres</h3>
        {[["Prix du bien (DZD)", p, setP], ["Apport personnel (DZD)", down, setDown], ["Taux annuel (%)", r, setR], ["Durée (années)", y, setY], ["Revenu mensuel net du foyer (DZD)", inc, setInc]].map(([l, v, set]) => (
          <div key={l as string}><label className="label">{l as string}</label><input className="input" value={v as string} onChange={(e) => (set as (x: string) => void)(e.target.value)} /></div>
        ))}
        <p className="text-[11px] text-muted">Taux d'endettement maximal retenu : {debtRatio} % (paramétrable). Simulation indicative, hors assurance et frais de dossier.</p>
      </div>
      <div className="card p-5">
        <h3 className="text-lg font-semibold mb-4">Résultat</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          {[["Montant emprunté", fmtDZD(sim.principal)], ["Mensualité", fmtDZD(sim.monthly)], ["Coût total du crédit", fmtDZD(sim.interest)],
            ["Durée", `${sim.months} mois`], ["Apport", `${sim.downPct} %`], ["Revenu minimum conseillé", fmtDZD(sim.minIncome)]].map(([k, v]) => (
            <div key={k} className="rounded-lg border border-line bg-white p-3"><div className="label">{k}</div><div className="font-serif text-xl font-semibold text-brand-dark">{v}</div></div>
          ))}
        </div>
        {cap && (
          <div className={`mt-4 rounded-lg p-3 text-[13px] ${ok ? "bg-ok/10 text-ok" : "bg-bad/10 text-bad"}`}>
            Capacité d'emprunt avec {fmtNum(num(inc))} DZD/mois : mensualité max {fmtDZD(cap.monthly)}, capital empruntable ≈ {fmtDZD(cap.capital)}.
            {ok ? " Le projet est finançable." : " Le projet dépasse la capacité : augmenter l'apport ou la durée."}
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          {saved && <span className="self-center text-sm text-ok">✓ Simulation enregistrée dans l'historique</span>}
          <button className="btn-secondary" disabled={pending} onClick={() => run(async () => { await logNote(id, summary); setSaved(true); })}>Enregistrer dans l'historique</button>
        </div>
      </div>
    </div>
  );
}

export function PositionSender({ id, phone, centers }: { id: number; phone: string; centers: { id: number; name: string; address: string; mapsUrl: string }[] }) {
  const [sel, setSel] = useState(centers[0]?.id ?? 0);
  const { pending, run } = useAct();
  const c = centers.find((x) => x.id === sel);
  if (!centers.length) return <p className="text-sm text-muted">Aucun sales center paramétré.</p>;
  const text = c ? encodeURIComponent(`Bonjour, voici l'adresse de notre ${c.name} : ${c.address}${c.mapsUrl ? `\n${c.mapsUrl}` : ""}`) : "";
  return (
    <div className="flex flex-wrap gap-2">
      <select className="input !w-auto flex-1" value={sel} onChange={(e) => setSel(Number(e.target.value))}>
        {centers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
      <a className="btn-primary" target="_blank" rel="noreferrer" href={phone ? `https://wa.me/${intlPhone(phone)}?text=${text}` : undefined}
        onClick={() => phone && run(() => logPositionSent(id, sel))} aria-disabled={pending || !phone}>Envoyer la position (WhatsApp)</a>
    </div>
  );
}

export function VisitButtons({ id, centers, state }: { id: number; centers: { id: number; name: string }[]; state: "none" | "arrived" | "taken" }) {
  const [sc, setSc] = useState<number | null>(centers[0]?.id ?? null);
  const { pending, err, run } = useAct();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <select className="input !w-auto" value={sc ?? ""} onChange={(e) => setSc(e.target.value ? Number(e.target.value) : null)} disabled={state !== "none"}>
          {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button className="btn-secondary" disabled={pending || state !== "none"} onClick={() => run(() => visitStep(id, "arrival", sc))}>🟢 Arrivée</button>
        <button className="btn-secondary" disabled={pending || state !== "arrived"} onClick={() => run(() => visitStep(id, "taken", sc))}>🤝 Prise en charge</button>
        <button className="btn-secondary" disabled={pending || state === "none"} onClick={() => run(() => visitStep(id, "departure", sc))}>🚪 Départ</button>
      </div>
      {err && <p className="text-sm text-bad">{err}</p>}
    </div>
  );
}

export function TaskToggle({ contactId, taskId, done }: { contactId: number; taskId: number; done: boolean }) {
  const { pending, run } = useAct();
  return <input type="checkbox" className="size-4 accent-[#2f6f5a]" checked={done} disabled={pending} onChange={(e) => run(() => toggleTask(contactId, taskId, e.target.checked))} />;
}

export function RdvStatus({ contactId, id, status }: { contactId: number; id: number; status: string }) {
  const { pending, run } = useAct();
  return (
    <select className="input !w-32 !py-1" value={status} disabled={pending} onChange={(e) => run(() => setAppointmentStatus(contactId, id, e.target.value as "planifie"))}>
      <option value="planifie">Planifié</option><option value="honore">Honoré</option><option value="annule">Annulé</option>
    </select>
  );
}

export function DeleteDoc({ contactId, docId }: { contactId: number; docId: number }) {
  const { pending, run } = useAct();
  return <button className="text-xs text-bad hover:underline" disabled={pending} onClick={() => confirm("Supprimer ce document ?") && run(() => deleteDocument(contactId, docId))}>Supprimer</button>;
}

export function ProjectButtons({ contactId, projectId, primary }: { contactId: number; projectId: number; primary: boolean }) {
  const { pending, run } = useAct();
  if (primary) return <span className="badge bg-brand/10 text-brand">Projet principal</span>;
  return (
    <span className="flex gap-3 text-xs">
      <button className="font-semibold text-brand" disabled={pending} onClick={() => run(() => setPrimaryProject(contactId, projectId))}>Définir principal</button>
      <button className="text-bad" disabled={pending} onClick={() => confirm("Supprimer ce projet ?") && run(() => deleteProject(contactId, projectId))}>Supprimer</button>
    </span>
  );
}

export function RecomputeButton({ id }: { id: number }) {
  const { pending, run } = useAct();
  return <button className="btn-secondary" disabled={pending} onClick={() => run(() => recomputeScore(id))}>{pending ? "Calcul…" : "Recalculer le score"}</button>;
}

const DOC_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const DOC_MAX = 5 * 1024 * 1024, BATCH_MAX = 9 * 1024 * 1024;

/** Glisser-déposer PDF/JPG/PNG : 5 Mo par fichier, 9 Mo par envoi (les fichiers non conformes sont écartés avant l'envoi) */
export function DropZone() {
  const [names, setNames] = useState<string[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const accept = (list: FileList | null) => {
    if (!input.current) return;
    const keep = new DataTransfer(), out: string[] = [];
    let total = 0;
    for (const f of Array.from(list ?? [])) {
      if (!DOC_TYPES.includes(f.type)) out.push(`${f.name} (format refusé)`);
      else if (f.size > DOC_MAX) out.push(`${f.name} (plus de 5 Mo)`);
      else if (total + f.size > BATCH_MAX) out.push(`${f.name} (à envoyer dans un second temps)`);
      else { keep.items.add(f); total += f.size; }
    }
    input.current.files = keep.files;
    setNames(Array.from(keep.files).map((f) => f.name));
    setRejected(out);
  };
  return (
    <label
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); accept(e.dataTransfer.files); }}
      className={`col-span-full flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition ${over ? "border-brand bg-brand/5" : "border-line bg-white"}`}>
      <input ref={input} type="file" name="files" multiple accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => accept(e.target.files)} />
      <span className="text-2xl">📄</span>
      <span className="mt-1 font-semibold">Glissez vos fichiers ici ou cliquez pour parcourir</span>
      <span className="text-xs text-muted">PDF, JPG, PNG — 5 Mo maximum par fichier</span>
      {names.length > 0 && <span className="mt-2 text-xs text-brand">{names.join(", ")}</span>}
      {rejected.length > 0 && <span className="mt-1 text-xs text-bad">Écartés : {rejected.join(", ")}</span>}
    </label>
  );
}

/** Champs de critères affichés selon le type de bien */
export function CriteriaFields({ defaults, types }: { defaults: { propertyType: string; surfaceMin: number | null; floor: string; bedrooms: number | null; balcony: boolean; otherCriteria: string }; types: string[] }) {
  const [type, setType] = useState(defaults.propertyType);
  const residential = ["Appartement", "Villa", ""].includes(type);
  const showFloor = ["Appartement", "Bureau administratif", "Local commercial", ""].includes(type);
  return (
    <>
      <div><label className="label">Type de bien</label>
        <select name="propertyType" className="input" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">—</option>{types.map((t) => <option key={t}>{t}</option>)}
        </select></div>
      <div><label className="label">Surface minimale (m²)</label><input name="surfaceMin" type="number" defaultValue={defaults.surfaceMin ?? ""} className="input" /></div>
      {showFloor && <div><label className="label">Étage souhaité</label><input name="floor" defaultValue={defaults.floor} className="input" placeholder="ex. 2 à 5, pas de RDC" /></div>}
      {residential && <div><label className="label">Chambres</label><input name="bedrooms" type="number" defaultValue={defaults.bedrooms ?? ""} className="input" /></div>}
      {residential && <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" name="balcony" defaultChecked={defaults.balcony} className="accent-[#2f6f5a]" /> Balcon / terrasse</label>}
      <div className="col-span-full"><label className="label">Autres critères</label><input name="otherCriteria" defaultValue={defaults.otherCriteria} className="input" /></div>
    </>
  );
}
