import { parseId } from "@/lib/params";
import ExcelJS from "exceljs";
import { aliasedTable, and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { campaigns, contacts, installments, lots, payments, reservations, residences, sales, users } from "@/db/schema";
import { currentUser } from "@/lib/auth";
import { contactOrder, contactWhere } from "@/lib/contact-query";
import { paymentMethodLabel, saleStatusOf, stageOf } from "@/lib/constants";
import { can } from "@/lib/permissions";
import { allocate, INSTALLMENT_STATES, saleTotals } from "@/lib/sales";

const IMPORT_COLUMNS = ["Civilité", "Nom", "Prénom", "Téléphone", "Email", "Résidence", "Budget", "Typologie", "Type de bien", "Source", "Campagne", "Commercial", "Adresse", "Réf historique", "Type client", "Situation", "Revenu mensuel", "Commune", "Consentement"];
type Col = { header: string; key: string; width?: number };

function sheet(wb: ExcelJS.Workbook, name: string, columns: Col[], rows: Record<string, unknown>[]) {
  const ws = wb.addWorksheet(name);
  ws.columns = columns.map((c) => ({ width: 16, ...c }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0D3A35" } };
  rows.forEach((r) => ws.addRow(r));
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return ws;
}

export async function GET(req: NextRequest) {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: "Non connecté" }, { status: 401 });
  const params = Object.fromEntries(req.nextUrl.searchParams.entries());
  const kind = params.kind ?? "prospects";
  const wb = new ExcelJS.Workbook();
  wb.creator = "CRM Promotion immobilière";
  const date = new Date().toISOString().slice(0, 10);
  const deny = () => NextResponse.json({ error: "Accès refusé" }, { status: 403 });

  if (kind === "template") {
    sheet(wb, "Prospects", IMPORT_COLUMNS.map((h) => ({ header: h, key: h })), [
      { "Civilité": "M.", Nom: "BENALI", "Prénom": "Karim", "Téléphone": "0550000099", Email: "karim@exemple.dz", "Résidence": "Résidence Océane", Budget: 25000000, Typologie: "F4", "Type de bien": "Appartement", Source: "Facebook", Consentement: "oui" },
    ]);
    return xlsx(wb, "modele-import-prospects.xlsx");
  }

  if (kind === "prospects" || kind === "clients") {
    const isClient = kind === "clients";
    const com = aliasedTable(users, "com");
    const rows = await db.select({ c: contacts, residence: residences.name, commercial: com.name, campaign: campaigns.name })
      .from(contacts).leftJoin(residences, eq(residences.id, contacts.residenceId)).leftJoin(com, eq(com.id, contacts.commercialId)).leftJoin(campaigns, eq(campaigns.id, contacts.campaignId))
      .where(contactWhere(params, u, isClient)).orderBy(contactOrder(params, com.name)).limit(50000);
    sheet(wb, isClient ? "Clients" : "Prospects", [
      { header: "Référence", key: "ref", width: 20 }, { header: "Civilité", key: "civ", width: 8 }, { header: "Nom", key: "nom", width: 18 }, { header: "Prénom", key: "prenom" },
      { header: "Téléphone", key: "tel", width: 15 }, { header: "Email", key: "email", width: 26 }, { header: "Budget (DZD)", key: "budget", width: 15 },
      { header: "Résidence", key: "res", width: 22 }, { header: "Source", key: "source", width: 18 }, { header: "Campagne", key: "camp", width: 22 }, { header: "Commercial", key: "com", width: 18 },
      { header: "Étape", key: "stage", width: 14 }, { header: "Score", key: "score", width: 8 }, { header: "Priorité", key: "prio", width: 10 }, { header: "Température", key: "temp", width: 12 },
      { header: "1er contact", key: "first", width: 18 }, { header: "Consentements", key: "consent", width: 18 }, { header: "Date création", key: "date", width: 14 },
    ], rows.map(({ c, residence, commercial, campaign }) => ({
      ref: isClient ? c.clientRef : c.ref, civ: c.civility, nom: c.lastName, prenom: c.firstName, tel: c.phone, email: c.email, budget: c.budget,
      res: residence ?? "", source: c.source, camp: campaign ?? "", com: commercial ?? "", stage: stageOf(c.stage).label, score: c.score, prio: c.priority,
      temp: c.temperature, first: c.firstContactAt, consent: [c.consentWhatsapp && "WhatsApp", c.consentEmail && "Email", c.consentSms && "SMS"].filter(Boolean).join(", "), date: c.createdAt,
    })));
    return xlsx(wb, `${kind}-${date}.xlsx`);
  }

  if (kind === "reservations") {
    if (u.role === "hotesse") return deny();
    const rows = await db.select({ r: reservations, c: contacts, lot: lots, res: residences.name }).from(reservations)
      .innerJoin(contacts, eq(contacts.id, reservations.contactId)).innerJoin(lots, eq(lots.id, reservations.lotId)).innerJoin(residences, eq(residences.id, lots.residenceId))
      .where(u.role === "commercial" ? eq(contacts.commercialId, u.id) : undefined).orderBy(desc(reservations.createdAt));
    sheet(wb, "Réservations", [
      { header: "Référence", key: "ref", width: 20 }, { header: "Lot", key: "lot", width: 28 }, { header: "Client", key: "client", width: 24 }, { header: "Type", key: "type" },
      { header: "Prix catalogue", key: "cat" }, { header: "Remise", key: "disc" }, { header: "Statut remise", key: "ds" }, { header: "Prix net", key: "net" },
      { header: "Créée le", key: "date" }, { header: "Expiration", key: "exp", width: 18 }, { header: "Statut", key: "st" },
    ], rows.map(({ r, c, lot, res }) => ({ ref: r.ref, lot: `${res}-${lot.typology}-${lot.numero}`, client: `${c.lastName} ${c.firstName}`, type: r.type, cat: r.catalogPrice, disc: r.discount, ds: r.discountStatus, net: r.netPrice, date: r.createdAt, exp: r.expiresAt, st: r.status })));
    return xlsx(wb, `reservations-${date}.xlsx`);
  }

  if (kind === "ventes" || kind === "encaissements") {
    if (!can(u, kind === "ventes" ? "viewSales" : "viewFinance")) return deny();
    const sls = await db.select({ s: sales, c: contacts, lot: lots, res: residences.name }).from(sales)
      .innerJoin(contacts, eq(contacts.id, sales.contactId)).innerJoin(lots, eq(lots.id, sales.lotId)).innerJoin(residences, eq(residences.id, lots.residenceId))
      .where(u.role === "commercial" ? eq(sales.commercialId, u.id) : undefined).orderBy(asc(sales.createdAt));
    const ids = sls.map((x) => x.s.id);
    const [inst, pays] = ids.length ? await Promise.all([db.select().from(installments).where(inArray(installments.saleId, ids)), db.select().from(payments).where(inArray(payments.saleId, ids))]) : [[], []];
    sheet(wb, "Ventes", [
      { header: "Référence", key: "ref", width: 20 }, { header: "Client", key: "client", width: 24 }, { header: "Lot", key: "lot", width: 28 }, { header: "Statut", key: "st" },
      { header: "Contrat", key: "contract" }, { header: "Acte", key: "deed" }, { header: "Prix net", key: "net" }, { header: "Encaissé", key: "paid" }, { header: "Reste", key: "rest" }, { header: "En retard", key: "late" },
      { header: "Financement", key: "fin" }, { header: "Banque", key: "bank" },
    ], sls.map(({ s, c, lot, res }) => {
      const t = saleTotals(allocate(inst.filter((i) => i.saleId === s.id), pays.filter((p) => p.saleId === s.id)), s.netPrice);
      return { ref: s.ref, client: `${c.lastName} ${c.firstName}`, lot: `${res}-${lot.typology}-${lot.numero}`, st: saleStatusOf(s.status).label, contract: s.contractDate, deed: s.deedDate, net: s.netPrice, paid: t.paid, rest: t.remaining, late: t.overdue, fin: s.financing, bank: s.bankName };
    }));
    if (kind === "encaissements") {
      const from = params.from ?? "1970-01-01", to = params.to ?? "2999-12-31";
      const saleRef = new Map(sls.map((x) => [x.s.id, x]));
      sheet(wb, "Échéances", [
        { header: "Vente", key: "ref", width: 20 }, { header: "Client", key: "client", width: 24 }, { header: "Tranche", key: "label", width: 30 }, { header: "Montant", key: "amount" },
        { header: "Échéance", key: "due" }, { header: "Payé", key: "paid" }, { header: "Reste", key: "rest" }, { header: "Statut", key: "st" },
      ], sls.flatMap(({ s, c }) => allocate(inst.filter((i) => i.saleId === s.id), pays.filter((p) => p.saleId === s.id)).map((i) => ({ ref: s.ref, client: `${c.lastName} ${c.firstName}`, label: i.label, amount: i.amount, due: i.dueDate, paid: i.paid, rest: i.remaining, st: INSTALLMENT_STATES[i.state].label }))));
      sheet(wb, "Encaissements", [
        { header: "Reçu", key: "ref", width: 20 }, { header: "Date", key: "date" }, { header: "Vente", key: "sale", width: 20 }, { header: "Client", key: "client", width: 24 }, { header: "Montant", key: "amount" },
        { header: "Mode", key: "method" }, { header: "Référence", key: "reference" }, { header: "Banque", key: "bank" }, { header: "Annulé", key: "cancel" },
      ], pays.filter((p) => p.paidAt >= from && p.paidAt <= to).map((p) => ({ ref: p.ref, date: p.paidAt, sale: saleRef.get(p.saleId)?.s.ref, client: `${saleRef.get(p.saleId)?.c.lastName ?? ""}`, amount: p.amount, method: paymentMethodLabel(p.method), reference: p.reference, bank: p.bank, cancel: p.cancelledAt ? p.cancelReason || "oui" : "" })));
    }
    return xlsx(wb, `${kind}-${date}.xlsx`);
  }

  if (kind === "stock") {
    const rows = await db.select({ l: lots, res: residences.name }).from(lots).innerJoin(residences, eq(residences.id, lots.residenceId))
      .where(parseId(params.residence) ? eq(lots.residenceId, parseId(params.residence)!) : undefined).orderBy(asc(residences.name), asc(lots.building), asc(lots.numero));
    sheet(wb, "Stock", [
      { header: "Résidence", key: "res", width: 22 }, { header: "Bloc", key: "b", width: 8 }, { header: "N°", key: "n", width: 8 }, { header: "Type", key: "type" }, { header: "Typologie", key: "typo" },
      { header: "Surface m²", key: "surf" }, { header: "Étage", key: "floor", width: 8 }, { header: "Orientation", key: "or" }, { header: "Prix catalogue", key: "price" }, { header: "Prix / m²", key: "m2" }, { header: "Statut", key: "st" },
    ], rows.map(({ l, res }) => ({ res, b: l.building, n: l.numero, type: l.propertyType, typo: l.typology, surf: l.surface ? Number(l.surface) : null, floor: l.floor, or: l.orientation, price: l.price, m2: l.surface ? Math.round(l.price / Number(l.surface)) : null, st: l.status })));
    return xlsx(wb, `stock-${date}.xlsx`);
  }

  if (kind === "direction") {
    if (!can(u, "viewDirection")) return deny();
    const from = params.from ?? "1970-01-01";
    const sls = await db.select({ s: sales, c: contacts, lot: lots, res: residences.name, com: users.name }).from(sales)
      .innerJoin(contacts, eq(contacts.id, sales.contactId)).innerJoin(lots, eq(lots.id, sales.lotId)).innerJoin(residences, eq(residences.id, lots.residenceId)).leftJoin(users, eq(users.id, sales.commercialId))
      .where(and(gte(sales.createdAt, new Date(from)), inArray(sales.status, ["en_cours", "signe", "acte", "livre"])));
    sheet(wb, "Ventes de la période", [
      { header: "Vente", key: "ref", width: 20 }, { header: "Date", key: "date" }, { header: "Résidence", key: "res", width: 22 }, { header: "Lot", key: "lot" }, { header: "Client", key: "client", width: 24 },
      { header: "Commercial", key: "com", width: 18 }, { header: "Source", key: "src", width: 18 }, { header: "Prix net", key: "net" }, { header: "Remise", key: "disc" },
    ], sls.map(({ s, c, lot, res, com }) => ({ ref: s.ref, date: s.createdAt, res, lot: lot.numero, client: `${c.lastName} ${c.firstName}`, com, src: c.source, net: s.netPrice, disc: s.discount })));
    const stock = await db.select({ l: lots, res: residences.name }).from(lots).innerJoin(residences, eq(residences.id, lots.residenceId));
    const byRes = [...new Set(stock.map((x) => x.res))].map((r) => {
      const ls = stock.filter((x) => x.res === r);
      return { res: r, total: ls.length, libre: ls.filter((x) => x.l.status === "libre").length, vendu: ls.filter((x) => x.l.status === "vendu").length, valeur: ls.filter((x) => x.l.status === "libre").reduce((a, x) => a + x.l.price, 0) };
    });
    sheet(wb, "Stock par résidence", [{ header: "Résidence", key: "res", width: 24 }, { header: "Lots", key: "total" }, { header: "Libres", key: "libre" }, { header: "Vendus", key: "vendu" }, { header: "Stock libre (DZD)", key: "valeur", width: 20 }], byRes);
    return xlsx(wb, `rapport-direction-${date}.xlsx`);
  }
  return NextResponse.json({ error: "Export inconnu" }, { status: 400 });
}

async function xlsx(wb: ExcelJS.Workbook, name: string) {
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(buf, {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}"` },
  });
}
