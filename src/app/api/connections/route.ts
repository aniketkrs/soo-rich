import { withSheetRoute } from "@/db/sheets";
import {z} from "zod";
import {connect,disconnect,routeJobs,signIn,view} from "@/lib/ai/cloud";
import {providers,jobs} from "@/lib/ai/providers";
import {isDeployed,LOCAL_HOSTS} from "@/lib/deploy";

export const dynamic="force-dynamic";
const remote=z.enum(["gemini","openai","anthropic","codex","claude","gateway"]);
const event=z.discriminatedUnion("action",[
  z.object({action:z.literal("connect"),provider:remote,model:z.string().trim().max(90).regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$|^$/),key:z.string().trim().max(4096).optional(),consent:z.literal(true)}),
  z.object({action:z.literal("login"),provider:z.enum(["codex","claude"])}),
  z.object({action:z.literal("disconnect"),provider:remote.optional()}),
  z.object({action:z.literal("save"),plan:z.record(z.enum(Object.keys(jobs) as [keyof typeof jobs,...(keyof typeof jobs)[]]),z.enum(Object.keys(providers) as [keyof typeof providers,...(keyof typeof providers)[]])),limit:z.number().int().min(1).max(500),allowance:z.number().min(0.001).max(10),consent:z.literal(true)})
]);
function result(data:object,status=200){
 return Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
}
// People taking the sleep check only need to know which AI services the plan may use (for the consent box).
async function handleGET(req:Request){
  const v=await view();
  return result(req.headers.get("x-soo-founder")==="1"?v:{plan:v.plan});
}
async function handlePOST(req:Request){
  const host=req.headers.get("host");
  if(isDeployed())return result({error:"On a deployment, AI keys come from its environment variables (AI_GATEWAY_API_KEY, AI_GATEWAY_MODEL)."},403);
  if(!(LOCAL_HOSTS as readonly string[]).includes(host||"")||!(req.headers.get("origin")==="http://"+host||(["null",null].includes(req.headers.get("origin"))&&req.headers.get("sec-fetch-site")==="same-origin"))||req.headers.get("x-soo-settings")!=="1"||!req.headers.get("content-type")?.startsWith("application/json"))return result({error:"Use the local Connections screen."},403);
  const parsed=event.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return result({error:"Check your model, usage limits and permission."},400);
  const input=parsed.data;
  try{
    if(input.action==="login")await signIn(input.provider);
    if(input.action==="connect")await connect(input.provider,input.key,input.model);
    if(input.action==="save")routeJobs(input.plan,input.limit,input.allowance);
    if(input.action==="disconnect")disconnect(input.provider);
    return result(await view());
  }catch(error){
    const budget=error instanceof Error && error.message==="Daily budget reached.";
    return result({error:budget?"Daily request or budget limit reached. Local mode is available.":input.action==="login"?"Sign-in did not finish. Run the sign-in command in Terminal, then test your connection.":"Connection failed. Check the account, key, model access and network. Your previous settings are unchanged."},400);
  }
}

export async function GET(...args: Parameters<typeof handleGET>) { return withSheetRoute(false, () => handleGET(...args)); }

export async function POST(...args: Parameters<typeof handlePOST>) { return withSheetRoute(true, () => handlePOST(...args)); }
