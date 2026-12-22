"use client";

/* eslint-disable @next/next/no-img-element */
import { createContext, useContext, useMemo, useState, useSyncExternalStore } from "react";
import { useEffect, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatPrice, type BranchStock, type CartLine } from "@/components/storefront/catalog";
import type { Locale, MessageDictionary } from "@/lib/i18n";
import {
  clearCheckoutIdempotencyKey,
  getCheckoutIdempotencyKey,
} from "@/lib/checkout-idempotency";

const CART_KEY = "mk-storefront-cart";
const CHECKOUT_RESULT_KEY = "mk-checkout-result";

type PurchaseVariant = {
  id: string;
  size: string | null;
  color: string | null;
  colorCode: string | null;
  stockByBranch: BranchStock[];
};

type CheckoutResult = { order: { publicCode: string; totalDzd: number; status: string } };
type Choice = { id: string; code?: string; name?: string; nameAr?: string; nameFr?: string; address?: string | null };
type ProductColorContextValue = {
  colorCode: string | null;
  setColorCode: (colorCode: string | null) => void;
};

const ProductColorContext = createContext<ProductColorContextValue | null>(null);

export function ProductColorProvider({ children }: { children: React.ReactNode }) {
  const [colorCode, setColorCode] = useState<string | null>(null);
  return (
    <ProductColorContext.Provider value={{ colorCode, setColorCode }}>
      {children}
    </ProductColorContext.Provider>
  );
}

function useProductColor() {
  const context = useContext(ProductColorContext);
  if (!context) throw new Error("Product color context is unavailable");
  return context;
}

function parseCart(raw: string): CartLine[] {
  try {
    const stored: unknown = JSON.parse(raw);
    if (!Array.isArray(stored)) return [];
    return stored.filter((line): line is CartLine =>
      typeof line === "object" && line !== null &&
      typeof line.variantId === "string" && typeof line.quantity === "number" &&
      typeof line.slug === "string" && typeof line.name === "string" &&
      typeof line.size === "string" && typeof line.color === "string" &&
      typeof line.imageUrl === "string",
    );
  } catch {
    return [];
  }
}

function readCart() {
  return parseCart(window.localStorage.getItem(CART_KEY) ?? "[]");
}

function subscribeCart(callback: () => void) {
  window.addEventListener("mk-cart-update", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("mk-cart-update", callback);
    window.removeEventListener("storage", callback);
  };
}

function saveCart(cart: CartLine[]) {
  window.localStorage.setItem(CART_KEY, JSON.stringify(cart));
  window.dispatchEvent(new Event("mk-cart-update"));
}

function useCart() {
  const raw = useSyncExternalStore(
    subscribeCart,
    () => window.localStorage.getItem(CART_KEY) ?? "[]",
    () => "[]",
  );
  return useMemo(() => parseCart(raw), [raw]);
}

function optionName(option: Choice, locale: Locale) {
  return option.nameAr && option.nameFr
    ? locale === "ar" ? option.nameAr : option.nameFr
    : option.name ?? option.code ?? "";
}

async function loadOptions(type: "branches" | "wilayas", wilayaId?: string): Promise<Choice[]> {
  const query = new URLSearchParams({ type });
  if (wilayaId) query.set("wilayaId", wilayaId);
  const response = await fetch(`/api/storefront/options?${query.toString()}`, { cache: "no-store" });
  if (!response.ok) throw new Error("Unable to load options");
  return response.json() as Promise<Choice[]>;
}

export function CartCount() {
  const cart = useCart();
  const count = cart.reduce((sum, line) => sum + line.quantity, 0);
  return <span className="cart-count" aria-label={`${count}`}>{count}</span>;
}

