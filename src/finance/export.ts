/** Exportação de relatórios (CSV para Excel e PDF). Só corre no browser. */
import { formatDate, todayISO } from "./format";

const clean = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");

/** Número em formato português para Excel: 1234,56 */
export const csvNumber = (n: number) => n.toFixed(2).replace(".", ",");

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = [headers, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
  const blob = new Blob(["\ufeff" + body], { type: "text/csv;charset=utf-8" });
  triggerDownload(blob, filename);
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface PdfTable {
  title?: string | undefined;
  head: string[];
  body: string[][];
  /** Índices de colunas alinhadas à direita (valores). */
  right?: number[] | undefined;
}

export async function exportPDF(opts: {
  filename: string;
  title: string;
  highlight?: string | undefined;
  filters: string[];
  summary: [string, string][];
  tables: PdfTable[];
}) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 40;
  let y = 50;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(clean(opts.title), M, y);
  y += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(110);
  doc.text(`Gerado em ${formatDate(todayISO())}`, M, y);
  y += 20;

  if (opts.highlight) {
    doc.setFillColor(232, 244, 241);
    doc.roundedRect(M, y, W - 2 * M, 34, 4, 4, "F");
    doc.setTextColor(20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(clean(opts.highlight), M + 12, y + 21);
    y += 50;
  }

  if (opts.filters.length) {
    doc.setTextColor(60);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("Filtros aplicados", M, y);
    y += 13;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    for (const f of opts.filters) {
      const lines = doc.splitTextToSize(clean(f), W - 2 * M);
      doc.text(lines, M, y);
      y += 12 * lines.length;
    }
    y += 8;
  }

  autoTable(doc, {
    startY: y,
    head: [["Resumo", "Valor"]],
    body: opts.summary.map(([a, b]) => [clean(a), clean(b)]),
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [31, 94, 87] },
    columnStyles: { 1: { halign: "right", fontStyle: "bold" } },
    margin: { left: M, right: M },
  });

  for (const t of opts.tables) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let ty = ((doc as any).lastAutoTable?.finalY ?? y) + 22;
    if (ty > doc.internal.pageSize.getHeight() - 80) {
      doc.addPage();
      ty = 50;
    }
    if (t.title) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(30);
      doc.text(clean(t.title), M, ty);
      ty += 8;
    }
    const colStyles: Record<number, { halign: "right" }> = {};
    for (const i of t.right ?? []) colStyles[i] = { halign: "right" };
    autoTable(doc, {
      startY: ty,
      head: [t.head.map(clean)],
      body: t.body.length ? t.body.map((r) => r.map(clean)) : [[{ content: "Sem registos.", colSpan: t.head.length }]],
      theme: "striped",
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [31, 94, 87] },
      columnStyles: colStyles,
      margin: { left: M, right: M },
    });
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(140);
    doc.text(`Página ${i} de ${pages}`, W - M, doc.internal.pageSize.getHeight() - 20, { align: "right" });
  }
  doc.save(opts.filename);
}
