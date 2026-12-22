import { prisma } from "@/lib/db/prisma";
import { listProductsForAdmin } from "@/modules/catalog/service";
import { listBranchInventory, listBranches, listStockMovements } from "@/modules/inventory/service";
import { AccessDenied } from "@/components/admin/access-denied";
import { DataTable } from "@/components/admin/data-table";
import { Notice, PageHeader, StatusPill } from "@/components/admin/ui";
import { ApiAction, InventoryActions } from "@/components/admin/workflows";
import { formatDate, hasAccess, requireAdminActor } from "../_lib";

export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const actor = await requireAdminActor();
  const crossBranch = actor.roleKey === "OWNER" || actor.permissions.includes("branches.cross_access");
  if (!hasAccess(actor, "inventory", "read", crossBranch ? null : actor.primaryBranchId)) return <AccessDenied title="Branch inventory" />;
  const canAdjust = hasAccess(actor, "inventory", "adjust", crossBranch ? null : actor.primaryBranchId);
  const canTransfer = hasAccess(actor, "inventory", "transfer", crossBranch ? null : actor.primaryBranchId) && crossBranch;
  const allBranches = await listBranches();
  const branches = crossBranch
    ? allBranches
    : allBranches.filter((branch) => branch.id === actor.primaryBranchId);
  const branchData = await Promise.all(branches.map(async (branch) => ({
    branch,
    levels: await listBranchInventory(branch.id),
    movements: await listStockMovements({ branchId: branch.id, limit: 100 }),
  })));
  const [products, transfers] = await Promise.all([
    listProductsForAdmin(),
    prisma.stockTransfer.findMany({
      where: {
        deletedAt: null,
        ...(crossBranch
          ? {}
          : actor.primaryBranchId
            ? { OR: [{ fromBranchId: actor.primaryBranchId }, { toBranchId: actor.primaryBranchId }] }
            : { id: "00000000-0000-0000-0000-000000000000" }),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        code: true,
        status: true,
        createdAt: true,
        fromBranchId: true,
        toBranchId: true,
        fromBranch: { select: { name: true } },
        toBranch: { select: { name: true } },
        items: { select: { quantity: true } },
      },
    }),
  ]);
  const levelRows = branchData.flatMap(({ branch, levels }) =>
    levels.map((level) => ({
      id: `${branch.id}-${level.id}`,
      product: level.variant.product.nameFr,
      sku: level.variant.sku,
      option: [level.variant.size, level.variant.color].filter(Boolean).join(" / ") || "—",
      quantity: level.quantity,
      branch: branch.name,
      updated: formatDate(level.updatedAt),
      status: level.quantity <= 3 ? "Low stock" : "In stock",
    })),
  );
  const movementRows = branchData.flatMap(({ branch, movements }) =>
    movements.map((movement) => ({
      id: movement.id,
      date: formatDate(movement.createdAt),
      sku: movement.variant.sku,
      option: [movement.variant.size, movement.variant.color].filter(Boolean).join(" / ") || "—",
      type: movement.type,
      quantity: movement.quantity > 0 ? `+${movement.quantity}` : String(movement.quantity),
      reason: movement.reason,
      branch: branch.name,
    })),
  );
  const transferRows = transfers.map((transfer) => ({
    id: transfer.id,
    code: transfer.code,
    status: transfer.status,
    route: `${transfer.fromBranch.name} → ${transfer.toBranch.name}`,
    units: transfer.items.reduce((sum, item) => sum + item.quantity, 0),
    created: formatDate(transfer.createdAt),
    action: "",
    canDispatch: hasAccess(actor, "inventory", "transfer", transfer.fromBranchId),
    canReceive: hasAccess(actor, "inventory", "transfer", transfer.toBranchId),
  }));
  const variants = products.flatMap((product) => product.variants.filter((variant) => variant.isActive).map((variant) => ({
    id: variant.id,
    sku: variant.sku,
    label: `${product.nameFr} · ${variant.sku}${variant.size ? ` · ${variant.size}` : ""}${variant.color ? ` · ${variant.color}` : ""}`,
  })));
  return (
    <>
      <PageHeader eyebrow="Operations / Stock control" title="Branch inventory" description="Monitor on-hand stock, review movement history and track inter-branch transfers." />
      <Notice>Adjustments, stocktakes and transfer status changes are committed through the inventory API. Each request is checked again for branch permission.</Notice>
      <nav className="inventory-tabs" aria-label="Inventory sections"><a href="#on-hand">On hand</a><a href="#movements">Movements</a><a href="#transfers">Transfers</a><a href="#adjustment">Adjustment & stocktake</a></nav>
      <section id="on-hand" className="panel inventory-section"><div className="panel-heading"><div><h2>On-hand stock</h2><p>{levelRows.length} variant/branch balances</p></div></div><DataTable rows={levelRows} searchPlaceholder="Search product or SKU…" columns={[
        { key: "product", label: "Product" }, { key: "sku", label: "SKU" }, { key: "option", label: "Option" }, { key: "quantity", label: "On hand" }, { key: "branch", label: "Branch" }, { key: "updated", label: "Updated" },
        { key: "status", label: "Stock", render: (row) => <StatusPill tone={row.status === "Low stock" ? "amber" : "green"}>{row.status}</StatusPill> },
      ]} /></section>
      <section id="movements" className="panel inventory-section"><div className="panel-heading"><div><h2>Movement history</h2><p>Receipts, sales, returns, adjustments and reservations</p></div></div><DataTable rows={movementRows} searchPlaceholder="Search SKU or reason…" columns={[
        { key: "date", label: "Date" }, { key: "sku", label: "SKU" }, { key: "option", label: "Option" }, { key: "type", label: "Movement" }, { key: "quantity", label: "Quantity" }, { key: "reason", label: "Reason" }, { key: "branch", label: "Branch" },
      ]} /></section>
      <section id="transfers" className="panel inventory-section"><div className="panel-heading"><div><h2>Branch transfers</h2><p>Track pending, in-transit and received stock</p></div></div><DataTable rows={transferRows} searchPlaceholder="Search transfer…" columns={[
        { key: "code", label: "Transfer" }, { key: "route", label: "From → to" }, { key: "units", label: "Units" }, { key: "status", label: "Status" }, { key: "created", label: "Created" },
        { key: "action", label: "Next step", render: (row) => row.status === "DRAFT" && row.canDispatch
          ? <div className="transfer-actions"><ApiAction endpoint="/api/admin/inventory/transfers/status" payload={{ transferId: row.id, action: "DISPATCH" }} label="Dispatch" /><ApiAction endpoint="/api/admin/inventory/transfers/status" payload={{ transferId: row.id, action: "CANCEL" }} label="Cancel" confirmMessage="Cancel this draft transfer?" /></div>
          : row.status === "IN_TRANSIT" && row.canReceive
            ? <ApiAction endpoint="/api/admin/inventory/transfers/status" payload={{ transferId: row.id, action: "RECEIVE" }} label="Receive" confirmMessage="Confirm transfer receipt?" />
            : "—" },
      ]} /></section>
      <InventoryActions
        branches={branches.map(({ id, name }) => ({ id, name }))}
        variants={variants}
        canAdjust={canAdjust}
        canTransfer={canTransfer}
      />
    </>
  );
}
