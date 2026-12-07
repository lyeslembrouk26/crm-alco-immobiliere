import { txt } from "@/lib/form";
import { timingSafeEqual } from "crypto";
import { eq, ilike } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { activities, campaigns, contacts, residences } from "@/db/schema";
import { fullName, parseMoney } from "@/lib/format";
import { createContact, findDuplicate, logEvent, managersIds, notifyUsers, rescore, touch } from "@/lib/services";

/**
 * Point d'entrée du site web (formulaire de contact, assistant 360°).
 * En-tête requis : x-api-key = SITE_API_KEY
 */
function authorized(req: NextRequest) {
  const key = process.env.SITE_API_KEY ?? "";
  const got = req.headers.get("x-api-key") ?? "";
  const a = Buffer.from(got), b = Buffer.from(key);
  return b.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Clé API invalide" }, { status: 401 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "JSON invalide" }, { status: 400 }); }
  const s = (k: string) => txt(b[k]).trim().slice(0, 500);
  const nom = s("nom") || s("name");
  const tel = s("telephone") || s("phone");
  if (!nom || (!tel && !s("email"))) return NextResponse.json({ error: "nom et telephone (ou email) requis" }, { status: 422 });

  const origine = s("origine") || "Formulaire de contact";
  const utm = (s("utm_campaign") || s("campagne")).toLowerCase();
  const [camp] = utm ? await db.select().from(campaigns).where(ilike(campaigns.utm, utm)).limit(1) : [];
  const consent = b.consentement === true || b.consent === true || ["oui", "true", "1"].includes(s("consentement").toLowerCase());
  const [res] = s("residence") ? await db.select().from(residences).where(ilike(residences.name, `%${s("residence")}%`)).limit(1) : [];

  // Lead existant : on trace la nouvelle demande au lieu de créer un doublon
  const dup = await findDuplicate(tel, s("email"));
  if (dup) {
    await db.insert(activities).values({ contactId: dup.id, type: "note", content: `Nouvelle demande depuis le site (${origine}) : ${s("message") || "sans message"}` });
    await logEvent(dup.id, "web", `Nouvelle demande depuis le site (${origine})`, null, true);
    await touch(dup.id);
    const score = await rescore(dup.id);
    const [c] = await db.select().from(contacts).where(eq(contacts.id, dup.id));
    await notifyUsers([...(await managersIds()), c.commercialId ?? 0], "Lead existant revenu par le site", `${fullName(c)} · ${c.phone}\nOrigine : ${origine} · ${score?.score ?? 0} pts`, `/fiche/${c.id}`);
    revalidatePath("/", "layout");
    return NextResponse.json({ ok: true, duplicate: true, ref: c.ref });
  }

  const { contact, score } = await createContact({
    lastName: nom, firstName: s("prenom"), phone: tel, email: s("email"), residenceId: res?.id ?? null,
    typology: s("typologie"), budget: parseMoney(txt(b.budget)), source: s("source") || camp?.channel || "Site web", campaignId: camp?.id ?? null,
    consentWhatsapp: consent, consentEmail: consent, consentSms: consent,
    origin: "site", note: s("message") ? `Message du site : ${s("message")}` : undefined,
  }, null);
  const body = [
    `${fullName(contact)} · ${contact.phone || contact.email}`,
    `Origine : ${origine}${camp ? ` · campagne ${camp.name}` : ""}`,
    `Score : ${score?.score ?? 0} pts — ${score?.qualification ?? ""}`,
    !res ? "⚠️ Résidence d'intérêt manquante" : `Résidence : ${res.name}`,
  ].join("\n");
  await notifyUsers([...(await managersIds()), contact.commercialId ?? 0], "Nouveau lead depuis le site", body, `/fiche/${contact.id}`);
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true, ref: contact.ref, score: score?.score, label: score?.qualification }, { status: 201 });
}
