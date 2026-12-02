import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function AppBadge({ children, tone = "neutral" }: { children: ReactNode; tone?: "success" | "warning" | "danger" | "neutral" }) {
  return <span className={cn("badge", `badge--${tone}`)}>{children}</span>;
}
