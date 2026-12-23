import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { SleepCheckFlow } from "@/components/SleepCheckFlow";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="py-20 text-center text-sm text-[#BBB6D4]">Loading sleep check…</div>}>
        <SleepCheckFlow />
      </Suspense>
    </AppShell>
  );
}
