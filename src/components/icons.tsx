// Manna icon set — original 24×24 stroke icons (owner: Sable).
// Decorative by default (aria-hidden). Pass `title` to make an icon meaningful
// on its own; prefer a visible text label next to the icon instead.
import type { ComponentChildren, SVGAttributes } from "preact";

export type IconProps = Omit<SVGAttributes<SVGSVGElement>, "title"> & {
  /** Size in CSS units; defaults to 1.25rem (follows text size). */
  size?: number | string;
  /** Accessible name. When set, the icon is exposed as role="img". */
  title?: string;
};

function Svg({ size = "1.25rem", title, children, ...rest }: IconProps & { children: ComponentChildren }) {
  const a11y = title
    ? { role: "img" as const, "aria-label": title }
    : { "aria-hidden": true as const, focusable: "false" as const };
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      {...a11y}
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

/** Barcode inside scan corners — Scan tab. */
export function IconScan(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8M16 3h2.5A2.5 2.5 0 0 1 21 5.5V8M21 16v2.5a2.5 2.5 0 0 1-2.5 2.5H16M8 21H5.5A2.5 2.5 0 0 1 3 18.5V16" />
      <path d="M7 8v8M10 8v8M13 8v8M17 8v8" />
      <path d="M15 8v8" stroke-width="1" />
    </Svg>
  );
}

/** Clock with a return arrow — History tab. */
export function IconHistory(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
      <path d="M3 4v4h4" />
      <path d="M12 7.5V12l3 2" />
    </Svg>
  );
}

/** Two offset columns — Compare tab. */
export function IconCompare(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3" y="4" width="7" height="16" rx="2" />
      <rect x="14" y="8" width="7" height="12" rx="2" />
      <path d="M5.5 8h2M16.5 12h2" />
    </Svg>
  );
}

/** Three sliders — Settings tab. */
export function IconSettings(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="18" r="2" />
    </Svg>
  );
}

/** Octagon with exclamation — verdict "Contains", risk "Extremely high". */
export function IconAlertOctagon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M8.3 2.5h7.4l5.3 5.3v7.4l-5.3 5.3H8.3L3 15.2V7.8z" />
      <path d="M12 7.5v5" />
      <path d="M12 16.2v.3" stroke-width="2.5" />
    </Svg>
  );
}

/** Triangle with exclamation — verdict "May contain", risk "High". */
export function IconAlertTriangle(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9v4.5" />
      <path d="M12 17v.3" stroke-width="2.5" />
    </Svg>
  );
}

/** Diamond with a bar — risk "Moderate". */
export function IconAlertDiamond(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 2.8 21.2 12 12 21.2 2.8 12z" />
      <path d="M8.5 12h7" />
    </Svg>
  );
}

/** Circle with question mark — verdict "Not enough data", risk "Not assessed". */
export function IconHelpCircle(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.3-2.5 3.8" />
      <path d="M12 17v.3" stroke-width="2.5" />
    </Svg>
  );
}

/** Circle with check — verdict "None of your allergens are listed", risk "Low". */
export function IconCheckCircle(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.3 2.7 2.7L16 9.7" />
    </Svg>
  );
}

/** Leaf — alternatives, healthier version, diet. */
export function IconLeaf(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 19c-.5-7 3.5-13.5 15-15-.5 11-6.5 15.5-13.2 15" />
      <path d="M4 20c3-4.5 6-7.5 10-10" />
    </Svg>
  );
}

/** Flask — additives / chemical risk. */
export function IconFlask(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M9 3h6M10 3v6.2L4.6 18.4A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.4-2.6L14 9.2V3" />
      <path d="M7 15h10" />
    </Svg>
  );
}

/** Circle with "i" — information, no-profile verdict. */
export function IconInfo(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5" />
      <path d="M12 7.7v.3" stroke-width="2.5" />
    </Svg>
  );
}

/** Chevron pointing to the inline end (flip with CSS for RTL). */
export function IconChevronRight(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m9 5 7 7-7 7" />
    </Svg>
  );
}

/** Chevron pointing back. */
export function IconChevronLeft(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m15 5-7 7 7 7" />
    </Svg>
  );
}

/** Close / remove. */
export function IconX(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Svg>
  );
}

/** Check mark — selected chip. */
export function IconCheck(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Svg>
  );
}

/** Plus — add to compare / add product. */
export function IconPlus(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

/** Camera with a strike — permission denied. */
export function IconCameraOff(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3 3l18 18" />
      <path d="M9.5 4.5h5l1.5 2h2.5A2.5 2.5 0 0 1 21 9v7.5M17.5 19.5h-13A2.5 2.5 0 0 1 2 17V9a2.5 2.5 0 0 1 2.5-2.5h1" />
      <path d="M9.4 10.4a3.5 3.5 0 0 0 4.9 4.9" />
    </Svg>
  );
}

/** Wi-Fi with a strike — offline / network error. */
export function IconWifiOff(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3 3l18 18" />
      <path d="M2.5 8.8A14 14 0 0 1 7 6.2M10.7 5.1A14 14 0 0 1 21.5 8.8" />
      <path d="M5.5 12.3a9.5 9.5 0 0 1 4.3-2.4M14.8 10.2a9.5 9.5 0 0 1 3.7 2.1" />
      <path d="M8.8 15.6a5 5 0 0 1 6.4 0" />
      <path d="M12 19.5v.3" stroke-width="2.5" />
    </Svg>
  );
}

/** Numeric keypad — manual barcode entry. */
export function IconKeypad(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="4" y="2.5" width="16" height="19" rx="3" />
      <path d="M8.5 7h.01M12 7h.01M15.5 7h.01M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 15h.01M12 15h.01M15.5 15h.01M12 18.5h.01" stroke-width="2.6" />
    </Svg>
  );
}

/** Clock — "waiting politely" (rate limited). */
export function IconClock(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </Svg>
  );
}

/** Torch / flashlight toggle. */
export function IconTorch(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M7 3h10v4l-2 4v10H9V11L7 7z" />
      <path d="M7 7h10M12 14v2" />
    </Svg>
  );
}

/** External link. */
export function IconExternal(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M14 4h6v6M20 4l-9 9" />
      <path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
    </Svg>
  );
}

/** Maps verdict kinds and risk levels to their paired icons. */
export const VerdictIcon = {
  contains: IconAlertOctagon,
  may_contain: IconAlertTriangle,
  unknown: IconHelpCircle,
  none_listed: IconCheckCircle,
  no_profile: IconInfo,
} as const;

export const RiskIcon = {
  extreme: IconAlertOctagon,
  high: IconAlertTriangle,
  moderate: IconAlertDiamond,
  low: IconCheckCircle,
  unknown: IconHelpCircle,
} as const;
