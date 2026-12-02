import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  children: ReactNode;
};

export function AppButton({ variant = "primary", className, children, ...props }: Props) {
  return (
    <button className={cn("app-button", `app-button--${variant}`, className)} {...props}>
      {children}
    </button>
  );
}
