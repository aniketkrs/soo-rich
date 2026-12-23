import { Suspense } from "react";
import { UserShell } from "@/components/UserShell";
import { SleepCheckFlow } from "@/components/SleepCheckFlow";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return (
    <UserShell>
      <Suspense fallback={<div className="py-20 text-center text-sm text-[#BBB6D4]">Loading sleep check…</div>}>
        <SleepCheckFlow />
      </Suspense>
    </UserShell>
  );
}
