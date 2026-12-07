import React, { useState, useEffect } from "react";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Minus,
  UserCheck,
  ShoppingBag,
  Receipt,
  Lock,
  Clock,
  Search,
  X,
  Banknote,
  QrCode,
  CreditCard,
} from "lucide-react";
import { businessTimeInput, parseBusinessTimeInput } from "../../utils/businessDate";
import { Order, Customer, PaymentStatus, OrderItem, Service } from "../../types";
import { useToast } from "../common/ToastContext";
import { authHeaders } from "../../utils/api";

interface OrderFormTabProps {
  mode: "create" | "edit";
  tenantId?: string;
  order?: Order | null;
  customers: Customer[];
  initialCustomerId?: string;
  replacesOrderId?: string;
  catalogPricing?: boolean;
  onBack: () => void;
  onSubmitCreate: (orderData: {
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
    totalAmount: number;
    items: OrderItem[];
    paymentStatus: string;
    paymentMethod: string;
    notes?: string;
    estimatedCompletionAt?: string;
    replacesOrderId?: string;
  }) => Promise<boolean>;
  onSubmitEdit: (
    orderId: string,
    updatedData: {
      customerId?: string;
      serviceType: string;
      weightOrQty: number;
      unit: string;
      pricePerUnit: number;
      totalAmount: number;
      items: OrderItem[];
      notes?: string;
      estimatedCompletionAt?: string;
    }
  ) => Promise<boolean>;
}

interface FormItem {
  id: string;
  serviceType: string;
  weightOrQty: number;
  unit: string;
  pricePerUnit: number;
  subtotal: number;
  notes?: string;
}

