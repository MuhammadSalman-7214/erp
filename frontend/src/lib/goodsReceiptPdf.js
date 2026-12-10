import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { formatDateLabel } from "./dateFormat";

const statusText = (value) =>
  String(value || "")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

// Goods receipt (GRN) document for a receiving. `receipt` and `lines` come
// from the receiving API; `company` is { companyName, companyDescription }.
export function downloadGoodsReceiptPdf({ receipt, lines = [], company = {} }) {
  if (!receipt) return;
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 40;
  const code = receipt.receipt_no || `GRN-${receipt.id}`;
  let y = margin;

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.text(company.companyName || "Goods receipt", margin, y + 6);
  pdf.setFontSize(18);
  pdf.text("GOODS RECEIPT", pageWidth - margin, y + 6, { align: "right" });
  y += 24;
  if (company.companyDescription) {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.setTextColor(90);
    pdf.text(String(company.companyDescription), margin, y);
    pdf.setTextColor(0);
    y += 14;
  }

  const metaTop = y + 12;
  pdf.setFontSize(10);
  pdf.setFont("helvetica", "bold");
  pdf.text("Receipt", margin, metaTop);
  pdf.text("Status", pageWidth / 2 + 20, metaTop);
  pdf.setFont("helvetica", "normal");
  [code, receipt.order_id ? `Order: PO-${receipt.order_id}` : "", `Date: ${formatDateLabel(receipt.updatedAt || receipt.createdAt)}`]
    .filter(Boolean)
    .forEach((line, i) => pdf.text(line, margin, metaTop + 14 + i * 13));
  pdf.text(statusText(receipt.status) || "-", pageWidth / 2 + 20, metaTop + 14);

  autoTable(pdf, {
    startY: metaTop + 62,
    head: [["#", "Product", "Code", "Expected", "Received", "Condition", "Bin"]],
    body: lines.map((line, i) => [
      i + 1,
      line.productName || "Item",
      [line.productCodeValue, line.variantName].filter(Boolean).join(" · "),
      Number(line.expected_qty || 0).toLocaleString(),
      Number(line.received_qty || 0).toLocaleString(),
      statusText(line.condition_status),
      line.locationCode || "-",
    ]),
    styles: { fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: [6, 43, 63] },
    columnStyles: { 0: { cellWidth: 26 }, 3: { halign: "right" }, 4: { halign: "right" } },
    margin: { left: margin, right: margin },
  });

  if (receipt.notes) {
    const ty = pdf.lastAutoTable.finalY + 20;
    pdf.setFont("helvetica", "bold");
    pdf.text("Notes", margin, ty);
    pdf.setFont("helvetica", "normal");
    pdf.text(pdf.splitTextToSize(String(receipt.notes), pageWidth - margin * 2), margin, ty + 14);
  }

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(100);
  pdf.text("Powered by DevSouq", margin, pageHeight - 20);

  pdf.save(`${code}.pdf`);
}
