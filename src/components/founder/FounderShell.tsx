"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BookOpen, Brain, ClipboardCheck, FlaskConical, Inbox, LayoutDashboard, Mail, MessageSquareText, Plug, Scale, ShieldAlert, Sparkles, Users } from "lucide-react";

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

type Counts = { approvals: number; replies: number; review: number };

export function FounderShell({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/dashboard";
  const [counts, setCounts] = useState<Counts | null>(null);
  const [host, setHost] = useState<{ temporary: boolean; signIn: boolean; backend?: string } | null>(null);
  useEffect(() => {
    fetch("/api/metrics", { cache: "no-store" })
      .then((r) => r.json())
      .then((m) => setHost({ temporary: !!m.temporaryStorage, signIn: !!m.founderSignIn, backend: m.dbBackend }))
      .catch(() => {});
  }, []);
  useEffect(() => {
    let live = true;
    const load = () =>
      Promise.all([
        fetch("/api/leads?filter=pending", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/leads?filter=review", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/replies", { cache: "no-store" }).then((r) => r.json()),
      ])
        .then(([p, rv, rp]) => {
          if (!live) return;
          const open = (rp.replies ?? []).filter((x: { draftStatus: string; isComplaint: boolean; isDeliveryDelay: boolean; isSeed: boolean }) => !x.isSeed && x.draftStatus === "pending").length;
          setCounts({ approvals: (p.leads ?? []).length, review: (rv.leads ?? []).length, replies: open });
        })
        .catch(() => {});
    load();
    const t = setInterval(load, 15000);
    return () => { live = false; clearInterval(t); };
  }, [path]);
  const item = (n: (typeof DESK)[number] | (typeof SYSTEM)[number]) => {
    const active = n.href === "/dashboard" ? path === "/dashboard" : path.startsWith(n.href);
    const c = "count" in n && n.count && counts ? counts[n.count] : 0;
    const Icon = n.icon;
    return (
      <Link key={n.href} href={n.href} className="f-nav" aria-current={active ? "page" : undefined}>
        <Icon size={17} aria-hidden="true" /> {n.label}
        {c > 0 && <span className="count" aria-label={`${c} waiting`}>{c}</span>}
      </Link>
    );
  };
  return (
    <div className="f-app">
      <nav className="f-side" aria-label="Founder desk">
        <Link href="/dashboard" className="f-brand">
          <b>Soo Rich <Sparkles size={16} aria-hidden="true" /></b>
          <span>Founder desk · private</span>
        </Link>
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
