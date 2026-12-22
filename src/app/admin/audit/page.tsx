import { listAuditEntries } from "@/modules/admin/service";
import { listBranches } from "@/modules/inventory/service";
import { AccessDenied } from "@/components/admin/access-denied";
import { DataTable } from "@/components/admin/data-table";
import { Notice, PageHeader } from "@/components/admin/ui";
import { formatDate, hasAccess, requireAdminActor } from "../_lib";
import Link from "next/link";
import { z } from "zod";

export const dynamic = "force-dynamic";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ branchId?: string; cursor?: string }>;
}) {
  const actor = await requireAdminActor();
  const crossBranch = actor.roleKey === "OWNER" || actor.permissions.includes("branches.cross_access");
  if (!hasAccess(actor, "audit", "read", crossBranch ? null : actor.primaryBranchId)) return <AccessDenied title="Audit log" />;
  const auditFinance = hasAccess(actor, "audit", "finance.read", crossBranch ? null : actor.primaryBranchId);
  const branches = actor.roleKey === "OWNER" ? await listBranches() : [];
  const params = await searchParams;
  const requestedBranch = params.branchId
    ? z.uuid().safeParse(params.branchId)
    : null;
  const branchId =
    actor.roleKey === "OWNER"
      ? requestedBranch?.success ? requestedBranch.data : undefined
      : actor.primaryBranchId;
  const cursor = params.cursor && z.uuid().safeParse(params.cursor).success
    ? params.cursor
    : undefined;
  const logs = await listAuditEntries({ ...(branchId ? { branchId } : {}), ...(cursor ? { cursor } : {}), limit: 100 });
  const nextCursor = logs.length === 100 ? logs.at(-1)?.id : undefined;
  const rows = logs.map((log) => {
    const financeEvent = /finance|settlement|expense|cod/i.test(`${log.action} ${log.entityType}`);
    return {
      id: log.id,
      date: formatDate(log.createdAt),
      actor: log.actor?.fullName ?? "System",
      action: log.action,
      entity: `${log.entityType}${log.entityId ? ` · ${log.entityId.slice(0, 8)}` : ""}`,
      branch: log.branchId?.slice(0, 8) ?? "Global",
      details: financeEvent && !auditFinance ? "Restricted" : JSON.stringify(log.metadata),
      status: log.action,
    };
  });
  return (
    <>
      <PageHeader eyebrow="Organization / Governance" title="Audit log" description="A read-only timeline of recorded administrative and system events." />
      <Notice>Audit entries are immutable. Sensitive financial metadata is hidden unless your role includes finance audit access.</Notice>
      {actor.roleKey === "OWNER" && <form className="toolbar-panel" method="get" action="/admin/audit"><label className="field">Branch scope<select className="form-control" name="branchId" defaultValue={branchId ?? ""}><option value="">All branches</option>{branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label><button className="button button-secondary" type="submit">Apply</button></form>}
      <div className="panel"><div className="panel-heading"><div><h2>Recent audit events</h2><p>Latest 100 events within your permitted branch scope</p></div></div><DataTable rows={rows} searchPlaceholder="Search action, actor or entity…" columns={[
        { key: "date", label: "When" }, { key: "actor", label: "Actor" }, { key: "action", label: "Action" }, { key: "entity", label: "Entity" }, { key: "branch", label: "Branch" }, { key: "details", label: "Details" },
      ]} /></div>
      {nextCursor && <Link className="button button-secondary" href={`/admin/audit?${new URLSearchParams({ ...(branchId ? { branchId } : {}), cursor: nextCursor })}`}>Next page</Link>}
    </>
  );
}
