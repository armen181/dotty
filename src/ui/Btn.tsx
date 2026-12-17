import type { ComponentPropsWithoutRef, ReactNode } from "react";

type BtnProps = Omit<ComponentPropsWithoutRef<"button">, "children"> & {
  icon?: string;
  label: string;
  tone?: "go" | "stop";
  selected?: boolean;
  children?: ReactNode;
};

export function Btn({ icon, label, tone, selected = false, className = "", children, type = "button", ...rest }: BtnProps) {
  return (
    <button
      type={type}
      className={["btn", tone, selected && "on", className].filter(Boolean).join(" ")}
      aria-label={label}
      title={label}
      {...rest}
    >
      {icon ? <img src={`/icons/${icon}.svg`} alt="" draggable={false} /> : null}
      {children}
    </button>
  );
}
