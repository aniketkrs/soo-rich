import { withSheetScope } from "@/db/sheets";
import { Brand, QuietMoon, UserScreen } from "@/components/user/UserBits";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

async function UnsubscribePage({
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
    <UserScreen label={lead ? "Opted out" : "Link not working"}>
      <div className="u-top"><Brand /></div>
      <div className="u-state">
        <QuietMoon />
        <h1 className="u-h1">{lead ? "You’ve opted out." : "This link isn’t working."}</h1>
        <p className="u-sub">
          {lead
            ? "You won’t receive any more messages from this journey. Wishing you a restful night."
            : "Open the link in your latest email again, or start a fresh sleep check."}
        </p>
      </div>
      {lead ? (
        <Link prefetch={false} href={`/result/${lead.publicToken}`} className="u-link">See my card or delete my data</Link>
      ) : (
        <Link href="/" className="u-btn gold">Start fresh</Link>
      )}
    </UserScreen>
  );
}

export default async function UnsubscribePagePage(props: Parameters<typeof UnsubscribePage>[0]) { return withSheetScope({write:true}, () => UnsubscribePage(props)); }
