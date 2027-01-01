import React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

/**
 * Shared JanSetu Motion Tokens
 * Grounded in emil-design-eng, choreograph, and apple-design:
 * - Strong custom ease-out for UI entrances/exits
 * - iOS sheet/drawer curve for edge-attached drawers
 * - Critically damped spring (bounce: 0) as default for Ops dashboards
 */
export const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
export const EASE_IN_OUT: [number, number, number, number] = [0.77, 0, 0.175, 1];
export const EASE_DRAWER: [number, number, number, number] = [0.32, 0.72, 0, 1];

export const SPRING_CRISP = {
  type: "spring" as const,
  duration: 0.36,
  bounce: 0,
};

export const SPRING_PILL = {
  type: "spring" as const,
  duration: 0.34,
  bounce: 0.08,
};

/** Non-uniform shrinking stagger delays (in seconds) for KPI & hero cards */
export const SHRINKING_STAGGER = [0, 0.045, 0.08, 0.11, 0.135, 0.155];

export function getStaggerDelay(index: number): number {
  if (index < SHRINKING_STAGGER.length) return SHRINKING_STAGGER[index];
  return SHRINKING_STAGGER[SHRINKING_STAGGER.length - 1];
}

interface RouteTransitionProps {
  routeKey: string;
  direction: 1 | -1;
  mode?: "desktop" | "mobile";
  children: React.ReactNode;
}

/**
 * Direction-aware route transition wrapper.
 * - Mobile (/je/*): subtle horizontal glide (forward = right->left, back = left->right)
 * - Desktop (/admin/*, /dept/*, /office/*, /): crisp 180ms crossfade + 6px vertical lift
 * - Reduced motion: opacity-only crossfade
 */
export function RouteTransition({
  routeKey,
  direction,
  mode = "desktop",
  children,
}: RouteTransitionProps) {
  const prefersReduced = useReducedMotion();

  const initial = prefersReduced
    ? { opacity: 0 }
    : mode === "mobile"
      ? { opacity: 0, x: direction * 20 }
      : { opacity: 0, y: 6 };

  const exit = prefersReduced
    ? { opacity: 0 }
    : mode === "mobile"
      ? { opacity: 0, x: direction * -16 }
      : { opacity: 0, y: -4 };

  return (
    <motion.div
      key={routeKey}
      initial={initial}
      animate={{ opacity: 1, x: 0, y: 0 }}
      exit={exit}
      transition={{
        duration: prefersReduced ? 0.14 : mode === "mobile" ? 0.22 : 0.18,
        ease: EASE_OUT,
      }}
      className="min-h-[100dvh] w-full"
    >
      {children}
    </motion.div>
  );
}

interface PageStageProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Smooth entrance for main workspace content inside a static sidebar/header shell.
 * Follows choreograph Rule #1: chrome stays static, lead content enters cleanly.
 */
export function PageStage({ children, className = "" }: PageStageProps) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: prefersReduced ? 0.14 : 0.2, ease: EASE_OUT }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface AnimatedDrawerProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Edge-attached left navigation drawer for mobile/tablet breakpoints (< lg).
 * Uses iOS drawer curve (EASE_DRAWER) and synchronized scrim fade.
 */
export function AnimatedDrawer({ open, onClose, children }: AnimatedDrawerProps) {
  const prefersReduced = useReducedMotion();
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="fixed inset-0 bg-ink/35 backdrop-blur-[2px]"
            aria-hidden="true"
            onClick={onClose}
          />
          <motion.aside
            initial={prefersReduced ? { opacity: 0 } : { x: "-100%" }}
            animate={prefersReduced ? { opacity: 1 } : { x: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { x: "-100%" }}
            transition={{
              duration: prefersReduced ? 0.16 : 0.28,
              ease: EASE_DRAWER,
            }}
            className="relative z-10 w-64 max-w-[82vw] h-full bg-card border-r border-line flex flex-col justify-between shadow-popover overflow-y-auto overscroll-contain"
          >
            {children}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

interface AnimatedPopoverProps {
  open: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Trigger-anchored dropdown/popover.
 * Starts from scale(0.95) + opacity 0 (never scale(0)) anchored at top-right.
 */
export function AnimatedPopover({
  open,
  children,
  className = "",
}: AnimatedPopoverProps) {
  const prefersReduced = useReducedMotion();
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -2 }}
          transition={{ duration: 0.16, ease: EASE_OUT }}
          style={{ transformOrigin: "top right" }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
