import type { MetadataRoute } from "next";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic"; // nom de la société lu à l'exécution (pas au build)

/** Installation sur téléphone / poste (« Ajouter à l'écran d'accueil ») */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const name = await getSettings().then((s) => s.company.name).catch(() => "CRM");
  return {
    name: `CRM ${name}`,
    short_name: "CRM",
    description: "CRM de promotion immobilière",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f4f1ea",
    theme_color: "#0d3a35",
    lang: "fr",
    icons: [
      { src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
