import { cn } from "@/lib/utils";
import type { ComponentProps } from "react";
// Local, native-button subset of the shadcn/ui Button (MIT).
export function Button({ className, type="button", ...props }:ComponentProps<"button">) {
  return <button type={type} data-slot="button" className={cn("inline-flex shrink-0 items-center justify-center gap-3 rounded-full text-sm font-semibold transition-all disabled:pointer-events-none disabled:opacity-50",className)} {...props}/>;
}
