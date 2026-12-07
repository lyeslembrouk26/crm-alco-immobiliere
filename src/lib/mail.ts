import "server-only";
import nodemailer from "nodemailer";
import type { Contact } from "@/db/schema";
import { getSettings } from "./settings";

export const smtpConfigured = () => !!process.env.SMTP_HOST;

export async function sendMail(to: string, subject: string, text: string) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST) throw new Error("SMTP non configuré : renseignez SMTP_HOST, SMTP_USER et SMTP_PASS dans .env");
  const t = nodemailer.createTransport({
    host: SMTP_HOST, port: Number(SMTP_PORT || 587), secure: Number(SMTP_PORT) === 465,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
  });
  await t.sendMail({ from: SMTP_FROM || SMTP_USER, to, subject, text });
}

export async function sendWelcomeMail(c: Contact) {
  const { company } = await getSettings();
  const name = [c.civility, c.lastName].filter(Boolean).join(" ") || c.firstName;
  await sendMail(c.email, `Bienvenue chez ${company.name}`,
    `Bonjour ${name},\n\nMerci pour l'intérêt que vous portez à nos résidences. Votre conseiller vous contactera très prochainement pour répondre à vos questions et organiser une visite.\n\nÀ très bientôt,\nL'équipe commerciale ${company.name}${company.phone ? `\n${company.phone}` : ""}`);
}
