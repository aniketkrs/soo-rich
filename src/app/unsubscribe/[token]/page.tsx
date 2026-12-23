import { UserShell } from "@/components/UserShell";
import { Check, Link2Off, ArrowRight } from "lucide-react";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function UnsubscribePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const db = await ensureDbReady();
  const [lead] = await db
    .select()
    .from(schema.leads)
    .where(eq(schema.leads.publicToken, token))
    .limit(1);

  if (lead && !lead.unsubscribedAt) {
    await db
      .update(schema.leads)
      .set({
        unsubscribedAt: new Date(),
        marketingPaused: true,
        pauseReason: "One-click unsubscribe",
        emailConsent: false,
        whatsappOptIn: false,
        updatedAt: new Date(),
      })
      .where(eq(schema.leads.id, lead.id));
    await db.insert(schema.events).values({
      leadId: lead.id,
      eventType: "unsubscribed",
      actor: "lead",
      summary: `${lead.name} clicked one-tap unsubscribe — all marketing stopped immediately.`,
      detailJson: {},
    });
  }

  return (
    <UserShell>
      <div className={`card-night rounded-3xl p-8 sm:p-10 text-center max-w-lg mx-auto space-y-5 ${lead ? "border-[#9FD1BC]/35" : "border-[#B8A7D9]/35"}`}>
        <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full border ${lead ? "border-[#9FD1BC]/40 bg-[#9FD1BC]/14 text-[#9FD1BC]" : "border-[#B8A7D9]/45 bg-[#B8A7D9]/16 text-[#D2C6EA]"}`}>
          {lead ? <Check className="h-6 w-6" /> : <Link2Off className="h-6 w-6" />}
        </div>
        <div className={`font-mono text-[11px] uppercase tracking-[0.16em] ${lead ? "text-[#9FD1BC]" : "text-[#D2C6EA]"}`}>
          {lead ? "Unsubscribed" : "Link not active"}
        </div>
        <h1 className="font-serif text-4xl sm:text-5xl text-[#FFF6E7] leading-[1.08]">
          {lead ? "Done — all updates stopped." : "This link is no longer active."}
        </h1>
        <p className="text-sm text-[#CBC6DE] leading-relaxed">
          {lead
            ? `No more emails or WhatsApp previews will be prepared for ${lead.email}. You can also delete your data completely from your journey page.`
            : "This unsubscribe link does not match a current sign-up. You can start a fresh sleep check anytime."}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          {lead ? (
            <Link
              href={`/result/${lead.publicToken}`}
              className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-[#F4E8D6]/22 px-5 py-2.5 text-sm text-[#FFF6E7] hover:border-[#F3CD87]/55 transition"
            >
              Open journey / delete my data
            </Link>
          ) : (
            <Link
              href="/"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[#F3CD87] px-6 py-2.5 text-sm font-semibold text-[#1B1530] hover:bg-[#ffe1a6] transition"
            >
              Take the sleep check <ArrowRight className="h-4 w-4" />
            </Link>
          )}
          {lead && (
            <Link
              href="/"
              className="inline-flex min-h-[48px] items-center justify-center rounded-full px-4 py-2.5 text-xs text-[#BBB6D4] hover:text-[#FFF6E7]"
            >
              Take a fresh sleep check
            </Link>
          )}
        </div>
      </div>
    </UserShell>
  );
}
