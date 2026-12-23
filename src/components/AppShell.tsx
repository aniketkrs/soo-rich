"use client";

import { usePathname } from "next/navigation";
import { UserShell } from "./UserShell";
import { FounderShell } from "./FounderShell";

const USER_PREFIXES = ["/result", "/confirm", "/unsubscribe"];

export function AppShell({
  children,
  wide = false,
}: {
  children: React.ReactNode;
  wide?: boolean;
}) {
  const pathname = usePathname();
  const isUserRoute =
    pathname === "/" || USER_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  return isUserRoute ? (
    <UserShell wide={wide}>{children}</UserShell>
  ) : (
    <FounderShell wide={wide}>{children}</FounderShell>
  );
}
