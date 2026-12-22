"use client";

import { useMemo, useState } from "react";

type Column<T> = {
  key: keyof T;
  label: string;
  render?: (row: T) => React.ReactNode;
};

export function DataTable<T extends Record<string, unknown>>({
  rows,
  columns,
  searchPlaceholder = "Search records…",
}: {
  rows: T[];
  columns: Column<T>[];
  searchPlaceholder?: string;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const filteredRows = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesQuery =
        !normalized ||
        Object.values(row).some((value) =>
          String(value ?? "").toLowerCase().includes(normalized),
        );
      const status = String(row.status ?? "");
      return matchesQuery && (filter === "all" || status === filter);
    });
  }, [filter, query, rows]);
  const statuses = Array.from(
    new Set(rows.map((row) => String(row.status ?? "")).filter(Boolean)),
  );

  return (
    <>
      <div className="toolbar-panel">
        <div className="toolbar">
          <input
            aria-label="Search records"
            className="search-input"
            onChange={(event) => setQuery(event.target.value)}
            placeholder={searchPlaceholder}
            type="search"
            value={query}
          />
          {statuses.length > 0 && (
            <select
              aria-label="Filter by status"
              className="filter-select"
              onChange={(event) => setFilter(event.target.value)}
              value={filter}
            >
              <option value="all">All statuses</option>
              {statuses.map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}
            </select>
          )}
        </div>
        <span className="filter-count">{filteredRows.length} records</span>
      </div>
      <div className="table-scroll">
        <table className="admin-table">
          <thead><tr>{columns.map((column) => <th key={String(column.key)}>{column.label}</th>)}</tr></thead>
          <tbody>
            {filteredRows.map((row, index) => (
              <tr key={String(row.id ?? index)}>
                {columns.map((column) => (
                  <td key={String(column.key)}>
                    {column.render ? column.render(row) : String(row[column.key] ?? "—")}
                  </td>
                ))}
              </tr>
            ))}
            {filteredRows.length === 0 && (
              <tr><td colSpan={columns.length} className="muted">No matching records.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
