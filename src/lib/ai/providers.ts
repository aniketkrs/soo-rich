// Free model on Vercel AI Gateway. Change it with AI_GATEWAY_MODEL (server env).
// poolside/laguna-s-2.1-free is not listed on the gateway (checked Dec 23 2026), so the free Nemotron model is the default.
export const DEFAULT_GATEWAY_MODEL = "nvidia/nemotron-3.5-lightning-free";
export const gatewayModel = () => (typeof process !== "undefined" && process.env.AI_GATEWAY_MODEL) || DEFAULT_GATEWAY_MODEL;
export const providers = {
  ollama: {name:"Ollama", model:"llama3.2:3b", kind:"local", note:"Runs on this Mac. Rules take over if the model is offline."},
  codex: {name:"Codex", model:"", kind:"account", note:"Use ChatGPT sign-in through the installed Codex CLI. Your plan’s limits apply."},
  claude: {name:"Claude Code", model:"", kind:"account", note:"Use your Claude account through the installed Claude Code CLI. Your plan’s limits apply."},
  gemini: {name:"Gemini API", model:"gemini-3.8-flash", kind:"api", note:"Use a Google AI Studio API key. Gemini app membership alone does not supply a key."},
  openai: {name:"OpenAI API", model:"gpt-4.1-mini", kind:"api", note:"Use a project API key. API billing is separate from ChatGPT."},
  anthropic: {name:"Claude API", model:"claude-sonnet-4-6", kind:"api", note:"Use an Anthropic Console key with API billing."},
  gateway: {name:"Vercel AI Gateway", model:DEFAULT_GATEWAY_MODEL, kind:"api", note:"Uses the AI SDK through Vercel AI Gateway. The default model is free. Set AI_GATEWAY_API_KEY, or deploy on Vercel to use its OIDC token."}
} as const;
export const jobs={intent:"Read intent",message:"Draft messages",claim:"Check claims",reply:"Tag replies",digest:"Write digest"} as const;
export type Job=keyof typeof jobs;
export type Provider=keyof typeof providers;
export type Plan=Record<Job,Provider>;
export const providerIds=Object.keys(providers) as Provider[];
export const jobIds=Object.keys(jobs) as Job[];
export function allJobs(p:Provider):Plan{return {intent:p,message:p,claim:p,reply:p,digest:p}}
export interface ConnectionView {
  plan:Plan;
  entries:Record<Provider,{model:string;ready:boolean;env:boolean}>;
  limit:number;
  used:number;
  allowance:number;
}
