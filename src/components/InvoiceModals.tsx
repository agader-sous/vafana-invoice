"use client";

import { useEffect } from "react";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { supabase } from "@/lib/supabase";


function formatCurrency(amount: number, currency: "USD" | "EUR" | "MAD") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
}

function formatDate(dateStr?: string) {
  if (!dateStr) return "N/A";
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? dateStr : d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

interface InvoiceData {
  id: string;
  invoice_number: string;
  invoice_date: string;
  due_date: string;
  customer_name: string;
  customer_email: string;
  customer_address: string;
  currency: "USD" | "EUR" | "MAD";
  subtotal: number;
  tax_percentage: number;
  tax_amount: number;
  total: number;
  notes: string | null;
  created_at?: string;
  items: Array<{
    id: string;
    description: string;
    quantity: number;
    unit_price: number;
  }>;
}

interface InvoicePDFGeneratorProps {
  invoice: InvoiceData | null;
  onClose: () => void;
}

export function InvoicePDFGenerator({ invoice, onClose }: InvoicePDFGeneratorProps) {
  useEffect(() => {
    if (!invoice) return;

    const generatePDF = async () => {
      const { data: { user } } = await supabase.auth.getUser();

      let companyProfile: {
        business_name?: string | null;
        email?: string | null;
        phone?: string | null;
        address?: string | null;
        logo_url?: string | null;
      } | null = null;

      if (user) {
        const { data, error } = await supabase
          .from("company_profiles")
          .select("business_name, email, phone, address, logo_url")
          .eq("user_id", user.id)
          .maybeSingle();

        if (error) console.error("PDF profile error:", error);
        companyProfile = data;
      }

      const companyName = companyProfile?.business_name?.trim() || "Your Company";
      const doc = new jsPDF();
      const currency = invoice.currency;

      if (companyProfile?.logo_url) {
        try {
          const response = await fetch(companyProfile.logo_url);
          if (!response.ok) throw new Error("Logo download failed");

          const blob = await response.blob();
          const reader = new FileReader();

          const logoData = await new Promise<string>((resolve, reject) => {
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });

          doc.addImage(logoData, 20, 8, 18, 18);
        } catch (error) {
          console.error("Company logo could not be added:", error);
        }
      }
      
      // Company header
      doc.setFontSize(24);
      doc.setTextColor(30, 58, 138); // blue-700
      doc.text(companyName, 20, 25);
      
      doc.setFontSize(10);
      doc.setTextColor(100, 100, 100);

      
      // Invoice title
      doc.setFontSize(18);
      doc.setTextColor(0, 0, 0);
      doc.text("INVOICE", 170, 25, { align: "right" });
      
      // Invoice details box
      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(0.5);
      doc.rect(170, 30, 30, 25);
      doc.setFontSize(8);
      doc.setTextColor(100, 100, 100);
      doc.text("Invoice #", 172, 35);
      doc.setFontSize(10);
      doc.setTextColor(0, 0, 0);
      doc.text(invoice.invoice_number, 172, 41);
      
      // From/To section
      let yPos = 50;
      
      // From (company)
      doc.setFontSize(10);
      doc.setTextColor(100, 100, 100);
      doc.text("FROM:", 20, yPos);
      doc.setFontSize(11);
      doc.setTextColor(0, 0, 0);
      doc.setFont("helvetica", "bold");
      doc.text(companyName, 20, yPos + 6);
      doc.setFont("helvetica", "normal");
      const companyDetails = [
        companyProfile?.email,
        companyProfile?.phone,
        companyProfile?.address
      ].filter((value): value is string => Boolean(value));

      companyDetails.forEach((detail, index) => {
        doc.text(doc.splitTextToSize(detail, 85), 20, yPos + 12 + index * 6);
      });
      
      // To (customer)
      doc.setFontSize(10);
      doc.setTextColor(100, 100, 100);
      doc.text("BILL TO:", 120, yPos);
      doc.setFontSize(11);
      doc.setTextColor(0, 0, 0);
      doc.setFont("helvetica", "bold");
      doc.text(invoice.customer_name, 120, yPos + 6);
      doc.setFont("helvetica", "normal");
      doc.text(invoice.customer_email, 120, yPos + 12);
      const addrLines = invoice.customer_address.split("\n");
      addrLines.forEach((line, i) => {
        doc.text(line, 120, yPos + 18 + i * 6);
      });
      
      // Invoice details
      yPos += 60;
      doc.setFontSize(10);
      doc.setTextColor(100, 100, 100);
      doc.text("Invoice Date:", 20, yPos);
      doc.setTextColor(0, 0, 0);
      doc.setFont("helvetica", "normal");
      doc.text(formatDate(invoice.invoice_date), 55, yPos);
      
      doc.setTextColor(100, 100, 100);
      doc.text("Due Date:", 120, yPos);
      doc.setTextColor(0, 0, 0);
      doc.text(formatDate(invoice.due_date), 150, yPos);
      
      doc.setTextColor(100, 100, 100);
      doc.text("Currency:", 20, yPos + 8);
      doc.setTextColor(0, 0, 0);
      doc.text(invoice.currency, 55, yPos + 8);
      
      // Items table
      yPos += 20;
      
      const tableData = invoice.items.map((item, index) => [
        (index + 1).toString(),
        item.description,
        item.quantity.toString(),
        formatCurrency(item.unit_price, currency),
        formatCurrency(item.quantity * item.unit_price, currency),
      ]);
      
      autoTable(doc, {
        startY: yPos,
        head: [["#", "Description", "Qty", "Unit Price", "Total"]],
        body: tableData,
        theme: "striped",
        headStyles: { fillColor: [30, 58, 138], textColor: 255 },
        styles: { fontSize: 9, cellPadding: 4 },
        columnStyles: {
          0: { cellWidth: 10, halign: "center" },
          1: { cellWidth: 80 },
          2: { cellWidth: 20, halign: "center" },
          3: { cellWidth: 35, halign: "right" },
          4: { cellWidth: 35, halign: "right" },
        },
        margin: { left: 20, right: 20 },
      });
      
      // Totals
      const finalY = ((doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY) + 10;
      const pageWidth = doc.internal.pageSize.getWidth();
      const rightMargin = 20;
      const colWidth = 80;
      const labelX = pageWidth - rightMargin - colWidth;
      const valueX = pageWidth - rightMargin;
      
      doc.setFontSize(10);
      doc.setTextColor(100, 100, 100);
      doc.text("Subtotal:", labelX, finalY);
      doc.setTextColor(0, 0, 0);
      doc.text(formatCurrency(invoice.subtotal, currency), valueX, finalY, { align: "right" });
      
      doc.setTextColor(100, 100, 100);
      doc.text(`Tax (${invoice.tax_percentage}%):`, labelX, finalY + 8);
      doc.setTextColor(0, 0, 0);
      doc.text(formatCurrency(invoice.tax_amount, currency), valueX, finalY + 8, { align: "right" });
      
      doc.setDrawColor(200, 200, 200);
      doc.line(labelX, finalY + 13, valueX, finalY + 13);
      
      doc.setFontSize(12);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(30, 58, 138);
      doc.text("Total:", labelX, finalY + 22);
      doc.text(formatCurrency(invoice.total, currency), valueX, finalY + 22, { align: "right" });
      doc.setFont("helvetica", "normal");
      
      // Notes
      if (invoice.notes) {
        doc.setFontSize(10);
        doc.setTextColor(100, 100, 100);
        doc.text("Notes:", 20, finalY + 35);
        doc.setTextColor(0, 0, 0);
        doc.setFontSize(9);
        const splitNotes = doc.splitTextToSize(invoice.notes, 170);
        doc.text(splitNotes, 20, finalY + 42);
      }
      
      // Footer
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(8);
      doc.setTextColor(150, 150, 150);
      doc.text("Thank you for your business!", pageWidth / 2, pageHeight - 20, { align: "center" });
      doc.text("Generated by Vafana Invoice", pageWidth / 2, pageHeight - 14, { align: "center" });
      
      // Download
      const safeInvNum = invoice.invoice_number.replace(/[^a-zA-Z0-9-_]/g, "_");
      doc.save(`Invoice-${safeInvNum}.pdf`);
      onClose();
    };

    generatePDF();
  }, [invoice, onClose]);

  return null;
}

interface InvoiceViewModalProps {
  invoice: InvoiceData | null;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDownloadPDF: () => void;
}

export function InvoiceViewModal({ invoice, onClose, onEdit, onDelete, onDownloadPDF }: InvoiceViewModalProps) {
  if (!invoice) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-zinc-200 dark:border-zinc-700">
          <h2 className="text-xl font-bold text-zinc-900 dark:text-white">Invoice #{invoice.invoice_number}</h2>
          <button
            onClick={onClose}
            className="p-2 text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Status badge */}
          <div className="flex items-center gap-4">
            <span className="px-3 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-sm font-medium rounded-full">
              Draft
            </span>
            <span className="text-sm text-zinc-500 dark:text-zinc-400">
              Created: {formatDate(invoice.created_at)}
            </span>
          </div>

          {/* Invoice details grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-3">Invoice Details</h3>
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-zinc-500 dark:text-zinc-400">Invoice Number</dt>
                  <dd className="font-medium text-zinc-900 dark:text-white">{invoice.invoice_number}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-zinc-500 dark:text-zinc-400">Invoice Date</dt>
                  <dd className="font-medium text-zinc-900 dark:text-white">{formatDate(invoice.invoice_date)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-zinc-500 dark:text-zinc-400">Due Date</dt>
                  <dd className="font-medium text-zinc-900 dark:text-white">{formatDate(invoice.due_date)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-zinc-500 dark:text-zinc-400">Currency</dt>
                  <dd className="font-medium text-zinc-900 dark:text-white">{invoice.currency}</dd>
                </div>
              </dl>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-3">Customer Details</h3>
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-zinc-500 dark:text-zinc-400">Name</dt>
                  <dd className="font-medium text-zinc-900 dark:text-white">{invoice.customer_name}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-zinc-500 dark:text-zinc-400">Email</dt>
                  <dd className="font-medium text-zinc-900 dark:text-white">{invoice.customer_email}</dd>
                </div>
                <div>
                  <dt className="text-zinc-500 dark:text-zinc-400">Address</dt>
                  <dd className="font-medium text-zinc-900 dark:text-white whitespace-pre-wrap mt-1">{invoice.customer_address}</dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Items table */}
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-3">Invoice Items</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-700">
                    <th className="text-left py-2 px-3 font-medium text-zinc-500 dark:text-zinc-400">Description</th>
                    <th className="text-right py-2 px-3 font-medium text-zinc-500 dark:text-zinc-400 w-24">Qty</th>
                    <th className="text-right py-2 px-3 font-medium text-zinc-500 dark:text-zinc-400 w-32">Unit Price</th>
                    <th className="text-right py-2 px-3 font-medium text-zinc-500 dark:text-zinc-400 w-32">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700">
                  {invoice.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3 px-3 text-zinc-900 dark:text-white">{item.description}</td>
                      <td className="text-right py-3 px-3 text-zinc-600 dark:text-zinc-400">{item.quantity}</td>
                      <td className="text-right py-3 px-3 text-zinc-600 dark:text-zinc-400">{formatCurrency(item.unit_price, invoice.currency)}</td>
                      <td className="text-right py-3 px-3 font-medium text-zinc-900 dark:text-white">{formatCurrency(item.quantity * item.unit_price, invoice.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals */}
          <div className="max-w-xs ml-auto space-y-2 border-t border-zinc-200 dark:border-zinc-700 pt-4">
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500 dark:text-zinc-400">Subtotal</span>
              <span className="font-medium text-zinc-900 dark:text-white">{formatCurrency(invoice.subtotal, invoice.currency)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-zinc-500 dark:text-zinc-400">Tax ({invoice.tax_percentage}%)</span>
              <span className="font-medium text-zinc-900 dark:text-white">{formatCurrency(invoice.tax_amount, invoice.currency)}</span>
            </div>
            <div className="flex justify-between text-lg font-bold text-blue-600 dark:text-blue-400 border-t border-zinc-200 dark:border-zinc-700 pt-2">
              <span>Total</span>
              <span>{formatCurrency(invoice.total, invoice.currency)}</span>
            </div>
          </div>

          {/* Notes */}
          {invoice.notes && (
            <div className="bg-zinc-50 dark:bg-zinc-800/50 rounded-xl p-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-2">Notes</h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap">{invoice.notes}</p>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-700">
            <button
              onClick={onDownloadPDF}
              className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
            >
              Download PDF
            </button>
            <button
              onClick={onEdit}
              className="flex-1 px-4 py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-white text-sm font-medium rounded-lg transition-colors"
            >
              Edit Invoice
            </button>
            <button
              onClick={onDelete}
              className="flex-1 px-4 py-2 bg-red-100 dark:bg-red-900/30 hover:bg-red-200 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400 text-sm font-medium rounded-lg transition-colors"
            >
              Delete Invoice
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface DeleteConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  loading: boolean;
  error?: string | null;
}

export function DeleteConfirmModal({ isOpen, onClose, onConfirm, loading, error }: DeleteConfirmModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-xl max-w-md w-full">
        <div className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-12 h-12 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center">
              <svg className="w-6 h-6 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h3 className="text-lg font-bold text-zinc-900 dark:text-white">Delete Invoice</h3>
          </div>
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs">
              {error}
            </div>
          )}
          <p className="text-zinc-600 dark:text-zinc-400 mb-6">
            Are you sure you want to delete this invoice? This action cannot be undone.
          </p>
          <div className="flex gap-3">
            <button
              onClick={onClose}
              disabled={loading}
              className="flex-1 px-4 py-2 border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors font-medium rounded-lg disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={onConfirm}
              disabled={loading}
              className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white font-medium rounded-lg transition-colors disabled:opacity-50"
            >
              {loading ? "Deleting..." : "Delete Invoice"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}




