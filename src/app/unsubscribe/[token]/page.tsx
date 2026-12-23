import { AppShell } from "@/components/AppShell";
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
    <AppShell>
      <div className="card-night rounded-3xl p-10 text-center max-w-lg mx-auto space-y-4">
        <div className="text-xs uppercase tracking-[0.16em] text-[#F3CD87]">Unsubscribed</div>
        <h1 className="font-serif text-4xl text-[#FFF6E7]">
          {lead ? "Done — all updates stopped." : "Link not found."}
        </h1>
        <p className="text-sm text-[#CBC6DE]">
          {lead
            ? `No more emails or WhatsApp nudges will go to ${lead.email}. You can also delete your data completely from your journey page.`
            : "This unsubscribe link does not match a current sign-up."}
        </p>
        {lead && (
          <Link
            href={`/result/${lead.publicToken}`}
            className="inline-flex rounded-full border border-[#F4E8D6]/18 px-5 py-2.5 text-sm text-[#FFF6E7]"
          >
            Open journey / delete my data
          </Link>
        )}
      </div>
    </AppShell>
  );
}
