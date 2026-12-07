"use client";
import { useState, type KeyboardEvent } from "react";
import { useFormAction } from "@/components/use-form-action";
import { login } from "@/app/actions/auth";
import { Icon } from "@/components/icons";

export function LoginForm() {
  const [state, onSubmit, pending] = useFormAction(login, null as { error?: string } | null);
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [help, setHelp] = useState(false);
  const checkCaps = (e: KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState?.("CapsLock") ?? false);

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div>
        <label htmlFor="login-email" className="login-label">Adresse e-mail</label>
        <div className="login-field">
          <Icon name="mail" className="size-[18px] text-[#8a938e]" />
          <input id="login-email" name="email" type="email" required autoFocus autoComplete="username" inputMode="email"
            placeholder="prenom.nom@entreprise.dz" spellCheck={false} />
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor="login-password" className="login-label">Mot de passe</label>
          <button type="button" onClick={() => setHelp((v) => !v)} aria-expanded={help} aria-controls="login-help"
            className="mb-1.5 text-[12px] font-semibold text-brand-light transition hover:text-brand-dark">
            Mot de passe oublié ?
          </button>
        </div>
        <div className="login-field">
          <Icon name="lock" className="size-[18px] text-[#8a938e]" />
          <input id="login-password" name="password" type={show ? "text" : "password"} required autoComplete="current-password"
            onKeyDown={checkCaps} onKeyUp={checkCaps} onBlur={() => setCaps(false)} />
          <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show}
            aria-label={show ? "Masquer le mot de passe" : "Afficher le mot de passe"} title={show ? "Masquer" : "Afficher"}
            className="-mr-1 rounded-lg p-1.5 text-[#8a938e] transition hover:bg-black/[0.04] hover:text-ink">
            <Icon name={show ? "eyeOff" : "eye"} className="size-[18px]" />
          </button>
        </div>
        {caps && (
          <p className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-warn">
            <Icon name="arrowUp" className="size-3.5" />Majuscules activées
          </p>
        )}
      </div>

      {help && (
        <div id="login-help" role="note" className="flex gap-2.5 rounded-xl border border-brand/20 bg-brand/[0.06] p-3.5 text-[12.5px] leading-relaxed text-ink">
          <Icon name="info" className="mt-px size-4 text-brand-light" />
          <span>Contactez l&apos;administrateur du CRM : il vous attribuera un mot de passe provisoire, que vous remplacerez dès la connexion.</span>
        </div>
      )}

      {state?.error && (
        <p role="alert" className="flex items-center gap-2.5 rounded-xl border border-bad/25 bg-bad/[0.06] px-3.5 py-3 text-[13px] font-medium text-bad">
          <Icon name="alert" className="size-4" />{state.error}
        </p>
      )}

      <button className="login-submit group" disabled={pending}>
        {pending ? (
          <><span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />Connexion…</>
        ) : (
          <>Se connecter<Icon name="arrowRight" className="size-4 transition group-hover:translate-x-0.5" /></>
        )}
      </button>
    </form>
  );
}