export function ProductGallery({
  images,
  name,
  imageLabel,
}: {
  images: { url: string; alt: string; colorCode?: string | null }[];
  name: string;
  imageLabel: string;
}) {
  const [selection, setSelection] = useState({ colorCode: null as string | null, index: 0 });
  const { colorCode } = useProductColor();
  const selected = selection.colorCode === colorCode ? selection.index : 0;
  const scopedImages = colorCode
    ? images.filter((image) => !image.colorCode || image.colorCode === colorCode)
    : images;
  const visibleImages = scopedImages.length > 0 ? scopedImages : images;
  const current = visibleImages[selected];
  return (
    <div className="product-gallery">
      <div className="product-stage">
        {current ? <img className="product-detail-image" src={current.url} alt={current.alt || name} /> : <div className="product-image-placeholder" role="img" aria-label={name}><span className="garment-shape" /></div>}
        {visibleImages.length > 1 && <span className="stage-index">{String(selected + 1).padStart(2, "0")} / {String(visibleImages.length).padStart(2, "0")}</span>}
      </div>
      {visibleImages.length > 1 && (
        <div className="gallery-thumbs" aria-label={imageLabel}>
          {visibleImages.map((image, index) => (
            <button key={`${image.url}-${index}`} type="button" aria-pressed={selected === index} className="thumb" aria-label={`${imageLabel} ${index + 1}`} onClick={() => setSelection({ colorCode, index })}>
              <img src={image.url} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function SizeChart({ t, rows, locale }: { t: MessageDictionary; rows: unknown; locale: Locale }) {
  const [open, setOpen] = useState(false);
  const sizeRows = parseSizeChartRows(rows);
  const measurementLabels = locale === "ar"
    ? ["المقاس", "الصدر (سم)", "الخصر (سم)", "الورك (سم)", "الطول (سم)"]
    : ["Size", "Chest (cm)", "Waist (cm)", "Hip (cm)", "Length (cm)"];
  return (
    <>
      <button className="text-button" type="button" onClick={() => setOpen(true)}>{t.sizeChart}</button>
      {open && (
        <div className="dialog-backdrop" role="presentation" onClick={() => setOpen(false)}>
          <section className="size-dialog" role="dialog" aria-modal="true" aria-labelledby="size-dialog-title" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="dialog-close" onClick={() => setOpen(false)} aria-label={t.close}>×</button>
            <p className="eyebrow">{t.details}</p>
            <h2 id="size-dialog-title">{t.sizeGuideTitle}</h2>
            {sizeRows.length ? (
              <div className="table-scroll"><table className="admin-table"><thead><tr>{measurementLabels.map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>
                {sizeRows.map((row) => <tr key={row.size}><td>{row.size}</td><td>{row.chestCm ?? "—"}</td><td>{row.waistCm ?? "—"}</td><td>{row.hipCm ?? "—"}</td><td>{row.lengthCm ?? "—"}</td></tr>)}
              </tbody></table></div>
            ) : <p className="muted-copy">{t.sizeChartNote}</p>}
            <button type="button" className="button button-dark dialog-done" onClick={() => setOpen(false)}>{t.close}</button>
          </section>
        </div>
      )}
    </>
  );
}

function parseSizeChartRows(value: unknown): Array<{
  size: string;
  chestCm?: number;
  waistCm?: number;
  hipCm?: number;
  lengthCm?: number;
}> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null || !("size" in entry) || typeof entry.size !== "string") {
      return [];
    }
    const row: { size: string; chestCm?: number; waistCm?: number; hipCm?: number; lengthCm?: number } = { size: entry.size };
    for (const key of ["chestCm", "waistCm", "hipCm", "lengthCm"] as const) {
      if (key in entry && typeof entry[key] === "number" && Number.isFinite(entry[key])) row[key] = entry[key];
    }
    return [row];
  });
}

export function AddToCartButton({
  slug,
  name,
  imageUrl,
  imageByColor,
  variants,
  t,
}: {
  slug: string;
  name: string;
  imageUrl: string;
  imageByColor?: Record<string, string>;
  variants: PurchaseVariant[];
  t: MessageDictionary;
}) {
  const colorOptions = [...new Map(variants.filter((variant) => variant.color || variant.colorCode).map((variant) => [
    variant.colorCode ?? variant.color ?? "",
    { code: variant.colorCode ?? variant.color ?? "", name: variant.color ?? variant.colorCode ?? "" },
  ])).values()];
  const [color, setColor] = useState(colorOptions[0]?.code ?? "");
  const { setColorCode } = useProductColor();
  useEffect(() => setColorCode(color || null), [color, setColorCode]);
  const availableVariants = variants.filter((variant) => !color || (variant.colorCode ?? variant.color) === color);
  const [variantId, setVariantId] = useState(availableVariants[0]?.id ?? variants[0]?.id ?? "");
  const [added, setAdded] = useState(false);
  const selectedVariant = variants.find((variant) => variant.id === variantId);
  const selectedStock = selectedVariant?.stockByBranch ?? [];
  const inStock = selectedStock.some((branch) => branch.quantity > 0);

  function chooseColor(value: string) {
    setColor(value);
    setColorCode(value || null);
    const first = variants.find((variant) => (variant.colorCode ?? variant.color) === value);
    setVariantId(first?.id ?? "");
    setAdded(false);
  }

  function addProduct() {
    if (!selectedVariant || !inStock) return;
    const line: CartLine = {
      variantId: selectedVariant.id,
      quantity: 1,
      slug,
      name,
      size: selectedVariant.size ?? "—",
      color: selectedVariant.color ?? "—",
      imageUrl: imageByColor?.[color] ?? imageUrl,
    };
    const cart = readCart();
    const existing = cart.find((entry) => entry.variantId === line.variantId);
    if (existing) existing.quantity = Math.min(20, existing.quantity + 1);
    else cart.push(line);
    saveCart(cart);
    setAdded(true);
  }

  return (
    <>
      {colorOptions.length > 0 && (
        <div className="color-selector">
          <span>{t.color}: {colorOptions.find((option) => option.code === color)?.name ?? color}</span>
          {colorOptions.map((option, index) => (
            <button
              type="button"
              key={option.code}
              aria-label={option.name}
              aria-pressed={color === option.code}
              className={`color-dot ${index === 0 ? "dot-first" : "dot-alt"}`}
              onClick={() => chooseColor(option.code)}
            />
          ))}
        </div>
      )}
      <label className="field-label" htmlFor="product-variant">{t.size}</label>
      <select id="product-variant" data-testid="product-size" className="select-field" value={variantId} onChange={(event) => { setVariantId(event.target.value); setAdded(false); }} required>
        <option value="">{t.selectSize}</option>
        {availableVariants.map((variant) => (
          <option key={variant.id} value={variant.id}>
            {[variant.size, variant.color].filter(Boolean).join(" · ") || variant.id}
          </option>
        ))}
      </select>
      <div className="variant-stock" aria-live="polite">
        {selectedStock.length ? selectedStock.map((branch) => (
          <p key={`${branch.branchCode}-${branch.branchId ?? ""}`} className={branch.quantity > 0 ? "stock-available" : "stock-unavailable"}>
            <span>{branch.branchName}</span>
            <span>{branch.quantity > 0 ? `${t.inStock} · ${branch.quantity}` : t.noStock}</span>
          </p>
        )) : <p>{t.noStock}</p>}
      </div>
      <button type="button" data-testid="add-to-cart" className="button button-dark add-button" disabled={!selectedVariant || !inStock} onClick={addProduct}>
        {added ? `${t.addToCart} ✓` : inStock ? t.addToCart : t.noStock}
      </button>
      {added && <p className="inline-success" role="status">{t.cartTitle} · {t.available}</p>}
    </>
  );
}

export function CartContents({ locale, t }: { locale: Locale; t: MessageDictionary }) {
  const cart = useCart();
  const updateLine = (index: number, quantity: number) => {
    const updated = cart.flatMap((line, current) => current !== index ? [line] : quantity < 1 ? [] : [{ ...line, quantity: Math.min(quantity, 20) }]);
    saveCart(updated);
  };
  if (!cart.length) return <p className="empty-cart">{t.emptyCart}</p>;
  return (
    <div className="cart-layout">
      <div className="cart-lines">
        {cart.map((line, index) => (
          <article className="cart-line" key={line.variantId}>
            <div className="cart-visual">
              {line.imageUrl ? <img src={line.imageUrl} alt="" loading="lazy" /> : <span className="garment-shape" aria-hidden="true" />}
            </div>
            <div className="cart-line-info">
              <h2>{line.name}</h2>
              <p>{t.color}: {line.color} · {t.size}: {line.size}</p>
              <div className="quantity-row">
                <label htmlFor={`quantity-${index}`}>{t.quantity}</label>
                <input id={`quantity-${index}`} type="number" min="1" max="20" value={line.quantity} onChange={(event) => updateLine(index, Number(event.target.value))} />
                <button type="button" className="text-button" onClick={() => updateLine(index, 0)}>{t.remove}</button>
              </div>
            </div>
          </article>
        ))}
      </div>
      <aside className="summary-card">
        <h2>{t.orderSummary}</h2>
        <div><span>{t.quantity}</span><strong>{cart.reduce((sum, line) => sum + line.quantity, 0)}</strong></div>
        <p className="summary-note">{t.cartTotalAtCheckout}</p>
        <a className="button button-dark full-button" data-testid="checkout-link" href={`/${locale}/checkout`}>{t.checkout}</a>
      </aside>
    </div>
  );
}

export function CheckoutSummary({ t }: { t: MessageDictionary }) {
  const cart = useCart();
  return (
    <aside className="summary-card checkout-summary">
      <h2>{t.orderSummary}</h2>
      {cart.map((line) => (
        <div key={line.variantId}><span>{line.name} · {line.size} × {line.quantity}</span></div>
      ))}
      <p className="summary-note">{t.cartTotalAtCheckout}</p>
    </aside>
  );
}

export function CheckoutForm({ locale, t }: { locale: Locale; t: MessageDictionary }) {
  const router = useRouter();
  const cart = useCart();
  const [deliveryType, setDeliveryType] = useState<"HOME" | "STOP_DESK" | "PICKUP">("HOME");
  const [wilayas, setWilayas] = useState<Choice[]>([]);
  const [communes, setCommunes] = useState<Choice[]>([]);
  const [branches, setBranches] = useState<Choice[]>([]);
  const [wilayaId, setWilayaId] = useState("");
  const [communeId, setCommuneId] = useState("");
  const [pickupBranchId, setPickupBranchId] = useState("");
  const [optionsError, setOptionsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void Promise.all([loadOptions("wilayas"), loadOptions("branches")])
      .then(([areaChoices, branchChoices]) => {
        setWilayas(areaChoices);
        setBranches(branchChoices);
      })
      .catch(() => setOptionsError(true));
  }, []);

  useEffect(() => {
    if (!wilayaId) return;
    let active = true;
    void fetch(`/api/storefront/options?${new URLSearchParams({ type: "communes", wilayaId })}`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() as Promise<Choice[]> : Promise.reject(new Error("Unable to load options")))
      .then((choices) => { if (active) setCommunes(choices); })
      .catch(() => { if (active) setOptionsError(true); });
    return () => { active = false; };
  }, [wilayaId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!cart.length) {
      setError(t.emptyCart);
      return;
    }
    const form = new FormData(event.currentTarget);
    const payload = {
      customerName: String(form.get("customerName") ?? ""),
      phone: String(form.get("phone") ?? ""),
      items: cart.map(({ variantId, quantity }) => ({ variantId, quantity })),
      deliveryType,
      ...(deliveryType === "PICKUP" ? { pickupBranchId } : { wilayaId, communeId }),
      ...(deliveryType === "HOME" ? { address: String(form.get("address") ?? "") } : {}),
      ...(String(form.get("couponCode") ?? "").trim() ? { couponCode: String(form.get("couponCode")).trim() } : {}),
      idempotencyKey: getCheckoutIdempotencyKey(window.sessionStorage),
      website: String(form.get("website") ?? ""),
    };
    setBusy(true);
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error("Checkout failed");
      const result: unknown = await response.json();
      if (!isCheckoutResult(result)) throw new Error("Invalid checkout response");
      window.sessionStorage.setItem(CHECKOUT_RESULT_KEY, JSON.stringify(result.order));
      clearCheckoutIdempotencyKey(window.sessionStorage);
      saveCart([]);
      router.push(`/${locale}/confirmation`);
    } catch {
      setError(t.loadingError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="checkout-form"
      onSubmit={submit}
      onChange={() => clearCheckoutIdempotencyKey(window.sessionStorage)}
    >
      <label className="honeypot-field" aria-hidden="true">
        Website
        <input name="website" type="text" tabIndex={-1} autoComplete="off" />
      </label>
      <section className="form-section">
        <h2>{t.contactDetails}</h2>
        <label className="field field-wide">{t.fullName} <span aria-hidden="true">*</span>
          <input name="customerName" autoComplete="name" minLength={2} maxLength={120} required />
        </label>
        <label className="field">{t.phone} <span aria-hidden="true">*</span>
          <input name="phone" type="tel" autoComplete="tel" inputMode="tel" minLength={7} maxLength={24} required />
        </label>
      </section>
      <section className="form-section">
        <h2>{t.deliveryMethod}</h2>
        <div className="delivery-options">
          {(["HOME", "STOP_DESK", "PICKUP"] as const).map((type) => (
            <label className="delivery-option" key={type}>
              <input type="radio" name="deliveryType" value={type} checked={deliveryType === type} onChange={() => { setDeliveryType(type); setError(""); }} />
              {type === "HOME" ? t.homeDelivery : type === "STOP_DESK" ? t.stopDesk : t.pickup}
            </label>
          ))}
        </div>
        {deliveryType === "PICKUP" ? (
          <label className="field field-wide">{t.branch}
            <select name="pickupBranchId" value={pickupBranchId} onChange={(event) => setPickupBranchId(event.target.value)} required>
              <option value="">{t.selectBranch}</option>
              {branches.map((branch) => <option value={branch.id} key={branch.id}>{optionName(branch, locale)}{branch.address ? ` · ${branch.address}` : ""}</option>)}
            </select>
          </label>
        ) : (
          <>
            <label className="field">{t.wilaya}
              <select name="wilayaId" value={wilayaId} onChange={(event) => { setWilayaId(event.target.value); setCommuneId(""); setCommunes([]); setOptionsError(false); }} required>
                <option value="">{t.selectWilaya}</option>
                {wilayas.map((area) => <option key={area.id} value={area.id}>{optionName(area, locale)}</option>)}
              </select>
            </label>
            <label className="field">{t.city}
              <select name="communeId" value={communeId} onChange={(event) => setCommuneId(event.target.value)} required disabled={!wilayaId}>
                <option value="">{t.selectCommune}</option>
                {communes.map((commune) => <option key={commune.id} value={commune.id}>{optionName(commune, locale)}</option>)}
              </select>
            </label>
            {deliveryType === "HOME" && (
              <label className="field field-wide">{t.address}
                <textarea name="address" autoComplete="street-address" minLength={5} maxLength={500} required />
              </label>
            )}
          </>
        )}
        {optionsError && <p className="form-error" role="alert">{t.loadingError}</p>}
      </section>
      <section className="form-section">
        <h2>{t.coupon}</h2>
        <label className="field field-wide">{t.coupon}
          <input name="couponCode" maxLength={64} />
        </label>
      </section>
      <p className="required-note">* {t.required} · {t.secureNote}</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="submit" data-testid="place-order" className="button button-dark" disabled={busy || cart.length === 0 || optionsError}>
        {busy ? t.processing : t.placeOrder}
      </button>
    </form>
  );
}

function isCheckoutResult(value: unknown): value is CheckoutResult {
  if (!value || typeof value !== "object" || !("order" in value)) return false;
  const order = value.order;
  return typeof order === "object" && order !== null &&
    "publicCode" in order && typeof order.publicCode === "string" &&
    "totalDzd" in order && typeof order.totalDzd === "number" &&
    "status" in order && typeof order.status === "string";
}

export function TrackingForm({ t }: { t: MessageDictionary }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ publicCode: string; status: string; trackingStatus: string | null; trackingReference: string | null } | null>(null);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/tracking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicCode: String(form.get("publicCode") ?? ""),
          phone: String(form.get("phone") ?? ""),
        }),
      });
      if (!response.ok) {
        setError(t.trackingMismatch);
        return;
      }
      const value: unknown = await response.json();
      if (!isTrackingResult(value)) {
        setError(t.trackingMismatch);
        return;
      }
      setResult(value);
    } catch {
      setError(t.trackingMismatch);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form className="tracking-form" onSubmit={submit}>
        <label className="field">{t.trackingCode}<input name="publicCode" autoComplete="off" minLength={8} maxLength={32} required /></label>
        <label className="field">{t.phone}<input name="phone" type="tel" inputMode="tel" autoComplete="tel" minLength={7} maxLength={24} required /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-dark" type="submit" disabled={busy}>{busy ? t.processing : t.track}</button>
      </form>
      {result && (
        <div className="tracking-result" role="status">
          <strong>{result.publicCode}</strong>
          <p>{t.trackingStatus}: {result.trackingStatus ?? result.status}</p>
          {result.trackingReference && <p>{t.trackingReference}: {result.trackingReference}</p>}
        </div>
      )}
    </>
  );
}

