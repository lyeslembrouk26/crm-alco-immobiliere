import Image from "next/image";
import { getBrand } from "@/lib/brand";
import { APP_TZ } from "@/lib/constants";
import { greetingNow } from "@/lib/dates";
import { ArcDecor } from "@/components/brand";
import { Icon } from "@/components/icons";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connexion" };

export default async function LoginPage() {
  const brand = await getBrand();
  const year = new Intl.DateTimeFormat("fr-FR", { year: "numeric", timeZone: APP_TZ }).format(new Date());
  const mark = brand.wordmark.trim();
  // Taille de la signature adaptée à sa longueur (unités du viewBox 1000 × 240)
  const markSize = Math.min(232, Math.round(1950 / Math.max(6, mark.length)));

  return (
    <main className="login relative isolate min-h-[100svh] overflow-hidden text-white">
      {/* Ciel de nuit : même dégradé que le visuel, pour un raccord invisible */}
      <div aria-hidden className="login-sky absolute inset-0 -z-30" />

      {brand.loginImage ? (
        <div aria-hidden className="login-hero absolute inset-0 -z-20 lg:right-[var(--login-panel)]">
          <div className="login-hero-frame absolute inset-0">
            <Image src={brand.loginImage} alt="" fill priority quality={88} sizes="(min-width: 1024px) 100vh, 100vw"
              className="login-hero-img object-cover object-[50%_30%] lg:object-center" />
          </div>
        </div>
      ) : (
        <ArcDecor className="absolute -bottom-28 -left-28 -z-20 w-[1100px] opacity-70" lines={10} />
      )}

      {/* Voiles de lisibilité */}
      <div aria-hidden className="login-veil absolute inset-0 -z-10" />

      {/* Grande signature en points lumineux, comme les lignes LED de la façade */}
      {mark && (
        <svg aria-hidden viewBox="0 0 1000 240" preserveAspectRatio="xMidYMax meet"
          className="login-wordmark pointer-events-none absolute bottom-[-0.9vw] left-0 -z-10 hidden w-[calc(100%-var(--login-panel))] lg:block">
          <defs>
            <pattern id="login-dots" width="4.6" height="4.6" patternUnits="userSpaceOnUse">
              <circle cx="2.3" cy="2.3" r="1.3" fill="#fff" />
            </pattern>
          </defs>
          <text x="500" y="214" textAnchor="middle" fill="url(#login-dots)" fontSize={markSize} letterSpacing="2" className="login-wordmark-text">{mark}</text>
        </svg>
      )}

      <div className="relative grid min-h-[100svh] grid-rows-[auto_1fr] lg:grid-cols-[1fr_var(--login-panel)] lg:grid-rows-1">
        {/* Colonne visuel */}
        <section className="flex flex-col items-center justify-between px-6 pt-8 lg:items-start lg:p-12 xl:p-14">
          <img src={brand.logoDark} alt={brand.name} className="login-logo h-12 w-auto max-w-[280px] object-contain drop-shadow-[0_2px_12px_rgba(0,0,0,.35)] lg:h-[54px]" />
          {brand.loginCaption && (
            <div className="login-caption mb-[calc((100vw-var(--login-panel))*0.16)] hidden items-center gap-2.5 rounded-full bg-[#07101e]/45 py-1.5 pl-3 pr-4 ring-1 ring-white/15 backdrop-blur-md lg:flex">
              <span className="size-1.5 rounded-full bg-mint shadow-[0_0_10px_2px_#8fcfb599]" />
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.3em] text-white/90">{brand.loginCaption}</span>
            </div>
          )}
        </section>

        {/* Colonne connexion */}
        <section className="flex flex-col items-center justify-end gap-4 px-4 pb-5 pt-10 sm:px-6 lg:justify-center lg:px-10 lg:py-10 xl:pr-16">
          <div className="login-card w-full max-w-[452px] rounded-[26px] bg-[#fbfaf6]/[0.97] p-7 text-ink ring-1 ring-white/70 backdrop-blur-xl sm:p-9">
            <div className="flex items-center gap-2.5">
              <span className="h-px w-6 bg-brand-light/60" />
              <span className="eyebrow">Espace collaborateurs</span>
            </div>
            <h1 className="mt-3 text-[40px] font-semibold leading-none sm:text-[44px]">{greetingNow()}.</h1>
            <p className="mt-3 text-[14px] leading-relaxed text-[#5d6862]">
              Vos prospects, vos ventes et vos résidences, réunis dans un seul espace de travail.
            </p>
            <div className="mt-7"><LoginForm /></div>
            <div className="mt-7 flex items-start gap-2.5 border-t border-line/80 pt-5 text-[11.5px] leading-relaxed text-muted">
              <Icon name="shield" className="mt-px size-4 text-brand-light" />
              <span>Accès réservé aux collaborateurs de {brand.name}. Chaque connexion est enregistrée.</span>
            </div>
          </div>
          <p className="text-[11px] tracking-wide text-white/70 [text-shadow:0_1px_8px_rgba(0,0,0,.5)]">© {year} {brand.legalName}</p>
        </section>
      </div>
    </main>
  );
}
