export const TEMPLATE_VARIABLES = [
  ["{civilite}", "M. / Mme"], ["{prenom}", "Prénom"], ["{nom}", "Nom"], ["{nom_complet}", "Nom complet"], ["{ref}", "Référence fiche"],
  ["{residence}", "Résidence d'intérêt"], ["{typologie}", "Typologie"], ["{commercial}", "Commercial"], ["{commercial_tel}", "Tél. commercial"],
  ["{sales_center}", "Sales center"], ["{adresse_sales_center}", "Adresse du sales center"], ["{lien_maps}", "Lien Google Maps"],
  ["{date_rdv}", "Prochain RDV"], ["{societe}", "Nom de la société"], ["{telephone_societe}", "Téléphone société"], ["{site_web}", "Site web"],
] as const;

export function renderTemplate(text: string, vars: Record<string, string | undefined | null>) {
  return text.replace(/\{([a-z_]+)\}/g, (m, k) => (vars[k] != null && vars[k] !== "" ? String(vars[k]) : m === "{civilite}" ? "" : m))
    .replace(/[ \t]{2,}/g, " ").trim();
}
