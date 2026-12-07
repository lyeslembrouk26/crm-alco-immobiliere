"use client";
import { startTransition, useActionState, type FormEvent } from "react";

/**
 * React 19 vide un <form action={…}> après chaque envoi, même quand le serveur renvoie une erreur de validation.
 * Ce hook soumet le formulaire manuellement : la saisie est conservée en cas d'erreur
 * (la réinitialisation éventuelle se fait dans l'action, uniquement en cas de succès).
 */
export function useFormAction<S>(action: (state: Awaited<S>, payload: FormData) => S | Promise<S>, initial: Awaited<S>) {
  const [state, dispatch, pending] = useActionState<S, FormData>(action, initial);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => dispatch(fd));
  };
  return [state, onSubmit, pending] as const;
}
