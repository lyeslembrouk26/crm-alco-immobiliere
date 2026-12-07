import ExcelJS from "exceljs";
import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { campaigns, residences, users } from "@/db/schema";
import { currentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { parseMoney } from "@/lib/format";
import { createContact, findDuplicate } from "@/lib/services";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
const ALIASES: Record<string, string[]> = {
  civility: ["civilite", "civ"], lastName: ["nom", "nomdefamille", "name", "lastname"], firstName: ["prenom", "firstname"],
  campaign: ["campagne", "utm", "utmcampaign"], consent: ["consentement", "optin", "rgpd"],
  phone: ["telephone", "tel", "mobile", "phone", "numero"], email: ["email", "mail", "adressemail"],
  residence: ["residence", "projet", "programme"], budget: ["budget", "budgetdzd"], typology: ["typologie", "type"],
  propertyType: ["typedebien", "bien"], source: ["source", "canal"], commercial: ["commercial", "commercialhistorique", "vendeur"],
  address: ["adresse"], histRef: ["refhistorique", "reference", "ref"], histClientType: ["typeclient"], histSituation: ["situation"],
  histIncome: ["revenumensuel", "revenu"], histCommune: ["commune", "wilaya", "communewilaya"],
};

export async function POST(req: NextRequest) {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: "Non connecté" }, { status: 401 });
  if (!can(u, "importContacts")) return NextResponse.json({ error: "Import réservé aux commerciaux et responsables" }, { status: 403 });
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Fichier manquant" }, { status: 400 });

  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(await file.arrayBuffer()); } catch { return NextResponse.json({ error: "Fichier Excel illisible (.xlsx attendu)" }, { status: 400 }); }
  const ws = wb.worksheets[0];
  if (!ws) return NextResponse.json({ error: "Feuille vide" }, { status: 400 });

  const header: Record<number, string> = {};
  ws.getRow(1).eachCell((cell, col) => {
    const h = norm(String(cell.text ?? ""));
    const key = Object.entries(ALIASES).find(([, al]) => al.includes(h))?.[0];
    if (key) header[col] = key;
  });
  if (!Object.values(header).includes("lastName")) return NextResponse.json({ error: "Colonne « Nom » introuvable en première ligne" }, { status: 400 });

  const [resList, userList, campList] = await Promise.all([db.select().from(residences), db.select().from(users), db.select().from(campaigns)]);
  let created = 0, duplicates = 0;
  const errors: string[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const v: Record<string, string> = {};
    for (const [col, key] of Object.entries(header)) v[key] = String(row.getCell(Number(col)).text ?? "").trim();
    if (!v.lastName && !v.phone) continue;
    if (!v.lastName) { errors.push(`Ligne ${r} : nom manquant`); continue; }
    if (await findDuplicate(v.phone, v.email)) { duplicates++; continue; }
    const res = v.residence ? resList.find((x) => norm(x.name) === norm(v.residence) || norm(x.name).includes(norm(v.residence))) : undefined;
    const com = v.commercial ? userList.find((x) => x.role === "commercial" && norm(x.name) === norm(v.commercial)) : undefined;
    const camp = v.campaign ? campList.find((x) => norm(x.name) === norm(v.campaign) || (x.utm && norm(x.utm) === norm(v.campaign))) : undefined;
    const consent = ["oui", "yes", "1", "true", "x"].includes(norm(v.consent ?? ""));
    try {
      await createContact({
        civility: v.civility, lastName: v.lastName, firstName: v.firstName, campaignId: camp?.id ?? null,
        consentWhatsapp: consent, consentEmail: consent, consentSms: consent, phone: v.phone, email: v.email, residenceId: res?.id ?? null,
        budget: parseMoney(v.budget), typology: v.typology, propertyType: v.propertyType, source: v.source,
        commercialId: u.role === "commercial" ? u.id : com?.id ?? null, origin: "import", address: v.address,
        histRef: v.histRef, histClientType: v.histClientType, histSituation: v.histSituation, histIncome: v.histIncome,
        histCommune: v.histCommune, histCommercial: v.commercial,
      }, u.id);
      created++;
    } catch (e) { errors.push(`Ligne ${r} : ${(e as Error).message}`); }
  }
  revalidatePath("/prospects");
  return NextResponse.json({ created, duplicates, errors });
}
