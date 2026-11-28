import type { ComponentProps } from "react";

/** Small line icons (1.5px stroke, currentColor). Decorative: the control carries the label. */
function Icon(props: ComponentProps<"svg">) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    />
  );
}

export const SearchIcon = (p: ComponentProps<"svg">) => (
  <Icon {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </Icon>
);
export const AccountIcon = (p: ComponentProps<"svg">) => (
  <Icon {...p}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
  </Icon>
);
export const BagIcon = (p: ComponentProps<"svg">) => (
  <Icon {...p}>
    <path d="M5 8h14l-1 12H6L5 8Z" />
    <path d="M9 8V7a3 3 0 0 1 6 0v1" />
  </Icon>
);
export const MenuIcon = (p: ComponentProps<"svg">) => (
  <Icon {...p}>
    <path d="M4 8h16M4 16h16" />
  </Icon>
);
export const CloseIcon = (p: ComponentProps<"svg">) => (
  <Icon {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Icon>
);
/** Points toward the inline end; flips automatically in RTL. */
export const ArrowIcon = ({ className, ...p }: ComponentProps<"svg">) => (
  <Icon width="18" height="18" className={`rtl:-scale-x-100 ${className ?? ""}`} {...p}>
    <path d="M4 12h15M14 7l5 5-5 5" />
  </Icon>
);
export const HeartIcon = (p: ComponentProps<"svg">) => (
  <Icon {...p}>
    <path d="M12 19.5S4 15 4 9.4A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 8 1.800c0 5.600-8 10.100-8 10.100Z" />
  </Icon>
);
export const GiftIcon = (p: ComponentProps<"svg">) => (
  <Icon {...p}>
    <path d="M4 9h16v3H4zM5.5 12v8h13v-8M12 9v11" />
    <path d="M12 9C10 9 7.500 8 7.500 6.200S10.500 4.500 12 9Zm0 0c2 0 4.500-1 4.500-2.800S13.500 4.500 12 9Z" />
  </Icon>
);
export const TruckIcon = (p: ComponentProps<"svg">) => (
  <Icon {...p}>
    <path d="M3 6h11v10H3zM14 10h4l3 3v3h-7" />
    <circle cx="7" cy="17.500" r="1.700" />
    <circle cx="17" cy="17.500" r="1.700" />
  </Icon>
);
export const ShieldIcon = (p: ComponentProps<"svg">) => (
  <Icon {...p}>
    <path d="M12 3.500 19 6v5.500c0 4.500-3 7.500-7 9-4-1.500-7-4.500-7-9V6l7-2.500Z" />
    <path d="m9 12 2.200 2.200L15.500 10" />
  </Icon>
);
export const HeadsetIcon = (p: ComponentProps<"svg">) => (
  <Icon {...p}>
    <path d="M5 14v-2a7 7 0 0 1 14 0v2" />
    <path d="M5 13h2.500v5H6a1 1 0 0 1-1-1zM19 13h-2.500v5H18a1 1 0 0 0 1-1zM18 18c0 1.700-2 2.500-4.500 2.500" />
  </Icon>
);
export const HangerIcon = (p: ComponentProps<"svg">) => (
  <Icon {...p}>
    <path d="M10 7a2 2 0 1 1 2 2v2l8.500 5.500a.8.8 0 0 1-.400 1.500H3.900a.8.8 0 0 1-.400-1.500L12 11" />
  </Icon>
);
/** Chevron pointing toward the inline end; flips in RTL. */
export const ChevronIcon = ({ className, ...p }: ComponentProps<"svg">) => (
  <Icon className={`rtl:-scale-x-100 ${className ?? ""}`} {...p}>
    <path d="m9 4 8 8-8 8" />
  </Icon>
);
