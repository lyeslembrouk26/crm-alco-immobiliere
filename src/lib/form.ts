/** Valeur texte d'un champ de formulaire : un fichier (ou un champ absent) donne une chaîne vide, jamais « [object File] » */
export const str = (v: FormDataEntryValue | null | undefined): string => (typeof v === "string" ? v : "");

/** Valeur texte d'une donnée JSON reçue de l'extérieur (site web) : seuls les textes et nombres sont acceptés */
export const txt = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "");

/** Extension de fichier déduite du type MIME contrôlé (jamais du nom fourni par le navigateur) */
export const extFor = (mime: string): string =>
  ({ "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/svg+xml": ".svg", "application/pdf": ".pdf" } as Record<string, string>)[mime] ?? "";
