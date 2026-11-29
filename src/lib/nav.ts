/**
 * The menu — Resort Manager (billing) is a narrower, billing-only product: six places, no booking/guest/resort
 * MANAGEMENT screens. Billing (a new bill) is the default screen; Dashboard is the KPI summary that used to sit
 * at Billing's old spot. Pure data and pure rules, so they are unit-tested without a browser.
 *
 * An item whose page has not been built yet is listed but cannot be opened (`ready: false`): the screen shows it
 * greyed with "Soon". That keeps the menu honest without a link that leads nowhere. When a later step builds a
 * page, only its `ready` flag changes.
 */
export type IconKey =
  | "billing"
  | "dashboard"
  | "bookings"
  | "payments"
  | "refunds"
  | "reports"
  | "more";

export interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: IconKey;
  /** false = the page comes in a later step */
  ready: boolean;
  /** show the number of bills still pending payment */
  badge?: "waiting";
}

export const MENU: readonly NavItem[] = [
  {
    key: "billing",
    label: "Billing",
    href: "/bookings/new",
    icon: "billing",
    ready: true,
  },
  {
    key: "dashboard",
    label: "Dashboard",
    href: "/dashboard",
    icon: "dashboard",
    ready: true,
  },
  {
    key: "reports",
    label: "Reports & Resorts",
    href: "/reports",
    icon: "reports",
    ready: true,
  },
  {
    key: "bookings",
    label: "Monthly Bills",
    href: "/bookings",
    icon: "bookings",
    ready: true,
  },
  {
    key: "payments",
    label: "Pending Payments",
    href: "/payments",
    icon: "payments",
    ready: true,
    badge: "waiting",
  },
  {
    key: "refunds",
    label: "Refunds",
    href: "/refunds",
    icon: "refunds",
    ready: true,
  },
];

/** The bottom bar on a phone: the four most-used places (Bookings lives in "More" there). "More" opens the whole menu. */
export const MOBILE_KEYS = [
  "billing",
  "dashboard",
  "payments",
  "refunds",
  "more",
] as const;

export const MORE_ITEM: NavItem = {
  key: "more",
  label: "More",
  href: "#more",
  icon: "more",
  ready: true,
};

export function mobileItems(): NavItem[] {
  return MOBILE_KEYS.map((k) =>
    k === "more" ? MORE_ITEM : MENU.find((m) => m.key === k)!,
  );
}

/** The pages where the resort filter in the top bar is used (more are added as pages learn to use it). */
export const RESORT_FILTER_PATHS: readonly string[] = [
  "/dashboard",
  "/bookings",
  "/payments",
  "/refunds",
];

export function showsResortFilter(pathname: string): boolean {
  return RESORT_FILTER_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

/**
 * Which menu item is "where you are". The most specific built page whose address the current address starts with:
 * /settings/resorts lights up Resorts, not Settings; /settings/stay-types lights up Settings; /users/new lights up People.
 */
export function activeKey(pathname: string): string | null {
  let best: NavItem | null = null;
  for (const item of MENU) {
    if (!item.ready) continue;
    const hit = pathname === item.href || pathname.startsWith(`${item.href}/`);
    if (hit && (!best || item.href.length > best.href.length)) best = item;
  }
  return best?.key ?? null;
}

/** "9" or "99+" for the badge; nothing for zero or unknown. */
export function badgeText(count: number | null | undefined): string | null {
  if (!count || count < 1) return null;
  return count > 99 ? "99+" : String(count);
}
