import { UserShell } from "@/components/UserShell";
import { Check, Link2Off, ArrowRight } from "lucide-react";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function ConfirmOptInPage({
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

  if (lead && lead.emailConsent && !lead.doubleOptInConfirmed && !lead.marketingPaused && !lead.deletedAt && !lead.unsubscribedAt) {
    await db
      .update(schema.leads)
      .set({ doubleOptInConfirmed: true, updatedAt: new Date() })
      .where(eq(schema.leads.id, lead.id));
    await db.insert(schema.events).values({
      leadId: lead.id,
      eventType: "double_opt_in_confirmed",
      actor: "lead",
      summary: `${lead.name} confirmed email double opt-in.`,
      detailJson: {},
    });
  }

  const confirmed = Boolean(lead?.emailConsent && !lead.marketingPaused && !lead.deletedAt && !lead.unsubscribedAt);

  return (
    <UserShell>
      <div className={`card-night rounded-3xl p-8 sm:p-10 text-center max-w-lg mx-auto space-y-5 ${confirmed ? "border-[#9FD1BC]/40" : "border-[#B8A7D9]/35"}`}>
        <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full border ${confirmed ? "border-[#9FD1BC]/45 bg-[#9FD1BC]/16 text-[#9FD1BC]" : "border-[#B8A7D9]/45 bg-[#B8A7D9]/16 text-[#D2C6EA]"}`}>
          {confirmed ? <Check className="h-6 w-6" /> : <Link2Off className="h-6 w-6" />}
        </div>
        <div className={`font-mono text-[11px] uppercase tracking-[0.16em] ${confirmed ? "text-[#9FD1BC]" : "text-[#D2C6EA]"}`}>
          {confirmed ? "Updates confirmed" : "Link not active"}
        </div>
        <h1 className="font-serif text-4xl sm:text-5xl text-[#FFF6E7] leading-[1.08]">
          {confirmed ? "You're confirmed." : "This link is no longer active."}
        </h1>
        <p className="text-sm text-[#CBC6DE] leading-relaxed">
          {lead && confirmed
            ? `Thanks ${lead.name.split(" ")[0]} — we'll only share launch notes and ritual updates you asked for. Unsubscribe in one tap anytime.`
            : "This confirmation link does not match an active sign-up. You can start a fresh sleep check anytime."}
        </p>

        {lead && confirmed ? (
          <Link
            href={`/result/${lead.publicToken}`}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[#F3CD87] px-6 py-2.5 text-sm font-semibold text-[#1B1530] hover:bg-[#ffe1a6] transition"
          >
            Back to your journey <ArrowRight className="h-4 w-4" />
          </Link>
        ) : (
          <Link
            href="/"
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[#F3CD87] px-6 py-2.5 text-sm font-semibold text-[#1B1530] hover:bg-[#ffe1a6] transition"
          >
            Take the sleep check <ArrowRight className="h-4 w-4" />
          </Link>
        )}

        {confirmed && (
          <div className="rounded-2xl border border-[#B8A7D9]/25 bg-[#B8A7D9]/10 p-4 text-left space-y-1">
            <div className="text-xs font-semibold text-[#D2C6EA]">
              Why might you see &ldquo;still reading your note&rdquo;?
            </div>
            <p className="text-xs text-[#DDD9EE] leading-relaxed">
              It just means we haven&apos;t finished reading your full note yet. Your personal card and answers are already safely saved.
            </p>
          </div>
        )}
      </div>
    </UserShell>
  );
}
