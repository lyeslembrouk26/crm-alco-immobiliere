"use client";
import { useRef, useState } from "react";

const CHARS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Mot de passe provisoire : 🎲 en génère un (caractères non ambigus), 📋 copie un message d'invitation
 * prêt à coller dans WhatsApp ou un email (adresse du CRM, identifiant, mot de passe).
 * Champ non contrôlé : reste cohérent avec la réinitialisation du formulaire après enregistrement.
 */
export function TempPasswordInput({ required = false, placeholder, company, reset = false }: { required?: boolean; placeholder: string; company: string; reset?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "manual" | "error"; text: string } | null>(null);

  const generate = () => {
    const bytes = crypto.getRandomValues(new Uint32Array(12));
    let p = Array.from(bytes, (b) => CHARS[b % CHARS.length]).join("");
    if (!/\d/.test(p)) p = p.slice(0, 11) + "7";
    if (ref.current) ref.current.value = p;
    setFeedback(null);
    return p;
  };

  const invite = async () => {
    const input = ref.current, form = input?.form;
    if (!input || !form) return;
    const field = (n: string) => ((form.elements.namedItem(n) as HTMLInputElement | null)?.value ?? "").trim();
    const email = field("email");
    if (!email) { setFeedback({ kind: "error", text: "Renseignez d'abord l'email de connexion." }); return; }
    const pass = input.value || generate();
    const first = field("name").split(/\s+/)[0];
    const text = [
      `Bonjour${first ? ` ${first}` : ""},`,
      "",
      reset ? `Votre mot de passe du CRM ${company} a été réinitialisé :` : `Voici votre accès au CRM ${company} :`,
      `• Adresse : ${window.location.origin}`,
      `• Identifiant : ${email}`,
      `• Mot de passe provisoire : ${pass}`,
      "",
      "À la connexion, vous choisirez votre propre mot de passe (10 caractères minimum, lettres et chiffres). Ne le communiquez à personne.",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setFeedback({ kind: "ok", text: `Invitation copiée : collez-la dans WhatsApp ou un email, puis cliquez sur « ${reset ? "Enregistrer" : "Créer"} ».` });
    } catch {
      setFeedback({ kind: "manual", text });
    }
  };

  return (
    <>
      <div className="flex gap-1.5 sm:col-span-2">
        <input ref={ref} name="password" required={required} minLength={8} placeholder={placeholder} className="input min-w-0 font-mono" autoComplete="off" spellCheck={false} />
        <button type="button" onClick={generate} className="btn-secondary !px-2.5" title="Générer un mot de passe provisoire" aria-label="Générer un mot de passe provisoire">🎲</button>
        <button type="button" onClick={invite} className="btn-secondary !px-2.5" title="Copier le message d'invitation" aria-label="Copier le message d'invitation">📋</button>
      </div>
      {feedback && (
        <div className={`col-span-full rounded-lg border px-3 py-2 text-[12px] ${feedback.kind === "error" ? "border-bad/30 bg-bad/5 text-bad" : "border-brand/30 bg-brand/5"}`}>
          {feedback.kind === "manual" ? (
            <>
              <div className="mb-1 font-medium">Copiez ce message et envoyez-le à la personne :</div>
              <textarea readOnly value={feedback.text} rows={8} className="input font-mono text-[12px]" onFocus={(e) => e.currentTarget.select()} />
            </>
          ) : <>✓ {feedback.text}</>}
        </div>
      )}
    </>
  );
}
