# JanSetu Ops Portal — Design System (`DESIGN.md`)

## 1. Visual Direction
**Civic Precision Light App Shell** — high-trust, scannable, low-noise government operations console for Maharashtra state, district, department, and office workflows.

- **Zero AI clichés:** No purple/pink gradients, no glowing neon accents, no heavy drop shadows, no decorative badge soup.
- **Data-first hierarchy:** Active operations, SLA breaches, and pending actions carry visual weight; zero/empty metrics are intentionally de-emphasized.
- **WCAG 2.1 AA+ Contrast:** Minimum 4.5:1 contrast for body copy and badges; 3:1+ for UI borders and icons.

## 2. Color Tokens (Semantic CSS Variables)

| Token | Hex | Usage |
|---|---|---|
| `--bg-canvas` (`bg-canvas`) | `#F8FAFC` | Page canvas & app shell background |
| `--bg-surface` (`bg-card`) | `#FFFFFF` | Cards, tables, top bar, primary interactive surfaces |
| `--bg-subtle` (`bg-subtle`) | `#F1F5F9` | Sidebar surface, table headers, input backgrounds |
| `--border-default` (`border-line`) | `#E2E8F0` | Hairline 1px borders, dividers |
| `--border-strong` (`border-line-strong`) | `#CBD5E1` | Hover borders, form control borders |
| `--ink-primary` (`text-ink`) | `#0F172A` | Primary headings, active names, KPI values (17.4:1 on white) |
| `--ink-secondary` (`text-ink-secondary`) | `#334155` | Body text, table values, nav labels (10.3:1 on white) |
| `--ink-muted` (`text-ink-muted`) | `#64748B` | Captions, emails, secondary metadata (4.7:1 on white) |
| `--ink-dim` (`text-ink-dim`) | `#94A3B8` | Zero/empty cells (`0 Offices`, `—`, `0`) |
| `--civic-accent` (`bg-civic` / `text-civic`) | `#0369A1` | Primary CTAs, active nav indicator, links (5.9:1 with white) |
| `--civic-accent-hover` (`bg-civic-hover`) | `#075985` | Primary CTA hover |
| `--civic-accent-soft` (`bg-civic-soft`) | `#E0F2FE` | Active nav background, focus rings, subtle highlights |
| `--civic-accent-deep` (`text-civic-deep`) | `#0C4A6E` | Text on `--civic-accent-soft` |
| `--danger` (`text-danger`) | `#DC2626` | SLA breach, critical alerts, destructive actions |
| `--danger-soft` / `--danger-ink` | `#FEF2F2` / `#991B1B` | Actionable critical pill surface & ink |
| `--warning` (`text-warning`) | `#B45309` | Pending OTP, approaching SLA |
| `--warning-soft` / `--warning-ink` | `#FFFBEB` / `#92400E` | Actionable warning pill surface & ink |
| `--success` (`text-success`) | `#047857` | Healthy SLA, live status dot, verified confirmation |
| `--success-soft` / `--success-ink` | `#ECFDF5` / `#065F46` | Positive confirmation surface & ink |

## 3. Typography
- **Display / Headings:** `Plus Jakarta Sans`, tight tracking (`-0.02em`), Medium/SemiBold/Bold (`500`/`600`/`700`).
- **Body / Dense Tables:** `Inter`, 14px base (`line-height: 1.45`), crisp optical legibility.
- **Monospace / IDs / KPIs:** `JetBrains Mono` + `font-variant-numeric: tabular-nums` on all numeric metrics, percentages, counts, and semantic IDs.

## 4. Badge & Pill Discipline
- **No decorative badges.** Verified domains (`maharashtra.gov.in`) render as muted email text (`text-xs text-ink-muted`) under the head's name — never as green pills.
- **Colored pills are reserved strictly for actionable states:** `Pending OTP` (amber), `SLA Breach` / `Escalated` / `Critical` (red), `AI Flagged` (sky/amber).
- **Neutral tags** (e.g., `URBAN`, `RURAL`, `BOTH`) use quiet slate hairlines without competing with actionable alerts.

## 5. Motion & Interaction (`emil-design-eng`)
- **Curves:**
  - `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` (entrances, dropdowns, state shifts)
  - `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` (on-screen movement)
  - `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)` (mobile sidebar drawer)
- **Durations:** 120–160ms for buttons/toggles, 150–200ms for popovers/rows, 220–280ms for drawers. Never `transition: all`.
- **Press Feedback:** Primary/secondary buttons use `active:scale-[0.98]` on pointer press.
- **Accessibility:** All motion respects `@media (prefers-reduced-motion: reduce)`; hover transforms are gated behind `@media (hover: hover) and (pointer: fine)`.

## 6. Layout & Table Density Rules
- **Single-row toolbars:** Combine status tabs, filter dropdowns, grouping/view toggle, and primary actions into one clean horizontal bar. Remove redundant status banners (`ACTIVE • 90`).
- **Compact 90+ row tables:** Merge `Dept Code` + `Department Name` into a single two-line cell; support both collapsible district groups (default collapsed beyond top groups or quick Expand/Collapse All) and 20-row flat pagination.
- **De-emphasized zero values:** Cells with `0`, `0 Offices`, or `—` render in `--ink-dim` (`#94A3B8`) so live activity pops immediately.
- **Sidebar cleanliness:** Fixed 240px width on desktop, concise non-clipping labels (`AI Monitor` with a subtle 6px live emerald dot instead of `Agentic AI Mon... LIVE`).
