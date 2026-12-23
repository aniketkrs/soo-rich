import { Suspense } from "react";
import { SleepCheck } from "@/components/user/SleepCheck";

export const dynamic = "force-dynamic";

// User screen. Public, brand-only. No founder links here.
export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <SleepCheck />
    </Suspense>
  );
}
