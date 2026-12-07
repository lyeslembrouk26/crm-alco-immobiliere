import "server-only";
import { getSettings } from "./settings";

/** URLs des logos : fichiers ALCO par défaut (public/brand), ou logos téléversés dans Paramètres (marque blanche) */
export async function getBrand() {
  const { branding, company } = await getSettings();
  const up = (n: string) => `/api/brand/file/${encodeURIComponent(n)}`;
  const custom = !!branding.logo;
  return {
    custom,
    name: company.name,
    nameAr: company.nameAr,
    logo: custom ? up(branding.logo) : "/brand/logo.png",
    logoDark: branding.logoDark ? up(branding.logoDark) : custom ? up(branding.logo) : "/brand/logo-white.png",
    mark: custom ? up(branding.logo) : "/brand/alco.png",
    markDark: branding.logoDark ? up(branding.logoDark) : custom ? up(branding.logo) : "/brand/alco-white.png",
    emblem: custom ? up(branding.logo) : "/brand/emblem.png",
    emblemDark: custom ? (branding.logoDark ? up(branding.logoDark) : up(branding.logo)) : "/brand/emblem-white.png",
    legalName: company.legalName || company.name,
    /** Page de connexion : visuel (Résidence Océane par défaut pour ALCO), légende et grande signature */
    loginImage: branding.loginImage ? up(branding.loginImage) : custom ? "" : "/brand/oceane.jpg",
    loginCaption: branding.loginImage || custom ? branding.loginCaption : branding.loginCaption || "Résidence Océane",
    wordmark: branding.loginWordmark || (custom ? company.name : "Alco Amlak"),
  };
}
export type Brand = Awaited<ReturnType<typeof getBrand>>;
