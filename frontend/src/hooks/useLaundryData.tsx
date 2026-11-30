import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  CashflowStats,
  Order,
  OrderItem,
  Customer,
  Expense,
  Tenant,
  User,
  Role,
  LaundryService,
} from "../types";
import { useToast } from "../components/common/ToastContext";
import { useConfirm } from "../components/common/ConfirmContext";
import { authHeaders } from "../utils/api";

const API_BASE = "/api";

interface UseLaundryDataProps {
  tenantId: string;
  currentUser: User | null;
}

export function useLaundryData({ tenantId, currentUser }: UseLaundryDataProps) {
  const toast = useToast();
  const confirm = useConfirm();

  const [loading, setLoading] = useState(true);

  // Data states
  const [stats, setStats] = useState<CashflowStats>({
    totalIncome: 0,
    pendingPaymentAmount: 0,
    totalExpense: 0,
    netProfit: 0,
    totalOrdersCount: 0,
    activeOrdersCount: 0,
    readyOrdersCount: 0,
    completedOrdersCount: 0,
  });

  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [users, setUsers] = useState<User[]>([]);

  const requestGeneration = useRef(0);

  // Fetch all initial data
  const fetchData = useCallback(async () => {
    const generation = ++requestGeneration.current;
    try {
      setLoading(true);

      // 1. Stats (Only for superadmin & tenant_owner)
      if (currentUser?.role !== "staff") {
        const statsRes = await fetch(`${API_BASE}/stats/cashflow?tenantId=${tenantId}`, {
          headers: authHeaders(),
        });
        if (statsRes.ok) {
          const json = await statsRes.json();
          if (generation === requestGeneration.current && json.success) setStats(json.data);
        }
      }

      // 2. Orders
      const ordersRes = await fetch(`${API_BASE}/orders?tenantId=${tenantId}`, {
        headers: authHeaders(),
      });
      if (ordersRes.ok) {
        const json = await ordersRes.json();
        if (generation === requestGeneration.current && json.success) setOrders(json.data);
      }

      // 3. Customers
      const custRes = await fetch(`${API_BASE}/customers?tenantId=${tenantId}`, {
        headers: authHeaders(),
      });
      if (custRes.ok) {
        const json = await custRes.json();
        if (generation === requestGeneration.current && json.success) setCustomers(json.data);
      }

      // 4. Expenses (Only for superadmin & tenant_owner)
      if (currentUser?.role !== "staff") {
        const expRes = await fetch(`${API_BASE}/expenses?tenantId=${tenantId}`, {
          headers: authHeaders(),
        });
        if (expRes.ok) {
          const json = await expRes.json();
          if (generation === requestGeneration.current && json.success) setExpenses(json.data);
        }
      }

      // 5. Tenants: Superadmin fetches all tenants; Non-superadmin fetches active tenant
      if (currentUser?.role === "superadmin") {
        const tenantsRes = await fetch(`${API_BASE}/tenants`, {
          headers: authHeaders(),
        });
        if (tenantsRes.ok) {
          const json = await tenantsRes.json();
          if (generation === requestGeneration.current && json.success) setTenants(json.data);
        }
      } else {
        const targetTenantId = tenantId && tenantId !== "all" ? tenantId : currentUser?.tenantId;
        if (targetTenantId) {
          try {
            const tenantRes = await fetch(`${API_BASE}/tenants/${targetTenantId}`, {
              headers: authHeaders(),
            });
            if (tenantRes.ok) {
              const json = await tenantRes.json();
              if (generation === requestGeneration.current && json.success && json.data) {
                setTenants([json.data]);
              }
            }
          } catch (tErr) {
            console.warn("Failed fetching active tenant:", tErr);
          }
        }
      }

      // 6. Users (Super Admin data only)
      if (currentUser?.role === "superadmin") {
        const usersRes = await fetch(`${API_BASE}/users`, {
          headers: authHeaders(),
        });
        if (usersRes.ok) {
          const json = await usersRes.json();
          if (generation === requestGeneration.current && json.success) setUsers(json.data);
        }
      }
    } catch (err) {
      console.error("Fetch error:", err);
    } finally {
      if (generation === requestGeneration.current) setLoading(false);
    }
  }, [tenantId, currentUser?.role]);

  useEffect(() => {
    if (currentUser) {
      setOrders([]); setCustomers([]); setExpenses([]); setTenants([]);
      fetchData();
    }
  }, [fetchData, currentUser]);

  // Do not retain privileged administrative data if the authenticated role changes
  // (for example after logout/login in the same browser tab).
  useEffect(() => {
    if (currentUser?.role !== "superadmin") {
      setUsers([]);
    }
  }, [currentUser?.role]);

  const askOwnerReason = async (title: string, detail: string) => {
    let reason = "";
    const accepted = await confirm({
      title,
      description: <div className="space-y-2">
        <p>{detail}</p>
        <label className="block text-sm font-medium">Alasan
          <textarea required rows={2} maxLength={1000} onChange={event => { reason = event.target.value.trim(); }}
            className="mt-1 block w-full rounded-lg border border-zinc-300 p-2" />
        </label>
      </div>,
      confirmText: "Simpan", cancelText: "Kembali", variant: "warning",
    });
    if (accepted && reason.length < 3) toast.error("Alasan wajib diisi", "Isi alasan minimal tiga karakter.");
    return accepted && reason.length >= 3 ? reason : null;
  };

  const handleUpdateStatus = async (orderId: string, newStatus: string, reason?: string) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    if (newStatus === "completed" && targetOrder?.paymentStatus === "unpaid" && !reason) {
      if (currentUser?.role !== "tenant_owner") {
        toast.error("Nota Belum Lunas", "Catat pembayaran atau minta Owner menyetujui serah terima dengan piutang.");
        return;
      }
      const approved = await askOwnerReason("Serahkan dengan piutang?", "Nota tetap Belum Lunas sampai pembayaran diterima.");
      if (!approved) return;
      reason = approved;
    }
    const statusLabels: Record<string, string> = {
      process: "Diproses",
      ready: "Siap Diambil",
      completed: "Selesai",
      cancelled: "Dibatalkan",
      pending: "Diproses",
      washing: "Diproses",
      drying_ironing: "Diproses",
    };
    const label = statusLabels[newStatus] || newStatus;

    try {
      const res = await fetch(`${API_BASE}/orders/${orderId}/status`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ status: newStatus, reason }),
      });
      const data = await res.json();
      if (data.success) {
        fetchData();
        toast.success(
          "Status Cucian Diperbarui",
          targetOrder
            ? `Pesanan ${targetOrder.invoiceNo} kini di tahap: ${label}`
            : `Status berhasil diubah ke ${label}`
        );
        if (data.waData && newStatus === "ready") {
          if (data.waData.queued) {
            toast.info("WhatsApp dalam antrean", "Pengiriman diproses di latar belakang. Status tersedia pada log WhatsApp.");
          } else if (data.waData.autoSent) {
            toast.success(
              "WA Terkirim Otomatis!",
              `Notifikasi berhasil dikirim via Baileys ke nomor ${data.waData.phone || "pelanggan"}.`
            );
          } else if (data.waData.waUrl) {
            toast.info("Notifikasi WhatsApp", "Membuka WhatsApp untuk mengirim pesan ke pelanggan...");
            window.open(data.waData.waUrl, "_blank");
          }
        }
      } else {
        toast.error("Gagal Memperbarui Status", data.message || "Terjadi kesalahan pada server");
      }
    } catch (err: any) {
      console.error("Update status error:", err);
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
  };

  const handleUpdatePayment = async (
    orderId: string,
    paymentStatus: string,
    paymentMethod = "cash"
  ): Promise<boolean> => {
    try {
      const response = await fetch(API_BASE + "/orders/" + encodeURIComponent(orderId) + "/payment", {
        method: "PATCH", headers: authHeaders(), body: JSON.stringify({ paymentStatus, paymentMethod }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Pembayaran belum dapat disimpan.");
      await fetchData();
      toast.success("Pembayaran Dicatat", "Nota sudah lunas.");
      return true;
    } catch (error) {
      toast.error("Gagal Mencatat Pembayaran", error instanceof Error ? error.message : "Coba lagi.");
      return false;
    }
  };


  // Create Order
  const handleCreateOrder = async (orderData: {
    customerId?: string;
    newCustomer?: {
      name: string;
      phone: string;
      address?: string;
      notes?: string;
    };
    serviceType: string;
    weightOrQty: number;
    unit: string;
    pricePerUnit: number;
    totalAmount?: number;
    items?: OrderItem[];
    paymentStatus: string;
    paymentMethod: string;
    notes?: string;
    estimatedCompletionAt?: string;
    replacesOrderId?: string;
  }): Promise<boolean> => {
    const totalAmount =
      orderData.totalAmount !== undefined
        ? orderData.totalAmount
        : orderData.items && orderData.items.length > 0
        ? orderData.items.reduce((sum, it) => sum + it.subtotal, 0)
        : orderData.weightOrQty * orderData.pricePerUnit;
    try {
      const res = await fetch(`${API_BASE}/orders`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          tenantId,
          ...orderData,
          totalAmount,
        }),
      });
      const data = await res.json();
      if (data.success) {
        fetchData();
        const waNote = data.waData?.queued ? "Notifikasi WhatsApp masuk antrean." : data.waData?.autoSent
          ? " • Notifikasi WA nota digital otomatis terkirim!"
          : "";
        toast.success(
          "Pesanan Berhasil Dibuat",
          `Nota ${data.data?.invoiceNo || ""} sebesar Rp ${Number(data.data?.totalAmount ?? totalAmount).toLocaleString("id-ID")} telah tercatat.${waNote}`
        );
        return true;
      } else {
        toast.error("Gagal Membuat Order", data.message || "Terjadi kesalahan pada server");
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
    return false;
  };

  // Update Order Details
  const handleUpdateOrder = async (orderId: string, updatedData: unknown): Promise<boolean> => {
    try {
      const res = await fetch(`${API_BASE}/orders/${orderId}`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify(updatedData),
      });
      const data = await res.json();
      if (data.success) {
        fetchData();
        toast.success("Pesanan Diperbarui", "Perubahan rincian pesanan kasir berhasil disimpan.");
        return true;
      } else {
        toast.error("Gagal Memperbarui Pesanan", data.message || "Terjadi kesalahan pada server");
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
    return false;
  };

  const handleCancelOrder = async (order: Order) => {
    if (order.paymentStatus !== "unpaid" || order.status === "completed") {
      if (currentUser?.role !== "tenant_owner") {
        toast.error("Perlu Owner", "Minta Owner membatalkan nota ini.");
        return;
      }
      const reason = await askOwnerReason("Batalkan nota " + order.invoiceNo + "?", "Catat refund setelah dana dikembalikan.");
      if (reason) await handleUpdateStatus(order.id, "cancelled", reason);
      return;
    }
    const confirmed = await confirm({
      title: "Batalkan pesanan?",
      description: "Nota " + order.invoiceNo + " akan ditandai Dibatalkan.",
      confirmText: "Batalkan Pesanan", cancelText: "Kembali", variant: "danger",
    });
    if (confirmed) await handleUpdateStatus(order.id, "cancelled");
  };


  // Delete Order Permanently
  const handleDeleteOrder = async (orderId: string) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    const confirmed = await confirm({
      title: "Hapus Pesanan Permanen?",
      description: (
        <span>
          Apakah Anda yakin ingin menghapus data pesanan{" "}
          <strong>{targetOrder?.invoiceNo || orderId}</strong> secara permanen dari basis data?
          Tindakan ini tidak dapat dibatalkan.
        </span>
      ),
      confirmText: "Hapus Permanen",
      cancelText: "Batal",
      variant: "danger",
    });

    if (!confirmed) return;

    try {
      const res = await fetch(`${API_BASE}/orders/${orderId}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (data.success) {
        fetchData();
        toast.success("Pesanan Dihapus", "Data pesanan telah dihapus dari sistem.");
      } else {
        toast.error("Gagal Menghapus", data.message || "Terjadi kesalahan.");
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
  };

  // Create Expense / Income
  const handleCreateExpense = async (expenseData: {
    type?: "income" | "expense";
    category: string;
    amount: number;
    notes: string;
    expenseDate: string;
  }) => {
    try {
      const res = await fetch(`${API_BASE}/expenses`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          tenantId,
          ...expenseData,
        }),
      });
      const data = await res.json();
      if (data.success) {
        fetchData();
        const isIncome = expenseData.type === "income";
        toast.success(
          isIncome ? "Pemasukan Berhasil Dicatat" : "Pengeluaran Berhasil Dicatat",
          `${expenseData.category}: Rp ${expenseData.amount.toLocaleString("id-ID")}`
        );
      } else {
        toast.error("Gagal Mencatat Kas", data.message || "Terjadi kesalahan pada server");
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
  };

  // Delete Expense / Income with Confirmation Modal
  const handleDeleteExpense = async (id: string) => {
    const exp = expenses.find((e) => e.id === id);
    const isIncome = exp?.type === "income";
    const confirmed = await confirm({
      title: isIncome ? "Hapus Catatan Pemasukan?" : "Hapus Catatan Pengeluaran?",
      description: exp ? (
        <span>
          Apakah Anda yakin ingin menghapus catatan {isIncome ? "pemasukan" : "pengeluaran"}{" "}
          <strong>{exp.category}</strong> (<em>"{exp.notes}"</em>) sebesar{" "}
          <strong className={isIncome ? "text-emerald-600 font-mono" : "text-rose-600 font-mono"}>
            Rp {exp.amount.toLocaleString("id-ID")}
          </strong>
          ? Tindakan ini tidak dapat dibatalkan.
        </span>
      ) : (
        "Apakah Anda yakin ingin menghapus catatan transaksi ini? Tindakan ini tidak dapat dibatalkan."
      ),
      confirmText: isIncome ? "Hapus Pemasukan" : "Hapus Pengeluaran",
      cancelText: "Batal",
      variant: "danger",
    });

    if (!confirmed) return;

    try {
      const res = await fetch(`${API_BASE}/expenses/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (res.ok) {
        fetchData();
        toast.success("Catatan Dihapus", "Catatan transaksi berhasil dihapus dari buku kas.");
      } else {
        toast.error("Gagal Menghapus", "Server mengembalikan respons gagal.");
      }
    } catch (err: any) {
      console.error("Delete expense error:", err);
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server.");
    }
  };

  // Create Customer
  const handleCreateCustomer = async (custData: {
    name: string;
    phone: string;
    address?: string;
    notes?: string;
  }) => {
    try {
      const res = await fetch(`${API_BASE}/customers`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ tenantId, ...custData }),
      });
      const data = await res.json();
      if (data.success) {
        fetchData();
        toast.success(
          "Pelanggan Berhasil Ditambahkan",
          `${custData.name} (${custData.phone}) siap menerima pesanan laundry.`
        );
      } else {
        toast.error("Gagal Menambah Pelanggan", data.message || "Terjadi kesalahan pada server");
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
  };

  // Update Customer
  const handleUpdateCustomer = async (
    id: string,
    updatedData: { name: string; phone: string; address?: string; notes?: string }
  ) => {
    try {
      const res = await fetch(`${API_BASE}/customers/${id}`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify(updatedData),
      });
      const data = await res.json();
      if (data.success) {
        fetchData();
        toast.success(
          "Data Pelanggan Diperbarui",
          `Informasi kontak ${updatedData.name} berhasil diperbarui.`
        );
      } else {
        toast.error("Gagal Memperbarui Pelanggan", data.message || "Terjadi kesalahan");
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
  };

  // Delete Customer with Confirmation Modal
  const handleDeleteCustomer = async (id: string) => {
    const cust = customers.find((c) => c.id === id);
    const confirmed = await confirm({
      title: "Hapus Data Pelanggan?",
      description: cust ? (
        <span>
          Apakah Anda yakin ingin menghapus data pelanggan <strong>{cust.name}</strong> ({cust.phone})?
          Seluruh histori pesanan dan kontak pelanggan ini akan dihapus dari direktori.
        </span>
      ) : (
        "Apakah Anda yakin ingin menghapus data pelanggan ini? Tindakan ini tidak dapat dibatalkan."
      ),
      confirmText: "Hapus Pelanggan",
      cancelText: "Batal",
      variant: "danger",
    });

    if (!confirmed) return;

    try {
      const res = await fetch(`${API_BASE}/customers/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (data.success) {
        fetchData();
        toast.success("Pelanggan Berhasil Dihapus", `Data ${cust?.name || "pelanggan"} telah dihapus.`);
      } else {
        toast.error("Gagal Menghapus Pelanggan", data.message || "Terjadi kesalahan");
      }
    } catch (err: any) {
      console.error("Delete customer error:", err);
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
  };

  // Toggle User Status
  const handleToggleUserStatus = async (userId: string, currentStatus: "active" | "inactive") => {
    const targetUser = users.find((u) => u.id === userId);
    if (targetUser?.role === "superadmin") {
      toast.warning("Aksi Dibatasi", "Akun Super Admin selalu berstatus aktif.");
      return;
    }

    const nextStatus = currentStatus === "active" ? "inactive" : "active";

    if (currentStatus === "active") {
      const confirmed = await confirm({
        title: "Nonaktifkan Akun Pengguna?",
        description: targetUser ? (
          <span>
            Apakah Anda yakin ingin menonaktifkan akun <strong>{targetUser.name}</strong> (
            {targetUser.email})? Pengguna tidak akan dapat login ke dalam sistem selama status akun
            nonaktif.
          </span>
        ) : (
          "Pengguna tidak akan dapat login ke dalam sistem selama status akun nonaktif."
        ),
        confirmText: "Nonaktifkan Akun",
        cancelText: "Batal",
        variant: "warning",
      });
      if (!confirmed) return;
    }

    try {
      const res = await fetch(`${API_BASE}/users/${userId}/status`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        fetchData();
        toast.success(
          "Status Akun Diperbarui",
          `Akun ${targetUser?.name || "Pengguna"} sekarang ${nextStatus === "active" ? "Aktif" : "Nonaktif"}.`
        );
      } else {
        toast.error("Gagal Mengubah Status", "Respons server tidak berhasil.");
      }
    } catch (err: any) {
      console.error("Toggle status error:", err);
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
  };

  // Update User Subscription Date
  const handleUpdateUserSubscription = async (userId: string, subscriptionUntil: string) => {
    const targetUser = users.find((u) => u.id === userId);
    try {
      const res = await fetch(`${API_BASE}/users/${userId}/status`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ subscriptionUntil }),
      });
      if (res.ok) {
        fetchData();
        toast.success(
          "Masa Langganan Diperbarui",
          `Akun ${targetUser?.name || "Pengguna"} aktif hingga ${subscriptionUntil}.`
        );
      } else {
        toast.error("Gagal Memperbarui Langganan", "Respons server gagal.");
      }
    } catch (err: any) {
      console.error("Update subscription error:", err);
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
  };

  // Extend User Subscription (+X days or specific date)
  const handleExtendUserSubscription = async (
    userId: string,
    payload: { days?: number; newDate?: string; activate: boolean }
  ) => {
    const targetUser = users.find((u) => u.id === userId);
    try {
      const res = await fetch(`${API_BASE}/users/${userId}/extend`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        fetchData();
        toast.success(
          "Masa Aktif Diperpanjang!",
          data.message || `Akun ${targetUser?.name || "Pengguna"} berhasil diperpanjang.`
        );
      } else {
        toast.error("Gagal Memperpanjang Masa Aktif", data.message || "Respons server gagal.");
      }
    } catch (err: any) {
      console.error("Extend subscription error:", err);
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
  };

  // Create Tenant
  const handleCreateTenant = async (tenantData: {
    outletName: string;
    phone: string;
    address: string;
    city?: string;
    ownerName: string;
    ownerEmail: string;
    password?: string;
    bankName?: string;
    bankAccountNumber?: string;
    bankAccountName?: string;
    qrisInfo?: string;
    openingHours?: string;
  }) => {
    try {
      const res = await fetch(`${API_BASE}/tenants`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(tenantData),
      });
      const data = await res.json();
      if (data.success) {
        fetchData();
        toast.success(
          "Cabang Outlet Berhasil Didaftarkan",
          `${tenantData.outletName} telah dibuat dengan pemilik ${tenantData.ownerName}.`
        );
      } else {
        toast.error("Gagal Membuat Tenant", data.message || "Terjadi kesalahan pada server");
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
  };

  // Update Tenant Profile
  const handleUpdateTenant = async (id: string, tenantData: {
    outletName?: string;
    phone?: string;
    address?: string;
    city?: string;
    ownerName?: string;
    services?: LaundryService[];
    status?: string;
    subscriptionUntil?: string;
    enableCashierShift?: string;
    bankName?: string;
    bankAccountNumber?: string;
    bankAccountName?: string;
    qrisInfo?: string;
    openingHours?: string;
    [key: string]: unknown;
  }) => {
    try {
      const res = await fetch(`${API_BASE}/tenants/${id}`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify(tenantData),
      });
      const data = await res.json();
      if (data.success) {
        setTenants((prev) =>
          prev.map((t) => (t.id === id ? ({ ...t, ...tenantData } as Tenant) : t))
        );
        await fetchData();
        return true;
      } else {
        toast.error("Gagal Menyimpan", data.message || "Terjadi kesalahan pada server");
        return false;
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
      return false;
    }
  };

  // Delete Tenant (Superadmin only)
  const handleDeleteTenant = async (id: string, outletName: string): Promise<boolean> => {
    const confirmed = await confirm({
      title: "Arsipkan Cabang",
      description: `Cabang "${outletName}" akan diarsipkan. Histori transaksi tetap tersimpan dan pemulihan mengikuti kuota aktif.`,
      confirmText: "Arsipkan Cabang",
      variant: "danger" as const,
    });
    if (!confirmed) return false;
    try {
      const res = await fetch(`${API_BASE}/tenants/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (data.success) {
        setTenants((prev) => prev.filter((t) => t.id !== id));
        toast.success("Cabang Dihapus", `${outletName} berhasil dihapus dari sistem.`);
        return true;
      } else {
        toast.error("Gagal Menghapus", data.message || "Terjadi kesalahan pada server");
        return false;
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
      return false;
    }
  };

  // Toggle Tenant Status (active <-> inactive, Superadmin only)
  const handleToggleTenantStatus = async (
    id: string,
    currentStatus: string,
    outletName: string
  ): Promise<boolean> => {
    const isActivating = currentStatus !== "active";
    const actionLabel = isActivating ? "Aktifkan" : "Nonaktifkan";
    const confirmed = await confirm({
      title: `${actionLabel} Cabang`,
      description: `${actionLabel} cabang "${outletName}"? ${
        isActivating
          ? "Cabang dapat kembali login dan beroperasi."
          : "Pemilik cabang tidak dapat login hingga diaktifkan kembali."
      }`,
      confirmText: actionLabel,
      variant: isActivating ? ("info" as const) : ("warning" as const),
    });
    if (!confirmed) return false;
    try {
      const newStatus = isActivating ? "active" : "inactive";
      const res = await fetch(`${API_BASE}/tenants/${id}/status`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (data.success) {
        setTenants((prev) =>
          prev.map((t) => (t.id === id ? { ...t, status: newStatus } : t))
        );
        toast.success(
          `Cabang ${isActivating ? "Diaktifkan" : "Dinonaktifkan"}`,
          `${outletName} berhasil ${isActivating ? "diaktifkan" : "dinonaktifkan"}.`
        );
        return true;
      } else {
        toast.error("Gagal Mengubah Status", data.message || "Terjadi kesalahan pada server");
        return false;
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
      return false;
    }
  };

  // Create User
  const handleCreateUser = async (userData: {
    name: string;
    email: string;
    password?: string;
    role: Role;
    tenantId?: string;
    newOutletName?: string;
    phone?: string;
    address?: string;
    commissionRateDefault?: number;
    notes?: string;
    status: "active" | "inactive";
    subscriptionUntil?: string;
  }) => {
    try {
      const res = await fetch(`${API_BASE}/users`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(userData),
      });
      const data = await res.json();
      if (data.success) {
        fetchData();
        toast.success(
          "Pengguna Berhasil Ditambahkan",
          `Akun ${userData.name} (${userData.role}) berhasil didaftarkan.`
        );
      } else {
        toast.error("Gagal Menambah Pengguna", data.message || "Terjadi kesalahan pada server");
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
  };

  // Delete User
  const handleDeleteUser = async (id: string) => {
    const targetUser = users.find((u) => u.id === id);
    if (targetUser?.role === "superadmin") {
      toast.warning("Aksi Ditolak", "Akun Super Admin utama tidak dapat dihapus.");
      return;
    }

    const confirmed = await confirm({
      title: "Hapus Akun Pengguna?",
      description: targetUser ? (
        <span>
          Apakah Anda yakin ingin menghapus akun <strong>{targetUser.name}</strong> (
          {targetUser.email})? Akun akan diarsipkan. Akses dicabut dan histori tetap tersimpan.
        </span>
      ) : (
        "Akun akan diarsipkan. Akses dicabut dan histori tetap tersimpan."
      ),
      confirmText: "Arsipkan Pengguna",
      cancelText: "Batal",
      variant: "danger",
    });

    if (!confirmed) return;

    try {
      const res = await fetch(`${API_BASE}/users/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (res.ok) {
        fetchData();
        toast.success(
          "Pengguna Dihapus",
          `Akun ${targetUser?.name || "pengguna"} berhasil dihapus dari sistem.`
        );
      } else {
        toast.error("Gagal Menghapus Pengguna", "Server gagal memproses penghapusan.");
      }
    } catch (err: any) {
      console.error("Delete user error:", err);
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
    }
  };

  // Update User Profile (Nama / Password)
  const handleUpdateUser = async (
    id: string,
    userData: { name?: string; email?: string; password?: string }
  ): Promise<boolean> => {
    try {
      const res = await fetch(`${API_BASE}/users/${id}`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify(userData),
      });
      const data = await res.json();
      if (data.success) {
        await fetchData();
        // Update local session if updating own profile
        const stored = localStorage.getItem("cleanique_user");
        if (stored) {
          try {
            const userObj = JSON.parse(stored);
            if (userObj.id === id) {
              const updatedObj = { ...userObj, ...userData };
              localStorage.setItem("cleanique_user", JSON.stringify(updatedObj));
              window.dispatchEvent(new Event("storage"));
            }
          } catch {}
        }
        return true;
      } else {
        toast.error("Gagal Memperbarui Profil", data.message || "Terjadi kesalahan pada server");
        return false;
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
      return false;
    }
  };

  // Reset User Password
  const handleResetPassword = async (userId: string, newPassword: string): Promise<boolean> => {
    try {
      const res = await fetch(`${API_BASE}/users/${userId}/reset-password`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ newPassword }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await fetchData();
        toast.success("Password Berhasil Direset", data.message || "Kata sandi pengguna berhasil diperbarui.");
        return true;
      } else {
        toast.error("Gagal Reset Password", data.message || "Terjadi kesalahan server");
        return false;
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message || "Gagal menghubungi server");
      return false;
    }
  };

  return {
    loading,
    stats,
    orders,
    customers,
    expenses,
    tenants,
    users,
    fetchData,
    handleUpdateStatus,
    handleUpdatePayment,
    handleCreateOrder,
    handleUpdateOrder,
    handleCancelOrder,
    handleDeleteOrder,
    handleCreateExpense,
    handleDeleteExpense,
    handleCreateCustomer,
    handleUpdateCustomer,
    handleDeleteCustomer,
    handleToggleUserStatus,
    handleUpdateUserSubscription,
    handleExtendUserSubscription,
    handleCreateTenant,
    handleUpdateTenant,
    handleDeleteTenant,
    handleToggleTenantStatus,
    handleCreateUser,
    handleDeleteUser,
    handleUpdateUser,
    handleResetPassword,
  };
}
