"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Moon, Menu, X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { FounderShell } from "./founder/FounderShell";

// Two separately sendable screens:
// - User screen: /, /result/*, /confirm/*, /unsubscribe/* — only what a user sees.
// - Founder screen: /dashboard and every internal tool — only internal navigation.
// Neither shell links across to the other screen, so each link can be sent on its own.
const FOUNDER_NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/queue", label: "Review queue" },
  { href: "/replies", label: "Replies" },
  { href: "/learning", label: "How it learned" },
  { href: "/digest", label: "Digest" },
  { href: "/ai-vs-rules", label: "AI vs rules" },
  { href: "/playground", label: "Test box" },
  { href: "/docs", label: "Brief" },
  { href: "/connections", label: "Connections" },
];

const USER_PREFIXES = ["/result/", "/confirm/", "/unsubscribe/"];

function isUserPath(pathname: string) {
  return pathname === "/" || USER_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function AppShell({
  children,
  wide = false,
}: {
  children: React.ReactNode;
  wide?: boolean;
}) {
  const pathname = usePathname() ?? "/";
  const [menuOpen, setMenuOpen] = useState(false);

  // The founder sign-in page stands alone, outside both shells.
  if (pathname === "/founder-login") return <>{children}</>;
  const userScreen = isUserPath(pathname);
  const home = pathname === "/";
  // Every founder page now sits inside the founder desk.
  if (!userScreen) return <FounderShell><div className="f-legacy">{children}</div></FounderShell>;
  return (
    <div className="min-h-screen flex flex-col">
      {home ? <header className="landing-header">
        <Link href="/" className="wordmark">Soo Rich<span>✦</span></Link>
      </header> : userScreen ? <header className="sticky top-0 z-40 border-b border-[#F4E8D6]/10 bg-[#0C0A21]/88 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F3CD87]/18 border border-[#F3CD87]/40 text-[#F8D89B] group-hover:bg-[#F3CD87]/28 transition">
              <Moon className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <div className="text-[13px] font-semibold tracking-[0.16em] uppercase text-[#FFF6E7]">
                Soo Rich
              </div>
              <div className="text-[10px] tracking-wide text-[#BBB6D4]">
                Sleep Intent Engine
              </div>
            </div>
          </Link>
        </div>
      </header> : <>
      <header className="sticky top-0 z-40 border-b border-[#F4E8D6]/10 bg-[#0C0A21]/88 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/dashboard" className="flex items-center gap-2.5 shrink-0 group">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F3CD87]/18 border border-[#F3CD87]/40 text-[#F8D89B] group-hover:bg-[#F3CD87]/28 transition">
              <Moon className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <div className="text-[13px] font-semibold tracking-[0.16em] uppercase text-[#FFF6E7]">
                Soo Rich
              </div>
              <div className="text-[10px] tracking-wide text-[#BBB6D4]">
                Sleep Intent Engine
              </div>
            </div>
          </Link>

          <nav className="hidden xl:flex items-center gap-0.5">
            {FOUNDER_NAV_ITEMS.map((item) => {
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "rounded-full px-2.5 py-2.5 text-[13px] transition whitespace-nowrap",
                    active
                      ? "bg-[#F3CD87]/18 text-[#FFF6E7] font-medium border border-[#F3CD87]/35"
                      : "text-[#CBC6DE] hover:text-[#FFF6E7] hover:bg-[#FFF6E7]/6 border border-transparent"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#9FD1BC]/30 bg-[#9FD1BC]/10 px-2.5 py-1 text-[11px] font-medium text-[#BCE5D4]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#9FD1BC] animate-pulse" />
              Local demo
            </span>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="xl:hidden inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#F4E8D6]/14 text-[#FFF6E7]"
              aria-expanded={menuOpen} aria-label="Toggle menu"
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="xl:hidden border-t border-[#F4E8D6]/10 bg-[#12102C] px-4 py-3">
            <div className="grid grid-cols-2 gap-1.5">
              {FOUNDER_NAV_ITEMS.map((item) => {
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      "rounded-xl px-3 py-3 text-sm transition",
                      active
                        ? "bg-[#F3CD87]/20 text-[#FFF6E7] font-medium"
                        : "text-[#CBC6DE] hover:bg-[#FFF6E7]/6"
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </header></>}

      <main
        className={cn(
          "flex-1 mx-auto w-full px-4 sm:px-6 py-8 sm:py-10",
          home ? "landing" : wide ? "max-w-7xl" : "max-w-5xl"
        )}
      >
        {children}
      </main>

      <footer className="border-t border-[#F4E8D6]/8 bg-[#0B091F]/80 mt-auto">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#B6B1CE]">
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <span>Concept built for Soo Rich by Aniket Kumar. Not an official Soo Rich page.</span>
          </div>
          <div className="flex items-center justify-center flex-wrap gap-4">
            {!userScreen && (
              <>
                <Link href="/connections" className="hover:text-[#FFF6E7]">AI connections</Link>
                <Link href="/docs" className="hover:text-[#FFF6E7] transition whitespace-nowrap">
                  Write-up &amp; Demo Script
                </Link>
              </>
            )}
            <span className="text-[#CBC6DE] whitespace-nowrap">Built by Aniket Kumar</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
