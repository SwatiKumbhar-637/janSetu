import React, { useRef } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";

/**
 * Shared Citizen App Motion Tokens
 * Grounded in emil-design-eng, choreograph, apple-design, and gestures:
 * - Strong UI ease-out for page transitions & popovers
 * - iOS sheet curve for drawers
 * - Velocity-aware, 1:1 finger-tracking bottom sheets
 */
export const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
export const EASE_DRAWER: [number, number, number, number] = [0.32, 0.72, 0, 1];

export const SPRING_CRISP = {
  type: "spring" as const,
  duration: 0.36,
  bounce: 0,
};

export const SPRING_DOCK = {
  type: "spring" as const,
  duration: 0.35,
  bounce: 0.12,
};

export const SHRINKING_STAGGER = [0, 0.045, 0.08, 0.11, 0.135];

export function getStaggerDelay(index: number): number {
  if (index < SHRINKING_STAGGER.length) return SHRINKING_STAGGER[index];
  return SHRINKING_STAGGER[SHRINKING_STAGGER.length - 1];
}

interface CitizenRouteTransitionProps {
  routeKey: string;
  direction: 1 | -1;
  isSiblingTab: boolean;
  children: React.ReactNode;
}

/**
 * Direction-aware route transition for Citizen Web App:
 * - Sibling dock tabs (/, /activity, /notifications): crisp 180ms crossfade + 6px rise
 * - Push/detail routes (/issue/:id, /vote/:id, /scoreboard): directional slide (22px) + fade
 */
export function CitizenRouteTransition({
  routeKey,
  direction,
  isSiblingTab,
  children,
}: CitizenRouteTransitionProps) {
  const prefersReduced = useReducedMotion();

  const initial = prefersReduced
    ? { opacity: 0 }
    : isSiblingTab
      ? { opacity: 0, y: 6 }
      : { opacity: 0, x: direction * 22 };

  const exit = prefersReduced
    ? { opacity: 0 }
    : isSiblingTab
      ? { opacity: 0, y: -4 }
      : { opacity: 0, x: direction * -16 };

  return (
    <motion.div
      key={routeKey}
      initial={initial}
      animate={{ opacity: 1, x: 0, y: 0 }}
      exit={exit}
      transition={{
        duration: prefersReduced ? 0.14 : isSiblingTab ? 0.18 : 0.22,
        ease: EASE_OUT,
      }}
      className="min-h-[100dvh] w-full"
    >
      {children}
    </motion.div>
  );
}

interface DraggableSheetProps {
  open: boolean;
  onClose: () => void;
  zIndexClass?: string;
  maxWidthClass?: string;
  ariaLabel?: string;
  children: React.ReactNode;
}

/**
 * 1:1 Finger-tracking bottom sheet on mobile + crisp centered modal on desktop.
 * Implements gestures + apple-design rules:
 * - Track phase: direct motionValue (no lag/spring while finger is down)
 * - Linked scrim opacity derived directly from drag y via useTransform
 * - Release phase: dismiss on distance (>110px) OR velocity (>500px/s), ignore pointercancel & flick-back
 */
export function DraggableSheet({
  open,
  onClose,
  zIndexClass = "z-[100]",
  maxWidthClass = "max-w-md",
  ariaLabel = "Dialog",
  children,
}: DraggableSheetProps) {
  const prefersReduced = useReducedMotion();
  const y = useMotionValue(0);
  const backdropOpacity = useTransform(y, [0, 260], [1, 0]);
  const lastMove = useRef<{ t: number; velocity: number }>({ t: 0, velocity: 0 });

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          className={`fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center sm:p-4`}
        >
          {/* Scrim linked 1:1 to sheet drag progress */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            style={{ opacity: backdropOpacity }}
            className="fixed inset-0 bg-ink/45 backdrop-blur-[2px]"
            aria-hidden="true"
            onClick={onClose}
          />

          {/* Sheet / Modal Surface */}
          <motion.div
            drag={prefersReduced ? false : "y"}
            dragConstraints={{ top: 0 }}
            dragElastic={0.2}
            dragMomentum={false}
            style={{ y }}
            initial={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, y: 40, scale: 0.98 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, y: 36, scale: 0.98 }
            }
            transition={{
              duration: prefersReduced ? 0.16 : 0.26,
              ease: EASE_DRAWER,
            }}
            onDrag={(_e, info) => {
              if (!info.delta.y) return;
              const now = performance.now();
              const dt = Math.max(now - lastMove.current.t, 8);
              lastMove.current = { velocity: (info.delta.y / dt) * 1000, t: now };
            }}
            onDragEnd={(e, info) => {
              const cancelled = e.type === "pointercancel";
              const rested = performance.now() - lastMove.current.t > 50;
              const velocity = cancelled || rested ? 0 : lastMove.current.velocity;
              const flickedBack = velocity < -200;

              if (!cancelled && !flickedBack && (info.offset.y > 110 || velocity > 500)) {
                onClose();
              } else {
                animate(y, 0, {
                  type: "spring",
                  duration: 0.42,
                  bounce: 0.16,
                  velocity,
                });
              }
            }}
            className={`relative z-10 w-full ${maxWidthClass} bg-card rounded-t-2xl sm:rounded-2xl shadow-xl border border-line overflow-hidden max-h-[92dvh] flex flex-col`}
          >
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
