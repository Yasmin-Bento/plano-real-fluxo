import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { addMonths } from "@/finance/engine";
import { formatEUR, formatMonth } from "@/finance/format";

export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string | undefined;
  children?: ReactNode | undefined;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{subtitle}</p>
        ) : null}
      </div>
      {children}
    </header>
  );
}

export function Panel({
  title,
  description,
  children,
  className,
  action,
  id,
}: {
  id?: string | undefined;
  title?: string | undefined;
  description?: string | undefined;
  children: ReactNode;
  className?: string | undefined;
  action?: ReactNode | undefined;
}) {
  return (
    <section
      id={id}
      className={cn(
        "scroll-mt-20 rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-soft)]",
        className,
      )}
    >
      {title ? (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {title}
            </h2>
            {description ? (
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Money({
  value,
  className,
  tone = "auto",
  signed,
}: {
  value: number;
  className?: string | undefined;
  tone?: "auto" | "neutral" | "positive" | "negative" | undefined;
  signed?: boolean | undefined;
}) {
  const resolved =
    tone === "auto" ? (value > 0.005 ? "positive" : value < -0.005 ? "negative" : "neutral") : tone;
  return (
    <span
      className={cn(
        "font-display tabular-nums",
        resolved === "positive" && "text-[var(--color-gain)]",
        resolved === "negative" && "text-[var(--color-loss)]",
        className,
      )}
    >
      {formatEUR(value, { signed })}
    </span>
  );
}

export function StatRow({
  label,
  value,
  tone,
  signed,
  strong,
  hint,
}: {
  label: string;
  value: number;
  tone?: "auto" | "neutral" | "positive" | "negative" | undefined;
  signed?: boolean | undefined;
  strong?: boolean | undefined;
  hint?: string | undefined;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-4 py-2",
        strong && "border-t border-border pt-3 font-semibold",
      )}
    >
      <span className={cn("text-sm", strong ? "text-foreground" : "text-muted-foreground")}>
        {label}
        {hint ? <span className="ml-2 text-xs text-muted-foreground/70">{hint}</span> : null}
      </span>
      <Money
        value={value}
        tone={tone ?? "neutral"}
        signed={signed}
        className={strong ? "text-lg" : "text-base"}
      />
    </div>
  );
}

export function MonthNav({
  month,
  onChange,
}: {
  month: string;
  onChange: (m: string) => void;
}) {
  return (
    <div className="flex items-center gap-1 rounded-full border border-border bg-card p-1">
      <button
        type="button"
        aria-label="Mês anterior"
        onClick={() => onChange(addMonths(month, -1))}
        className="rounded-full p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span className="min-w-[9.5rem] text-center text-sm font-medium">
        {formatMonth(month)}
      </span>
      <button
        type="button"
        aria-label="Mês seguinte"
        onClick={() => onChange(addMonths(month, 1))}
        className="rounded-full p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

export const fieldClass =
  "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none transition-shadow placeholder:text-muted-foreground/70 focus:ring-2 focus:ring-ring";

export function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string | undefined;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
