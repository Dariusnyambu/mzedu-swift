/** RFC 4180 CSV with formula-injection protection for spreadsheet apps. */
export function toCSV<T extends object>(rows: T[], columns: [key: keyof T | ((r: T) => unknown), header: string][]) {
  const cell = (v: unknown) => {
    let s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = columns.map(([, h]) => cell(h)).join(",");
  const body = rows.map((r) => columns.map(([k]) => cell(typeof k === "function" ? k(r) : (r as Record<string, unknown>)[k as string])).join(","));
  return [head, ...body].join("\r\n");
}

export function downloadCSV(filename: string, csv: string) {
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }); // BOM so Excel reads UTF-8
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
