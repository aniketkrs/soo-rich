import { AppShell } from "@/components/AppShell";
import { ResultExperience } from "@/components/ResultExperience";

export const dynamic = "force-dynamic";

export default async function ResultPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <AppShell wide>
      <ResultExperience token={token} />
    </AppShell>
  );
}
