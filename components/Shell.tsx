"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDownUp, BarChart3, Scale, ClipboardCheck, Headset, ListChecks, LogOut, Menu, Table2, Upload, Users, Wallet, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";
import { METHOD_COOKIE, METHOD_LABEL, type MethodView } from "@/lib/method";
import TableLabels from "@/components/TableLabels";

const nav: { href: string; label: string; icon: typeof Table2; admin: boolean; chime?: boolean }[] = [
  { href: "/entries", label: "Entry sheet", icon: Table2, admin: false },
  { href: "/closing", label: "Shift closing", icon: ClipboardCheck, admin: false, chime: true },
  { href: "/summaries", label: "Summaries", icon: BarChart3, admin: false },
  { href: "/balances", label: "Balances", icon: Scale, admin: false },
  { href: "/payments", label: "Payments", icon: ArrowDownUp, admin: false },
  { href: "/withdraws", label: "Withdraws", icon: Wallet, admin: false },
  { href: "/services", label: "Services", icon: Headset, admin: false },
  { href: "/lists", label: "Lists", icon: ListChecks, admin: false },
  { href: "/import", label: "Imports", icon: Upload, admin: true },
  { href: "/team", label: "Team", icon: Users, admin: true },
];
// Brand mark: a small ledger block with a double rule, the accounting sign for a closed total
export const Mark = ({ className = "h-8 w-8" }: { className?: string }) => (
  <span aria-hidden className={`relative grid ${className} shrink-0 place-items-center rounded-lg bg-[#3fd3a0] pb-1 font-display text-lg font-extrabold leading-none text-ink`}>
    A
    <span className="absolute bottom-[5px] left-1/2 h-[4px] w-3.5 -translate-x-1/2 border-y-[1.5px] border-ink/80" />
  </span>
);
export const initials = (p: Profile) =>
  (p.full_name || p.email || "?").split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");

function Nav({ profile, path, open, mobile, onNavigate, hasChime }: { profile: Profile; path: string; open: boolean; mobile?: boolean; onNavigate?: () => void; hasChime: boolean }) {
  // Labels are hidden until the sidebar is hovered (always = mobile drawer, where they stay visible).
  const t = open ? "opacity-100 transition-opacity duration-150" : "pointer-events-none opacity-0 transition-opacity duration-100";
  return (
    <div className="p-3 text-white">
      <div className="flex items-center gap-3 px-2 py-2">
        <Mark />
        <span className={`whitespace-nowrap font-display text-xl font-bold tracking-tight ${t}`}>Accountax</span>
      </div>

      <nav className="mt-6 space-y-0.5">
        {nav.filter((n) => (!n.admin || profile.role === "admin") && (!n.chime || hasChime)).map((n) => {
          const active = path.startsWith(n.href);
          return (
            <Link key={n.href} href={n.href} title={n.label} onClick={onNavigate} aria-current={active ? "page" : undefined} className={`relative flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${active ? "text-white" : "text-white/60 hover:bg-white/5 hover:text-white"}`}>
              {active && <motion.span layoutId={mobile ? "nav-pill-m" : "nav-pill"} className="absolute inset-0 rounded-lg bg-white/10 shadow-[inset_3px_0_0_#3fd3a0]" transition={{ type: "spring", stiffness: 400, damping: 34 }} />}
              <n.icon className="relative h-5 w-5 shrink-0" />
              <span className={`relative whitespace-nowrap ${t}`}>{n.label}</span>
            </Link>
          );
        })}
      </nav>

    </div>
  );
}

export function ProfileMenu({ profile, onSignOut }: { profile: Profile; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", click);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", click); document.removeEventListener("keydown", key); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Open profile menu"
        aria-expanded={open}
        className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-[#1ccb98] to-[#0a6c62] text-sm font-bold text-white shadow-md shadow-brand/30 ring-2 ring-white transition hover:ring-brand/40 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand/40"
      >
        {initials(profile)}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.14 }}
            style={{ transformOrigin: "top right" }}
            className="card absolute right-0 z-50 mt-2 w-72 p-4 shadow-[0_12px_32px_-12px_rgba(14,42,45,.28)]"
          >
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#1ccb98] to-[#0a6c62] text-base font-bold text-white shadow-md shadow-brand/30">{initials(profile)}</span>
              <div className="min-w-0">
                <div className="truncate font-display text-base font-bold">{profile.full_name || "Unnamed"}</div>
                <div className="truncate text-sm text-ink/60">{profile.email}</div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between rounded-lg bg-paper px-3 py-2 text-sm">
              <span className="text-ink/60">Role</span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${profile.role === "admin" ? "bg-gradient-to-r from-ink to-[#0f7a5c] text-white" : "bg-brand-soft text-brand-dark"}`}>{profile.role}</span>
            </div>
            <button onClick={onSignOut} className="btn-ghost mt-3 w-full hover:!bg-danger/10 hover:!text-danger">
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Chime / Stripe / All switch. Every page shows the data of the picked method; All (admins) shows both together. */
export function MethodSwitch({ view, views }: { view: MethodView; views: MethodView[] }) {
  const router = useRouter();
  const [cur, setCur] = useState(view);
  useEffect(() => setCur(view), [view]);
  if (views.length < 2) {
    return <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand-dark">{METHOD_LABEL[view]}</span>;
  }
  function pick(v: MethodView) {
    if (v === cur) return;
    setCur(v);
    document.cookie = `${METHOD_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }
  return (
    <div className="seg !flex-nowrap" role="group" aria-label="Payment method">
      {views.map((v) => (
        <button key={v} onClick={() => pick(v)} aria-pressed={cur === v} className={`seg-btn !px-2.5 sm:!px-4 ${cur === v ? "!text-white" : ""}`}>
          {cur === v && <motion.span layoutId="method-pill" className="seg-on" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
          <span className="relative">{METHOD_LABEL[v]}</span>
        </button>
      ))}
    </div>
  );
}

