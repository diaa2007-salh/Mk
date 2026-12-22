import { listRoles, listStaff } from "@/modules/admin/service";
import { listBranches } from "@/modules/inventory/service";
import { AccessDenied } from "@/components/admin/access-denied";
import { Notice, PageHeader } from "@/components/admin/ui";
import { StaffWorkflow } from "@/components/admin/workflows";
import { hasAccess, requireAdminActor } from "../_lib";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const actor = await requireAdminActor();
  const crossBranch = actor.roleKey === "OWNER" || actor.permissions.includes("branches.cross_access");
  if (!hasAccess(actor, "users", "manage", crossBranch ? null : actor.primaryBranchId)) return <AccessDenied title="Users and roles" />;
  const [staff, roles, allBranches] = await Promise.all([listStaff(), listRoles(), listBranches()]);
  const branches = crossBranch
    ? allBranches
    : allBranches.filter((branch) => branch.id === actor.primaryBranchId);
  return (
    <>
      <PageHeader eyebrow="Organization / Access" title="Users & roles" description="Invite staff and manage role and primary-branch assignments." />
      <Notice>Role or branch changes revoke the affected user sessions through the service. Owner-role assignment is limited to current owners.</Notice>
      <StaffWorkflow
        staff={staff}
        roles={roles.map(({ id, key, name }) => ({ id, key, name }))}
        branches={branches.map(({ id, name }) => ({ id, name }))}
        canAssignOwner={actor.roleKey === "OWNER"}
      />
    </>
  );
}
