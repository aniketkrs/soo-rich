import { appBaseUrl } from "@/lib/deploy";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function formatShortDate(input: string | Date | null | undefined): string {
  if (!input) return "—";
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
}

export function getAppBaseUrl(requestOrigin?: string | null): string {
  return appBaseUrl(requestOrigin);
}

export function routeBadgeStyle(route: string): string {
  switch (route) {
    case "founding_tester":
      return "bg-[#F3CD87]/18 text-[#F8D89B] border-[#F3CD87]/40";
    case "archetype_nurture":
      return "bg-[#B8A7D9]/15 text-[#D2C6EA] border-[#B8A7D9]/35";
    case "city_waitlist":
      return "bg-[#9FD1BC]/15 text-[#B6E0CE] border-[#9FD1BC]/35";
    case "safety_care":
    case "distress_helpline":
    case "blocked_spam":
    case "blocked_abuse":
      return "bg-[#E07A68]/18 text-[#F2A799] border-[#E07A68]/40";
    case "commercial_review":
    case "human_review":
      return "bg-[#E0B36B]/16 text-[#F0D19B] border-[#E0B36B]/35";
    default:
      return "bg-[#FFF6E7]/8 text-[#D2CDE4] border-[#FFF6E7]/16";
  }
}

export function actorPillStyle(actor: string): string {
  switch (actor) {
    case "ai":
      return "bg-[#B8A7D9]/16 text-[#D6CBEB] border-[#B8A7D9]/35";
    case "rule":
      return "bg-[#9FD1BC]/16 text-[#BCE5D4] border-[#9FD1BC]/35";
    case "human":
      return "bg-[#F3CD87]/18 text-[#EBC8A2] border-[#F3CD87]/40";
    default:
      return "bg-[#FFF6E7]/10 text-[#C9BAA9] border-[#FFF6E7]/18";
  }
}