const boxes = [
  { href: "/entries", label: "Entries", icon: Table2, key: "" },
  { href: "/payments", label: "Payments", icon: ArrowDownUp, key: "payments" },
  { href: "/withdraws", label: "Withdraws", icon: Wallet, key: "withdraws" },
] as const;

/** Pending Payments and Withdraws, for the badges on the top boxes. Refreshes on every page change and each minute. */
function usePendingCounts(path: string) {
  const [counts, setCounts] = useState({ payments: 0, withdraws: 0 });
  useEffect(() => {
    const sb = createClient();
    let live = true;
    const load = async () => {
      const [p, w] = await Promise.all([
        sb.from("service_payments").select("id", { count: "exact", head: true }).eq("status", "pending"),
        sb.from("withdrawals").select("id", { count: "exact", head: true }).in("status", ["pending", "approved", "partial"]),
      ]);
      if (live) setCounts({ payments: p.error ? 0 : p.count ?? 0, withdraws: w.error ? 0 : w.count ?? 0 });
    };
    load();
    const t = setInterval(load, 60_000);
    const onChange = () => load();
    window.addEventListener("ax:pending-changed", onChange);
    return () => { live = false; clearInterval(t); window.removeEventListener("ax:pending-changed", onChange); };
  }, [path]);
  return counts;
}

/** Entries / Payments / Withdraws boxes in the top bar. */
function TopBoxes({ path, className = "" }: { path: string; className?: string }) {
  const counts = usePendingCounts(path);
  return (
    <nav aria-label="Sections" className={`grid grid-cols-3 gap-2 ${className}`}>
      {boxes.map((b) => {
        const active = path.startsWith(b.href);
        const n = b.key ? counts[b.key] : 0;
        return (
          <Link key={b.href} href={b.href} aria-current={active ? "page" : undefined}
            className={`relative flex min-w-0 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 lg:min-w-[8.5rem] ${active ? "border-transparent bg-gradient-to-br from-[#1ccb98] to-[#0a6c62] text-white shadow-md shadow-brand/30" : "border-rule bg-white text-ink/75 hover:border-brand/40 hover:text-brand-dark"}`}>
            <b.icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{b.label}</span>
            {n > 0 && <span className="tnum rounded-full bg-gold px-1.5 py-0.5 text-[11px] font-bold leading-none text-white" aria-label={`${n} pending`}>{n}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export default function Shell({ profile, view, views, hasChime, children }: { profile: Profile; view: MethodView; views: MethodView[]; hasChime: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Desktop sidebar: expands on hover, and collapses right after you click a page
  const [hover, setHover] = useState(false);
  const [locked, setLocked] = useState(false);
  const expanded = hover && !locked;
  useEffect(() => setOpen(false), [path]);

  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen w-full">
      {/* Desktop sidebar: icons only, expands while hovered or focused */}
      <aside
        onMouseEnter={() => !locked && setHover(true)}
        onMouseLeave={() => { setHover(false); setLocked(false); }}
        onFocus={() => !locked && setHover(true)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHover(false); }}
        className={`fixed inset-y-0 left-0 z-40 hidden overflow-hidden bg-ink transition-[width,box-shadow] duration-200 ease-out lg:block ${expanded ? "w-64 shadow-2xl shadow-ink/30" : "w-[4.5rem]"}`}
      >
        <Nav profile={profile} path={path} open={expanded} onNavigate={() => setLocked(true)} hasChime={hasChime} />
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 md:grid md:grid-cols-[1fr_auto_1fr] border-b border-rule bg-paper/85 px-4 py-2.5 backdrop-blur sm:px-6 lg:pl-[6.5rem] lg:pr-8">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex items-center gap-3 lg:hidden">
          <button aria-label="Open menu" onClick={() => setOpen(true)} className="rounded-lg p-2 transition-colors hover:bg-white"><Menu className="h-5 w-5" /></button>
          <span className="hidden font-display text-lg font-bold tracking-tight min-[400px]:inline md:!hidden">Accountax</span>
        </div>
        </div>
        <TopBoxes path={path} className="hidden md:grid" />
        <div className="flex items-center justify-end gap-3">
          <MethodSwitch view={view} views={views} />
          <ProfileMenu profile={profile} onSignOut={signOut} />
        </div>
      </header>

      <AnimatePresence>
        {open && (
          <>
            <motion.div key="o" className="fixed inset-0 z-40 bg-ink/50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
            <motion.aside key="d" className="fixed inset-y-0 left-0 z-50 w-64 bg-ink lg:hidden" initial={{ x: -270 }} animate={{ x: 0 }} exit={{ x: -270 }} transition={{ type: "tween", duration: 0.22 }}>
              <button aria-label="Close menu" onClick={() => setOpen(false)} className="absolute right-3 top-4 rounded-lg p-1.5 text-white/70 hover:bg-white/10"><X className="h-5 w-5" /></button>
              <Nav profile={profile} path={path} open mobile hasChime={hasChime} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="border-b border-rule bg-paper px-4 py-2 sm:px-6 md:hidden"><TopBoxes path={path} /></div>

      <main className="w-full px-4 pb-12 pt-6 sm:px-6 lg:pl-[6.5rem] lg:pr-8">{children}<TableLabels /></main>
    </div>
  );
}
