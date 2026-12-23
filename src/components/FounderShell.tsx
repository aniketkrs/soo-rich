"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ShieldAlert,
  Inbox,
  TrendingUp,
  Newspaper,
  Scale,
  FlaskConical,
  FileText,
  Plug,
  ExternalLink,
  Menu,
  X,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

const CORE_SPINE = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/queue", label: "Review queue", icon: ShieldAlert },
  { href: "/replies", label: "Replies inbox", icon: Inbox },
  { href: "/learning", label: "How it learned", icon: TrendingUp },
];

const SUPPORTING_ITEMS = [
  { href: "/digest", label: "Weekly digest", icon: Newspaper },
  { href: "/ai-vs-rules", label: "AI vs rules", icon: Scale },
  { href: "/playground", label: "Test box", icon: FlaskConical },
  { href: "/docs", label: "Brief & script", icon: FileText },
  { href: "/connections", label: "Connections", icon: Plug },
];

export function FounderShell({
  children,
  wide = true,
}: {
  children: React.ReactNode;
  wide?: boolean;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const renderGroup = (title: string, items: typeof CORE_SPINE) => (
    <div className="space-y-1">
      <div className="px-2.5 pb-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#9E98B8]">
        {title}
      </div>
      {items.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setDrawerOpen(false)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-xl px-3 min-h-[40px] text-[13px] transition border",
              active
                ? "bg-[#F3CD87]/16 border-[#F3CD87]/45 text-[#FFF6E7] font-semibold"
                : "border-transparent text-[#CBC6DE] hover:text-[#FFF6E7] hover:bg-[#FFF6E7]/6"
            )}
          >
            <Icon className={cn("h-4 w-4 shrink-0", active ? "text-[#F3CD87]" : "text-[#A7A1C0]")} />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
    </div>
  );

  const seatSwitch = (
    <div className="rounded-xl border border-[#F4E8D6]/12 bg-[#191637] p-3 space-y-1.5">
      <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#A7A1C0]">
        Demo seat switch
      </div>
      <Link
        href="/"
        onClick={() => setDrawerOpen(false)}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F8D89B] hover:underline underline-offset-4 min-h-[32px]"
      >
        Preview user screen <ExternalLink className="h-3.5 w-3.5" />
      </Link>
      <p className="text-[10.5px] leading-snug text-[#A7A1C0]">
        One-way only. The user page has zero links back here.
      </p>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#0C0A21]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[238px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto border-r border-[#F4E8D6]/10 bg-[#09071A] px-4 py-5 gap-5">
        <div className="space-y-2.5 px-1">
          <Link href="/dashboard" className="block font-serif text-[30px] leading-none tracking-[-0.02em] text-[#FFF6E7]">
            Soo Rich
          </Link>
          <div className="flex flex-col items-start gap-1.5">
            <span className="inline-flex items-center rounded-md border border-[#F3CD87]/40 bg-[#F3CD87]/12 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-[#F8D89B]">
              Founder ops · internal
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#9FD1BC]/35 bg-[#9FD1BC]/10 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em] text-[#BCE5D4]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#9FD1BC] animate-pulse" />
              Local demo · simulated data
            </span>
          </div>
        </div>

        <nav aria-label="Founder navigation" className="flex-1 space-y-5">
          {renderGroup("Core spine", CORE_SPINE)}
          {renderGroup("Supporting", SUPPORTING_ITEMS)}
        </nav>

        <div className="mt-auto pt-2">{seatSwitch}</div>
      </aside>

      {/* Mobile / Tablet Top Header */}
      <header className="lg:hidden sticky top-0 z-40 border-b border-[#F4E8D6]/10 bg-[#09071A]/95 backdrop-blur-xl">
        <div className="flex h-[60px] items-center justify-between gap-3 px-4">
          <Link href="/dashboard" className="flex items-baseline gap-2 min-w-0">
            <span className="font-serif text-2xl leading-none text-[#FFF6E7]">Soo Rich</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#F8D89B] truncate">
              Founder Ops
            </span>
          </Link>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#9FD1BC]/35 bg-[#9FD1BC]/10 px-2.5 py-1 font-mono text-[10px] text-[#BCE5D4]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#9FD1BC]" />
              Local demo
            </span>
            <button
              type="button"
              onClick={() => setDrawerOpen((o) => !o)}
              aria-expanded={drawerOpen}
              aria-label="Toggle founder menu"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#F4E8D6]/16 text-[#FFF6E7]"
            >
              {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {drawerOpen && (
          <nav
            aria-label="Mobile founder navigation"
            className="border-t border-[#F4E8D6]/10 bg-[#0E0B24] px-4 py-4 space-y-4 max-h-[80vh] overflow-y-auto"
          >
            <div className="inline-flex items-center gap-1.5 rounded-md border border-[#9FD1BC]/35 bg-[#9FD1BC]/10 px-2.5 py-1 font-mono text-[10px] text-[#BCE5D4]">
              Local demo · includes simulated profiles &amp; replies
            </div>
            {renderGroup("Core spine", CORE_SPINE)}
            {renderGroup("Supporting", SUPPORTING_ITEMS)}
            {seatSwitch}
          </nav>
        )}
      </header>

      {/* Main Content + Internal Footer */}
      <div className="flex-1 min-w-0 flex flex-col">
        <main
          className={cn(
            "flex-1 mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8",
            wide ? "max-w-[1280px]" : "max-w-4xl"
          )}
        >
          {children}
        </main>

        <footer className="border-t border-[#F4E8D6]/10 bg-[#0A081B]/80 mt-auto">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#B6B1CE]">
            <span>Founder internal view · Email &amp; WhatsApp are local previews only · Simulated profiles are not real members.</span>
            <span className="font-mono text-[#9E98B8]">127.0.0.1:3417 · Local PGlite DB</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
