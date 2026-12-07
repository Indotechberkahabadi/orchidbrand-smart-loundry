import React, { useState, useEffect } from "react";
import { Plus, Edit2, Trash2, CheckCircle2, XCircle, RefreshCw } from "lucide-react";
import { api } from "../../../utils/api";
import { Plan } from "../../../types";
import { PlanFormModal } from "./PlanFormModal";
import { useToast } from "../../common/ToastContext";
import { useConfirm } from "../../common/ConfirmContext";

export const PlansTab: React.FC = () => {
  const toast = useToast();
  const confirm = useConfirm();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);

  const fetchPlans = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ success: boolean; data: Plan[] }>("/api/plans");
      if (res.success && res.data) {
        setPlans(res.data);
      }
    } catch (err) {
      console.error("Gagal memuat paket:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPlans();
  }, []);

  const handleCreate = () => {
    setEditingPlan(null);
    setIsModalOpen(true);
  };

  const handleEdit = (plan: Plan) => {
    setEditingPlan(plan);
    setIsModalOpen(true);
  };

  const handleDelete = async (plan: Plan) => {
    const ok = await confirm({
      title: "Hapus Paket Langganan?",
      description: `Paket '${plan.name}' akan dihapus permanen jika belum memiliki riwayat tagihan.`,
      confirmText: "Ya, Hapus",
      cancelText: "Batal",
      variant: "danger",
    });
    if (!ok) return;

    try {
      const res = await api.delete<{ success: boolean; message?: string }>(`/api/plans/${plan.id}`);
      if (res && !res.success) {
        toast.error("Gagal Menghapus Paket", res.message || "Paket tidak dapat dihapus.");
        return;
      }
      toast.success("Paket Dihapus", `Paket ${plan.name} berhasil dihapus.`);
      fetchPlans();
    } catch (err: any) {
      toast.error("Gagal Menghapus Paket", err.message || "Gagal menghapus paket.");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 tracking-tight">Paket &amp; Harga Langganan</h2>
          <p className="text-xs text-zinc-500">Atur harga bulanan, kuota WhatsApp, batasan kasir, dan fitur per paket.</p>
        </div>
        <button
          onClick={handleCreate}
          className="bg-blue-700 hover:bg-blue-800 text-white font-semibold px-3.5 py-2 rounded-lg text-xs flex items-center gap-1.5 self-start transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah Paket
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-400">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-600" />
          <span>Memuat daftar paket...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {plans.map((plan) => {
            const isActive = plan.isActive === "true" || plan.isActive === true;
            return (
              <div
                key={plan.id}
                className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800/80 p-6 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <span className="text-[10px] font-extrabold font-mono tracking-wider px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 uppercase">
                        {plan.code}
                      </span>
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-2">
                        {plan.name}
                      </h3>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        isActive
                          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 border border-emerald-200"
                          : "bg-slate-100 text-slate-400"
                      }`}
                    >
                      {isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>

                  <div className="my-4">
                    <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
                      Rp {plan.pricePerMonth.toLocaleString("id-ID")}
                    </span>
                    <span className="text-xs text-slate-400 font-medium"> / bulan</span>
                  </div>

                  {plan.description && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 leading-relaxed">
                      {plan.description}
                    </p>
                  )}

                  <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Maks. Nomor WA:</span>
                      <span className="font-bold">{plan.maxWaNumbers} Nomor</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Maks. Akun Kasir:</span>
                      <span className="font-bold">{plan.maxStaff} Pengguna</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Kuota AI Harian:</span>
                      <span className="font-bold">{plan.aiTokenQuotaDaily} Pesan/hari</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Trial 7 Hari:</span>
                      <span className="font-bold">
                        {plan.isTrialAllowed === "true" || plan.isTrialAllowed === true
                          ? "Diizinkan"
                          : "Tidak"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-5 mt-6 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                  <button
                    onClick={() => handleEdit(plan)}
                    className="p-2 rounded-xl text-slate-600 hover:text-indigo-600 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all text-xs font-bold flex items-center gap-1.5"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Ubah</span>
                  </button>
                  <button
                    onClick={() => handleDelete(plan)}
                    className="p-2 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-all text-xs font-bold flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PlanFormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchPlans}
        plan={editingPlan}
      />
    </div>
  );
};
