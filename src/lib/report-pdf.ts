import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

export type ReportColumn = { header: string; width: number };

/** PDF tabel sederhana (A4 landscape) dengan header fakultas, paginasi otomatis. */
export async function buildTablePdf(input: {
  title: string;
  subtitle?: string;
  columns: ReportColumn[];
  rows: string[][];
}): Promise<Buffer> {
  const { title, subtitle, columns, rows } = input;
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageW = 841.89;
  const pageH = 595.28;
  const margin = 40;
  const deep = rgb(0.04, 0.24, 0.29);
  const ink = rgb(0.12, 0.12, 0.12);
  const line = rgb(0.8, 0.8, 0.8);

  const tableW = pageW - margin * 2;
  const totalWidth = columns.reduce((a, c) => a + c.width, 0);
  const scale = tableW / totalWidth;
  const colW = columns.map((c) => c.width * scale);

  let page: PDFPage = pdf.addPage([pageW, pageH]);
  let y = 0;

  const header = () => {
    page.drawRectangle({ x: 0, y: pageH - 70, width: pageW, height: 70, color: deep });
    page.drawText("FAKULTAS TEKNIK — UNIVERSITAS WAHID HASYIM", {
      x: margin,
      y: pageH - 34,
      size: 13,
      font: bold,
      color: rgb(1, 1, 1),
    });
    page.drawText(title, { x: margin, y: pageH - 52, size: 10, font, color: rgb(0.85, 0.92, 0.93) });
    if (subtitle) {
      page.drawText(subtitle, { x: margin, y: pageH - 64, size: 8, font, color: rgb(0.8, 0.9, 0.92) });
    }
    y = pageH - 95;
    drawRow(columns.map((c) => c.header), bold, true);
  };

  function clip(text: string, width: number, f: PDFFont, size: number) {
    let s = String(text ?? "");
    while (s.length > 1 && f.widthOfTextAtSize(s, size) > width - 6) {
      s = s.slice(0, -2);
    }
    if (s !== String(text ?? "") && s.length > 1) s = s.slice(0, -1) + "…";
    return s;
  }

  function drawRow(cells: string[], f: PDFFont, isHeader = false) {
    const rowH = 20;
    if (isHeader) {
      page.drawRectangle({ x: margin, y: y - rowH + 5, width: tableW, height: rowH, color: rgb(0.93, 0.95, 0.96) });
    }
    let x = margin;
    cells.forEach((cell, i) => {
      page.drawText(clip(cell, colW[i], f, 8), { x: x + 3, y: y - 9, size: 8, font: f, color: ink });
      x += colW[i];
    });
    page.drawLine({ start: { x: margin, y: y - rowH + 5 }, end: { x: margin + tableW, y: y - rowH + 5 }, thickness: 0.5, color: line });
    y -= rowH;
  }

  header();
  for (const r of rows) {
    if (y < margin + 30) {
      page = pdf.addPage([pageW, pageH]);
      header();
    }
    drawRow(r, font);
  }

  page.drawText(`Total: ${rows.length} data · Dicetak ${new Date().toLocaleString("id-ID")}`, {
    x: margin,
    y: margin - 10,
    size: 8,
    font,
    color: rgb(0.4, 0.4, 0.4),
  });

  const bytes = await pdf.save();
  return Buffer.from(bytes);
}
