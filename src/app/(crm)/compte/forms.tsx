"use client";
import { changeOwnPassword, updateOwnProfile } from "@/app/actions/auth";
import { useFormAction } from "@/components/use-form-action";

type S = { error?: string; ok?: string } | null;

export function OwnPasswordForm() {
  const [state, onSubmit, pending] = useFormAction<S>(changeOwnPassword, null);
  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      <div><label className="label">Mot de passe actuel (ou provisoire)</label><input type="password" name="current" required autoComplete="current-password" className="input" /></div>
      <div><label className="label">Nouveau mot de passe</label><input type="password" name="next" required minLength={10} autoComplete="new-password" className="input" /></div>
      <div><label className="label">Confirmation</label><input type="password" name="confirm" required minLength={10} autoComplete="new-password" className="input" /></div>
      <div className="flex items-center justify-end gap-3">
        {state?.error && <span className="mr-auto text-sm text-bad">{state.error}</span>}
        {state?.ok && <span className="mr-auto text-sm text-ok">✓ {state.ok}</span>}
        <button className="btn-primary" disabled={pending}>{pending ? "…" : "Enregistrer"}</button>
      </div>
    </form>
  );
}

export function OwnProfileForm({ phone }: { phone: string }) {
  const [state, onSubmit, pending] = useFormAction<S>(updateOwnProfile, null);
  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      <div><label className="label">Téléphone professionnel (affiché aux clients)</label><input name="phone" defaultValue={phone} className="input" /></div>
      <div className="flex items-center justify-end gap-3">
        {state?.ok && <span className="mr-auto text-sm text-ok">✓ {state.ok}</span>}
        <button className="btn-secondary" disabled={pending}>Enregistrer</button>
      </div>
    </form>
  );
}
