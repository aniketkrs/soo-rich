import { withSheetScope } from "@/db/sheets";
import { Brand, QuietMoon, UserScreen } from "@/components/user/UserBits";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import Link from "next/link";
import { hasExplicitNuggetConsent } from "@/lib/services/nugget-schedule";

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

  const ok = !!lead && lead.emailConsent && !lead.marketingPaused && !lead.unsubscribedAt && !lead.deletedAt;
  const confirmed = ok && lead!.doubleOptInConfirmed && await hasExplicitNuggetConsent(lead!.id);
  return (
    <UserScreen label={ok ? "Email updates" : "Link not working"}>
      <div className="u-top"><Brand /></div>
      <div className="u-state">
        <QuietMoon />
        <h1 className="u-h1">{ok ? (confirmed ? "You’re confirmed." : "Confirm email updates") : "This link isn’t working."}</h1>
        <p className="u-sub">
          {ok
            ? (confirmed ? `Thank you, ${lead!.name.split(" ")[0]}. We’ll only send the notes you asked for. You can stop anytime.` : "Choose confirm to receive optional follow-up notes. You can stop anytime.")
            : "Open the link in your latest email again, or start a fresh sleep check."}
        </p>
      </div>
      {ok && !confirmed && <form method="POST" action={"/api/me/"+encodeURIComponent(token)+"/confirm"}><button className="u-btn gold" name="confirm" value="yes" type="submit">Confirm email updates</button></form>}
      {lead ? (
        <Link prefetch={false} href={`/result/${lead.publicToken}`} className="u-btn gold">Back to my journey</Link>
      ) : (
        <Link href="/" className="u-btn gold">Start fresh</Link>
      )}
    </UserScreen>
  );
}

export default async function ConfirmOptInPagePage(props: Parameters<typeof ConfirmOptInPage>[0]) { return withSheetScope({write:false}, () => ConfirmOptInPage(props)); }
