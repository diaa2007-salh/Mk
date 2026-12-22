import { createHash, timingSafeEqual } from "node:crypto";
import type { OrderStatus } from "@prisma/client";
import type { CheckoutInput } from "./schemas";

export const PUBLIC_ACTOR = {
  id: "public",
  roleKey: "PUBLIC",
  primaryBranchId: null,
  permissions: [
    "storefront.checkout",
    "storefront.track",
    "catalog.public_read",
    "inventory.public_read",
  ],
  overrides: [],
} as const;

const TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  NEW: ["NO_ANSWER", "CONFIRMED", "CANCELLED"],
  NO_ANSWER: ["NEW", "CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY_TO_SHIP", "CANCELLED"],
  READY_TO_SHIP: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["OUT_FOR_DELIVERY", "DELIVERED", "RETURNED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "RETURNED"],
  DELIVERED: ["RETURNED"],
  CANCELLED: [],
  RETURNED: [],
};

export class OrderConflictError extends Error {
  constructor(message = "Order could not be processed") {
    super(message);
    this.name = "OrderConflictError";
  }
}

export class InvalidCheckoutError extends Error {
  constructor() {
    super("Checkout request is invalid");
    this.name = "InvalidCheckoutError";
  }
}

export function normalizeAlgerianPhone(input: string): string {
  const compact = input.replace(/[\s().-]/g, "");
  const international = compact.startsWith("+213")
    ? compact
    : compact.startsWith("0")
      ? `+213${compact.slice(1)}`
      : "";
  if (!/^\+213[567]\d{8}$/.test(international)) {
    throw new InvalidCheckoutError();
  }
  return international;
}

export function normalizePhoneForComparison(input: string): string {
  return normalizeAlgerianPhone(input);
}

export function phonesMatchConstantTime(
  expected: string,
  actual: string,
): boolean {
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);
  return (
    expectedBuffer.length === actualBuffer.length &&
    timingSafeEqual(expectedBuffer, actualBuffer)
  );
}

export function isValidOrderTransition(
  from: OrderStatus,
  to: OrderStatus,
): boolean {
  return TRANSITIONS[from].includes(to);
}

export function idempotencyDigest(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function checkoutPayloadDigest(
  input: CheckoutInput,
  normalizedPhone: string,
  resolvedCouponId: string | null,
): string {
  const canonical = JSON.stringify({
    customerName: input.customerName.trim(),
    phone: normalizedPhone,
    items: [...input.items]
      .map(({ variantId, quantity }) => ({ variantId, quantity }))
      .sort((a, b) => a.variantId.localeCompare(b.variantId)),
    deliveryType: input.deliveryType,
    pickupBranchId: input.pickupBranchId ?? null,
    wilayaId: input.wilayaId ?? null,
    communeId: input.communeId ?? null,
    address: input.address?.trim() ?? null,
    couponId: resolvedCouponId,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export function percentDiscountDzd(
  subtotalDzd: number,
  percent: number,
  maxDiscountDzd: number | null,
): number {
  const rounded = Math.floor((subtotalDzd * percent) / 100);
  return maxDiscountDzd === null
    ? rounded
    : Math.min(rounded, maxDiscountDzd);
}
