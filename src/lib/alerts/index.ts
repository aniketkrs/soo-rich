

export interface FounderAlertResult {
  slackSent: boolean;
  emailSent: boolean;
  note: string;
}

export async function sendFounderAlert(params: {
  title: string;
  summary: string;
  dashboardUrl: string;
  approveUrl?: string;
  severity: "high_intent" | "distress" | "safety" | "complaint";
}): Promise<FounderAlertResult> {
  return {slackSent:false,emailSent:false,note:params.title+" · "+params.summary+" · Local dashboard alert"};
}
