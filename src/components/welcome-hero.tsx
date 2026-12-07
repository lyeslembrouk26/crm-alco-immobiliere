import Image from "next/image";
import Link from "next/link";
import { ArcDecor } from "./brand";
import { Icon } from "./icons";

export type HeroChip = { href: string; n: number; label: string; tone?: "warn" | "bad" };

/** Bandeau d'accueil du tableau de bord : salutation, date, priorités du jour, visuel de la résidence phare */
export function WelcomeHero({ greeting, name, dateLabel, image, caption, chips, children }: {
  greeting: string; name: string; dateLabel: string; image?: string; caption?: string; chips: HeroChip[]; children?: React.ReactNode;
}) {
  const active = chips.filter((c) => c.n > 0);
  return (
    <section className="welcome-hero relative mb-6 overflow-hidden rounded-[18px] text-white">
      <div aria-hidden className="absolute inset-0 bg-[linear-gradient(115deg,#0d3a35_0%,#0e3b3b_40%,#142f48_100%)]" />
      {image && (
        <div aria-hidden className="welcome-hero-img absolute inset-y-0 right-0 w-full sm:w-[64%]">
          <Image src={image} alt="" fill sizes="(min-width: 1024px) 55vw, 100vw" className="object-cover object-[50%_16%]" />
        </div>
      )}
      <div aria-hidden className="absolute inset-0 bg-[linear-gradient(90deg,#0d3a35_0%,rgba(13,58,53,.94)_30%,rgba(13,58,53,.55)_56%,rgba(13,58,53,0)_82%)]" />
      <ArcDecor className="absolute -bottom-24 -left-20 w-[560px] opacity-60" lines={6} thick={false} />

      <div className="relative flex flex-wrap items-end justify-between gap-x-6 gap-y-4 px-6 py-6 sm:px-8 sm:py-7">
        <div className="min-w-0 max-w-2xl">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.24em] text-mint">
            <span className="h-px w-6 bg-mint/70" />Tableau de bord · {dateLabel}
          </div>
          <h1 className="mt-2 text-[32px] font-semibold leading-tight !text-white sm:text-[38px]">{greeting}, {name}</h1>
          <div className="mt-4 flex flex-wrap gap-2">
            {active.length === 0 ? (
              <span className="welcome-chip"><Icon name="check" className="size-3.5 text-mint" />Rien d&apos;urgent pour le moment</span>
            ) : active.map((c) => (
              <Link key={c.href + c.label} href={c.href} scroll={false} className="welcome-chip hover:bg-white/20">
                <b className={c.tone === "bad" ? "text-[#ffb4a8]" : c.tone === "warn" ? "text-[#f5d08a]" : "text-white"}>{c.n}</b>{c.label}
              </Link>
            ))}
          </div>
        </div>
        <div className="flex flex-col items-end gap-3">
          {children}
          {caption && image && (
            <span className="hidden items-center gap-2 rounded-full bg-black/25 py-1 pl-2.5 pr-3 text-[10px] font-semibold uppercase tracking-[0.26em] text-white/85 ring-1 ring-white/15 backdrop-blur sm:flex">
              <span className="size-1.5 rounded-full bg-mint shadow-[0_0_8px_2px_#8fcfb588]" />{caption}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
