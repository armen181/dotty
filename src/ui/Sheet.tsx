import type { ReactNode } from "react";

type SheetProps = {
  label: string;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
};

/** Bottom sheet used by the connect flow; rises from the bottom and covers 70% of the screen. */
export function Sheet({ label, onClose, children, className = "" }: SheetProps) {
  return (
    <div className="sheet-backdrop" onPointerDown={onClose}>
      <section
        className={`sheet-panel ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {children}
      </section>
    </div>
  );
}
