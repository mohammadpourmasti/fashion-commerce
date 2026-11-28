"use client";

import { cartCount } from "@/modules/commerce";
import { useCart } from "./storage";

export function BagCount({ intl }: { intl: string }) {
  const { lines } = useCart();
  return <span className="text-sm tabular-nums">{new Intl.NumberFormat(intl).format(lines ? cartCount(lines) : 0)}</span>;
}
