/**
 * Branded PDFs generated on the device (no server, no paid service).
 * jsPDF is loaded only when a PDF is requested, so it never slows the app's start.
 * Only text we produce is written; nothing from the PDF library's form/JS features is used.
 */
import { formatCents } from '@sce/domain';

type RGB = [number, number, number];
/** Brand colors follow Settings > Brand & appearance (applied to CSS variables by useBrandTheme). */
function cssColor(name: string, fallback: RGB): RGB {
  const v = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(v);
  return m ? [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)] : fallback;
}
let PRIMARY: RGB = [25, 25, 25];   // soft black #191919
let GOLD: RGB = [109, 10, 145];    // accent: CF purple #6D0A91
const INK: RGB = [25, 25, 25];
const MUTED: RGB = [87, 81, 74];
const LINE: [number, number, number] = [221, 211, 195];

export interface PdfRow { date?: string; description: string; amountCents?: number | null; note?: string; bold?: boolean }
export interface PdfDoc {
  kind: 'Invoice' | 'Statement';
  title: string;                       // "Invoice SCE-2027-0001" / "Statement"
  business: { name: string; lines: string[] };
  billTo: string[];
  meta: [string, string][];            // [["Issued", "Jan 5, 2027"], ...]
  rows: PdfRow[];
  totals: [string, number, boolean?][]; // [label, cents, emphasize]
  notes: string[];                      // credits line, payment instructions, footer
  watermark?: string;                   // "DRAFT"
}

let logo: string | null = null;
async function logoDataUrl(): Promise<string | null> {
  if (logo) return logo;
  try {
    const blob = await (await fetch('/icon-192.png')).blob();
    logo = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
    return logo;
  } catch { return null; }
}

export const pdfDate = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export async function renderPdf(d: PdfDoc): Promise<Blob> {
  PRIMARY = cssColor('--sce-primary', [25, 25, 25]);
  GOLD = cssColor('--sce-accent', [109, 10, 145]);
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 48;
  pdf.setProperties({ title: d.title, creator: d.business.name });

  const header = async () => {
    pdf.setFillColor(...PRIMARY); pdf.rect(0, 0, W, 86, 'F');
    const img = await logoDataUrl();
    if (img) pdf.addImage(img, 'PNG', M, 15, 56, 56);
    pdf.setTextColor(247, 243, 234); pdf.setFont('times', 'normal'); pdf.setFontSize(18);
    pdf.text(d.business.name.toUpperCase(), M + (img ? 70 : 0), 44, { charSpace: 2 });
    pdf.setTextColor(...GOLD); pdf.setFontSize(9);
    pdf.text(d.business.lines.filter(Boolean).join('  ·  '), M + (img ? 70 : 0), 62);
  };
  await header();

  let y = 122;
  pdf.setTextColor(...PRIMARY); pdf.setFont('times', 'bold'); pdf.setFontSize(22);
  pdf.text(d.title, M, y);
  if (d.watermark) { pdf.setTextColor(...GOLD); pdf.setFontSize(12); pdf.text(d.watermark, W - M, y, { align: 'right' }); }

  // Bill to (left) and meta (right)
  y += 26;
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.setTextColor(...MUTED);
  pdf.text('BILL TO', M, y);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10.5); pdf.setTextColor(...INK);
  d.billTo.filter(Boolean).forEach((l, i) => pdf.text(l, M, y + 15 + i * 14));
  d.meta.forEach(([k, v], i) => {
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(...MUTED); pdf.text(k, W - M - 150, y + 15 + i * 14);
    pdf.setFont('helvetica', 'bold'); pdf.setTextColor(...INK); pdf.text(v, W - M, y + 15 + i * 14, { align: 'right' });
  });
  y += 24 + Math.max(d.billTo.length, d.meta.length) * 14;

  // Rows
  const tableHead = () => {
    pdf.setDrawColor(...PRIMARY); pdf.setLineWidth(1); pdf.line(M, y, W - M, y);
    y += 14; pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.setTextColor(...MUTED);
    pdf.text('DATE', M, y); pdf.text('DESCRIPTION', M + 78, y); pdf.text('AMOUNT', W - M, y, { align: 'right' });
    y += 8;
  };
  tableHead();
  for (const r of d.rows) {
    pdf.setFontSize(10); pdf.setFont('helvetica', r.bold ? 'bold' : 'normal');
    const desc: string[] = pdf.splitTextToSize(r.description, W - 2 * M - 78 - 90);
    const h = 8 + desc.length * 13 + (r.note ? 12 : 0);
    if (y + h > H - 90) { pdf.addPage(); await header(); y = 110; tableHead(); }
    y += 14;
    pdf.setTextColor(...INK);
    if (r.date) pdf.text(pdfDate(r.date), M, y);
    pdf.text(desc, M + 78, y);
    if (r.amountCents != null) pdf.text(formatCents(r.amountCents), W - M, y, { align: 'right' });
    if (r.note) { pdf.setFontSize(8.5); pdf.setTextColor(...MUTED); pdf.text(r.note, M + 78, y + desc.length * 13 - 1); }
    y += (desc.length - 1) * 13 + (r.note ? 12 : 0) + 5;
    pdf.setDrawColor(...LINE); pdf.setLineWidth(0.5); pdf.line(M, y, W - M, y);
  }

  // Totals
  if (y + 30 + d.totals.length * 18 > H - 90) { pdf.addPage(); await header(); y = 110; }
  y += 22;
  for (const [label, cents, em] of d.totals) {
    pdf.setFont('helvetica', em ? 'bold' : 'normal'); pdf.setFontSize(em ? 12 : 10.5);
    pdf.setTextColor(...(em ? PRIMARY : INK));
    pdf.text(label, W - M - 200, y); pdf.text(formatCents(cents), W - M, y, { align: 'right' });
    y += em ? 20 : 16;
  }

  // Notes
  y += 10;
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5); pdf.setTextColor(...MUTED);
  for (const n of d.notes.filter(Boolean)) {
    const lines: string[] = pdf.splitTextToSize(n, W - 2 * M);
    if (y + lines.length * 12 > H - 50) { pdf.addPage(); await header(); y = 110; }
    pdf.text(lines, M, y); y += lines.length * 12 + 8;
  }

  // Footer on every page
  const pages = pdf.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    pdf.setPage(p); pdf.setDrawColor(...GOLD); pdf.setLineWidth(1); pdf.line(M, H - 40, W - M, H - 40);
    pdf.setFontSize(8); pdf.setTextColor(...MUTED);
    pdf.text(d.business.name, M, H - 26); pdf.text(`${d.kind} · page ${p} of ${pages}`, W - M, H - 26, { align: 'right' });
  }
  return pdf.output('blob');
}

/** Share through the phone's share sheet (text, email, Drive...) or fall back to a download. */
export async function shareOrDownload(blob: Blob, filename: string, title: string): Promise<'shared' | 'downloaded' | 'canceled'> {
  const file = new File([blob], filename, { type: 'application/pdf' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], title }); return 'shared'; }
    catch (e) { if ((e as Error).name === 'AbortError') return 'canceled'; }
  }
  download(blob, filename);
  return 'downloaded';
}
export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
