import { UserScreen, QuietMoon } from "@/components/user/UserBits";
import { founderGate, safeNext } from "@/lib/founder-auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

const NOTES: Record<string, string> = {
  wrong: "That password didn’t match. Try again.",
  wait: "Too many tries. Wait ten minutes, then try again.",
};

export default async function FounderLogin({ searchParams }: { searchParams: Promise<{ next?: string; e?: string }> }) {
  const { next, e } = await searchParams;
  const gate = founderGate();
  const target = safeNext(next);
  if (gate === "open") redirect(target);
  const closed = gate === "closed";
  return (
    <UserScreen label="Founder sign-in">
      <div className="u-top"><span className="u-brand">Soo Rich founder desk</span></div>
      <div className="u-state">
        <QuietMoon />
        <h1 className="u-h1">{closed ? "The founder desk is closed." : "Founder sign-in"}</h1>
        <p className="u-sub">
          {closed
            ? "Set FOUNDER_PASSWORD in this deployment’s environment variables and redeploy to open it. The sleep check itself stays open."
            : "Enter the founder password to see sign-ups, drafts and replies."}
        </p>
      </div>
      {!closed && (
        <form method="post" action="/api/founder-login" style={{ display: "grid", gap: 14 }}>
          <input type="hidden" name="next" value={target} />
          <div className="u-field">
            <label htmlFor="pw">Password</label>
            <input id="pw" name="password" type="password" autoComplete="current-password" required autoFocus />
          </div>
          {e && NOTES[e] && <p className="u-sub" role="alert" style={{ margin: 0 }}>{NOTES[e]}</p>}
          <button type="submit" className="u-btn gold">Open the founder desk</button>
        </form>
      )}
    </UserScreen>
  );
}
