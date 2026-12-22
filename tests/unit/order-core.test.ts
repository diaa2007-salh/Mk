import { describe, expect, it } from "vitest";
import {
  checkoutPayloadDigest,
  InvalidCheckoutError,
  isValidOrderTransition,
  normalizeAlgerianPhone,
  percentDiscountDzd,
  phonesMatchConstantTime,
} from "@/modules/orders/core";
import { checkoutSchema } from "@/modules/orders/schemas";
import type { OrderStatus } from "@prisma/client";
import { randomUUID } from "node:crypto";

const checkout = {
  customerName: "Test Customer",
  phone: "0772945254",
  items: [{ variantId: randomUUID(), quantity: 2 }],
  deliveryType: "HOME" as const,
  wilayaId: randomUUID(),
  communeId: randomUUID(),
  address: "Example street, Algiers",
  idempotencyKey: "secure-idempotency-key-long-enough",
};

describe("order integrity primitives", () => {
  it("normalizes valid Algerian mobile prefixes and rejects invalid numbers", () => {
    expect(normalizeAlgerianPhone("077 294 52 54")).toBe("+213772945254");
    expect(normalizeAlgerianPhone("+213 6 12 345 678")).toBe("+213612345678");
    expect(normalizeAlgerianPhone("05 11 222 333")).toBe("+213511222333");
    expect(() => normalizeAlgerianPhone("021 123 456")).toThrow(
      InvalidCheckoutError,
    );
  });

  it("rejects prices, totals and unknown checkout keys", () => {
    expect(
      checkoutSchema.safeParse({
        ...checkout,
        totalDzd: 1,
      }).success,
    ).toBe(false);
    expect(
      checkoutSchema.safeParse({
        ...checkout,
        items: [{ ...checkout.items[0], priceDzd: 1 }],
      }).success,
    ).toBe(false);
    expect(
      checkoutSchema.safeParse({
        ...checkout,
        website: "bot-filled",
      }).success,
    ).toBe(false);
  });

  it("binds idempotency to canonical order data", () => {
    const first = checkoutSchema.parse(checkout);
    const reversedItems = checkoutSchema.parse({
      ...checkout,
      items: [
        { variantId: randomUUID(), quantity: 1 },
        { ...checkout.items[0], quantity: 1 },
      ],
    });
    expect(
      checkoutPayloadDigest(first, "+213772945254", null),
    ).toMatch(/^[a-f0-9]{64}$/);
    expect(
      checkoutPayloadDigest(first, "+213772945254", null),
    ).not.toBe(checkoutPayloadDigest(reversedItems, "+213772945254", null));
  });

  it("compares normalized phone with constant-time byte comparison", () => {
    expect(
      phonesMatchConstantTime("+213772945254", "+213772945254"),
    ).toBe(true);
    expect(
      phonesMatchConstantTime("+213772945254", "+213612345678"),
    ).toBe(false);
  });

  it("enforces the order state machine and DZD coupon rounding", () => {
    expect(isValidOrderTransition("NEW", "CONFIRMED")).toBe(true);
    expect(isValidOrderTransition("NEW", "DELIVERED")).toBe(false);
    expect(isValidOrderTransition("CANCELLED", "NEW")).toBe(false);
    const allStatuses: OrderStatus[] = [
      "NEW",
      "NO_ANSWER",
      "CONFIRMED",
      "PREPARING",
      "READY_TO_SHIP",
      "SHIPPED",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
      "CANCELLED",
      "RETURNED",
    ];
    for (const status of allStatuses) {
      expect(isValidOrderTransition(status, status)).toBe(false);
    }
    expect(percentDiscountDzd(999, 15, null)).toBe(149);
    expect(percentDiscountDzd(10_000, 15, 1_000)).toBe(1_000);
  });
});
