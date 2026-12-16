/** Données de référence communes (échéancier type, phases de chantier, modèles de messages) */
export const PLAN = [
  { key: "t1", label: "Acompte à la signature", pct: 20, phaseKey: "signature" },
  { key: "t2", label: "Achèvement des fondations", pct: 15, phaseKey: "fondations" },
  { key: "t3", label: "Achèvement du gros œuvre", pct: 25, phaseKey: "gros_oeuvre" },
  { key: "t4", label: "Mise hors d'eau / hors d'air", pct: 15, phaseKey: "hors_eau" },
  { key: "t5", label: "Achèvement des finitions", pct: 15, phaseKey: "finitions" },
  { key: "t6", label: "Solde à la remise des clés", pct: 10, phaseKey: "livraison" },
];
export const PHASES = ["signature", "fondations", "gros_oeuvre", "hors_eau", "finitions", "livraison"];

export const TEMPLATES = [
  { name: "Bienvenue — premier contact", channel: "whatsapp", subject: "", body: "Bonjour {civilite} {nom}, je suis {commercial} de {societe}. Merci pour l'intérêt que vous portez à la {residence}. Quand pouvons-nous échanger quelques minutes pour mieux comprendre votre projet ?" },
  { name: "Confirmation de rendez-vous", channel: "whatsapp", subject: "", body: "Bonjour {prenom}, je vous confirme notre rendez-vous le {date_rdv} au {sales_center} ({adresse_sales_center}).\nItinéraire : {lien_maps}\nÀ très bientôt,\n{commercial} — {commercial_tel}" },
  { name: "Relance après visite", channel: "whatsapp", subject: "", body: "Bonjour {prenom}, merci encore pour votre visite. Avez-vous pu réfléchir au {typologie} de la {residence} ? Je reste disponible pour une simulation de financement ou une seconde visite." },
  { name: "Relance sans réponse", channel: "sms", subject: "", body: "{societe} : Bonjour {prenom}, nous avons essayé de vous joindre au sujet de votre projet immobilier. Rappelez-nous au {commercial_tel}." },
  { name: "Envoi de documentation", channel: "email", subject: "Votre documentation — {residence}", body: "Bonjour {civilite} {nom},\n\nComme convenu, vous trouverez ci-joint la documentation de la {residence} ainsi que les plans des appartements disponibles.\n\nJe reste à votre disposition pour organiser une visite de l'appartement témoin.\n\nBien cordialement,\n{commercial}\n{societe} — {telephone_societe}" },
  { name: "Rappel d'appel de fonds", channel: "email", subject: "Rappel — appel de fonds {residence}", body: "Bonjour {civilite} {nom},\n\nNous vous rappelons qu'un appel de fonds lié à l'avancement des travaux de la {residence} est en attente de règlement.\n\nNotre service administration des ventes reste à votre disposition pour toute question.\n\nCordialement,\n{societe}" },
  { name: "Félicitations pour votre acquisition", channel: "email", subject: "Bienvenue chez {societe}", body: "Bonjour {civilite} {nom},\n\nToute l'équipe de {societe} vous félicite pour l'acquisition de votre logement à la {residence}. Votre conseiller {commercial} reste votre interlocuteur privilégié.\n\nBien cordialement,\n{societe}" },
];
