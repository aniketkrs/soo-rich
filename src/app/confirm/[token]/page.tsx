import { withSheetScope } from "@/db/sheets";
import { Brand, QuietMoon, UserScreen } from "@/components/user/UserBits";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

async function ConfirmOptInPage({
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

  const ok = !!lead && lead.emailConsent && !lead.marketingPaused && !lead.unsubscribedAt && !lead.deletedAt;
  return (
    <UserScreen label={ok ? "Email updates confirmed" : "Link not working"}>
      <div className="u-top"><Brand /></div>
      <div className="u-state">
        <QuietMoon />
        <h1 className="u-h1">{ok ? "You’re confirmed." : "This link isn’t working."}</h1>
        <p className="u-sub">
          {ok
            ? `Thank you, ${lead!.name.split(" ")[0]}. We’ll only send the notes you asked for. You can stop anytime.`
            : "Open the link in your latest email again, or start a fresh sleep check."}
        </p>
      </div>
      {lead ? (
        <Link prefetch={false} href={`/result/${lead.publicToken}`} className="u-btn gold">Back to my journey</Link>
      ) : (
        <Link href="/" className="u-btn gold">Start fresh</Link>
      )}
    </UserScreen>
  );
}

export default async function ConfirmOptInPagePage(props: Parameters<typeof ConfirmOptInPage>[0]) { return withSheetScope({write:true}, () => ConfirmOptInPage(props)); }
