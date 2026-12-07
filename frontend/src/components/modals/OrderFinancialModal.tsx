import { type FormEvent, useEffect, useState } from "react";
import { api } from "../../utils/api";
import { businessTimeInput, parseBusinessTimeInput, WIB_TIME_ZONE } from "../../utils/businessDate";
import { formatCurrency } from "../../utils/formatUtils";
import type { CashierShift, Order } from "../../types";
import { ModalWrapper } from "../common/ModalWrapper";
import { useToast } from "../common/ToastContext";

type Action = "correct_receipt" | "confirm_unpaid" | "refund";
type AuditLine = { id: string; action: string; reason: string; createdAt: string };
const labels: Record<string, string> = {
  payment_received: "Pembayaran dicatat", correct_receipt: "Pembayaran dikoreksi",
  confirm_unpaid: "Dikonfirmasi belum bayar", refund: "Refund penuh",
  cancel_order: "Nota dibatalkan", handover_on_credit: "Serah terima dengan piutang",
  replacement: "Nota pengganti",
};
const field = "mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-2 text-sm";

export function OrderFinancialModal({ order, onClose, onSaved }: {
  order: Order; onClose: () => void; onSaved: () => Promise<unknown>;
}) {
  const toast = useToast();
  const receipt = order.cashEntries?.find(entry => entry.kind === "receipt");
  const refunded = order.paymentStatus === "refunded";
  const [action, setAction] = useState<Action>("correct_receipt");
  const [amount, setAmount] = useState(String(receipt?.amount ?? order.totalAmount));
  const [method, setMethod] = useState(receipt?.method || order.paymentMethod || "cash");
  const [refundMethod, setRefundMethod] = useState("transfer");
  const [refundShift, setRefundShift] = useState("");
  const [reason, setReason] = useState("");
  const originalReceipt = receipt?.occurredAt || order.paidAt || "";
  const originalWib = businessTimeInput(originalReceipt);
  const [receivedAt, setReceivedAt] = useState(originalWib);
  const [returnedAt, setReturnedAt] = useState("");
  const [shiftList, setShiftList] = useState<CashierShift[]>([]);
  const [history, setHistory] = useState<AuditLine[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [shiftError, setShiftError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    api.get<{ success: boolean; data: AuditLine[] }>("/api/orders/" + encodeURIComponent(order.id) + "/financial-history", options)
      .then(response => { if (!controller.signal.aborted && response.success) setHistory(response.data); else if (!controller.signal.aborted) setHistoryError(true); })
      .catch(() => { if (!controller.signal.aborted) setHistoryError(true); });
    api.get<{ success: boolean; data: CashierShift[] }>("/api/shifts/history", options)
      .then(response => {
        if (controller.signal.aborted) return;
        if (response.success) {
          const activeOpen = response.data.filter(shift => shift.status === "open");
          setShiftList(activeOpen);
          if (activeOpen.length === 1) setRefundShift(activeOpen[0].id);
        } else setShiftError(true);
      })
      .catch(() => { if (!controller.signal.aborted) setShiftError(true); });
    return () => controller.abort();
  }, [order.id]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const data = action === "correct_receipt" ? {
        action, reason, amount: Number(amount), method,
        receivedAt: receivedAt === originalWib && originalReceipt ? originalReceipt : parseBusinessTimeInput(receivedAt),
      } : action === "refund" ? {
        action, reason, method: refundMethod, returnedAt: returnedAt ? parseBusinessTimeInput(returnedAt) : new Date().toISOString(),
        shiftId: refundMethod === "cash" ? refundShift || undefined : undefined,
      } : { action, reason };
      const result = await api.post<{ success: boolean; message?: string }>(
        "/api/orders/" + encodeURIComponent(order.id) + "/financial-actions", data
      );
      if (!result.success) throw new Error(result.message || "Perubahan belum dapat disimpan.");
      await onSaved();
      toast.success("Transaksi Diperbarui", result.message);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Perubahan belum dapat disimpan.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalWrapper isOpen onClose={() => !loading && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Pencatatan transaksi pesanan" className="max-h-[90dvh] overflow-auto rounded-xl border border-zinc-200 bg-white p-4 text-zinc-900 sm:p-5">
        <header className="flex items-center justify-between gap-3">
          <div><h3 className="font-semibold">Transaksi pesanan</h3><p className="break-all text-xs text-zinc-600">{order.invoiceNo}</p></div>
          <button type="button" disabled={loading} onClick={onClose} className="min-h-10 rounded-lg px-2 text-sm hover:bg-zinc-100">Tutup</button>
        </header>
        {!refunded && (receipt || order.paymentNeedsReview) && (
          <form onSubmit={submit} className="mt-4 space-y-3">
            <label className="block text-sm font-medium">Tindakan
              <select className={field} value={action} onChange={event => setAction(event.target.value as Action)}>
                <option value="correct_receipt">Koreksi catatan pembayaran</option>
                {order.paymentNeedsReview && <option value="confirm_unpaid">Konfirmasi belum bayar</option>}
                {!!receipt?.amount && <option value="refund">Catat refund penuh</option>}
              </select>
            </label>
            {action === "correct_receipt" && <>
              <p className="text-xs text-zinc-600">Isi sesuai dana yang benar-benar diterima. Untuk perubahan harga setelah bayar, catat refund penuh dan buat nota pengganti.</p>
              <label className="block text-sm font-medium">Nominal diterima
                <input className={field} type="number" min="0" step="1" required value={amount} onChange={event => setAmount(event.target.value)} />
              </label>
              <label className="block text-sm font-medium">Metode
                <select className={field} value={method} onChange={event => setMethod(event.target.value)}>
                  <option value="cash">Tunai</option><option value="qris">QRIS</option>
                  <option value="transfer">Transfer</option><option value="ewallet">E-Wallet</option>
                </select>
              </label>
              <label className="block text-sm font-medium">Waktu diterima (WIB)
                <input className={field} type="datetime-local" step={1} required value={receivedAt} onChange={event => setReceivedAt(event.target.value)} />
              </label>
            </>}
            {action === "refund" && <>
              <p className="text-sm text-zinc-700">Catat setelah dana {formatCurrency(receipt?.amount || 0)} dikembalikan.</p>
              <label className="block text-sm font-medium">Metode pengembalian
                <select className={field} value={refundMethod} onChange={event => setRefundMethod(event.target.value)}>
                  <option value="transfer">Transfer</option><option value="cash">Tunai</option>
                </select>
              </label>
              {refundMethod === "cash" && <label className="block text-sm font-medium">Sumber uang tunai
                <select className={field} value={refundShift} onChange={event => setRefundShift(event.target.value)}>
                  <option value="">Dari luar laci</option>
                  {shiftList.map(shift => <option key={shift.id} value={shift.id}>Laci {shift.cashierName || "Kasir"} · {new Date(shift.openedAt).toLocaleString("id-ID", { timeZone: WIB_TIME_ZONE })}</option>)}
                </select>
                {shiftError && <span role="alert" className="text-xs text-rose-700">Shift belum dapat dimuat. Tutup dialog dan coba lagi.</span>}
              </label>}
              <label className="block text-sm font-medium">Waktu dana keluar (WIB)
                <input className={field} type="datetime-local" step={1} value={returnedAt} onChange={event => setReturnedAt(event.target.value)} />
                <span className="text-xs font-normal text-zinc-600">Kosongkan untuk waktu saat ini.</span>
              </label>
            </>}
            <label className="block text-sm font-medium">Alasan
              <textarea className={field} rows={2} required minLength={3} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} />
            </label>
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            <button type="submit" disabled={loading || (action === "refund" && refundMethod === "cash" && shiftError)} className="min-h-11 w-full rounded-lg bg-zinc-900 px-4 text-sm font-semibold text-white disabled:opacity-60">{loading ? "Menyimpan…" : "Simpan transaksi"}</button>
          </form>
        )}
        <details className="mt-4 border-t border-zinc-200 pt-3 text-xs text-zinc-700">
          <summary className="cursor-pointer font-semibold">Riwayat perubahan</summary>
          {historyError && <p role="alert" className="mt-2">Riwayat belum dapat dimuat.</p>}
          <ul className="mt-2 space-y-2">
            {history.map(event => <li key={event.id}>
              <strong>{labels[event.action] || event.action}</strong>
              <p>{new Date(event.createdAt).toLocaleString("id-ID", { timeZone: WIB_TIME_ZONE })} WIB</p>
              <p className="break-words">{event.reason}</p>
            </li>)}
          </ul>
        </details>
      </div>
    </ModalWrapper>
  );
}
