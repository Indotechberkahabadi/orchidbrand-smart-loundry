import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Info,
  Loader2,
  MessageCircleOff,
  X,
} from "lucide-react";
import { Order, Role } from "../../types";
import { ModalWrapper } from "../common/ModalWrapper";
import WhatsAppIcon from "../common/WhatsAppIcon";

export interface OrderStatusConfirmModalProps {
  isOpen: boolean;
  order: Order | null;
  newStatus: string | null;
  currentUserRole: Role;
  isWaConnected: boolean;
  tenantWaMode?: string;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (options: { reason?: string; sendWa: boolean }) => Promise<void> | void;
}

const STATUS_LABELS: Record<string, string> = {
  pending: "Diproses",
  washing: "Diproses",
  drying_ironing: "Diproses",
  process: "Diproses",
  ready: "Siap Diambil",
  completed: "Selesai",
  cancelled: "Dibatalkan",
};

export const OrderStatusConfirmModal: React.FC<OrderStatusConfirmModalProps> = ({
  isOpen,
  order,
  newStatus,
  currentUserRole,
  isWaConnected,
  tenantWaMode,
  submitting,
  onClose,
  onConfirm,
}) => {
  const [sendWa, setSendWa] = useState(true);
  const [reason, setReason] = useState("");

  useEffect(() => {
    setSendWa(true);
    setReason("");
  }, [order?.id, newStatus, isOpen]);

  if (!order || !newStatus) return null;

  const currentLabel = STATUS_LABELS[order.status] || order.status;
  const targetLabel = STATUS_LABELS[newStatus] || newStatus;
  const rawPhone = order.customer?.phone?.trim() || "";
  const hasPhone = rawPhone.replace(/[^0-9]/g, "").length > 0;
  const isReadyTarget = newStatus === "ready";
  const isCompletedTarget = newStatus === "completed";
  const isAutoWa = isWaConnected || tenantWaMode === "baileys";

  const isUnpaidHandover = isCompletedTarget && order.paymentStatus === "unpaid";
  const staffBlockedUnpaid = isUnpaidHandover && currentUserRole !== "tenant_owner";
  const ownerNeedsReason = isUnpaidHandover && currentUserRole === "tenant_owner";
  const reasonValid = !ownerNeedsReason || reason.trim().length >= 3;
  const canConfirm = !submitting && !staffBlockedUnpaid && reasonValid;

  const confirmButtonLabel = submitting
    ? "Menyimpan..."
    : isReadyTarget && hasPhone && isAutoWa && sendWa
    ? "Ubah & Kirim WA Otomatis"
    : `Ya, Ubah ke ${targetLabel}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfirm) return;
    await onConfirm({
      reason: ownerNeedsReason ? reason.trim() : undefined,
      sendWa: isReadyTarget && hasPhone ? sendWa : false,
    });
  };

  return (
    <ModalWrapper
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      maxWidth="max-w-md"
    >
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-status-confirm-title"
        className="bg-white rounded-2xl border border-zinc-200 shadow-2xl overflow-hidden text-zinc-900"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-100 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 uppercase tracking-wider">
              Konfirmasi Perubahan Status
            </span>
            <h3
              id="order-status-confirm-title"
              className="text-base font-bold text-zinc-900 mt-1"
            >
              Ubah Status Pesanan?
            </h3>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex size-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 transition cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Order Summary + Transition */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500">No. Nota</span>
              <span className="font-mono font-bold text-zinc-900">{order.invoiceNo}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500">Pelanggan</span>
              <span className="font-semibold text-zinc-900 text-right truncate">
                {order.customer?.name || "Pelanggan Umum"}
              </span>
            </div>
            {hasPhone && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500">Nomor WhatsApp</span>
                <span className="font-mono text-zinc-700">{rawPhone}</span>
              </div>
            )}
            <div className="pt-2 border-t border-zinc-200/80 flex items-center justify-between gap-2">
              <span className="text-zinc-500">Perubahan</span>
              <div className="flex items-center gap-1.5 font-semibold">
                <span className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-zinc-700">
                  {currentLabel}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-blue-900">
                  {targetLabel}
                </span>
              </div>
            </div>
          </div>

          {/* WhatsApp Auto-Notification Detection Box */}
          {isReadyTarget ? (
            hasPhone ? (
              <div
                className={`rounded-xl border p-3.5 space-y-2.5 text-xs ${
                  !sendWa
                    ? "border-zinc-200 bg-zinc-50 text-zinc-700"
                    : isAutoWa
                    ? "border-emerald-200 bg-emerald-50/80 text-emerald-950"
                    : "border-sky-200 bg-sky-50/80 text-sky-950"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div
                    className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg ${
                      !sendWa
                        ? "bg-zinc-200 text-zinc-600"
                        : isAutoWa
                        ? "bg-emerald-600 text-white"
                        : "bg-sky-600 text-white"
                    }`}
                  >
                    {!sendWa ? (
                      <MessageCircleOff className="w-4 h-4" />
                    ) : isAutoWa ? (
                      <WhatsAppIcon className="w-4 h-4" />
                    ) : (
                      <ExternalLink className="w-3.5 h-3.5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold leading-snug">
                      {!sendWa
                        ? "Notifikasi WhatsApp Dilewati"
                        : isAutoWa
                        ? "Pesan WhatsApp Otomatis Akan Dikirim"
                        : "Notifikasi WhatsApp Mode Manual (WA Web)"}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed opacity-90">
                      {!sendWa ? (
                        "Status pesanan akan diperbarui tanpa mengirim pesan WhatsApp ke pelanggan."
                      ) : isAutoWa ? (
                        <>
                          Sistem akan otomatis mengirim pesan pemberitahuan cucian siap diambil ke{" "}
                          <strong>{order.customer?.name || "pelanggan"}</strong> ({rawPhone}) melalui
                          WhatsApp Gateway cabang.
                        </>
                      ) : (
                        <>
                          WhatsApp Gateway belum aktif otomatis; setelah status disimpan, tab WhatsApp Web
                          akan dibuka agar Anda dapat mengirim notifikasi ke{" "}
                          <strong>{rawPhone}</strong>.
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <label className="flex items-center gap-2 pt-2 border-t border-black/10 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={sendWa}
                    disabled={submitting}
                    onChange={(e) => setSendWa(e.target.checked)}
                    className="h-4 w-4 rounded accent-emerald-700 cursor-pointer"
                  />
                  <span className="font-semibold text-[11px]">
                    {isAutoWa
                      ? "Kirim notifikasi WhatsApp otomatis ke pelanggan"
                      : "Buka WhatsApp Web untuk kirim notifikasi"}
                  </span>
                </label>
              </div>
            ) : (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 flex items-start gap-2.5 text-xs text-zinc-700">
                <Info className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-zinc-900">Tidak Ada Nomor WhatsApp</p>
                  <p className="text-[11px] text-zinc-600 mt-0.5">
                    Pelanggan ini belum memiliki nomor WhatsApp, sehingga tidak ada pesan yang akan dikirim.
                  </p>
                </div>
              </div>
            )
          ) : (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 flex items-start gap-2.5 text-xs text-zinc-700">
              <MessageCircleOff className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-zinc-900">Tidak Mengirim Pesan WhatsApp Otomatis</p>
                <p className="text-[11px] text-zinc-600 mt-0.5">
                  Notifikasi WhatsApp otomatis hanya dikirim saat status diubah ke{" "}
                  <strong>Siap Diambil</strong>.
                </p>
              </div>
            </div>
          )}

          {/* Completed Finality + Unpaid Handover Rules */}
          {isCompletedTarget && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 flex items-start gap-2 text-[11px] text-amber-900">
              <CheckCircle2 className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Status <strong>Selesai</strong> bersifat final dan akan mengunci nota agar tidak diubah lagi.
              </span>
            </div>
          )}

          {staffBlockedUnpaid && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-3 flex items-start gap-2 text-xs text-rose-900"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Nota Belum Lunas</p>
                <p className="text-[11px] mt-0.5">
                  Catat pelunasan terlebih dahulu atau minta persetujuan Owner untuk menyerahkan cucian
                  dengan piutang.
                </p>
              </div>
            </div>
          )}

          {ownerNeedsReason && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-2 text-xs">
              <div className="flex items-start gap-2 text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-[11px] leading-snug">
                  Nota masih <strong>Belum Lunas</strong>. Isi alasan serah terima dengan piutang
                  sebagai catatan audit.
                </p>
              </div>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-zinc-800">
                  Alasan Owner (min. 3 karakter)
                </span>
                <textarea
                  rows={2}
                  required
                  maxLength={1000}
                  disabled={submitting}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Contoh: Pelanggan langganan bayar akhir minggu"
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-xs text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-zinc-100 bg-zinc-50 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-10 px-4 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-100 text-xs font-semibold text-zinc-700 transition cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!canConfirm}
            className={`min-h-10 px-4 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-50 ${
              isReadyTarget && hasPhone && isAutoWa && sendWa
                ? "bg-emerald-600 hover:bg-emerald-700"
                : "bg-blue-700 hover:bg-blue-800"
            }`}
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{confirmButtonLabel}</span>
          </button>
        </div>
      </form>
    </ModalWrapper>
  );
};
