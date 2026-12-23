import { cn, actorPillStyle, routeBadgeStyle } from "@/lib/utils";
import { ROUTE_LABELS, type RouteId } from "@/lib/domain/catalog";

export function ActorBadge({ actor, label }: { actor: "ai" | "rule" | "human" | "system" | "lead"; label?: string }) {
  const defaultLabels: Record<string, string> = {
    ai: "AI",
    rule: "Rules",
    human: "Human",
    system: "System",
    lead: "Lead",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tracking-wide",
        actorPillStyle(actor)
      )}
    >
      {label ?? defaultLabels[actor]}
    </span>
  );
}

export function RouteBadge({ route, short = true }: { route: string; short?: boolean }) {
  const meta = ROUTE_LABELS[route as RouteId];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        routeBadgeStyle(route)
      )}
    >
      {meta ? (short ? meta.short : meta.label) : route.replaceAll("_", " ")}
    </span>
  );
}

export function FlagPill({ flag }: { flag: string }) {
  const danger = [
    "self_harm_distress",
    "abusive_text",
    "prompt_injection",
    "under_18",
    "pregnant_or_breastfeeding",
    "diabetic_sugar",
    "nut_allergy",
    "lactose_intolerance",
    "on_sleep_medicine",
    "insomnia_or_condition",
    "wants_cure",
    "caffeine_worry",
    "delivery_delay",
  ].includes(flag);
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-mono",
        danger
          ? "border-[#E07A68]/40 bg-[#E07A68]/14 text-[#F2A799]"
          : "border-[#F3CD87]/30 bg-[#F3CD87]/12 text-[#F8D89B]"
      )}
    >
      {flag.replaceAll("_", " ")}
    </span>
  );
}
