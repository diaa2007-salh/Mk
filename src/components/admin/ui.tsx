import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="page-description">{description}</p>
      </div>
      {action && <div className="page-header-actions">{action}</div>}
    </header>
  );
}

export function Notice({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "warning";
}) {
  return <div className={`notice notice-${tone}`} role="note">{children}</div>;
}

export function EmptyState({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return <div className="empty-state"><span className="empty-mark">✳</span><h3>{title}</h3><p>{children}</p></div>;
}

export function ActionLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return <Link className="button button-primary" href={href}>{children}</Link>;
}

export function StatusPill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "green" | "amber" | "red" | "blue" }) {
  return <span className={`status-pill status-${tone}`}>{children}</span>;
}

export function TableFrame({ children }: { children: ReactNode }) {
  return <div className="table-scroll"><table className="admin-table">{children}</table></div>;
}
