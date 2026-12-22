"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

const groups = [
  {
    title: "Workspace",
    links: [
      { href: "/admin", label: "Overview", icon: "▦" },
      { href: "/admin/orders", label: "Orders", icon: "▤" },
      { href: "/admin/preparation", label: "Preparation", icon: "◷" },
    ],
  },
  {
    title: "Catalog",
    links: [
      { href: "/admin/products", label: "Products", icon: "◇" },
      { href: "/admin/categories", label: "Categories", icon: "⌘" },
      { href: "/admin/options", label: "Sizes & colors", icon: "◈" },
    ],
  },
  {
    title: "Operations",
    links: [
      { href: "/admin/inventory", label: "Branch inventory", icon: "▧" },
      { href: "/admin/shipping", label: "Shipping rates", icon: "▣" },
      { href: "/admin/customers", label: "Customers", icon: "◎" },
    ],
  },
  {
    title: "Organization",
    links: [
      { href: "/admin/users", label: "Users & roles", icon: "♙" },
      { href: "/admin/audit", label: "Audit log", icon: "≋" },
    ],
  },
];

export function AdminShell({
  roleKey,
  hasBranch,
  children,
}: {
  roleKey: string;
  hasBranch: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const role = roleKey.replaceAll("_", " ");

  return (
    <div className={`admin-shell${collapsed ? " sidebar-collapsed" : ""}`}>
      <button
        className="mobile-menu-toggle"
        type="button"
        aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
        aria-expanded={mobileOpen}
        onClick={() => setMobileOpen((open) => !open)}
      >
        {mobileOpen ? "×" : "☰"}
      </button>
      {mobileOpen && (
        <button
          className="mobile-scrim"
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside className={`admin-sidebar${mobileOpen ? " mobile-open" : ""}`}>
        <Link className="brand-lockup" href="/admin" onClick={() => setMobileOpen(false)}>
          <span className="brand-mark">m</span>
          <span className="brand-copy"><strong>MK Studio</strong><small>CONTROL DESK</small></span>
        </Link>
        <div className="sidebar-scroll">
          {groups.map((group) => (
            <section className="nav-group" key={group.title}>
              <p className="nav-group-title">{group.title}</p>
              {group.links.map((link) => {
                const active =
                  link.href === "/admin"
                    ? pathname === link.href
                    : pathname === link.href || pathname.startsWith(`${link.href}/`);
                return (
                  <Link
                    aria-current={active ? "page" : undefined}
                    className={`nav-link${active ? " active" : ""}`}
                    href={link.href}
                    key={link.href}
                    title={collapsed ? link.label : undefined}
                    onClick={() => setMobileOpen(false)}
                  >
                    <span className="nav-icon" aria-hidden="true">{link.icon}</span>
                    <span className="nav-label">{link.label}</span>
                  </Link>
                );
              })}
            </section>
          ))}
        </div>
        <div className="sidebar-account">
          <span className="account-avatar">{role.slice(0, 1)}</span>
          <span className="account-copy"><strong>{role}</strong><small>{hasBranch ? "Branch access" : "Account access"}</small></span>
          <button
            type="button"
            className="collapse-toggle"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed((value) => !value)}
          >{collapsed ? "›" : "‹"}</button>
        </div>
      </aside>
      <main className="admin-main">
        <div className="admin-topbar">
          <div className="breadcrumb"><span>MK Fashion</span><span className="breadcrumb-slash">/</span><strong>Administration</strong></div>
          <div className="topbar-status"><span className="status-dot" /> Admin workspace <span className="topbar-divider" /> <span className="role-pill">{role}</span></div>
        </div>
        <div className="admin-content">{children}</div>
      </main>
    </div>
  );
}
