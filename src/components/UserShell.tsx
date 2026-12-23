"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function UserShell({
  children,
  wide = false,
}: {
  children: React.ReactNode;
  wide?: boolean;
}) {
  const pathname = usePathname();
  const home = pathname === "/";

  return (
    <div className="min-h-screen flex flex-col">
      {home ? (
        <header className="landing-header">
          <Link href="/" className="wordmark" aria-label="Soo Rich sleep check home">
            Soo Rich<span>✦</span>
          </Link>
        </header>
      ) : (
        <header className="sticky top-0 z-40 border-b border-[#F4E8D6]/10 bg-[#0C0A21]/90 backdrop-blur-xl">
          <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <Link href="/" className="inline-flex items-start gap-1 shrink-0 min-h-[44px] items-center">
              <span className="font-serif text-[28px] sm:text-[32px] leading-none tracking-[-0.02em] text-[#FFF6E7]">
                Soo Rich
              </span>
              <span className="text-[#F3CD87] text-[13px] leading-none -mt-3">✦</span>
            </Link>
            <span className="text-[11px] sm:text-xs text-[#BBB6D4] text-right">
              Your personal sleep card · Local preview only
            </span>
          </div>
        </header>
      )}

      <main
        className={
          home
            ? "flex-1 w-full landing"
            : `flex-1 mx-auto w-full px-4 sm:px-6 py-8 sm:py-10 ${wide ? "max-w-6xl" : "max-w-3xl"}`
        }
      >
        {children}
      </main>

      <footer className="border-t border-[#F4E8D6]/10 bg-[#0A081B]/90 mt-auto">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#BBB6D4]">
          <span>Concept built for Soo Rich by Aniket Kumar. Not an official Soo Rich page.</span>
          <span className="text-[#9E98B8]">Privacy &amp; data deletion controls live on your result page.</span>
        </div>
      </footer>
    </div>
  );
}
