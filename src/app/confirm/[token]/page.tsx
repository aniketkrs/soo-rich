import { AppShell } from "@/components/AppShell";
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

  return (
    <AppShell>
      <div className="card-night rounded-3xl p-10 text-center max-w-lg mx-auto space-y-4">
        <div className="text-xs uppercase tracking-[0.16em] text-[#9FD1BC]">Double opt-in</div>
        <h1 className="font-serif text-4xl text-[#FFF6E7]">
          {lead?.emailConsent && !lead.marketingPaused ? "You're confirmed." : "Link not found."}
        </h1>
        <p className="text-sm text-[#CBC6DE]">
          {lead
            ? `Thanks ${lead.name.split(" ")[0]} — we'll only email launch notes and ritual updates you asked for. Unsubscribe in one tap anytime.`
            : "This confirmation link does not match a current sign-up."}
        </p>
        {lead && (
          <Link
            href={`/result/${lead.publicToken}`}
            className="inline-flex rounded-full bg-[#F3CD87] px-5 py-2.5 text-sm font-semibold text-[#0C0A21]"
          >
            Back to your journey
          </Link>
        )}
      </div>
    </AppShell>
  );
}