function isTrackingResult(value: unknown): value is { publicCode: string; status: string; trackingStatus: string | null; trackingReference: string | null } {
  if (!value || typeof value !== "object") return false;
  return "publicCode" in value && typeof value.publicCode === "string" &&
    "status" in value && typeof value.status === "string" &&
    "trackingStatus" in value && (typeof value.trackingStatus === "string" || value.trackingStatus === null) &&
    "trackingReference" in value && (typeof value.trackingReference === "string" || value.trackingReference === null);
}

export function ConfirmationResult({ locale, t }: { locale: Locale; t: MessageDictionary }) {
  const raw = useSyncExternalStore(
    (callback) => {
      window.addEventListener("storage", callback);
      return () => window.removeEventListener("storage", callback);
    },
    () => window.sessionStorage.getItem(CHECKOUT_RESULT_KEY) ?? "",
    () => "",
  );
  const order = useMemo(() => {
    try {
      const value: unknown = JSON.parse(raw);
      return isOrderResult(value) ? value : null;
    } catch {
      return null;
    }
  }, [raw]);
  return (
    <div className="confirmation-card">
      <span className="confirmation-check" aria-hidden="true">✓</span>
      <h1>{order ? t.confirmationTitle : t.confirmationMissing}</h1>
      {order ? (
        <>
          <p>{t.orderNumber}: <strong data-testid="confirmation-code">{order.publicCode}</strong></p>
          <p>{t.total}: <strong>{formatPrice(order.totalDzd, locale)}</strong></p>
        </>
      ) : <p>{t.confirmationMissing}</p>}
      <div className="confirmation-actions">
        {order && <a className="button button-dark" href={`/${locale}/tracking`}>{t.trackOrder}</a>}
        <a className="button button-outline" href={`/${locale}`}>{t.continueShopping}</a>
      </div>
    </div>
  );
}

function isOrderResult(value: unknown): value is { publicCode: string; totalDzd: number; status: string } {
  return typeof value === "object" && value !== null &&
    "publicCode" in value && typeof value.publicCode === "string" &&
    "totalDzd" in value && typeof value.totalDzd === "number" &&
    "status" in value && typeof value.status === "string";
}
