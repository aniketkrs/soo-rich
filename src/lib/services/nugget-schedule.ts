import { and, desc, eq } from "drizzle-orm";
import { ensureDbReady, schema } from "@/db";

export const DEFAULT_NUGGET_HOURS = [8, 12] as const;
export const NUGGET_CONFIG_KEY = "nugget_schedule_hours";
export function validNuggetHours(value: unknown): value is number[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 3
    && value.every((h, i) => Number.isInteger(h) && h >= 1 && h <= 24 && (!i || h > value[i - 1]));
}
export async function getNuggetHours(): Promise<number[]> {
  const db = await ensureDbReady();
  const [config] = await db.select().from(schema.systemConfig).where(eq(schema.systemConfig.key,NUGGET_CONFIG_KEY)).limit(1);
  if (!config) return [...DEFAULT_NUGGET_HOURS];
  if (!validNuggetHours(config.valueJson.hours)) throw Error("Invalid saved nugget configuration.");
  return config.valueJson.hours;
}
export async function setNuggetHours(hours:number[]) {
  if (!validNuggetHours(hours)) throw Error("Invalid nugget hours.");
  const db = await ensureDbReady(), valueJson={hours};
  await db.insert(schema.systemConfig).values({key:NUGGET_CONFIG_KEY,valueJson,updatedAt:new Date()}).onConflictDoUpdate({target:schema.systemConfig.key,set:{valueJson,updatedAt:new Date()}});
}

export async function hasExplicitNuggetConsent(leadId:string):Promise<boolean> {
  const db=await ensureDbReady();
  const [latest]=await db.select().from(schema.events).where(and(eq(schema.events.leadId,leadId),eq(schema.events.eventType,"double_opt_in_confirmed"))).orderBy(desc(schema.events.createdAt)).limit(1);
  return !!latest && validNuggetHours(latest.detailJson.nuggetHours);
}
