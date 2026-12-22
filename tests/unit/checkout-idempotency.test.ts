import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearCheckoutIdempotencyKey,
  getCheckoutIdempotencyKey,
} from "@/lib/checkout-idempotency";

describe("checkout idempotency key storage", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };

  beforeEach(() => {
    values.clear();
  });

  it("reuses a key across retries and creates a new key after inputs change", () => {
    vi.stubGlobal(
      "crypto",
      {
        randomUUID: vi
          .fn()
          .mockReturnValueOnce("checkout-key-000000000000000001")
          .mockReturnValueOnce("checkout-key-000000000000000002"),
      },
    );

    const firstAttempt = getCheckoutIdempotencyKey(storage);
    const retry = getCheckoutIdempotencyKey(storage);
    clearCheckoutIdempotencyKey(storage);
    const changedCheckout = getCheckoutIdempotencyKey(storage);

    expect(retry).toBe(firstAttempt);
    expect(changedCheckout).not.toBe(firstAttempt);
    vi.unstubAllGlobals();
  });

  it("replaces malformed persisted keys", () => {
    values.set("mk-checkout-idempotency-key", "short");
    vi.stubGlobal("crypto", {
      randomUUID: () => "checkout-key-000000000000000003",
    });

    expect(getCheckoutIdempotencyKey(storage)).toBe(
      "checkout-key-000000000000000003",
    );
    vi.unstubAllGlobals();
  });
});
