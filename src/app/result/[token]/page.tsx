import { UserShell } from "@/components/UserShell";
import { ResultExperience } from "@/components/ResultExperience";

export const dynamic = "force-dynamic";

export default async function ResultPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <UserShell wide>
      <ResultExperience token={token} />
    </UserShell>
  );
}
