"use client";

/* eslint-disable @next/next/no-img-element */

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent, type ReactNode } from "react";

type BranchOption = { id: string; name: string };
type CategoryOption = { id: string; nameFr: string };
type RoleOption = { id: string; key: string; name: string };
type VariantOption = { id: string; sku: string; label: string };
type MutationState = "idle" | "pending" | "success" | "error";

function useJsonMutation() {
  const router = useRouter();
  const [state, setState] = useState<MutationState>("idle");
  async function send(
    endpoint: string,
    payload: unknown,
    method: "POST" | "PATCH" = "POST",
  ) {
    setState("pending");
    try {
      const response = await fetch(endpoint, {
        method,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        setState("error");
        return false;
      }
      await response.json();
      setState("success");
      router.refresh();
      return true;
    } catch {
      setState("error");
      return false;
    }
  }
  return { send, state, pending: state === "pending" };
}

function MutationFeedback({ state }: { state: MutationState }) {
  if (state === "idle" || state === "pending") return null;
  return (
    <p className={`mutation-feedback mutation-${state}`} role="status" aria-live="polite">
      {state === "success" ? "Saved successfully." : "Could not save. Check the fields and your access, then try again."}
    </p>
  );
}

function Field({
  label,
  name,
  type = "text",
  required = false,
  defaultValue,
  options,
  placeholder,
  min,
  value,
  onChange,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  defaultValue?: string | number;
  options?: Array<{ value: string; label: string }>;
  placeholder?: string;
  min?: number;
  value?: string;
  onChange?: (value: string) => void;
}) {
  const generatedId = useId();
  const id = `field-${generatedId}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {options ? (
        <select
          className="form-control"
          {...(value !== undefined
            ? { value }
            : { defaultValue: String(defaultValue ?? "") })}
          id={id}
          name={name}
          onChange={(event) => onChange?.(event.target.value)}
          required={required}
        >
          <option value="">Select…</option>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      ) : type === "textarea" ? (
        <textarea className="form-control" defaultValue={defaultValue} id={id} name={name} placeholder={placeholder} required={required} />
      ) : (
        <input className="form-control" defaultValue={defaultValue} id={id} min={min} name={name} placeholder={placeholder} required={required} type={type} />
      )}
    </div>
  );
}

export function ApiAction({
  endpoint,
  payload,
  label,
  confirmMessage,
}: {
  endpoint: string;
  payload: unknown;
  label: string;
  confirmMessage?: string;
}) {
  const mutation = useJsonMutation();
  return (
    <div className="action-with-feedback">
      <button
        className="button button-secondary"
        disabled={mutation.pending}
        onClick={() => {
          if (!confirmMessage || window.confirm(confirmMessage)) {
            void mutation.send(endpoint, payload);
          }
        }}
        type="button"
      >{mutation.pending ? "Saving…" : label}</button>
      <MutationFeedback state={mutation.state} />
    </div>
  );
}

function WorkflowForm({
  endpoint,
  method = "POST",
  children,
  submitLabel,
  className,
  onSubmit,
  submitDisabled = false,
}: {
  endpoint: string;
  method?: "POST" | "PATCH";
  children: ReactNode;
  submitLabel: string;
  className?: string;
  onSubmit: (formData: FormData) => unknown;
  submitDisabled?: boolean;
}) {
  const mutation = useJsonMutation();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = onSubmit(new FormData(form));
    void mutation.send(endpoint, payload, method);
  }
  return (
    <form className={className ?? "workflow-form"} onSubmit={submit}>
      {children}
      <div className="workflow-submit">
        <button className="button button-primary" data-testid={submitLabel === "Update order" ? "confirm-order" : undefined} disabled={mutation.pending || submitDisabled} type="submit">
          {mutation.pending ? "Saving…" : submitLabel}
        </button>
        <MutationFeedback state={mutation.state} />
      </div>
    </form>
  );
}

function stringValue(data: FormData, key: string): string {
  return String(data.get(key) ?? "").trim();
}

function optionalString(data: FormData, key: string): string | undefined {
  const value = stringValue(data, key);
  return value || undefined;
}

function numberValue(data: FormData, key: string): number {
  return Number(data.get(key));
}

export function OrderWorkflow({
  orderId,
  status,
  fulfillmentBranchId,
  branches,
  canConfirm,
  canCancel,
  canPrepare,
  canShip,
  canManage,
}: {
  orderId: string;
  status: string;
  fulfillmentBranchId: string | null;
  branches: BranchOption[];
  canConfirm: boolean;
  canCancel: boolean;
  canPrepare: boolean;
  canShip: boolean;
  canManage: boolean;
}) {
  const [selectedStatus, setSelectedStatus] = useState("");
  const transitionOptions: Array<{ status: string; label: string; allowed: boolean }> = {
    NEW: [
      { status: "CONFIRMED", label: "Confirm order", allowed: canConfirm },
      { status: "NO_ANSWER", label: "Mark no answer", allowed: canManage },
      { status: "CANCELLED", label: "Cancel order", allowed: canCancel },
    ],
    NO_ANSWER: [
      { status: "CONFIRMED", label: "Confirm order", allowed: canConfirm },
      { status: "CANCELLED", label: "Cancel order", allowed: canCancel },
    ],
    CONFIRMED: [
      { status: "PREPARING", label: "Start preparation", allowed: canPrepare },
      { status: "CANCELLED", label: "Cancel order", allowed: canCancel },
    ],
    PREPARING: [{ status: "READY_TO_SHIP", label: "Mark ready to ship", allowed: canPrepare }],
    READY_TO_SHIP: [{ status: "SHIPPED", label: "Hand over to courier", allowed: canShip }],
    SHIPPED: [{ status: "OUT_FOR_DELIVERY", label: "Mark out for delivery", allowed: canShip }],
    OUT_FOR_DELIVERY: [
      { status: "DELIVERED", label: "Mark delivered", allowed: canShip },
      { status: "RETURNED", label: "Mark returned", allowed: canShip },
    ],
  }[status] ?? [];
  const options = transitionOptions.filter((option) => option.allowed);

  return (
    <div className="workflow-stack">
      {options.length > 0 && (
        <WorkflowForm
          endpoint="/api/admin/orders/status"
          submitLabel="Update order"
          onSubmit={(data) => {
            const toStatus = stringValue(data, "toStatus");
            return {
              orderId,
              toStatus,
              ...(toStatus === "CONFIRMED" ? { fulfillmentBranchId: stringValue(data, "fulfillmentBranchId") } : {}),
              ...(optionalString(data, "note") ? { note: optionalString(data, "note") } : {}),
            };
          }}
        >
          <Field label="Next status" name="toStatus" options={options.map((option) => ({ value: option.status, label: option.label }))} required value={selectedStatus} onChange={setSelectedStatus} />
          {options.some((option) => option.status === "CONFIRMED") && (
            <Field label="Fulfillment branch (required to confirm)" name="fulfillmentBranchId" options={branches.map((branch) => ({ value: branch.id, label: branch.name }))} defaultValue={fulfillmentBranchId ?? ""} required={selectedStatus === "CONFIRMED"} />
          )}
          <Field label="Status note (optional)" name="note" placeholder="Add context to the timeline" />
        </WorkflowForm>
      )}
      {canManage && (
        <>
          <WorkflowForm
            endpoint="/api/admin/orders/calls"
            submitLabel="Log call attempt"
            onSubmit={(data) => ({
              kind: "call",
              orderId,
              result: stringValue(data, "result"),
              ...(optionalString(data, "note") ? { note: optionalString(data, "note") } : {}),
            })}
          >
            <Field label="Call result" name="result" options={[
              { value: "ANSWERED", label: "Answered" },
              { value: "NO_ANSWER", label: "No answer" },
              { value: "BUSY", label: "Busy" },
              { value: "CALLBACK", label: "Callback requested" },
            ]} required />
            <Field label="Call note (optional)" name="note" placeholder="Short contact summary" />
          </WorkflowForm>
          <WorkflowForm
            endpoint="/api/admin/orders/calls"
            submitLabel="Add note"
            onSubmit={(data) => ({ kind: "note", orderId, note: stringValue(data, "note") })}
          >
            <Field label="Internal order note" name="note" required placeholder="Add a note to the order timeline" />
          </WorkflowForm>
        </>
      )}
    </div>
  );
}

export function ProductCreateForm({ categories }: { categories: CategoryOption[] }) {
  return (
    <WorkflowForm
      endpoint="/api/admin/products"
      submitLabel="Create product"
      onSubmit={(data) => ({
        slug: stringValue(data, "slug"),
        nameFr: stringValue(data, "nameFr"),
        nameAr: stringValue(data, "nameAr"),
        descriptionFr: optionalString(data, "descriptionFr"),
        descriptionAr: optionalString(data, "descriptionAr"),
        ...(optionalString(data, "categoryId") ? { categoryId: stringValue(data, "categoryId") } : {}),
        variants: [{
          sku: stringValue(data, "sku"),
          size: optionalString(data, "size"),
          color: optionalString(data, "color"),
          colorCode: optionalString(data, "colorCode"),
          priceDzd: numberValue(data, "priceDzd"),
          costDzd: numberValue(data, "costDzd"),
        }],
      })}
    >
      <div className="form-grid">
        <Field label="Name (French)" name="nameFr" required />
        <Field label="Name (Arabic)" name="nameAr" required />
        <Field label="Slug" name="slug" required placeholder="linen-jacket" />
        <Field label="Category" name="categoryId" options={categories.map((category) => ({ value: category.id, label: category.nameFr }))} />
        <Field label="Description (French)" name="descriptionFr" type="textarea" />
        <Field label="Description (Arabic)" name="descriptionAr" type="textarea" />
        <Field label="SKU" name="sku" required />
        <Field label="Size" name="size" />
        <Field label="Color" name="color" />
        <Field label="Color code" name="colorCode" />
        <Field label="Price (DZD)" name="priceDzd" type="number" min={0} required />
        <Field label="Cost (DZD)" name="costDzd" type="number" min={0} required />
      </div>
    </WorkflowForm>
  );
}

export function ProductEditForm({
  product,
  categories,
}: {
  product: {
    id: string;
    nameFr: string;
    nameAr: string;
    slug: string;
    isActive: boolean;
    descriptionFr: string | null;
    descriptionAr: string | null;
    categoryId: string | null;
  };
  categories: CategoryOption[];
}) {
  return (
    <WorkflowForm
      endpoint="/api/admin/products/update"
      submitLabel="Save product details"
      onSubmit={(data) => ({
        id: product.id,
        nameFr: stringValue(data, "nameFr"),
        nameAr: stringValue(data, "nameAr"),
        slug: stringValue(data, "slug"),
        isActive: stringValue(data, "isActive") === "true",
        descriptionFr: stringValue(data, "descriptionFr"),
        descriptionAr: stringValue(data, "descriptionAr"),
        categoryId: optionalString(data, "categoryId") ?? null,
      })}
    >
      <div className="form-grid">
        <Field label="Name (French)" name="nameFr" required defaultValue={product.nameFr} />
        <Field label="Name (Arabic)" name="nameAr" required defaultValue={product.nameAr} />
        <Field label="Slug" name="slug" required defaultValue={product.slug} />
        <Field label="Description (French)" name="descriptionFr" type="textarea" defaultValue={product.descriptionFr ?? ""} />
        <Field label="Description (Arabic)" name="descriptionAr" type="textarea" defaultValue={product.descriptionAr ?? ""} />
        <Field label="Category" name="categoryId" defaultValue={product.categoryId ?? ""} options={categories.map((category) => ({ value: category.id, label: category.nameFr }))} />
        <Field label="Availability" name="isActive" defaultValue={product.isActive ? "true" : "false"} options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} required />
      </div>
    </WorkflowForm>
  );
}

type MeasurementRow = {
  size: string;
  chestCm?: number;
  waistCm?: number;
  hipCm?: number;
  lengthCm?: number;
};

function measurementRows(value: unknown): MeasurementRow[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null || !("size" in entry) || typeof entry.size !== "string") {
      return [];
    }
    const row: MeasurementRow = { size: entry.size };
    for (const key of ["chestCm", "waistCm", "hipCm", "lengthCm"] as const) {
      if (key in entry && typeof entry[key] === "number" && Number.isFinite(entry[key])) {
        row[key] = entry[key];
      }
    }
    return [row];
  });
}

export function ProductSizeChartEditor({
  productId,
  initialValue,
}: {
  productId: string;
  initialValue: unknown;
}) {
  const [rows, setRows] = useState(() => measurementRows(initialValue));
  return (
    <WorkflowForm
      endpoint="/api/admin/products/update"
      submitLabel="Save size chart"
      onSubmit={() => ({ id: productId, sizeChart: rows })}
      submitDisabled={rows.some((row) => !row.size.trim())}
    >
      <div className="variant-editor-list">
        {rows.map((row, index) => (
          <div className="form-grid" key={`${row.size}-${index}`}>
            <label className="field">Size
              <input className="form-control" required value={row.size} onChange={(event) => setRows((current) => current.map((item, rowIndex) => rowIndex === index ? { ...item, size: event.target.value } : item))} />
            </label>
            {(["chestCm", "waistCm", "hipCm", "lengthCm"] as const).map((field) => (
              <label className="field" key={field}>{field.replace("Cm", " (cm)")}
                <input className="form-control" type="number" min="0.1" max="300" step="0.1" value={row[field] ?? ""} onChange={(event) => {
                  const raw = event.target.value;
                  setRows((current) => current.map((item, rowIndex) => rowIndex === index ? { ...item, [field]: raw ? Number(raw) : undefined } : item));
                }} />
              </label>
            ))}
            <button className="button button-secondary" type="button" onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}>Remove size</button>
          </div>
        ))}
      </div>
      <button className="button button-secondary" type="button" onClick={() => setRows((current) => [...current, { size: "" }])}>Add size row</button>
    </WorkflowForm>
  );
}

export function ProductImageManager({
  productId,
  images,
  colors,
}: {
  productId: string;
  images: Array<{ id: string; url: string; altAr: string | null; altFr: string | null; colorCode: string | null }>;
  colors: Array<{ value: string; label: string }>;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<MutationState>("idle");
  const [error, setError] = useState("");

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setState("pending");
    setError("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    form.set("productId", productId);
    try {
      const response = await fetch("/api/admin/products/images", {
        method: "POST",
        credentials: "same-origin",
        body: form,
      });
      if (!response.ok) throw new Error("Upload failed");
      formElement.reset();
      setFile(null);
      setState("success");
      router.refresh();
    } catch {
      setState("error");
      setError("Image could not be saved. Check storage configuration and try again.");
    }
  }

  async function remove(imageId: string) {
    if (!window.confirm("Delete this product image?")) return;
    setState("pending");
    setError("");
    try {
      const response = await fetch("/api/admin/products/images", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageId }),
      });
      if (!response.ok) throw new Error("Delete failed");
      setState("success");
      router.refresh();
    } catch {
      setState("error");
      setError("Image could not be deleted. Try again.");
    }
  }

  return (
    <div className="workflow-stack">
      {images.length > 0 && <div className="option-chips">{images.map((image) => (
        <div className="option-chip" key={image.id}>
          <img src={image.url} alt={image.altFr ?? ""} width="72" height="72" />
          <span>{image.colorCode ?? "All colors"}</span>
          <button className="text-button" type="button" disabled={state === "pending"} onClick={() => void remove(image.id)}>Delete</button>
        </div>
      ))}</div>}
      <form className="workflow-form" onSubmit={(event) => void upload(event)}>
        <div className="form-grid">
          <label className="field">Image (JPEG, PNG or WebP; up to 5 MB)
            <input className="form-control" type="file" name="file" accept="image/jpeg,image/png,image/webp" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
          <Field label="Product color" name="colorCode" options={colors.map((color) => ({ value: color.value, label: color.label }))} />
          <Field label="Arabic alt text" name="altAr" />
          <Field label="French alt text" name="altFr" />
        </div>
        <div className="workflow-submit">
          <button className="button button-primary" type="submit" disabled={!file || state === "pending"}>{state === "pending" ? "Saving…" : "Upload image"}</button>
          {state === "success" && <MutationFeedback state={state} />}
          {error && <p className="mutation-feedback mutation-error" role="alert">{error}</p>}
        </div>
      </form>
    </div>
  );
}

export function VariantCreateForm({
  productId,
  canManageCost,
}: {
  productId: string;
  canManageCost: boolean;
}) {
  if (!canManageCost) {
    return <p className="muted">Finance-management permission is required to create a variant with cost data.</p>;
  }
  return (
    <WorkflowForm
      endpoint="/api/admin/variants"
      submitLabel="Create variant"
      onSubmit={(data) => ({
        productId,
        sku: stringValue(data, "sku"),
        size: optionalString(data, "size"),
        color: optionalString(data, "color"),
        colorCode: optionalString(data, "colorCode"),
        priceDzd: numberValue(data, "priceDzd"),
        costDzd: numberValue(data, "costDzd"),
      })}
    >
      <div className="form-grid">
        <Field label="SKU" name="sku" required />
        <Field label="Size" name="size" />
        <Field label="Color name" name="color" />
        <Field label="Color code" name="colorCode" />
        <Field label="Price (DZD)" name="priceDzd" type="number" min={0} required />
        {canManageCost && <Field label="Cost (DZD)" name="costDzd" type="number" min={0} required />}
      </div>
    </WorkflowForm>
  );
}

export function VariantEditForm({
  variants,
  canReadCost,
}: {
  variants: Array<{ id: string; sku: string; size: string | null; color: string | null; colorCode: string | null; priceDzd: number; costDzd?: number | null; isActive: boolean }>;
  canReadCost: boolean;
}) {
  return (
    <div className="variant-editor-list">
      {variants.map((variant) => (
        <div className="variant-editor" key={variant.id}>
          <WorkflowForm
            endpoint="/api/admin/variants/update"
            submitLabel="Save variant"
            onSubmit={(data) => ({
              id: variant.id,
              sku: stringValue(data, "sku"),
              size: optionalString(data, "size") ?? null,
              color: optionalString(data, "color") ?? null,
              colorCode: optionalString(data, "colorCode") ?? null,
              priceDzd: numberValue(data, "priceDzd"),
              isActive: stringValue(data, "isActive") === "true",
              ...(canReadCost ? { costDzd: numberValue(data, "costDzd") } : {}),
            })}
          >
            <div className="form-grid">
              <Field label="SKU" name="sku" required defaultValue={variant.sku} />
              <Field label="Size" name="size" defaultValue={variant.size ?? ""} />
              <Field label="Color" name="color" defaultValue={variant.color ?? ""} />
              <Field label="Color code" name="colorCode" defaultValue={variant.colorCode ?? ""} />
              <Field label="Price (DZD)" name="priceDzd" type="number" min={0} required defaultValue={variant.priceDzd} />
              {canReadCost && <Field label="Cost (DZD)" name="costDzd" type="number" min={0} required defaultValue={variant.costDzd ?? 0} />}
              <Field label="Availability" name="isActive" defaultValue={variant.isActive ? "true" : "false"} options={[{ value: "true", label: "Active" }, { value: "false", label: "Archived" }]} required />
            </div>
          </WorkflowForm>
          <ApiAction endpoint="/api/admin/variants/archive" payload={{ id: variant.id }} label="Archive variant" confirmMessage="Archive this variant?" />
        </div>
      ))}
    </div>
  );
}

export function CategoryManager({
  categories,
}: {
  categories: Array<{ id: string; slug: string; nameAr: string; nameFr: string; sortOrder: number; isActive: boolean }>;
}) {
  const categoryOptions = categories.map((category) => ({ value: category.id, label: category.nameFr }));
  return (
    <div className="category-manager">
      <section className="panel">
        <div className="panel-heading"><div><h2>Create category</h2><p>Names and slug are required by the catalog service</p></div></div>
        <div className="panel-body">
          <WorkflowForm
            endpoint="/api/admin/categories"
            submitLabel="Create category"
            onSubmit={(data) => ({
              slug: stringValue(data, "slug"),
              nameFr: stringValue(data, "nameFr"),
              nameAr: stringValue(data, "nameAr"),
              parentId: optionalString(data, "parentId") ?? null,
              sortOrder: numberValue(data, "sortOrder") || 0,
            })}
          >
            <div className="form-grid">
              <Field label="Name (French)" name="nameFr" required />
              <Field label="Name (Arabic)" name="nameAr" required />
              <Field label="Slug" name="slug" required />
              <Field label="Parent category" name="parentId" options={categoryOptions} />
              <Field label="Sort order" name="sortOrder" type="number" min={0} defaultValue={0} />
            </div>
          </WorkflowForm>
        </div>
      </section>
      <div className="category-edit-list">
        {categories.map((category) => (
          <section className="panel" key={category.id}>
            <div className="panel-heading"><div><h2>{category.nameFr}</h2><p>{category.slug}</p></div><ApiAction endpoint="/api/admin/categories/archive" payload={{ id: category.id }} label="Archive" confirmMessage="Archive this category?" /></div>
            <div className="panel-body">
              <WorkflowForm
                endpoint="/api/admin/categories"
                method="PATCH"
                submitLabel="Save category"
                onSubmit={(data) => ({
                  id: category.id,
                  slug: stringValue(data, "slug"),
                  nameFr: stringValue(data, "nameFr"),
                  nameAr: stringValue(data, "nameAr"),
                  sortOrder: numberValue(data, "sortOrder"),
                  isActive: stringValue(data, "isActive") === "true",
                })}
              >
                <div className="form-grid">
                  <Field label="Name (French)" name="nameFr" required defaultValue={category.nameFr} />
                  <Field label="Name (Arabic)" name="nameAr" required defaultValue={category.nameAr} />
                  <Field label="Slug" name="slug" required defaultValue={category.slug} />
                  <Field label="Sort order" name="sortOrder" type="number" min={0} defaultValue={category.sortOrder} />
                  <Field label="Availability" name="isActive" defaultValue={category.isActive ? "true" : "false"} options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} required />
                </div>
              </WorkflowForm>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

export function ShippingRateManager({
  wilayas,
  communes,
  rates = [],
}: {
  wilayas: Array<{ id: string; nameAr: string; nameFr: string }>;
  communes: Array<{ id: string; wilayaId: string; nameAr: string; nameFr: string }>;
  rates?: Array<{ id: string; wilayaId: string; communeId: string | null; deliveryType: string; priceDzd: number }>;
}) {
  const [wilayaId, setWilayaId] = useState("");
  const visibleCommunes = communes.filter((commune) => commune.wilayaId === wilayaId);
  return (
    <section className="panel">
      <div className="panel-heading"><div><h2>Add or update shipping rate</h2><p>Leave commune blank for a wilaya-wide fallback</p></div></div>
      <div className="panel-body">
        <WorkflowForm
          endpoint="/api/admin/shipping"
          submitLabel="Save shipping rate"
          onSubmit={(data) => ({
            ...(optionalString(data, "id") ? { id: stringValue(data, "id") } : {}),
            wilayaId: stringValue(data, "wilayaId"),
            communeId: optionalString(data, "communeId") ?? null,
            deliveryType: stringValue(data, "deliveryType"),
            priceDzd: numberValue(data, "priceDzd"),
            estimatedDaysMin: optionalString(data, "estimatedDaysMin") ? numberValue(data, "estimatedDaysMin") : null,
            estimatedDaysMax: optionalString(data, "estimatedDaysMax") ? numberValue(data, "estimatedDaysMax") : null,
            isActive: stringValue(data, "isActive") === "true",
          })}
        >
          <div className="form-grid">
            <Field label="Existing rate (optional)" name="id" options={rates.map((rate) => ({ value: rate.id, label: `${rate.deliveryType} · ${rate.priceDzd} DZD · ${rate.wilayaId}` }))} />
            <Field label="Wilaya" name="wilayaId" required options={wilayas.map((wilaya) => ({ value: wilaya.id, label: wilaya.nameFr }))} value={wilayaId} onChange={setWilayaId} />
            <Field label="Commune" name="communeId" options={visibleCommunes.map((commune) => ({ value: commune.id, label: commune.nameFr }))} />
            <Field label="Delivery method" name="deliveryType" required options={[{ value: "HOME", label: "Home" }, { value: "STOP_DESK", label: "Stop desk" }]} />
            <Field label="Price (DZD)" name="priceDzd" type="number" min={0} required />
            <Field label="Minimum days" name="estimatedDaysMin" type="number" min={0} />
            <Field label="Maximum days" name="estimatedDaysMax" type="number" min={0} />
            <Field label="Availability" name="isActive" required defaultValue="true" options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} />
          </div>
        </WorkflowForm>
      </div>
    </section>
  );
}

export function InventoryActions({
  branches,
  variants,
  canAdjust,
  canTransfer,
}: {
  branches: BranchOption[];
  variants: VariantOption[];
  canAdjust: boolean;
  canTransfer: boolean;
}) {
  const branchOptions = branches.map((branch) => ({ value: branch.id, label: branch.name }));
  const variantOptions = variants.map((variant) => ({ value: variant.id, label: variant.label }));
  return (
    <>
      {canAdjust && (
        <section className="panel inventory-section">
          <div className="panel-heading"><div><h2>Stock adjustment</h2><p>Record an exact signed delta with a required reason</p></div></div>
          <div className="panel-body">
            <WorkflowForm endpoint="/api/admin/inventory" submitLabel="Apply adjustment" onSubmit={(data) => ({
              branchId: stringValue(data, "branchId"),
              variantId: stringValue(data, "variantId"),
              delta: numberValue(data, "delta"),
              reason: stringValue(data, "reason"),
            })}>
              <div className="form-grid">
                <Field label="Branch" name="branchId" options={branchOptions} required />
                <Field label="Variant" name="variantId" options={variantOptions} required />
                <Field label="Signed quantity change" name="delta" type="number" required />
                <Field label="Reason" name="reason" required placeholder="At least 3 characters" />
              </div>
            </WorkflowForm>
          </div>
        </section>
      )}
      {canAdjust && (
        <StocktakeForm branches={branches} variants={variants} />
      )}
      {canTransfer && (
        <TransferForm branches={branches} variants={variants} />
      )}
    </>
  );
}

function StocktakeForm({ branches, variants }: { branches: BranchOption[]; variants: VariantOption[] }) {
  const [counts, setCounts] = useState<Array<{ variantId: string; countedQuantity: number }>>([]);
  return (
    <section className="panel inventory-section">
      <div className="panel-heading"><div><h2>Stocktake</h2><p>Count one or more variants and reconcile them to on-hand quantities</p></div></div>
      <div className="panel-body">
        <WorkflowForm endpoint="/api/admin/inventory/stocktake" submitLabel="Complete stocktake" submitDisabled={counts.length === 0} onSubmit={(data) => ({
          branchId: stringValue(data, "branchId"),
          reason: stringValue(data, "reason"),
          counts,
        })}>
          <div className="form-grid">
            <Field label="Branch" name="branchId" options={branches.map((branch) => ({ value: branch.id, label: branch.name }))} required />
            <Field label="Stocktake reason" name="reason" required />
            <Field label="Variant to count" name="countVariant" options={variants.map((variant) => ({ value: variant.id, label: variant.label }))} required />
            <Field label="Counted quantity" name="countedQuantity" type="number" min={0} required />
          </div>
          <button className="button button-secondary" type="button" onClick={(event) => {
            const form = event.currentTarget.form;
            if (!form) return;
            const variantId = String(new FormData(form).get("countVariant") ?? "");
            const countedQuantity = Number(new FormData(form).get("countedQuantity"));
            if (!variantId || !Number.isInteger(countedQuantity) || countedQuantity < 0 || counts.some((count) => count.variantId === variantId)) return;
            setCounts((current) => [...current, { variantId, countedQuantity }]);
          }}>Add counted variant</button>
          {counts.length > 0 && <ul className="counted-list">{counts.map((count) => <li key={count.variantId}>{variants.find((variant) => variant.id === count.variantId)?.label}: {count.countedQuantity}<button className="text-button" type="button" onClick={() => setCounts((current) => current.filter((entry) => entry.variantId !== count.variantId))}>Remove</button></li>)}</ul>}
          {counts.map((count) => <input key={count.variantId} name={`count-${count.variantId}`} type="hidden" value={count.countedQuantity} />)}
        </WorkflowForm>
        {counts.length === 0 && <p className="muted">Add at least one counted variant before submitting.</p>}
      </div>
    </section>
  );
}

function TransferForm({ branches, variants }: { branches: BranchOption[]; variants: VariantOption[] }) {
  return (
    <section className="panel inventory-section">
      <div className="panel-heading"><div><h2>Create branch transfer</h2><p>Source and destination must differ; dispatch and receipt are tracked separately</p></div></div>
      <div className="panel-body">
        <WorkflowForm endpoint="/api/admin/inventory/transfers" submitLabel="Create transfer" onSubmit={(data) => ({
          fromBranchId: stringValue(data, "fromBranchId"),
          toBranchId: stringValue(data, "toBranchId"),
          notes: optionalString(data, "notes"),
          items: [{ variantId: stringValue(data, "variantId"), quantity: numberValue(data, "quantity") }],
        })}>
          <div className="form-grid">
            <Field label="From branch" name="fromBranchId" options={branches.map((branch) => ({ value: branch.id, label: branch.name }))} required />
            <Field label="To branch" name="toBranchId" options={branches.map((branch) => ({ value: branch.id, label: branch.name }))} required />
            <Field label="Variant" name="variantId" options={variants.map((variant) => ({ value: variant.id, label: variant.label }))} required />
            <Field label="Quantity" name="quantity" type="number" min={1} required />
            <Field label="Notes" name="notes" />
          </div>
        </WorkflowForm>
      </div>
    </section>
  );
}

export function StaffWorkflow({
  staff,
  roles,
  branches,
  canAssignOwner,
}: {
  staff: Array<{ id: string; fullName: string; email: string; isActive: boolean; primaryBranchId: string | null; lastLoginAt: Date | null; role: { id: string; key: string; name: string } }>;
  roles: RoleOption[];
  branches: BranchOption[];
  canAssignOwner: boolean;
}) {
  const visibleRoles = roles.filter((role) => canAssignOwner || role.key !== "OWNER");
  const roleOptions = visibleRoles.map((role) => ({ value: role.id, label: role.name }));
  const branchOptions = branches.map((branch) => ({ value: branch.id, label: branch.name }));
  return (
    <div className="staff-workflow">
      <section className="panel">
        <div className="panel-heading"><div><h2>Invite team member</h2><p>Creates an account and establishes a primary branch</p></div></div>
        <div className="panel-body">
          <WorkflowForm endpoint="/api/admin/staff" submitLabel="Create account" onSubmit={(data) => ({
            fullName: stringValue(data, "fullName"),
            email: stringValue(data, "email"),
            password: stringValue(data, "password"),
            roleId: stringValue(data, "roleId"),
            primaryBranchId: optionalString(data, "primaryBranchId") ?? null,
          })}>
            <div className="form-grid">
              <Field label="Full name" name="fullName" required />
              <Field label="Email" name="email" type="email" required />
              <Field label="Temporary password (12+ characters)" name="password" type="password" required />
              <Field label="Role" name="roleId" options={roleOptions} required />
              <Field label="Primary branch" name="primaryBranchId" options={branchOptions} required={!canAssignOwner} />
            </div>
          </WorkflowForm>
        </div>
      </section>
      <div className="staff-edit-list">
        {staff.map((member) => (
          <section className="panel" key={member.id}>
            <div className="panel-heading"><div><h2>{member.fullName}</h2><p>{member.email}</p></div><span className={`status-pill status-${member.isActive ? "green" : "red"}`}>{member.isActive ? "Active" : "Inactive"}</span></div>
            <div className="panel-body">
              <WorkflowForm endpoint="/api/admin/staff" method="PATCH" submitLabel="Save role & branch" onSubmit={(data) => ({
                userId: member.id,
                fullName: stringValue(data, "fullName"),
                roleId: stringValue(data, "roleId"),
                primaryBranchId: optionalString(data, "primaryBranchId") ?? null,
                isActive: stringValue(data, "isActive") === "true",
              })}>
                <div className="form-grid">
                  <Field label="Full name" name="fullName" required defaultValue={member.fullName} />
                  <Field label="Role" name="roleId" defaultValue={member.role.id} options={roleOptions} required />
                  <Field label="Primary branch" name="primaryBranchId" defaultValue={member.primaryBranchId ?? ""} options={branchOptions} required={!canAssignOwner} />
                  <Field label="Account status" name="isActive" defaultValue={member.isActive ? "true" : "false"} options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} required />
                </div>
              </WorkflowForm>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
