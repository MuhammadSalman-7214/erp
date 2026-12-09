import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { formatDateLabel } from "./dateFormat";

const money = (n) => `Rs ${Number(n || 0).toLocaleString()}`;

// Builds a one-page(ish) purchase order document and saves it as a PDF.
// `order` is a hydrated order from the API; `company` is the user's company
// info (name, phone, address); `paymentInfo` is { paid, due } when known.
export function downloadPurchaseOrderPdf({ order, company = {}, vendorName = "", paymentInfo }) {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 40;
  const code = `PO-${order.id}`;
  let y = margin;

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.text(company.companyName || "Purchase order", margin, y + 6);
  pdf.setFontSize(20);
  pdf.text("PURCHASE ORDER", pageWidth - margin, y + 6, { align: "right" });
  y += 26;

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.setTextColor(90);
  [company.companyPhone, company.companyAddress].filter(Boolean).forEach((line) => {
    pdf.text(String(line), margin, y);
    y += 13;
  });
  pdf.setTextColor(0);

  const metaTop = y + 10;
  pdf.setFont("helvetica", "bold");
  pdf.text("Vendor", margin, metaTop);
  pdf.text("Order", pageWidth / 2 + 20, metaTop);
  pdf.setFont("helvetica", "normal");
  pdf.text(vendorName || "Stock only", margin, metaTop + 14);
  if (order.vendor?.phone) pdf.text(String(order.vendor.phone), margin, metaTop + 27);
  const orderLines = [
    code,
    `Date: ${formatDateLabel(order.orderDate || order.createdAt)}`,
    `Status: ${String(order.status || "pending").replace(/_/g, " ")}`,
  ];
  orderLines.forEach((line, i) => pdf.text(line, pageWidth / 2 + 20, metaTop + 14 + i * 13));

  const items = Array.isArray(order.products) ? order.products : [];
  autoTable(pdf, {
    startY: metaTop + 62,
    head: [["#", "Product", "Code", "Qty", "Price", "Amount"]],
    body: items.map((item, i) => [
      i + 1,
      item.product?.name || "Item",
      [item.productCode?.code, item.productCode?.variantName].filter(Boolean).join(" · "),
      Number(item.quantity || 0).toLocaleString(),
      money(item.price),
      money(Number(item.quantity || 0) * Number(item.price || 0)),
    ]),
    styles: { fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: [6, 43, 63] },
    columnStyles: { 0: { cellWidth: 26 }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
    margin: { left: margin, right: margin },
  });

  let ty = pdf.lastAutoTable.finalY + 18;
  const rightX = pageWidth - margin;
  const total = (label, value, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.text(label, rightX - 160, ty);
    pdf.text(value, rightX, ty, { align: "right" });
    ty += 15;
  };
  total("Order total", money(order.totalAmount), true);
  if (paymentInfo) {
    total("Paid", money(paymentInfo.paid));
    total("Due", money(paymentInfo.due), true);
  }

  if (order.note) {
    ty += 8;
    pdf.setFont("helvetica", "bold");
    pdf.text("Note", margin, ty);
    pdf.setFont("helvetica", "normal");
    pdf.text(pdf.splitTextToSize(String(order.note), pageWidth - margin * 2), margin, ty + 14);
  }

  pdf.save(`${code}.pdf`);
}
