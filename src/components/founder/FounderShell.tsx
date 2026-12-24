"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BookOpen, Brain, ClipboardCheck, FlaskConical, Inbox, LayoutDashboard, Mail, Menu, MessageSquareText, Plug, Scale, ShieldAlert, Sparkles, Users, X } from "lucide-react";
import { useDesk } from "./useDesk";

// Founder desk navigation. It never links to the user screen.
const DESK = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/people", label: "People", icon: Users },
  { href: "/approvals", label: "Approval queue", icon: ClipboardCheck, count: "approvals" as const },
  { href: "/replies", label: "Replies", icon: MessageSquareText, count: "replies" as const },
  { href: "/queue", label: "Safety review", icon: ShieldAlert, count: "review" as const },
];
const SYSTEM = [
  { href: "/learning", label: "How it learned", icon: Brain },
  { href: "/digest", label: "Weekly digest", icon: Mail },
  { href: "/ai-vs-rules", label: "AI vs rules", icon: Scale },
  { href: "/playground", label: "Test box", icon: FlaskConical },
  { href: "/connections", label: "Connections", icon: Plug },
  { href: "/docs", label: "Brief", icon: BookOpen },
];

export function FounderShell({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/dashboard";
  const [menuOpen, setMenuOpen] = useState(false);
  const { leads, replies, metrics } = useDesk(true); // the badges count real people, not the sample ones
  const counts = leads && {
    approvals: leads.filter((l) => l.pendingMessage).length,
    review: leads.filter((l) => l.needsHumanReview && !l.resolvedAt).length,
    replies: replies.filter((r) => !r.isSeed && r.draftStatus === "pending").length,
  };
  const host = metrics && { temporary: metrics.temporaryStorage, signIn: metrics.founderSignIn, backend: metrics.dbBackend };
  const item = (n: (typeof DESK)[number] | (typeof SYSTEM)[number]) => {
    const active = n.href === "/dashboard" ? path === "/dashboard" : path.startsWith(n.href);
    const c = "count" in n && n.count && counts ? counts[n.count] : 0;
    const Icon = n.icon;
    return (
      <Link key={n.href} href={n.href} className="f-nav" onClick={() => setMenuOpen(false)} aria-current={active ? "page" : undefined}>
        <Icon size={17} aria-hidden="true" /> {n.label}
        {c > 0 && <span className="count" aria-label={`${c} waiting`}>{c}</span>}
      </Link>
    );
  };
  return (
    <div className="f-app">
      <nav className="f-side" aria-label="Founder desk" data-menu-open={menuOpen}>
        <div className="f-mobilebar"><Link href="/dashboard" className="f-brand" onClick={() => setMenuOpen(false)}>
          <b>Soo Rich <Sparkles size={16} aria-hidden="true" /></b>
          <span>Founder desk · private</span>
        </Link>
        <button type="button" className="f-nav-toggle" aria-label={menuOpen ? "Close founder menu" : "Open founder menu"} aria-expanded={menuOpen} aria-controls="founder-nav-links" onClick={() => setMenuOpen((v) => !v)}>{menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}<span>{menuOpen ? "Close" : "Menu"}</span></button></div>
        <div id="founder-nav-links" className="f-navlinks">
        <div className="f-navlabel">Daily desk</div>
        {DESK.map(item)}
        <div className="f-navlabel">The system</div>
        {SYSTEM.map(item)}
        <div className="f-sidefoot">
          <span className="f-demo"><Inbox size={12} aria-hidden="true" /> {host?.backend === "sheets" ? "Private Sheet demo" : host?.temporary ? "Hosted demo" : "Local demo"}</span>
          <p style={{ margin: "8px 0 0" }}>The system prepares. You decide. Nothing moves without your yes.</p>
          <p style={{ margin: "8px 0 0" }}>Built by Aniket Kumar. Not an official Soo Rich page.</p>
          {host?.signIn && (
            <form method="post" action="/api/founder-logout" style={{ margin: "10px 0 0" }}>
              <button type="submit" className="f-signout">Sign out</button>
            </form>
          )}
        </div>
        </div>
      </nav>
      <main className="f-main">
        {host?.temporary && (
          <p className="f-tempnote" role="note">
            Demo link: data here is temporary. The app starts with the demo data, and new sign-ups can disappear when the server restarts.
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
