const CHECKOUT_IDEMPOTENCY_KEY = "mk-checkout-idempotency-key";

type KeyStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function getCheckoutIdempotencyKey(storage: KeyStorage): string {
  const existing = storage.getItem(CHECKOUT_IDEMPOTENCY_KEY);
  if (existing && existing.length >= 24 && existing.length <= 128) {
    return existing;
  }

  const key = crypto.randomUUID();
  storage.setItem(CHECKOUT_IDEMPOTENCY_KEY, key);
  return key;
}

export function clearCheckoutIdempotencyKey(storage: KeyStorage): void {
  storage.removeItem(CHECKOUT_IDEMPOTENCY_KEY);
}
