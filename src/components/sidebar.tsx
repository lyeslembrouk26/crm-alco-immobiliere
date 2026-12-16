"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { logout } from "@/app/actions/auth";
import { markAllRead, markRead } from "@/app/actions/notifications";
import { ArcDecor } from "./brand";
import { Icon, type IconName } from "./icons";

type Notif = { id: number; title: string; body: string; link: string; read: boolean; createdAt: string };
export type NavGroup = { title: string; items: { href: string; label: string; icon: IconName; badge?: number }[] };
type Brand = { markDark: string; emblem: string; name: string; nameAr: string; custom: boolean };

/** restricted : mot de passe provisoire pas encore remplacé → seuls « Mon compte » et « Déconnexion » sont proposés */
export function Shell({ user, brand, groups, notifs, unread, restricted = false, children }: {
  user: { name: string; role: string }; brand: Brand; groups: NavGroup[]; notifs: Notif[]; unread: number; restricted?: boolean; children: React.ReactNode;
}) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [bell, setBell] = useState(false);
  const [, start] = useTransition();
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => setOpen(false), [path]);
  // Entrée active toujours visible dans le menu (utile pour les écrans d'administration en bas de liste)
  useEffect(() => { document.querySelector<HTMLElement>(".sidebar-nav [data-active]")?.scrollIntoView({ block: "nearest" }); }, [path]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); search.current?.focus(); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const isActive = (h: string) => (h === "/" ? path === "/" : path === h || path.startsWith(h + "/")) || (h === "/prospects" && path.startsWith("/fiche"));

  const nav = (
    <aside className="relative flex h-full w-[288px] flex-col overflow-hidden text-[#E6EFEA]" style={{ background: "linear-gradient(180deg, #0d3a35 0%, #0b2e29 55%, #092521 100%)" }}>
      <ArcDecor className="absolute -bottom-16 -left-16 w-[440px] opacity-50" lines={6} thick={false} />
      <div className="relative px-6 pt-5 pb-3">
        <Link href="/" className="logo-anim block" aria-label={brand.name}>
          <span className="logo-orbs" aria-hidden><i /><i /><i /><i /><i /></span>
          <img src={brand.markDark} alt={brand.name} className="logo-img relative h-[46px] w-auto max-w-[220px] object-contain" />
          <span className="logo-shine" aria-hidden style={{ WebkitMaskImage: `url("${brand.markDark}")`, maskImage: `url("${brand.markDark}")` }} />
        </Link>
        {!brand.custom && brand.nameAr && <div className="font-arabic mt-1.5 text-[13px] text-mint/80" dir="rtl" style={{ textAlign: "left" }}>{brand.nameAr}</div>}
      </div>
      <Link href="/compte" title="Mon compte" className="relative mx-4 mb-2 flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 transition hover:bg-white/[0.1]">
        <span className="flex size-8 items-center justify-center rounded-full bg-[#367a63] font-semibold ring-2 ring-white/15">{user.name[0]?.toUpperCase()}</span>
        <div className="min-w-0"><div className="truncate text-[13px] font-semibold">{user.name}</div><div className="text-[11px] text-mint/80">{user.role} · Mon compte</div></div>
      </Link>
      <nav className="sidebar-nav relative flex-1 space-y-2 overflow-y-auto px-3 pb-6 [scrollbar-width:thin]">
        {groups.map((g) => (
          <div key={g.title}>
            <div className="px-3 pb-1 text-[9.5px] font-bold uppercase tracking-[0.24em] text-mint/50">{g.title}</div>
            {g.items.map((n) => (
              <Link key={n.href} href={n.href}
                data-active={isActive(n.href) || undefined}
                className={`group flex items-center gap-3 rounded-lg px-3 py-[5px] text-[13px] font-medium transition ${isActive(n.href) ? "bg-white/[0.12] text-white shadow-[inset_3px_0_0_#8fcfb5]" : "text-[#C3D3CC] hover:bg-white/[0.06] hover:text-white"}`}>
                <Icon name={n.icon} />{n.label}
                {!!n.badge && <span className="ml-auto rounded-full bg-[#8fcfb5] px-1.5 py-px text-[10px] font-bold text-[#0b2e29]">{n.badge}</span>}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="relative border-t border-white/10 px-3 py-2 space-y-0.5">
        {!restricted && <button onClick={() => setBell(!bell)} className="flex w-full items-center gap-3 rounded-lg px-3 py-1.5 text-[13px] text-[#C3D3CC] hover:bg-white/[0.06] hover:text-white">
          <Icon name="bell" />Notifications
          {unread > 0 && <span className="ml-auto rounded-full bg-[#B2453A] px-2 py-0.5 text-[11px] font-bold text-white">{unread}</span>}
        </button>}
        <form action={logout}><button className="flex w-full items-center gap-3 rounded-lg px-3 py-1.5 text-[13px] text-[#C3D3CC] hover:bg-white/[0.06] hover:text-white"><Icon name="logout" />Déconnexion</button></form>
        {bell && (
          <div className="absolute bottom-full left-3 z-50 mb-2 w-[380px] max-w-[calc(100vw-24px)] rounded-xl border border-line bg-card text-ink shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <span className="font-serif text-lg font-semibold text-brand-dark">Notifications</span>
              <button className="text-xs font-semibold text-brand" onClick={() => start(() => markAllRead())}>Tout marquer comme lu</button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              {notifs.length === 0 && <div className="p-6 text-center text-sm text-muted">Aucune notification</div>}
              {notifs.map((n) => (
                <button key={n.id} onClick={() => start(async () => { await markRead(n.id); setBell(false); if (n.link) router.push(n.link); })}
                  className={`block w-full border-b border-line/60 px-4 py-3 text-left hover:bg-cream ${n.read ? "opacity-60" : ""}`}>
                  <div className="flex items-center gap-2 text-[13px] font-semibold">{!n.read && <span className="size-2 rounded-full bg-brand" />}{n.title}</div>
                  <div className="mt-0.5 whitespace-pre-line text-xs text-muted">{n.body}</div>
                  <div className="mt-1 text-[10px] text-muted">{new Date(n.createdAt).toLocaleString("fr-FR")}</div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen">
      <div className="no-print hidden lg:block fixed inset-y-0 left-0 z-30">{nav}</div>
      {open && <div className="no-print lg:hidden fixed inset-0 z-40 bg-black/50" onClick={() => setOpen(false)}><div className="h-full w-fit" onClick={(e) => e.stopPropagation()}>{nav}</div></div>}
      <div className="lg:pl-[288px]">
        <header className="no-print sticky top-0 z-20 border-b border-line/80 bg-cream/85 backdrop-blur">
          <div className="mx-auto flex max-w-[1500px] items-center gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
            <button onClick={() => setOpen(true)} aria-label="Menu" className="lg:hidden rounded-lg p-1.5 text-brand-dark hover:bg-white"><Icon name="menu" /></button>
            <img src={brand.emblem} alt="" className="h-7 w-auto lg:hidden" />
            {restricted ? <div className="flex-1 text-[13px] text-muted">Choisissez votre mot de passe pour accéder au CRM.</div> : <>
            <form action="/recherche" className="relative flex-1 max-w-xl">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted"><Icon name="search" className="size-4" /></span>
              <input ref={search} name="q" placeholder="Rechercher un prospect, un client, un lot, une référence…" className="input !pl-9 !bg-white/80" />
              <kbd className="absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-line bg-cream px-1.5 text-[10px] text-muted sm:block">Ctrl K</kbd>
            </form>
            <Link href="/prospects?new=1" className="btn-primary hidden sm:inline-flex"><Icon name="plus" className="size-4" />Prospect</Link>
            <button onClick={() => { setOpen(true); setBell(true); }} className="relative rounded-lg p-2 text-brand-dark hover:bg-white lg:hidden" aria-label="Notifications">
              <Icon name="bell" />{unread > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-bad px-1 text-[10px] font-bold text-white">{unread}</span>}
            </button>
            </>}
          </div>
        </header>
        <main className="mx-auto max-w-[1500px] p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
