import { withSheetRoute } from "@/db/sheets";
import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";
import { getAppBaseUrl } from "@/lib/utils";
import { ARCHETYPES, PRODUCTS, type ArchetypeId, type ProductId } from "@/lib/domain/catalog";
export const dynamic = "force-dynamic";

async function handleGET(req: Request, context: {params: Promise<{token:string}>}) {
  const {token}=await context.params;
  const db=await ensureDbReady();
  const [lead]=await db.select().from(schema.leads).where(eq(schema.leads.publicToken,token)).limit(1);
  if(!lead || lead.deletedAt) return new Response(null,{status:404});
  const arch=ARCHETYPES[lead.archetype as ArchetypeId]||ARCHETYPES.overthinker;
  const product=PRODUCTS[lead.bestFirstProduct as ProductId]||PRODUCTS[arch.bestProduct];
  const wide=new URL(req.url).searchParams.has("wide");
  const W=wide?1200:1080,H=wide?630:1350;
  const art=await readFile(path.join(process.cwd(),"public",arch.id+".svg"));
  const text=lead.marketingPaused || lead.route==="city_waitlist" ? "Take a quiet moment for yourself." : product.ritualLine;
  const first=lead.name.trim().split(/\s/)[0].replace(/[^a-zA-Z\u0900-\u097F’'-]/g,"").slice(0,18)||"You";
  const fonts=await Promise.all(["Georgia.ttf","Georgia Bold.ttf",...(/[\u0900-\u097f]/.test(first)?["Arial Unicode.ttf"]:[])].map(async (file,i)=>({
    name:i===2?"Fallback":"Georgia",data:await readFile(path.join("/System/Library/Fonts/Supplemental",file)),
    weight:i===1?700 as const:400 as const,style:"normal" as const
  }))).catch(()=>undefined);
  return new ImageResponse(<div style={{display:"flex",fontFamily:fonts?"Georgia, Fallback":"sans-serif",width:W,height:H,background:"#100e2c",color:"#fff6e7",flexDirection:"column",justifyContent:"space-between",padding:wide?48:68}}>
    <img width={wide?735:1080} height={wide?564:828} src={"data:image/svg+xml;base64,"+art.toString("base64")} style={{position:"absolute",right:wide?-130:0,top:wide?20:0}} alt=""/>
    <div style={{display:"flex",fontSize:30,letterSpacing:5,color:"#ffe1a6"}}>SOO RICH</div>
    <div style={{display:"flex",flexDirection:"column",width:wide?515:950,marginTop:wide?0:620}}>
      <div style={{display:"flex",fontSize:wide?21:30,color:"#ffe1a6"}}>{first} · Sleep score {lead.sleepScore}/100</div>
      <div style={{display:"flex",fontWeight:700,fontSize:wide?46:68,marginTop:12,lineHeight:1.1}}>{arch.name}</div>
      <div style={{display:"flex",fontSize:wide?26:36,marginTop:18}}>{arch.tagline}</div>
      <div style={{display:"flex",fontSize:wide?21:30,marginTop:20,color:"#d4cfea"}}>{text}</div>
    </div>
    <div style={{display:"flex",fontSize:wide?20:26,color:"#ffe1a6"}}>Take the sleep check · {new URL(getAppBaseUrl(new URL(req.url).origin)).host}</div>
  </div>,{width:W,height:H,fonts,headers:{"Cache-Control":"private, no-store"}});
}

export async function GET(...args: Parameters<typeof handleGET>) { return withSheetRoute(false, () => handleGET(...args)); }