export const OrderFormTab: React.FC<OrderFormTabProps> = ({
  mode,
  tenantId,
  order,
  customers,
  initialCustomerId = "",
  replacesOrderId,
  catalogPricing = false,
  onBack,
  onSubmitCreate,
  onSubmitEdit,
}) => {
  const toast = useToast();

  const [dbServices, setDbServices] = useState<Service[] | null>(null);
  const [estimatedHours, setEstimatedHours] = useState<number>(48);
  const [customEstimatedDate, setCustomEstimatedDate] = useState<string>("");
  const targetCatalogTenantId = order?.tenantId || (tenantId && tenantId !== "all" ? tenantId : "");

  useEffect(() => {
    const controller = new AbortController();
    const serviceUrl = targetCatalogTenantId
      ? `/api/services?tenantId=${encodeURIComponent(targetCatalogTenantId)}`
      : "/api/services";
    fetch(serviceUrl, { headers: authHeaders(), signal: controller.signal })
      .then(res => res.json())
      .then(json => {
        if (controller.signal.aborted) return;
        const active: Service[] = json.success && Array.isArray(json.data)
          ? json.data.filter((service: Service) => service.status === "active")
          : [];
        const first = active[0];
        if (mode === "create" && first) {
          setItems(current => current.map(item => {
            const service = active.find(option => option.name === item.serviceType) || first;
            const quantity = Math.max(item.weightOrQty, service.minOrder || 1);
            const price = catalogPricing || service.name !== item.serviceType ? service.pricePerUnit : item.pricePerUnit;
            return { ...item, serviceType: service.name, unit: service.unit, pricePerUnit: price,
              weightOrQty: quantity, subtotal: Math.round(quantity * price) };
          }));
          setEstimatedHours(first.durationHours || 48);
          setCustomEstimatedDate(businessTimeInput(new Date(Date.now() + (first.durationHours || 48) * 3600000)).slice(0, 16));
        }
        setDbServices(active);
      })
      .catch(() => {
        if (!controller.signal.aborted) setDbServices([]);
      });
    return () => controller.abort();
  }, [mode, catalogPricing, targetCatalogTenantId]);

  const availableServices = (dbServices || []).map((s) => ({
    label: s.name,
    unit: s.unit,
    price: s.pricePerUnit,
    minOrder: s.minOrder || 1,
    step: s.unit === "kg" ? 0.5 : 1,
    durationHours: s.durationHours || 48,
  }));

  // Customer Mode & Selection
  const [customerMode, setCustomerMode] = useState<"existing" | "new">("existing");
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [newCustomerAddress, setNewCustomerAddress] = useState("");

  // Searchable Customer State
  const [customerSearchQuery, setCustomerSearchQuery] = useState("");
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);
  const customerDropdownRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        customerDropdownRef.current &&
        !customerDropdownRef.current.contains(e.target as Node)
      ) {
        setIsCustomerDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedCustomer = customers.find((c) => c.id === customerId);

  const filteredCustomers = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(customerSearchQuery.toLowerCase()) ||
      c.phone.includes(customerSearchQuery) ||
      (c.address && c.address.toLowerCase().includes(customerSearchQuery.toLowerCase()))
  );

  const initialPreset = availableServices[0];

  // Order Items
  const [items, setItems] = useState<FormItem[]>([
    {
      id: "item-1",
      serviceType: initialPreset?.label || "",
      weightOrQty: initialPreset?.minOrder || 1,
      unit: initialPreset?.unit || "kg",
      pricePerUnit: initialPreset?.price || 0,
      subtotal: initialPreset ? Math.round((initialPreset.minOrder || 1) * initialPreset.price) : 0,
      notes: "",
    },
  ]);

  // Payment & General Info
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>("unpaid");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Initialize data on edit or preselected customer
  useEffect(() => {
    if (mode === "edit" && order) {
      setCustomerId(order.customerId || order.customer?.id || "");
      setCustomerMode("existing");
      setPaymentStatus(order.paymentStatus || "unpaid");
      setPaymentMethod(order.paymentMethod || "cash");
      setNotes(order.notes || "");

      if (order.estimatedCompletionAt) {
        setCustomEstimatedDate(businessTimeInput(order.estimatedCompletionAt).slice(0, 16));
      }

      if (order.items && order.items.length > 0) {
        setItems(
          order.items.map((it, idx) => ({
            id: it.id || `item-${idx + 1}`,
            serviceType: it.serviceType,
            weightOrQty: it.weightOrQty,
            unit: it.unit,
            pricePerUnit: it.pricePerUnit,
            subtotal: it.subtotal || it.weightOrQty * it.pricePerUnit,
            notes: it.notes || "",
          }))
        );
      } else {
        setItems([
          {
            id: "item-1",
            serviceType: order.serviceType || "Cuci Komplit Reguler",
            weightOrQty: order.weightOrQty || 1,
            unit: order.unit || "kg",
            pricePerUnit: order.pricePerUnit || 8000,
            subtotal: order.totalAmount || 8000,
            notes: "",
          },
        ]);
      }
    } else if (initialCustomerId) {
      setCustomerId(initialCustomerId);
      setCustomerMode("existing");
    }

    if (mode === "create" && !customEstimatedDate) {
      const defaultDate = new Date(Date.now() + 48 * 3600000);
      setCustomEstimatedDate(businessTimeInput(defaultDate).slice(0, 16));
    }
  }, [mode, order, initialCustomerId]);

  // Update item service
  const handleServiceSelect = (index: number, serviceName: string) => {
    const preset = availableServices.find((p) => p.label === serviceName);
    const updated = [...items];
    const target = updated[index];
    target.serviceType = serviceName;

    if (preset) {
      target.unit = preset.unit;
      target.pricePerUnit = preset.price;
      if (target.weightOrQty < preset.minOrder) {
        target.weightOrQty = preset.minOrder;
      }
      if (preset.durationHours) {
        setEstimatedHours(preset.durationHours);
        const estDate = new Date(Date.now() + preset.durationHours * 3600000);
        setCustomEstimatedDate(businessTimeInput(estDate).slice(0, 16));
      }
    }
    target.subtotal = Math.round(target.weightOrQty * target.pricePerUnit);
    setItems(updated);
  };

  // Adjust item quantity (stepper or input)
  const handleQtyChange = (index: number, newQty: number) => {
    const item = items[index];
    const preset = availableServices.find((p) => p.label === item.serviceType);
    const minQty = catalogPricing && preset ? preset.minOrder : 0.1;
    const validQty = Math.max(minQty, Math.round(newQty * 10) / 10);
    const updated = [...items];
    updated[index].weightOrQty = validQty;
    updated[index].subtotal = Math.round(validQty * updated[index].pricePerUnit);
    setItems(updated);
  };

  const handleStepQty = (index: number, delta: number) => {
    const item = items[index];
    const isKg = item.unit === "kg";
    const step = isKg ? 0.5 : 1;
    handleQtyChange(index, item.weightOrQty + delta * step);
  };

  // Update item price
  const handlePriceChange = (index: number, price: number) => {
    if (catalogPricing) return;
    const validPrice = Math.max(0, price);
    const updated = [...items];
    updated[index].pricePerUnit = validPrice;
    updated[index].subtotal = Math.round(updated[index].weightOrQty * validPrice);
    setItems(updated);
  };

  // Update item note
  const handleItemNoteChange = (index: number, note: string) => {
    const updated = [...items];
    updated[index].notes = note;
    setItems(updated);
  };

  // Add new item line
  const handleAddItem = () => {
    const firstSrv = availableServices[0];
    if (!firstSrv) {
      toast.warning("Katalog Kosong", "Tambahkan layanan aktif terlebih dahulu di Master Layanan.");
      return;
    }
    const minQty = firstSrv.minOrder || 1;
    const newItem: FormItem = {
      id: `item-${Date.now()}-${items.length + 1}`,
      serviceType: firstSrv.label,
      weightOrQty: minQty,
      unit: firstSrv.unit,
      pricePerUnit: firstSrv.price,
      subtotal: Math.round(minQty * firstSrv.price),
      notes: "",
    };
    setItems([...items, newItem]);
  };

  // Remove item line
  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) {
      toast.warning("Item Minimal Satu", "Pesanan laundry harus memiliki minimal 1 item cucian!");
      return;
    }
    setItems(items.filter((_, i) => i !== index));
  };

  // Grand Total Calculation
  const totalAmount = items.reduce((sum, it) => sum + it.subtotal, 0);
  const totalQty = items.reduce((sum, it) => sum + it.weightOrQty, 0);

  // Form Submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || (catalogPricing && !dbServices?.length)) return;

    if (customerMode === "existing" && !customerId) {
      toast.warning("Pilih Pelanggan", "Silakan tentukan pelanggan atau buat pelanggan baru!");
      return;
    }

    if (customerMode === "new") {
      if (!newCustomerName.trim()) {
        toast.warning("Nama Pelanggan", "Nama pelanggan baru wajib diisi!");
        return;
      }
      if (!newCustomerPhone.trim()) {
        toast.warning("Nomor Telepon", "Nomor telepon / WhatsApp wajib diisi!");
        return;
      }
    }

    if (items.length === 0) {
      toast.warning("Item Kosong", "Minimal tambahkan 1 item cucian!");
      return;
    }

    for (const it of items) {
      if (it.weightOrQty <= 0) {
        toast.warning("Kuantitas Tidak Valid", `Jumlah untuk ${it.serviceType} harus lebih dari 0!`);
        return;
      }
    }

    const payloadItems: OrderItem[] = items.map((it) => ({
      id: it.id,
      serviceType: it.serviceType,
      weightOrQty: it.weightOrQty,
      unit: it.unit,
      pricePerUnit: it.pricePerUnit,
      subtotal: it.subtotal,
      notes: it.notes?.trim() || undefined,
    }));

    const primaryService = items.map((it) => it.serviceType).join(", ");
    const primaryUnit = items[0]?.unit || "kg";
    const primaryPrice = items[0]?.pricePerUnit || 0;

    try {
      setSubmitting(true);
      const details = {
        customerId: customerMode === "existing" ? customerId || undefined : undefined,
        serviceType: primaryService,
        weightOrQty: totalQty,
        unit: primaryUnit,
        pricePerUnit: primaryPrice,
        totalAmount,
        items: payloadItems,
        notes: notes.trim() || undefined,
        estimatedCompletionAt: customEstimatedDate ? parseBusinessTimeInput(customEstimatedDate) : undefined,
      };
      const saved = mode === "create" ? await onSubmitCreate({
        ...details,
        newCustomer: customerMode === "new" ? {
          name: newCustomerName.trim(), phone: newCustomerPhone.trim(), address: newCustomerAddress.trim() || undefined,
        } : undefined,
        paymentStatus, paymentMethod, replacesOrderId,
      }) : order ? await onSubmitEdit(order.id, details) : false;
      if (saved) onBack();
    } catch (err: any) {
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Bar Navigation */}
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-zinc-200">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-lg border border-zinc-200 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 transition cursor-pointer"
            title="Kembali"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-zinc-900 tracking-tight">
              {mode === "create" ? "Buat Pesanan" : "Edit Pesanan"}
            </h1>
            <p className="text-xs text-zinc-500 mt-0.5">
              {mode === "create"
                ? "Formulir transaksi kasir dan rincian item cucian"
                : `Pembaruan pesanan ${order?.invoiceNo || ""}`}
            </p>
          </div>
        </div>

        {mode === "edit" && order?.invoiceNo && (
          <div className="font-mono font-bold text-xs bg-zinc-100 border border-zinc-200 px-3 py-1.5 rounded-lg text-zinc-800">
            {order.invoiceNo}
          </div>
        )}
      </div>

      {mode === "edit" && order?.status === "completed" && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center gap-2 font-medium">
          <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>Pesanan ini sudah selesai dan tidak dapat diubah lagi. Status pembayaran telah lunas.</span>
        </div>
      )}

      {/* Main Form Layout */}
      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Data Pelanggan & Item Cucian (8 cols) */}
          <div className="lg:col-span-8 space-y-6">
            {/* Card 1: Data Pelanggan */}
            <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-100">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-zinc-700" />
                  <h2 className="text-sm font-bold text-zinc-900">Data Pelanggan</h2>
                </div>

                {/* Switcher: Terdaftar vs Baru */}
                <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-lg text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setCustomerMode("existing")}
                    className={`px-3 py-1 rounded-md transition cursor-pointer ${
                      customerMode === "existing"
                        ? "bg-white text-zinc-900 shadow-xs font-bold"
                        : "text-zinc-500 hover:text-zinc-800"
                    }`}
                  >
                    Pelanggan Terdaftar
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerMode("new")}
                    className={`px-3 py-1 rounded-md transition cursor-pointer ${
                      customerMode === "new"
                        ? "bg-zinc-900 text-white shadow-xs font-bold"
                        : "text-zinc-500 hover:text-zinc-800"
                    }`}
                  >
                    + Pelanggan Baru
                  </button>
                </div>
              </div>

              {customerMode === "existing" ? (
                <div ref={customerDropdownRef} className="space-y-2 relative">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-zinc-700">
                      Pilih Pelanggan <span className="text-rose-500">*</span>
                    </label>
                    {selectedCustomer && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomerId("");
                          setCustomerSearchQuery("");
                          setIsCustomerDropdownOpen(true);
                        }}
                        className="text-xs text-blue-700 hover:text-blue-900 font-semibold hover:underline cursor-pointer"
                      >
                        Ganti Pelanggan
                      </button>
                    )}
                  </div>

                  {selectedCustomer ? (
                    <div className="flex items-center justify-between p-3 rounded-xl border border-sky-200 bg-sky-50/50">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-sky-100 text-sky-900 flex items-center justify-center font-bold text-xs shrink-0 border border-sky-200">
                          {selectedCustomer.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-zinc-900 truncate">
                            {selectedCustomer.name}
                          </div>
                          <div className="text-[11px] text-zinc-500 font-mono mt-0.5 truncate">
                            {selectedCustomer.phone} {selectedCustomer.address ? `• ${selectedCustomer.address}` : ""}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomerId("");
                          setCustomerSearchQuery("");
                          setIsCustomerDropdownOpen(true);
                        }}
                        className="p-1.5 px-2.5 rounded-lg border border-sky-200 bg-white text-sky-700 hover:bg-sky-50 transition cursor-pointer text-xs font-semibold shrink-0 ml-2 shadow-2xs"
                        title="Pilih pelanggan lain"
                      >
                        Ubah
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <div className="relative">
                        <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          placeholder="Ketik nama atau nomor telepon pelanggan..."
                          value={customerSearchQuery}
                          onChange={(e) => {
                            setCustomerSearchQuery(e.target.value);
                            setIsCustomerDropdownOpen(true);
                          }}
                          onFocus={() => setIsCustomerDropdownOpen(true)}
                          className="w-full text-sm border border-zinc-200 rounded-lg pl-9 pr-9 py-2.5 bg-zinc-50 focus:bg-white focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 outline-none transition"
                        />
                        {customerSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setCustomerSearchQuery("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 p-1"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Dropdown Hasil Pencarian */}
                      {isCustomerDropdownOpen && (
                        <div className="absolute z-30 top-full left-0 right-0 mt-1.5 bg-white border border-zinc-200 rounded-xl shadow-xl max-h-60 overflow-y-auto divide-y divide-zinc-100">
                          {filteredCustomers.length === 0 ? (
                            <div className="p-4 text-center text-xs text-zinc-500">
                              <p>Tidak ada pelanggan dengan kata kunci "{customerSearchQuery}".</p>
                              <button
                                type="button"
                                onClick={() => {
                                  setCustomerMode("new");
                                  setNewCustomerName(customerSearchQuery);
                                  setIsCustomerDropdownOpen(false);
                                }}
                                className="mt-2 text-xs text-blue-700 font-bold hover:underline inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" /> Daftarkan sebagai Pelanggan Baru
                              </button>
                            </div>
                          ) : (
                            filteredCustomers.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                  setCustomerId(c.id);
                                  setCustomerSearchQuery("");
                                  setIsCustomerDropdownOpen(false);
                                }}
                                className="w-full text-left px-3.5 py-2.5 hover:bg-sky-50/60 transition flex items-center justify-between gap-3 group cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-zinc-900 group-hover:text-blue-900">
                                    {c.name}
                                  </div>
                                  <div className="text-[11px] text-zinc-500 font-mono mt-0.5 truncate">
                                    {c.phone} {c.address ? `• ${c.address}` : ""}
                                  </div>
                                </div>
                                <span className="text-[11px] text-sky-700 bg-sky-50 px-2 py-0.5 rounded font-semibold shrink-0 group-hover:bg-sky-100">
                                  Pilih
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Nama Pelanggan <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required={customerMode === "new"}
                      placeholder="Contoh: Ibu Rina"
                      value={newCustomerName}
                      onChange={(e) => setNewCustomerName(e.target.value)}
                      className="w-full text-sm border border-zinc-200 rounded-lg px-3 py-2 bg-zinc-50 focus:bg-white focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 outline-none transition"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Nomor Telepon <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="tel"
                      required={customerMode === "new"}
                      placeholder="Contoh: 081234567890"
                      value={newCustomerPhone}
                      onChange={(e) => setNewCustomerPhone(e.target.value)}
                      className="w-full text-sm border border-zinc-200 rounded-lg px-3 py-2 bg-zinc-50 focus:bg-white focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 outline-none transition"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Alamat Pelanggan
                    </label>
                    <input
                      type="text"
                      placeholder="Alamat penjemputan / pengantaran"
                      value={newCustomerAddress}
                      onChange={(e) => setNewCustomerAddress(e.target.value)}
                      className="w-full text-sm border border-zinc-200 rounded-lg px-3 py-2 bg-zinc-50 focus:bg-white focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 outline-none transition"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Card 2: Item Cucian (Multi-Item Management) */}
            <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-zinc-700" />
                  <h2 className="text-sm font-bold text-zinc-900">Item Cucian</h2>
                </div>
                <span className="text-xs text-zinc-500 font-medium">
                  {items.length} jenis cucian
                </span>
              </div>

              {/* Items List */}
              <div className="space-y-4">
                {items.map((item, index) => (
                  <div
                    key={item.id || index}
                    className="p-4 rounded-xl border border-zinc-200/90 bg-zinc-50/50 hover:bg-zinc-50 transition space-y-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-bold text-zinc-800">
                        Item {index + 1}
                      </span>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(index)}
                          className="text-xs font-medium text-rose-600 hover:text-rose-800 p-1 rounded hover:bg-rose-50 transition inline-flex items-center gap-1 cursor-pointer"
                          title="Hapus Item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus Item</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                      {/* Layanan */}
                      <div className="md:col-span-5">
                        <label className="block text-[11px] font-semibold text-zinc-600 mb-1">
                          Paket Layanan
                        </label>
                        <select
                          value={item.serviceType}
                          onChange={(e) => handleServiceSelect(index, e.target.value)}
                          className="w-full text-xs font-semibold border border-zinc-200 rounded-lg px-2.5 py-2 bg-white focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 outline-none"
                        >
                          {!availableServices.some(p => p.label === item.serviceType) && (
                            <option value={item.serviceType}>{item.serviceType} (pilih tarif aktif)</option>
                          )}
                          {availableServices.map((p) => (
                            <option key={p.label} value={p.label}>
                              {p.label} - Rp {p.price.toLocaleString("id-ID")}/{p.unit}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Stepper Kuantitas / Berat */}
                      <div className="md:col-span-4">
                        <label className="block text-[11px] font-semibold text-zinc-600 mb-1">
                          Kuantitas ({item.unit})
                          {(() => {
                            const matched = availableServices.find((p) => p.label === item.serviceType);
                            return matched && matched.minOrder > 1 ? (
                              <span className="text-[10px] font-normal text-zinc-400 ml-1">(min {matched.minOrder})</span>
                            ) : null;
                          })()}
                        </label>
                        <div className="flex items-center border border-zinc-200 rounded-lg bg-white overflow-hidden">
                          <button
                            type="button"
                            onClick={() => handleStepQty(index, -1)}
                            className="p-2 hover:bg-zinc-100 text-zinc-700 transition cursor-pointer border-r border-zinc-200"
                            title="Kurangi Kuantitas"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            step="0.1"
                            min={catalogPricing ? (availableServices.find((p) => p.label === item.serviceType)?.minOrder || 0.1) : 0.1}
                            value={item.weightOrQty}
                            onChange={(e) =>
                              handleQtyChange(index, parseFloat(e.target.value) || 0)
                            }
                            className="w-full text-center text-xs font-bold py-1.5 text-zinc-900 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleStepQty(index, 1)}
                            className="p-2 hover:bg-zinc-100 text-zinc-700 transition cursor-pointer border-l border-zinc-200"
                            title="Tambah Kuantitas"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Harga Satuan */}
                      <div className="md:col-span-3">
                        <label className="block text-[11px] font-semibold text-zinc-600 mb-1">
                          Harga Satuan (Rp)
                        </label>
                        <input
                          type="number"
                          value={item.pricePerUnit}
                          readOnly={catalogPricing}
                          onChange={(e) =>
                            handlePriceChange(index, parseInt(e.target.value) || 0)
                          }
                          className="w-full text-xs font-semibold border border-zinc-200 rounded-lg px-2.5 py-2 bg-white focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 outline-none"
                        />
                      </div>
                    </div>

                    {/* Subtotal Baris Item */}
                    <div className="flex items-center justify-between pt-2 border-t border-zinc-200/60 text-xs">
                      <input
                        type="text"
                        placeholder="Catatan item (opsional)..."
                        value={item.notes || ""}
                        onChange={(e) => handleItemNoteChange(index, e.target.value)}
                        className="text-[11px] bg-transparent border-b border-transparent hover:border-zinc-300 focus:border-zinc-900 outline-none text-zinc-600 py-0.5 max-w-xs transition"
                      />
                      <div className="flex items-center gap-1 font-semibold text-zinc-800">
                        <span className="text-zinc-400">Subtotal:</span>
                        <span className="font-bold font-mono text-zinc-900">
                          Rp {item.subtotal.toLocaleString("id-ID")}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Tombol Tambah Item */}
              <button
                type="button"
                onClick={handleAddItem}
                className="w-full py-2.5 rounded-xl border border-dashed border-zinc-300 hover:border-zinc-500 hover:bg-zinc-50 text-zinc-700 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-zinc-600" />
                <span>Tambah Item</span>
              </button>
            </div>

            {/* Card 3: Catatan */}
            <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-xs space-y-4">
              <h2 className="text-sm font-bold text-zinc-900 pb-2 border-b border-zinc-100">
                Informasi Tambahan
              </h2>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Catatan Pesanan
                </label>
                <input
                  type="text"
                  placeholder="Instruksi khusus cucian..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full text-sm border border-zinc-200 rounded-lg px-3 py-2.5 bg-zinc-50 focus:bg-white focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 outline-none transition"
                />
              </div>
            </div>
          </div>

          {/* Right Column: Ringkasan & Pembayaran (4 cols) */}
          <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-6">
            <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-xs space-y-5">
              <div className="flex items-center gap-2 pb-3 border-b border-zinc-100">
                <Receipt className="w-4 h-4 text-zinc-700" />
                <h2 className="text-sm font-bold text-zinc-900">Ringkasan Biaya</h2>
              </div>

              {/* Rincian Subtotal per Item */}
              <div className="space-y-2 text-xs">
                {items.map((it, idx) => (
                  <div key={idx} className="flex justify-between items-center text-zinc-600">
                    <span className="truncate max-w-[160px] font-medium">
                      {it.serviceType} ({it.weightOrQty} {it.unit})
                    </span>
                    <span className="font-mono font-semibold text-zinc-900">
                      Rp {it.subtotal.toLocaleString("id-ID")}
                    </span>
                  </div>
                ))}
              </div>

              {/* Total Biaya Block */}
              <div className="pt-3 border-t border-zinc-200">
                <div className="flex justify-between items-baseline mb-1">
                  <span className="text-xs font-bold text-zinc-700">Total Biaya</span>
                  <span className="text-xl font-black text-zinc-950 font-mono tracking-tight">
                    Rp {totalAmount.toLocaleString("id-ID")}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Total kuantitas: {totalQty} unit/kg
                </p>
              </div>

              {mode === "create" && <>
              {/* Status Bayar */}
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Status Bayar
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentStatus("unpaid")}
                    className={`py-2 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      paymentStatus === "unpaid"
                        ? "bg-amber-50 text-amber-900 border-amber-300 shadow-xs"
                        : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"
                    }`}
                  >
                    Belum Lunas
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentStatus("paid")}
                    className={`py-2 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      paymentStatus === "paid"
                        ? "bg-emerald-50 text-emerald-900 border-emerald-300 shadow-xs"
                        : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"
                    }`}
                  >
                    Lunas
                  </button>
                </div>
              </div>

              {/* Metode Bayar */}
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Metode Bayar
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("cash")}
                    className={`py-2 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                      paymentMethod === "cash"
                        ? "bg-sky-50 text-sky-900 border-sky-400 shadow-xs"
                        : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"
                    }`}
                  >
                    <Banknote className="w-3.5 h-3.5" />
                    <span>Tunai</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("qris")}
                    className={`py-2 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                      paymentMethod === "qris"
                        ? "bg-sky-50 text-sky-900 border-sky-400 shadow-xs"
                        : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>QRIS</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("transfer")}
                    className={`py-2 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                      paymentMethod === "transfer"
                        ? "bg-sky-50 text-sky-900 border-sky-400 shadow-xs"
                        : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Transfer</span>
                  </button>
                </div>
              </div>

              </>}

              {/* Target Estimasi Selesai (SLA) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-zinc-700 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-blue-600" />
                    <span>Target Selesai (WIB)</span>
                  </label>
                  <span className="text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-200/60 px-1.5 py-0.5 rounded">
                    {estimatedHours} Jam
                  </span>
                </div>
                <input
                  type="datetime-local"
                  value={customEstimatedDate}
                  onChange={(e) => setCustomEstimatedDate(e.target.value)}
                  className="w-full text-xs font-medium border border-zinc-200 rounded-lg px-3 py-2 bg-zinc-50 focus:bg-white focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 outline-none transition"
                />
                <p className="text-[10px] text-zinc-400 mt-1">
                  Otomatis terisi durasi layanan atau sesuaikan manual.
                </p>
              </div>


              {/* Action Buttons */}
              <div className="space-y-2 pt-3 border-t border-zinc-100">
                {catalogPricing && !dbServices?.length && (
                  <p role="status" className="text-xs text-zinc-600">
                    {dbServices === null ? "Memuat tarif layanan…" : "Tarif aktif tidak tersedia. Muat ulang atau hubungi Owner."}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={submitting || (catalogPricing && !dbServices?.length) || (mode === "edit" && order?.status === "completed")}
                  className="w-full py-2.5 bg-zinc-900 hover:bg-black text-white rounded-lg text-xs font-bold transition shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submitting
                    ? "Menyimpan..."
                    : mode === "create"
                    ? "Simpan Pesanan"
                    : mode === "edit" && order?.status === "completed"
                    ? "Pesanan Terkunci"
                    : "Simpan Perubahan"}
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  disabled={submitting}
                  className="w-full py-2.5 border border-zinc-200 hover:bg-zinc-50 text-zinc-700 rounded-lg text-xs font-semibold transition cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
