import React, { useId } from "react";
import { LucideIcon, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE_OUT, SPRING_PILL, getStaggerDelay } from "./MotionPrimitives";

type BadgeVariant = "blue" | "emerald" | "amber" | "rose" | "slate" | "indigo";

const BADGE_STYLES: Record<BadgeVariant, string> = {
  blue: "bg-civic-soft text-civic-deep border-civic-border",
  emerald: "bg-success-soft text-success-dark border-success-border",
  amber: "bg-warning-soft text-warning-dark border-warning-border",
  rose: "bg-danger-soft text-danger-dark border-danger-border",
  slate: "bg-subtle text-ink-secondary border-line",
  indigo: "bg-civic-soft text-civic-deep border-civic-border",
};

const DOT_STYLES: Record<BadgeVariant, string> = {
  blue: "bg-civic",
  emerald: "bg-success",
  amber: "bg-warning",
  rose: "bg-danger",
  slate: "bg-ink-dim",
  indigo: "bg-civic",
};

export const StatusBadge: React.FC<{
  children: React.ReactNode;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}> = ({ children, variant = "slate", dot = false, className = "" }) => (
  <span
    className={`inline-flex items-center gap-1.5 min-h-[22px] px-2 py-0.5 rounded-full text-xs font-medium border leading-tight max-w-full whitespace-nowrap ${BADGE_STYLES[variant]} ${className}`}
  >
    {dot && (
      <span
        aria-hidden="true"
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${DOT_STYLES[variant]}`}
      />
    )}
    <span className="inline-flex items-center gap-1 min-w-0 truncate">{children}</span>
  </span>
);

/**
 * ActionPill — Strictly for actionable states (Pending OTP, SLA Breach, AI Flagged).
 * Never use for decorative or repeated verification metadata.
 */
export type ActionPillTone = "pending" | "critical" | "ai-flagged" | "neutral";

const ACTION_PILL_STYLES: Record<ActionPillTone, { wrap: string; dot: string }> = {
  pending: {
    wrap: "bg-warning-soft text-warning-dark border-warning-border",
    dot: "bg-warning",
  },
  critical: {
    wrap: "bg-danger-soft text-danger-dark border-danger-border",
    dot: "bg-danger",
  },
  "ai-flagged": {
    wrap: "bg-civic-soft text-civic-deep border-civic-border",
    dot: "bg-civic",
  },
  neutral: {
    wrap: "bg-subtle text-ink-secondary border-line",
    dot: "bg-ink-dim",
  },
};

export const ActionPill: React.FC<{
  tone: ActionPillTone;
  children: React.ReactNode;
  dot?: boolean;
  className?: string;
}> = ({ tone, children, dot = true, className = "" }) => (
  <span
    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border leading-4 whitespace-nowrap ${ACTION_PILL_STYLES[tone].wrap} ${className}`}
  >
    {dot && (
      <span
        aria-hidden="true"
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${ACTION_PILL_STYLES[tone].dot}`}
      />
    )}
    {children}
  </span>
);

export function issueStatusVariant(status: string): BadgeVariant {
  switch (status) {
    case "CLOSED":
      return "emerald";
    case "PENDING_CITIZEN_VOTE":
      return "blue";
    case "IN_PROGRESS":
    case "ASSIGNED":
      return "blue";
    case "REPORTED":
    case "REOPENED":
      return "amber";
    case "ESCALATED":
    case "RED_FLAGGED":
      return "rose";
    default:
      return "slate";
  }
}

export function priorityVariant(priority: string): BadgeVariant {
  switch (priority) {
    case "CRITICAL":
      return "rose";
    case "HIGH":
      return "amber";
    case "MEDIUM":
      return "blue";
    default:
      return "slate";
  }
}

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}> = ({ title, subtitle, badge, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5 min-w-0">
    <div className="min-w-0">
      <div className="flex items-center gap-2.5 flex-wrap">
        <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-ink break-words">
          {title}
        </h1>
        {badge}
      </div>
      {subtitle && <p className="text-sm text-ink-muted mt-0.5 break-words">{subtitle}</p>}
    </div>
    {actions && (
      <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">{actions}</div>
    )}
  </div>
);

export const StatCard: React.FC<{
  label: string;
  value: string | number;
  delta?: string;
  trend?: "up" | "down" | "neutral";
  hint?: string;
  icon?: LucideIcon;
  tone?: "blue" | "emerald" | "amber" | "rose" | "slate";
}> = ({ label, value, delta, trend = "neutral", hint, icon: Icon, tone = "blue" }) => {
  const iconTone =
    tone === "emerald"
      ? "bg-success-soft text-success"
      : tone === "amber"
        ? "bg-warning-soft text-warning"
        : tone === "rose"
          ? "bg-danger-soft text-danger"
          : tone === "slate"
            ? "bg-subtle text-ink-secondary"
            : "bg-civic-soft text-civic";

  const isZero = value === 0 || value === "0" || value === "—";

  return (
    <div className="civic-card p-4 sm:p-5 flex flex-col justify-between gap-2.5 transition-colors duration-150 hover:border-line-strong min-w-0">
      <div className="flex items-start justify-between gap-2 min-w-0">
        <span className="text-xs font-medium text-ink-muted leading-snug break-words">
          {label}
        </span>
        {Icon && (
          <div className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${iconTone}`}>
            <Icon className="w-4 h-4" aria-hidden="true" />
          </div>
        )}
      </div>
      <div className="min-w-0">
        <div
          className={`font-display text-xl sm:text-2xl font-semibold tabular-nums tracking-tight break-words ${
            isZero ? "text-ink-dim" : "text-ink"
          }`}
        >
          {value}
        </div>
        {(delta || hint) && (
          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 mt-1 text-xs">
            {delta && (
              <span
                className={`inline-flex items-center gap-0.5 font-medium tabular-nums shrink-0 ${
                  trend === "up"
                    ? "text-success"
                    : trend === "down"
                      ? "text-danger"
                      : "text-ink-muted"
                }`}
              >
                {trend === "up" && <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />}
                {trend === "down" && <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />}
                {delta}
              </span>
            )}
            {hint && <span className="text-ink-muted break-words">{hint}</span>}
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * KpiStrip — Compact hairline-divided KPI bar for dense ops screens.
 */
export interface KpiStripItem {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "default" | "civic" | "success" | "warning" | "danger";
}

export const KpiStrip: React.FC<{ items: KpiStripItem[]; className?: string }> = ({
  items,
  className = "",
}) => {
  const prefersReduced = useReducedMotion();
  return (
    <div
      className={`civic-card grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-line overflow-hidden ${className}`}
    >
      {items.map((item, idx) => {
        const isZero = item.value === 0 || item.value === "0" || item.value === "—";
        const valueColor = isZero
          ? "text-ink-dim"
          : item.tone === "danger"
            ? "text-danger"
            : item.tone === "warning"
              ? "text-warning"
              : item.tone === "success"
                ? "text-success"
                : item.tone === "civic"
                  ? "text-civic"
                  : "text-ink";

        return (
          <motion.div
            key={item.label}
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: prefersReduced ? 0.14 : 0.22,
              delay: prefersReduced ? 0 : getStaggerDelay(idx),
              ease: EASE_OUT,
            }}
            className="px-4 py-3.5 min-w-0"
          >
            <div className="text-xs font-medium text-ink-muted truncate">{item.label}</div>
            <div className="mt-1 flex items-baseline gap-2 min-w-0">
              <span className={`font-display text-xl font-semibold tabular-nums tracking-tight ${valueColor}`}>
                {item.value}
              </span>
              {item.hint && (
                <span className="text-xs text-ink-muted truncate">{item.hint}</span>
              )}
            </div>
          </motion.div>
        );
      })}
    </div>
  );
};

/**
 * FilterToolbar — Single-row flattened toolbar combining segmented tabs, filters, and actions.
 */
export interface FilterTabItem<T extends string = string> {
  id: T;
  label: string;
  count?: number;
  alert?: boolean;
}

export function FilterToolbar<T extends string = string>({
  tabs,
  activeTab,
  onTabChange,
  filters,
  actions,
  className = "",
}: {
  tabs?: Array<FilterTabItem<T>>;
  activeTab?: T;
  onTabChange?: (id: T) => void;
  filters?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  const tabGroupId = useId();
  return (
    <div
      className={`civic-card px-3 py-2.5 flex flex-wrap items-center justify-between gap-2.5 ${className}`}
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        {tabs && tabs.length > 0 && onTabChange && (
          <div
            role="tablist"
            aria-label="Filter views"
            className="inline-flex items-center p-0.5 rounded-lg bg-subtle border border-line"
          >
            {tabs.map((tab) => {
              const selected = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onTabChange(tab.id)}
                  className={`relative inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors duration-150 active:scale-[0.98] ${
                    selected ? "text-ink" : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId={`filter-pill-${tabGroupId}`}
                      transition={SPRING_PILL}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-md bg-card shadow-card"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                  {typeof tab.count === "number" && (
                    <span
                      className={`relative z-10 font-mono text-[11px] tabular-nums px-1.5 py-0.2 rounded-full ${
                        tab.alert && tab.count > 0
                          ? "bg-warning-soft text-warning-dark"
                          : selected
                            ? "bg-subtle text-ink-secondary"
                            : "text-ink-dim"
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        {filters && <div className="flex flex-wrap items-center gap-2">{filters}</div>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

/**
 * EmptyState — Composed, scannable empty state with clear next action.
 */
export const EmptyState: React.FC<{
  icon?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ icon = "inbox", title, description, action, className = "" }) => (
  <div
    role="status"
    className={`flex flex-col items-center justify-center text-center py-12 px-4 ${className}`}
  >
    <div className="w-10 h-10 rounded-lg bg-subtle border border-line flex items-center justify-center text-ink-muted mb-3">
      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
        {icon}
      </span>
    </div>
    <h3 className="font-display text-sm font-semibold text-ink">{title}</h3>
    {description && (
      <p className="mt-1 text-xs text-ink-muted max-w-sm leading-relaxed">{description}</p>
    )}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

/**
 * TableSkeleton — Layout-matched skeleton rows for tables (prevents CLS).
 */
export const TableSkeleton: React.FC<{
  rows?: number;
  columns?: number;
}> = ({ rows = 6, columns = 7 }) => (
  <>
    {Array.from({ length: rows }).map((_, rowIdx) => (
      <tr key={rowIdx} aria-hidden="true" className="animate-pulse">
        {Array.from({ length: columns }).map((__, colIdx) => (
          <td key={colIdx} className="px-4 py-3.5">
            <div
              className={`h-3.5 rounded bg-subtle ${
                colIdx === 0 ? "w-4" : colIdx === 1 ? "w-40" : "w-20"
              }`}
            />
            {colIdx === 1 && <div className="h-2.5 rounded bg-subtle/70 w-24 mt-1.5" />}
          </td>
        ))}
      </tr>
    ))}
  </>
);

/**
 * ToastBanner — Accessible bottom-right feedback toast with subtle ease-out entrance.
 */
export const ToastBanner: React.FC<{ message: string | null }> = ({ message }) => {
  const prefersReduced = useReducedMotion();
  return (
    <AnimatePresence>
      {message && (
        <motion.div
          key={message}
          role="status"
          aria-live="polite"
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.97 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-ink text-card text-xs font-medium shadow-popover border border-ink-secondary/30 max-w-md"
        >
          <motion.span
            initial={prefersReduced ? false : { scale: 0.7 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", duration: 0.34, bounce: 0.3 }}
            className="material-symbols-outlined text-emerald-400 shrink-0"
            style={{ fontSize: 16 }}
            aria-hidden="true"
          >
            check_circle
          </motion.span>
          <span className="leading-snug">{message}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export const Avatar: React.FC<{ name: string; size?: "sm" | "md" | "lg"; color?: string }> = ({
  name,
  size = "md",
  color = "bg-subtle text-ink-secondary border-line",
}) => {
  const suffixes = new Set(["JR", "SR", "II", "III", "IV", "DR", "MR", "MS", "MRS"]);
  const parts = (name || "")
    .trim()
    .split(/\s+/)
    .filter((p) => p && !suffixes.has(p.replace(/\./g, "").toUpperCase()));
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : (parts[0] || name.trim() || "?").slice(0, 2).toUpperCase();
  const sz =
    size === "sm"
      ? "w-7 h-7 text-[11px]"
      : size === "lg"
        ? "w-11 h-11 text-sm"
        : "w-9 h-9 text-xs";
  return (
    <div
      className={`${sz} ${color} rounded-full font-semibold flex items-center justify-center shrink-0 border`}
    >
      {initials || "?"}
    </div>
  );
};

export const ProgressBar: React.FC<{
  value: number;
  tone?: "blue" | "emerald" | "amber" | "rose";
  className?: string;
}> = ({ value, tone = "blue", className = "" }) => {
  const pct = Math.max(0, Math.min(100, value));
  const fill =
    tone === "emerald"
      ? "bg-success"
      : tone === "amber"
        ? "bg-warning"
        : tone === "rose"
          ? "bg-danger"
          : "bg-civic";
  return (
    <div className={`w-full h-1.5 bg-subtle rounded-full overflow-hidden ${className}`}>
      <div
        className={`h-full rounded-full transition-[width] duration-200 ease-civic-out ${fill}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
};
