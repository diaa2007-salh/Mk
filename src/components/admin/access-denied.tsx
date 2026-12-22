import { EmptyState, PageHeader } from "./ui";

export function AccessDenied({ title = "Access unavailable" }: { title?: string }) {
  return (
    <>
      <PageHeader eyebrow="Permissions" title={title} description="This view is limited to accounts with the required permission and branch scope." />
      <section className="panel"><EmptyState title="You don't have access to this data">Ask an administrator to review your role and branch assignment. No protected records were loaded.</EmptyState></section>
    </>
  );
}
