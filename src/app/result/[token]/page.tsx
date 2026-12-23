import { Suspense } from "react";
import { ResultJourney } from "@/components/user/ResultJourney";

export const dynamic = "force-dynamic";

// User screen. Reads only /api/me/[token], which carries no founder data.
export default async function ResultPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <Suspense fallback={null}>
      <ResultJourney token={token} />
    </Suspense>
  );
}
