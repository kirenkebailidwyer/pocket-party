import type { ReactNode } from "react";

export function Cash({ value }: { value: number }) {
  const sign = value < 0 ? "−" : "";
  const amount = Math.abs(value).toLocaleString("en-US");
  return <span className="cash-amt">{sign}£{amount}</span>;
}

/** Stored lines still say "$200" from older turns. Show a £ in either case. */
export function CashLine({ text }: { text: string }): ReactNode {
  if (!text.includes("$")) return text;
  return text.replaceAll("$", "£");
}
