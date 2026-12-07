import React, { useState, useEffect, useRef } from "react";
import { X, Printer, Copy, Check, QrCode as QrIcon, FileText, RefreshCw, ExternalLink, AlertCircle, CheckCircle2, Crown, Download } from "lucide-react";
import QRCode from "qrcode";
import { jsPDF } from "jspdf";
import WhatsAppIcon from "../common/WhatsAppIcon";
import { canReceiveOrderPayment, orderPaymentLabel } from "../../utils/orderCash";
import { WIB_TIME_ZONE } from "../../utils/businessDate";
import { Order, Tenant } from "../../types";
import { useToast } from "../common/ToastContext";
import { WAStatusData } from "../../hooks/useWhatsAppGateway";
import { ModalWrapper } from "../common/ModalWrapper";
import { useThermalPrinter } from "../../hooks/useThermalPrinter";
import { formatOutletOpeningHours, parseOpeningHours } from "../../utils/openingHours";

interface ReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: Order | null;
  tenant?: Tenant | null;
  waData?: WAStatusData;
  onSendBaileys?: (phone: string, text: string) => Promise<{ success: boolean; error?: string }>;
  onNavigateToSettings?: () => void;
}

export const generateReceiptPdf = (
  order: Order,
  activeTenant: {
    outletName?: string;
    address?: string;
    phone?: string;
    bankName?: string | null;
    bankAccountNumber?: string | null;
    bankAccountName?: string | null;
    ewalletName?: string | null;
    ewalletNumber?: string | null;
    ewalletAccountName?: string | null;
    openingHours?: string | null;
  },
  paperWidth: "58mm" | "80mm",
  qrDataUrl?: string
): jsPDF => {
  const is58 = paperWidth === "58mm";
  const widthMm = is58 ? 58 : 80;
  const margin = is58 ? 3.5 : 5;
  const contentWidth = widthMm - margin * 2;
  const centerX = widthMm / 2;
  const rightX = widthMm - margin;

  const items =
    order.items && order.items.length > 0
      ? order.items
      : [
          {
            serviceType: order.serviceType,
            weightOrQty: order.weightOrQty,
            unit: order.unit,
            pricePerUnit: order.pricePerUnit,
            subtotal: order.totalAmount,
            notes: order.notes,
          },
        ];

  // Dynamic height calculation
  let calculatedHeight = 28; // Header
  calculatedHeight += 22; // Metadata
  calculatedHeight += items.length * (is58 ? 9 : 11); // Items
  if (order.notes) calculatedHeight += 8;
  calculatedHeight += 22; // Totals & status
  if (qrDataUrl) calculatedHeight += is58 ? 28 : 34; // QR
  calculatedHeight += 42; // Footer, opening hours & terms
  calculatedHeight = Math.max(calculatedHeight, is58 ? 130 : 150);

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: [widthMm, calculatedHeight],
  });

  doc.setFont("courier", "bold");
  doc.setFontSize(is58 ? 9.5 : 12);
  let y = 7;

  // Header
  const title = (activeTenant.outletName || "CLEANIQUE LAUNDRY").toUpperCase();
  doc.text(title, centerX, y, { align: "center", maxWidth: contentWidth });
  y += 4.5;

  doc.setFont("courier", "normal");
  doc.setFontSize(is58 ? 6.5 : 8);
  if (activeTenant.address && activeTenant.address !== "-") {
    const addressLines = doc.splitTextToSize(activeTenant.address, contentWidth);
    doc.text(addressLines, centerX, y, { align: "center" });
    y += addressLines.length * 3.2;
  }
  if (activeTenant.phone && activeTenant.phone !== "-") {
    doc.text(`Telp/WA: ${activeTenant.phone}`, centerX, y, { align: "center" });
    y += 3.2;
  }

  // Divider
  doc.setFontSize(is58 ? 7 : 8.5);
  doc.text("-".repeat(is58 ? 32 : 44), centerX, y, { align: "center" });
  y += 3.8;

  // Info Nota
  doc.setFontSize(is58 ? 7 : 8.5);
  doc.text(`No. Nota : ${order.invoiceNo}`, margin, y);
  y += 3.4;

  const orderDate = new Date(order.createdAt);
  const formattedDate = orderDate.toLocaleDateString("id-ID", { timeZone: WIB_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const formattedTime = orderDate.toLocaleTimeString("id-ID", { timeZone: WIB_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  });
  doc.text(`Tanggal  : ${formattedDate} ${formattedTime}`, margin, y);
  y += 3.4;

  const custName = order.customer?.name || "Pelanggan Umum";
  doc.text(`Pelanggan: ${custName}`, margin, y);
  y += 3.4;

  if (order.customer?.phone) {
    doc.text(`No. WA   : ${order.customer.phone}`, margin, y);
    y += 3.4;
  }

  // Divider
  doc.text("-".repeat(is58 ? 32 : 44), centerX, y, { align: "center" });
  y += 3.8;

  // Items List
  items.forEach((it) => {
    doc.setFont("courier", "bold");
    doc.text(it.serviceType, margin, y);
    y += 3.3;

    doc.setFont("courier", "normal");
    const qtyText = `${it.weightOrQty} ${it.unit} x Rp ${it.pricePerUnit.toLocaleString("id-ID")}`;
    const subtotalText = `Rp ${it.subtotal.toLocaleString("id-ID")}`;
    doc.text(qtyText, margin, y);
    doc.text(subtotalText, rightX, y, { align: "right" });
    y += 3.8;

    if (it.notes) {
      doc.setFontSize(is58 ? 6 : 7);
      doc.text(`Ket: ${it.notes}`, margin + 2, y);
      doc.setFontSize(is58 ? 7 : 8.5);
      y += 3.2;
    }
  });

  if (order.notes) {
    doc.setFontSize(is58 ? 6 : 7);
    doc.text(`Catatan: ${order.notes}`, margin, y, { maxWidth: contentWidth });
    doc.setFontSize(is58 ? 7 : 8.5);
    y += 3.8;
  }

  // Divider
  doc.text("-".repeat(is58 ? 32 : 44), centerX, y, { align: "center" });
  y += 4;

  const correction = order.items?.length ? order.totalAmount - order.items.reduce((sum, item) => sum + item.subtotal, 0) : 0;
  if (correction) {
    doc.text("Koreksi nota", margin, y);
    doc.text(correction.toLocaleString("id-ID"), rightX, y, { align: "right" });
    y += 4;
  }

  // Total
  doc.setFont("courier", "bold");
  doc.setFontSize(is58 ? 8.5 : 10.5);
  doc.text("TOTAL :", margin, y);
  doc.text(`Rp ${order.totalAmount.toLocaleString("id-ID")}`, rightX, y, { align: "right" });
  y += 4.5;

  doc.setFontSize(is58 ? 7 : 8.5);
  doc.text("STATUS:", margin, y);
  const getPdfMethodLabel = (method?: string) => {
    switch (method?.toLowerCase()) {
      case "qris": return "QRIS";
      case "transfer": return "TRANSFER";
      case "ewallet": return "E-WALLET";
      default: return "TUNAI";
    }
  };
  const statusStr =
    order.paymentStatus === "paid" && !order.paymentNeedsReview
      ? `LUNAS (${getPdfMethodLabel(order.paymentMethod)})`
      : orderPaymentLabel(order).toUpperCase();
  doc.text(statusStr, rightX, y, { align: "right" });
  y += 3.8;

  if (canReceiveOrderPayment(order) && (activeTenant.bankAccountNumber || activeTenant.ewalletNumber)) {
    doc.setFontSize(is58 ? 5.5 : 6.8);
    if (activeTenant.bankAccountNumber) {
      doc.text(`Bank: ${activeTenant.bankName || "Transfer"} ${activeTenant.bankAccountNumber}`, margin, y);
      y += 2.8;
    }
    if (activeTenant.ewalletNumber) {
      doc.text(`E-Wallet: ${activeTenant.ewalletName || "E-Wallet"} ${activeTenant.ewalletNumber}`, margin, y);
      y += 2.8;
    }
  }

  // Divider
  doc.setFont("courier", "normal");
  doc.text("-".repeat(is58 ? 32 : 44), centerX, y, { align: "center" });
  y += 4;

  // QR Code
  if (qrDataUrl) {
    const qrSize = is58 ? 20 : 25;
    const qrX = centerX - qrSize / 2;
    try {
      doc.addImage(qrDataUrl, "PNG", qrX, y, qrSize, qrSize);
      y += qrSize + 2.5;

      doc.setFont("courier", "bold");
      doc.setFontSize(is58 ? 6.5 : 8);
      doc.text(`No. Nota: #${order.invoiceNo}`, centerX, y, { align: "center" });
      y += 3.8;
    } catch (_) {}
  }

  // Footer & Syarat Ketentuan
  doc.setFont("courier", "normal");
  doc.setFontSize(is58 ? 5.5 : 6.8);
  doc.text("1. Pengambilan cucian wajib membawa nota ini.", centerX, y, { align: "center" });
  y += 2.8;
  doc.text("2. Barang tdk diambil > 30 hari di luar tg jwb.", centerX, y, { align: "center" });
  y += 3.2;

  const hrs = parseOpeningHours(activeTenant.openingHours);
  const openingLine1 = hrs.weekdays;
  const openingLine2 = hrs.saturday;
  doc.text(`Jam Buka: ${openingLine1}`, centerX, y, { align: "center" });
  y += 2.8;
  if (openingLine2) {
    doc.text(openingLine2, centerX, y, { align: "center" });
    y += 3.0;
  } else {
    y += 0.4;
  }

  doc.setFont("courier", "bold");
  doc.text("*** TERIMA KASIH ***", centerX, y, { align: "center" });
  y += 2.8;

  doc.setFont("courier", "normal");
  doc.setFontSize(is58 ? 5 : 6);
  doc.text("Powered by Laundry Cleanique", centerX, y, { align: "center" });

  return doc;
};

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  isOpen,
  onClose,
  order,
  tenant,
  waData,
  onSendBaileys,
  onNavigateToSettings,
}) => {
  const toast = useToast();
  const { config: printerConfig } = useThermalPrinter();
  const [paperWidth, setPaperWidth] = useState<"58mm" | "80mm">(printerConfig.paperWidth || "58mm");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const [isSendingViaBaileys, setIsSendingViaBaileys] = useState(false);
  const receiptRef = useRef<HTMLDivElement>(null);

  // Sync paper width with configured setting
  useEffect(() => {
    if (printerConfig.paperWidth) {
      setPaperWidth(printerConfig.paperWidth);
    }
  }, [printerConfig.paperWidth]);

  const activeTenant: Partial<Tenant> & { outletName: string; phone: string; address: string } = tenant || {
    id: "tenant-active",
    outletName: "Outlet Laundry",
    phone: "-",
    address: "-",
    bankName: null,
    bankAccountNumber: null,
    bankAccountName: null,
    ewalletName: null,
    ewalletNumber: null,
    ewalletAccountName: null,
    qrisInfo: null,
  };

  useEffect(() => {
    if (order?.invoiceNo) {
      QRCode.toDataURL(order.invoiceNo, {
        width: 140,
        margin: 1,
        color: {
          dark: "#000000",
          light: "#ffffff",
        },
      })
        .then((url) => setQrDataUrl(url))
        .catch(() => setQrDataUrl(""));
    }
  }, [order?.invoiceNo]);

  if (!order) return null;

  const orderDate = new Date(order.createdAt);
  const formattedDate = orderDate.toLocaleDateString("id-ID", { timeZone: WIB_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const formattedTime = orderDate.toLocaleTimeString("id-ID", { timeZone: WIB_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  });

  const handleDownloadPdf = () => {
    try {
      const doc = generateReceiptPdf(order, activeTenant, paperWidth, qrDataUrl);
      doc.save(`Nota_${order.invoiceNo}.pdf`);
      toast.success("PDF Diunduh", `Nota ${order.invoiceNo} (${paperWidth}) berhasil disimpan sebagai PDF.`);
    } catch (err: any) {
      toast.error("Gagal Unduh PDF", err.message || "Terjadi kesalahan");
    }
  };

  const handlePrint = () => {
    if (tenant?.tier !== "premium") { toast.error("Cetak thermal memerlukan Premium", "Hubungi admin untuk perubahan paket."); return; }

    try {
      const doc = generateReceiptPdf(order, activeTenant, paperWidth, qrDataUrl);
      const blob = doc.output("blob");
      const blobUrl = URL.createObjectURL(blob);

      const iframe = document.createElement("iframe");
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      iframe.src = blobUrl;
      document.body.appendChild(iframe);

      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch (_) {
          window.open(blobUrl, "_blank");
        }
        setTimeout(() => {
          try {
            document.body.removeChild(iframe);
            URL.revokeObjectURL(blobUrl);
          } catch (_) {}
        }, 60000);
      };
    } catch (_) {
      window.print();
    }
  };

  const handleCopyText = () => {
    const itemsSection =
      order.items && order.items.length > 0
        ? order.items
            .map(
              (it, idx) =>
                `${idx + 1}. ${it.serviceType}\n   ${it.weightOrQty} ${it.unit} @ Rp ${it.pricePerUnit.toLocaleString("id-ID")} = Rp ${it.subtotal.toLocaleString("id-ID")}`
            )
            .join("\n")
        : `Layanan : ${order.serviceType}\nJumlah  : ${order.weightOrQty} ${order.unit} @ Rp ${order.pricePerUnit.toLocaleString("id-ID")}`;

    const formatReceiptPaymentMethod = (method?: string) => {
      switch (method?.toLowerCase()) {
        case "qris": return "QRIS";
        case "transfer": return "TRANSFER BANK";
        case "ewallet": return "E-WALLET";
        case "cash":
        default: return "TUNAI";
      }
    };

    let paymentInstructions = "";
    if (canReceiveOrderPayment(order)) {
      const pmList: string[] = [];
      if (activeTenant.bankName && activeTenant.bankAccountNumber) {
        pmList.push(`• Transfer Bank: ${activeTenant.bankName} - ${activeTenant.bankAccountNumber} (a.n. ${activeTenant.bankAccountName || "-"})`);
      }
      if (activeTenant.ewalletName && activeTenant.ewalletNumber) {
        pmList.push(`• E-Wallet: ${activeTenant.ewalletName} - ${activeTenant.ewalletNumber} (a.n. ${activeTenant.ewalletAccountName || "-"})`);
      }
      if (pmList.length > 0) {
        paymentInstructions = `----------------------------------------\n💳 METODE PEMBAYARAN TERSEDIA:\n` + pmList.join("\n") + `\n`;
      }
    }

    const text = `🧾 *NOTA LAUNDRY - ${activeTenant.outletName.toUpperCase()}*
📍 ${activeTenant.address}
📞 ${activeTenant.phone}
----------------------------------------
No. Nota: ${order.invoiceNo}
Tanggal : ${formattedDate} ${formattedTime}
Pelanggan: ${order.customer?.name || "Pelanggan Umum"} (${order.customer?.phone || "-"})
----------------------------------------
${itemsSection}
----------------------------------------
TOTAL   : Rp ${order.totalAmount.toLocaleString("id-ID")}
Status  : ${order.paymentStatus === "paid" && !order.paymentNeedsReview ? `LUNAS (${formatReceiptPaymentMethod(order.paymentMethod)})` : orderPaymentLabel(order).toUpperCase()}
${paymentInstructions}----------------------------------------
⏰ Jam Buka Outlet:
${formatOutletOpeningHours(activeTenant.openingHours)}
----------------------------------------
Terima kasih telah mempercayakan pakaian Anda kepada Laundry Cleanique!`;

    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      toast.success("Teks Nota Disalin", "Rincian nota berhasil disalin ke clipboard.");
      setTimeout(() => setCopied(false), 2500);
    });
  };


  const getReceiptText = () => {
    const formatReceiptPaymentMethod = (method?: string) => {
      switch (method?.toLowerCase()) {
        case "qris": return "QRIS";
        case "transfer": return "TRANSFER BANK";
        case "ewallet": return "E-WALLET";
        case "cash":
        default: return "TUNAI";
      }
    };
    const paymentNote =
      order.paymentStatus === "paid" && !order.paymentNeedsReview
        ? `✅ LUNAS (${formatReceiptPaymentMethod(order.paymentMethod)})`
        : orderPaymentLabel(order).toUpperCase();

    let paymentInstructions = "";
    if (canReceiveOrderPayment(order)) {
      const pmList: string[] = [];
      if (activeTenant.bankName && activeTenant.bankAccountNumber) {
        pmList.push(`• *Transfer Bank:* ${activeTenant.bankName} - ${activeTenant.bankAccountNumber} (a.n. ${activeTenant.bankAccountName || "-"})`);
      }
      if (activeTenant.ewalletName && activeTenant.ewalletNumber) {
        pmList.push(`• *E-Wallet:* ${activeTenant.ewalletName} - ${activeTenant.ewalletNumber} (a.n. ${activeTenant.ewalletAccountName || "-"})`);
      }
      if (activeTenant.qrisInfo) {
        pmList.push(`• *QRIS:* Tersedia di kasir / tracking link`);
      }
      if (pmList.length > 0) {
        paymentInstructions = `\n💳 *Metode Pembayaran Tersedia:*\n` + pmList.join("\n") + `\n`;
      }
    }

    const itemsSummary =
      order.items && order.items.length > 0
        ? `🧺 *Rincian Layanan:*\n` +
          order.items
            .map(
              (it, idx) =>
                `  ${idx + 1}. ${it.serviceType} (${it.weightOrQty} ${it.unit} @ Rp ${it.pricePerUnit.toLocaleString("id-ID")}) = *Rp ${it.subtotal.toLocaleString("id-ID")}*`
            )
            .join("\n")
        : `🧺 *Layanan:* ${order.serviceType}\n⚖️ *Jumlah:* ${order.weightOrQty} ${order.unit} @ Rp ${order.pricePerUnit.toLocaleString("id-ID")}`;

    return `🧾 *NOTA DIGITAL - ${activeTenant.outletName.toUpperCase()}*\n\nHalo Kak ${order.customer?.name || "Pelanggan"}! 👋\nBerikut rincian nota pesanan cucian Anda:\n\n📄 *No. Nota:* ${order.invoiceNo}\n📅 *Tanggal:* ${formattedDate} ${formattedTime}\n${itemsSummary}\n💰 *Total Tagihan:* Rp ${order.totalAmount.toLocaleString("id-ID")}\n💳 *Status:* ${paymentNote}\n${paymentInstructions}\n⏰ *Jam Buka Outlet:*\n${formatOutletOpeningHours(activeTenant.openingHours)}\n\nTerima kasih telah mempercayakan pakaian Anda kepada kami! 🙏`;
  };

  const handleSendViaBaileys = async () => {
    if (!order.customer?.phone) {
      toast.warning("Nomor WA Tidak Ditemukan", "Pelanggan ini tidak memiliki nomor telepon terdaftar.");
      return;
    }
    if (!onSendBaileys) {
      handleSendWhatsAppManual();
      return;
    }

    try {
      setIsSendingViaBaileys(true);
      const text = getReceiptText();
      const res = await onSendBaileys(order.customer.phone, text);
      if (res.success) {
        toast.success(
          "Nota Terkirim!",
          `Berhasil dikirim ke WhatsApp ${order.customer.name || "pelanggan"} (${order.customer.phone}).`
        );
      } else {
        toast.error("Gagal Mengirim", res.error || "Membuka opsi WhatsApp...");
        handleSendWhatsAppManual();
      }
    } catch (err: any) {
      toast.error("Gagal Mengirim", err.message || "Beralih ke WhatsApp");
      handleSendWhatsAppManual();
    } finally {
      setIsSendingViaBaileys(false);
    }
  };

  const handleSendWhatsAppManual = () => {
    if (!order.customer?.phone) {
      toast.warning("Nomor WA Tidak Ditemukan", "Pelanggan ini tidak memiliki nomor telepon terdaftar.");
      return;
    }
    const cleanPhone = order.customer.phone.replace(/[^0-9]/g, "").replace(/^0/, "62");
    const text = getReceiptText();
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, "_blank");
  };


  return (
    <>
      {/* Print Specific CSS */}
      <style>{`
        @media print {
          @page {
            size: ${paperWidth === "58mm" ? "58mm auto" : "80mm auto"};
            margin: 0;
          }

          body * {
            visibility: hidden !important;
          }

          .receipt-print-area,
          .receipt-print-area * {
            visibility: visible !important;
          }

          .receipt-print-area {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: ${paperWidth === "58mm" ? "58mm" : "80mm"} !important;
            max-width: ${paperWidth === "58mm" ? "58mm" : "80mm"} !important;
            margin: 0 auto !important;
            padding: ${paperWidth === "58mm" ? "2mm 3mm" : "4mm 5mm"} !important;
            background: #ffffff !important;
            color: #000000 !important;
            box-shadow: none !important;
            border: none !important;
            font-size: ${paperWidth === "58mm" ? "9.5pt" : "11pt"} !important;
            line-height: 1.25 !important;
          }

          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {/* Screen Modal Overlay */}
      <ModalWrapper isOpen={isOpen && !!order} onClose={onClose} maxWidth="max-w-lg">
        <div className="bg-zinc-900 rounded-2xl w-full p-4 sm:p-6 shadow-2xl border border-zinc-800 my-auto text-white">
          {/* Header Actions */}
          <div className="flex items-center justify-between pb-3 border-b border-zinc-800 mb-4">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/30 text-blue-400 flex items-center justify-center">
                <Printer className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base text-zinc-100">
                  Cetak Struk
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Pratinjau cetak struk kasir
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-zinc-400 mb-3">Cetak thermal tersedia pada Premium melalui dialog browser. Pilih ukuran kertas 58 mm atau 80 mm.</p>

          {/* Paper Width Selector */}
          <div className="flex items-center justify-between bg-zinc-800/80 p-2 rounded-xl mb-4 text-xs">
            <span className="text-zinc-400 font-medium pl-1">Ukuran Kertas:</span>
            <div className="flex items-center gap-1.5 bg-zinc-900 p-1 rounded-lg border border-zinc-700/60">
              <button
                type="button"
                onClick={() => setPaperWidth("58mm")}
                className={`px-3 py-1 rounded-md font-semibold text-xs transition ${
                  paperWidth === "58mm"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                58mm
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth("80mm")}
                className={`px-3 py-1 rounded-md font-semibold text-xs transition ${
                  paperWidth === "80mm"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                80mm
              </button>
            </div>
          </div>

          {/* Thermal Receipt Paper Visual Container */}
          <div className="flex justify-center p-3 bg-zinc-950/60 rounded-xl border border-zinc-800/80 max-h-[62vh] overflow-y-auto">
            <div
              ref={receiptRef}
              style={{ width: paperWidth === "58mm" ? "290px" : "380px" }}
              className="receipt-print-area bg-white text-zinc-950 p-4 font-mono text-[11px] sm:text-xs shadow-xl rounded-sm transition-all duration-200"
            >
              {/* Header Toko */}
              <div className="text-center pb-2">
                <div className="font-extrabold text-sm sm:text-base tracking-tight uppercase">
                  {activeTenant.outletName}
                </div>
                <div className="text-[10px] text-zinc-600 mt-0.5 leading-tight">
                  {activeTenant.address}
                </div>
                <div className="text-[10px] text-zinc-600 mt-0.5">
                  Telp/WA: {activeTenant.phone}
                </div>
              </div>

              {/* Dashed line */}
              <div className="border-b border-dashed border-zinc-400 my-2" />

              {/* Info Nota */}
              <div className="space-y-0.5 text-[10.5px]">
                <div className="flex justify-between">
                  <span className="text-zinc-600">No. Nota:</span>
                  <span className="font-bold">{order.invoiceNo}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600">Tanggal:</span>
                  <span>{formattedDate} {formattedTime}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600">Pelanggan:</span>
                  <span className="font-bold truncate max-w-[150px]">
                    {order.customer?.name || "Pelanggan Umum"}
                  </span>
                </div>
                {order.customer?.phone && (
                  <div className="flex justify-between">
                    <span className="text-zinc-600">No. WA:</span>
                    <span>{order.customer.phone}</span>
                  </div>
                )}
              </div>

              {/* Dashed line */}
              <div className="border-b border-dashed border-zinc-400 my-2" />

              {/* Rincian Layanan Table */}
              <div className="text-[11px] space-y-1.5">
                {order.items && order.items.length > 0 ? (
                  order.items.map((it, idx) => (
                    <div
                      key={idx}
                      className="border-b border-dashed border-zinc-200 pb-1.5 last:border-0 last:pb-0"
                    >
                      <div className="font-bold text-zinc-900">{it.serviceType}</div>
                      <div className="flex justify-between items-center text-[10px] text-zinc-600 mt-0.5">
                        <span>
                          {it.weightOrQty} {it.unit} × Rp {it.pricePerUnit.toLocaleString("id-ID")}
                        </span>
                        <span className="font-bold text-zinc-900 text-[11px]">
                          Rp {it.subtotal.toLocaleString("id-ID")}
                        </span>
                      </div>
                      {it.notes && (
                        <div className="text-[9px] text-zinc-500 italic mt-0.5">
                          Ket: {it.notes}
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <div>
                    <div className="font-bold text-zinc-900">{order.serviceType}</div>
                    <div className="flex justify-between items-center text-[10px] text-zinc-600 mt-0.5">
                      <span>
                        {order.weightOrQty} {order.unit} × Rp {order.pricePerUnit.toLocaleString("id-ID")}
                      </span>
                      <span className="font-bold text-zinc-900 text-[11px]">
                        Rp {order.totalAmount.toLocaleString("id-ID")}
                      </span>
                    </div>
                  </div>
                )}
                {order.notes && (
                  <div className="text-[9.5px] text-zinc-500 italic mt-1 bg-zinc-50 p-1 rounded border border-zinc-200">
                    Catatan: {order.notes}
                  </div>
                )}
              </div>

              {/* Dashed line */}
              <div className="border-b border-dashed border-zinc-400 my-2" />

              {/* Total & Status Bayar */}
              <div className="space-y-1.5 pt-0.5">
                {order.items?.length && order.items.reduce((sum, item) => sum + item.subtotal, 0) !== order.totalAmount ? (
                  <div className="flex justify-between gap-2 text-xs">
                    <span>Koreksi nota</span>
                    <span>{(order.totalAmount - order.items.reduce((sum, item) => sum + item.subtotal, 0)).toLocaleString("id-ID")}</span>
                  </div>
                ) : null}
                <div className="flex justify-between items-center font-black text-xs sm:text-sm">
                  <span>TOTAL TAGIHAN:</span>
                  <span>Rp {order.totalAmount.toLocaleString("id-ID")}</span>
                </div>

                <div className="flex justify-between items-center pt-1">
                  <span className="text-[10px] font-semibold text-zinc-600">STATUS PEMBAYARAN:</span>
                  {order.paymentStatus === "paid" && !order.paymentNeedsReview ? (
                    <span className="font-black px-1.5 py-0.5 bg-zinc-900 text-white text-[10px] rounded">
                      LUNAS ({(() => {
                        switch (order.paymentMethod?.toLowerCase()) {
                          case "qris": return "QRIS";
                          case "transfer": return "TRANSFER BANK";
                          case "ewallet": return "E-WALLET";
                          default: return "TUNAI";
                        }
                      })()})
                    </span>
                  ) : (
                    <span className="font-black px-1.5 py-0.5 border border-zinc-900 text-zinc-900 text-[10px] rounded">
                      {orderPaymentLabel(order).toUpperCase()}
                    </span>
                  )}
                </div>

                {canReceiveOrderPayment(order) && (activeTenant.bankAccountNumber || activeTenant.ewalletNumber) && (
                  <div className="text-[9.5px] bg-zinc-50 border border-zinc-200 p-2 rounded mt-2 space-y-1">
                    <div className="font-bold text-zinc-800 text-[9px] uppercase tracking-wide">
                      Petunjuk Pembayaran Non-Tunai:
                    </div>
                    {activeTenant.bankAccountNumber && (
                      <div className="text-zinc-600 flex justify-between">
                        <span>Transfer {activeTenant.bankName || "Bank"}:</span>
                        <span className="font-bold text-zinc-900">{activeTenant.bankAccountNumber}</span>
                      </div>
                    )}
                    {activeTenant.ewalletNumber && (
                      <div className="text-zinc-600 flex justify-between">
                        <span>E-Wallet {activeTenant.ewalletName || ""}:</span>
                        <span className="font-bold text-zinc-900">{activeTenant.ewalletNumber}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Dashed line */}
              <div className="border-b border-dashed border-zinc-400 my-2.5" />

              {/* QR Code Container */}
              <div className="flex flex-col items-center justify-center pt-1 pb-1">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="QR Code Nota"
                    className="w-20 h-20 sm:w-24 sm:h-24 object-contain"
                  />
                ) : (
                  <div className="w-20 h-20 border border-zinc-300 flex items-center justify-center text-[9px] text-zinc-400">
                    QR Nota
                  </div>
                )}
                <div className="text-[9px] text-zinc-700 tracking-wider mt-1 text-center font-bold">
                  No. Nota: #{order.invoiceNo}
                </div>
              </div>

              {/* Syarat & Ketentuan Footer */}
              <div className="border-t border-dashed border-zinc-300 pt-2 mt-2 text-[8.5px] leading-tight text-zinc-500 text-center space-y-0.5">
                <p>1. Pengambilan cucian wajib membawa nota ini.</p>
                <p>2. Barang tidak diambil &gt; 30 hari di luar tanggung jawab kami.</p>
                <div className="py-1 font-medium text-zinc-600">
                  <p className="font-bold text-zinc-700">⏰ Jam Buka Outlet:</p>
                  {parseOpeningHours(activeTenant.openingHours).lines.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
                <p className="font-bold text-zinc-700 pt-0.5">
                  *** TERIMA KASIH ATAS KUNJUNGAN ANDA ***
                </p>
                <p className="text-[8px] text-zinc-400">Powered by Laundry Cleanique</p>
              </div>
            </div>
          </div>

          {/* Modal Footer Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 mt-4 pt-3 border-t border-zinc-800">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleCopyText}
                className="w-1/2 sm:w-auto px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-xs font-medium flex items-center justify-center gap-1.5 transition"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Tersalin!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Teks</span>
                  </>
                )}
              </button>

              {waData?.waMode === "baileys" && waData.status === "connected" ? (
                <div className="flex items-center gap-1 w-1/2 sm:w-auto">
                  <button
                    type="button"
                    onClick={handleSendViaBaileys}
                    disabled={isSendingViaBaileys}
                    className="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition disabled:opacity-50 cursor-pointer"
                    title="Kirim Nota via WhatsApp"
                  >
                    {isSendingViaBaileys ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Mengirim...</span>
                      </>
                    ) : (
                      <>
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                        <span>Kirim Otomatis</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleSendWhatsAppManual}
                    className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-xs transition cursor-pointer"
                    title="Buka WhatsApp"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleSendWhatsAppManual}
                  className="w-1/2 sm:w-auto px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer"
                  title="Kirim Nota via WhatsApp"
                >
                  <WhatsAppIcon className="w-3.5 h-3.5" />
                  <span>Kirim WhatsApp</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl border border-zinc-700 hover:bg-zinc-800 text-zinc-300 text-xs font-medium transition cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl border border-zinc-700 hover:bg-zinc-800 text-zinc-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                title="Unduh file PDF Struk Thermal"
              >
                <Download className="w-3.5 h-3.5 text-zinc-300" />
                <span>Unduh PDF</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                disabled={tenant?.tier !== "premium"}
                className={`flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer ${
                  "bg-blue-600 hover:bg-blue-500 text-white"
                }`}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>
                  Cetak Struk
                </span>
              </button>
            </div>
          </div>
        </div>
      </ModalWrapper>
    </>
  );
};
