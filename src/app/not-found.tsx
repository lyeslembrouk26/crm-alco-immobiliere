import Link from "next/link";
import { getBrand } from "@/lib/brand";

export const metadata = { title: "Page introuvable" };

/** 404 aux couleurs de la marque (même ambiance que la page de connexion) */
export default async function NotFound() {
  const brand = await getBrand().catch(() => null);
  return (
    <main className="login relative isolate flex min-h-[100svh] items-center justify-center overflow-hidden p-6 text-white">
      <div aria-hidden className="login-sky absolute inset-0 -z-20" />
      <div aria-hidden className="login-veil absolute inset-0 -z-10" />
      <div className="text-center">
        {brand && <img src={brand.logoDark} alt={brand.name} className="mx-auto mb-10 h-12 w-auto object-contain" />}
        <div className="font-serif text-[96px] font-semibold leading-none text-white/90">404</div>
        <h1 className="mt-3 text-[28px] font-semibold !text-white">Cette page n&apos;existe pas</h1>
        <p className="mx-auto mt-2 max-w-sm text-[14px] leading-relaxed text-white/70">Le lien est peut-être incomplet, ou la fiche a été supprimée.</p>
        <Link href="/" className="btn mt-8 bg-white px-5 py-2.5 text-brand-dark hover:bg-cream">Retour au tableau de bord</Link>
      </div>
    </main>
  );
}
