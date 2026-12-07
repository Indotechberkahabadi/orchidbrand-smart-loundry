import { z } from "zod";
import { registerNewTenant } from "./services/signupService";
import { authSessions } from "./db/schema";
import { enqueueWaDelivery, processWaQueue } from "./services/waQueue";
import { changeLifecycle } from "./services/accountLifecycle";
import { expireSubscriptionInvoices } from "./services/invoiceLifecycle";
import { localMaintenanceActive } from "./services/localMaintenance";
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { bodyLimit } from "hono/body-limit";
import { issueSession, normalizeSingleOrigin, revokeSession, validRequestOrigin } from "./services/sessions";
import { daysRemaining as daysRemainingWib, today, toDateOnly } from "./utils/date";
import { parseOpeningHours } from "./utils/openingHours";
import {
  auditOrder, cashEntriesByOrder, collectOrderPayment, correctOrderCash, financialReason,
  insertOrderReceipt, lockOrder, OrderError, orderCashInTransaction, orderCashState,
  orderCorrectionInput, orderPaymentMethod, preserveReceipt, requireOrderOwner,
  rupiahAmount, selectReceiptShift, shiftCashTotals,
} from "./services/orderCash";
import { orderDetails, priceOrder } from "./services/orderPricing";
import { secureHeaders } from "hono/secure-headers";
import { config, isPremiumComingSoon } from "./config";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { db, initPostgresTables } from "./db/index";
import {
  users,
  plans,
  tenants,
  customers,
  orders,
  expenses,
  services,
  shifts,
  orderCashEntries,
  orderFinancialAudit,
  waLogs,
  marketingProfiles,
  subscriptionEvents,
  marketingCommissions,
  subscriptionInvoices,
  referralCodeTenants,
  referralEvents,
} from "./db/schema";
import { eq, asc, desc, and, gte, lte, like, sql, inArray } from "drizzle-orm";
import whatsappRoutes from "./routes/whatsapp";
import referralRoutes from "./routes/referralCodes";
import marketingRoutes from "./routes/marketing";
import signupRoutes from "./routes/signup";
import planRoutes from "./routes/plans";
import platformSettingsRoutes from "./routes/platformSettings";
import subscriptionRoutes from "./routes/subscription";
import midtransRoutes from "./routes/midtrans";
import platformCashflowRoutes from "./routes/platformCashflow";
import uploadRoutes from "./routes/upload";
import fileRoutes from "./routes/files";
import { getUploadsBaseDir } from "./services/storageService";
import path from "path";
import { sendWhatsAppMessage, autoRestoreSavedSessions, getWhatsAppStatus } from "./services/whatsapp";
import { DEFAULT_PRESET_SERVICES } from "./constants/services";
import { askLaundryAssistant } from "./services/aiService";
import { calculateBusinessHealth } from "./utils/businessHealth";
import { signToken, authMiddleware, getUser, invalidateTenantAuthCache } from "./middleware/auth";
import { requireRole, requireTenantAccess } from "./middleware/rbac";
import { rateLimit } from "./middleware/rateLimit";

import { staffInput, createBranchStaff, isBranchOwnedByUser } from "./services/staff";
import { branchInput, createOwnerBranch } from "./services/branches";

function routeParam(c: Context, name: string): string {
  const value = c.req.param(name);
  if (!value) throw new HTTPException(400, { message: "Parameter route diperlukan" });
  return value;
}

async function canAccessTenant(
  user: { userId: string; role: string; tenantId: string | null },
  tenantId: string
): Promise<boolean> {
  if (user.role === "superadmin") return true;
  if (tenantId === "all") return false;
  if (user.tenantId === tenantId) return true;
  if (user.role === "tenant_owner") return isBranchOwnedByUser(tenantId, user.userId);
  return false;
}

async function resolveReadableTenantId(
  user: { userId: string; role: string; tenantId: string | null },
  requestedTenantId?: string
): Promise<{ tenantId: string | null; denied?: boolean }> {
  if (user.role === "superadmin") {
    return { tenantId: requestedTenantId && requestedTenantId !== "all" ? requestedTenantId : null };
  }
  if (requestedTenantId && requestedTenantId !== "all" && requestedTenantId !== user.tenantId) {
    if (user.role === "tenant_owner" && (await isBranchOwnedByUser(requestedTenantId, user.userId))) {
      return { tenantId: requestedTenantId };
    }
    return { tenantId: null, denied: true };
  }
  return { tenantId: user.tenantId };
}
const app = new Hono();
app.use("*", secureHeaders());
app.use("/api/*", async (c, next) => {
  if (localMaintenanceActive()) return c.json({ success: false, message: "Database lokal sedang direset. Silakan masuk kembali setelah proses selesai." }, 503);
  await next();
});
app.use("/api/*", bodyLimit({ maxSize: 8 * 1024 * 1024 }));
app.use("*", async (c,next) => {
  await next();
  if (config.production && c.res.status >= 500) {
    console.error("[http] request unavailable", { path:c.req.path,status:c.res.status });
    return c.json({success:false,message:"Layanan sementara tidak tersedia. Coba kembali atau hubungi admin."},c.res.status as 500);
  }
});

// Middlewares
app.use("*", logger());
app.use(
  "*",
  cors({
    origin: (rawOrigin) => {
      if (config.origin === "*") return "*";
      return normalizeSingleOrigin(rawOrigin) === config.origin ? config.origin : null;
    },
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "X-CSRF-Token", "X-Tenant-Id"],
    credentials: true,
  })
);

let initialized = false;
let initialization: Promise<void> | undefined;
export function initializeApplication(restoreWhatsApp = true) {
  initialization ??= initPostgresTables().then(async () => {
    initialized = true;
    // Restore Baileys sessions in the background so server startup never stalls on WA sockets.
    if (restoreWhatsApp && !localMaintenanceActive()) {
      void autoRestoreSavedSessions().catch((err) => {
        console.error("[Init] autoRestoreSavedSessions failed:", err);
      });
    }
  });
  return initialization;
}

app.use("/api/*", async (c, next) => {
  if (!initialized && c.req.path !== "/api/health") return c.json({ success: false, message: "Aplikasi sedang diinisialisasi" }, 503);
  await next();
});
// WhatsApp Gateway Routes
app.route("/api/whatsapp", whatsappRoutes);
// Referral & Marketing Routes
app.route("/api/referral-codes", referralRoutes);
app.route("/api/public/referral", referralRoutes);
app.route("/api/marketing", marketingRoutes);
// Self-Signup & Public Routes
app.route("/api/signup", signupRoutes);
app.route("/api/public/signup", signupRoutes);
// Plans & Pricing Routes
app.route("/api/plans", planRoutes);
// Platform Settings Routes
app.route("/api/platform-settings", platformSettingsRoutes);
// Subscription & Invoices Routes
app.route("/api/subscription", subscriptionRoutes);
app.route("/api/payments/midtrans", midtransRoutes);
// Platform Cashflow & Operations Routes
app.route("/api/platform/cashflow", platformCashflowRoutes);
// Local File Storage Upload Routes
app.route("/api/upload", uploadRoutes);

app.route("/uploads", fileRoutes);

// 1. Health check
app.get("/api/health", async c => {
  try {
    if (!initialized) return c.json({ status: "starting" }, 503);
    await db.execute(sql`SELECT 1`);
    return c.json({ status: "ok", timestamp: new Date().toISOString() });
  } catch { return c.json({ status: "unavailable" }, 503); }
});

// 2. Public Tracking Endpoint (No Auth Required)
app.get("/api/track/:invoiceNo", async (c) => {
  try {
    const rawInvoiceNo = routeParam(c, "invoiceNo")?.trim();
    if (!rawInvoiceNo) {
      return c.json({ success: false, message: "Nomor nota wajib diisi" }, 400);
    }

    const orderResults = await db
      .select()
      .from(orders)
      .where(eq(orders.invoiceNo, rawInvoiceNo));
    const order = orderResults[0];

    if (!order) {
      return c.json({ success: false, message: "Pesanan dengan nomor nota tersebut tidak ditemukan" }, 404);
    }

    const tenantResults = await db.select().from(tenants).where(eq(tenants.id, order.tenantId));
    const tenant = tenantResults[0];

    const customerResults = await db.select().from(customers).where(eq(customers.id, order.customerId));
    const customer = customerResults[0];

    // Sanitize phone number (mask for public view e.g. 0812****789)
    let maskedPhone = "";
    if (customer?.phone) {
      const p = customer.phone;
      maskedPhone = p.length > 6 ? p.slice(0, 4) + "****" + p.slice(-3) : p;
    }

    let parsedItems = null;
    if (order.items) {
      try {
        parsedItems = typeof order.items === "string" ? JSON.parse(order.items) : order.items;
      } catch {}
    }

    return c.json({
      success: true,
      data: {
        order: {
          id: order.id,
          invoiceNo: order.invoiceNo,
          serviceType: order.serviceType,
          weightOrQty: order.weightOrQty,
          unit: order.unit,
          pricePerUnit: order.pricePerUnit,
          totalAmount: order.totalAmount,
          status: order.status,
          paymentStatus: order.paymentStatus,
          paymentMethod: order.paymentMethod,
          notes: order.notes,
          items: parsedItems,
          createdAt: order.createdAt,
          estimatedCompletionAt: order.estimatedCompletionAt,
          completedAt: order.completedAt,
        },
        outlet: (() => {
          const hours = parseOpeningHours(tenant?.openingHours);
          return {
            outletName: tenant?.outletName || "Laundry Cleanique",
            phone: tenant?.phone || "",
            address: tenant?.address || "",
            operatingHours: {
              weekdays: hours.weekdays,
              saturday: hours.saturday,
              sunday: hours.sunday,
            },
          paymentMethods: {
            qrisInfo: tenant?.qrisInfo || null,
            bankName: tenant?.bankName || null,
            bankAccountNumber: tenant?.bankAccountNumber || null,
            bankAccountName: tenant?.bankAccountName || null,
            ewalletName: tenant?.ewalletName || null,
            ewalletNumber: tenant?.ewalletNumber || null,
            ewalletAccountName: tenant?.ewalletAccountName || null,
          },
        };
        })(),
        customer: {
          name: customer?.name || "Pelanggan",
          maskedPhone,
        },
      },
    });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// 3. Master Services CRUD per Tenant (Single Source of Truth: tabel `services` per cabang)
function mapCatalogService(service: typeof services.$inferSelect) {
  return {
    id: service.id,
    name: service.name,
    unit: service.unit,
    price: service.pricePerUnit,
    pricePerUnit: service.pricePerUnit,
    minOrder: service.minOrder,
    durationHours: service.durationHours,
    status: service.status,
  };
}

app.get("/api/services", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const requestedTenantId = c.req.query("tenantId");

    let targetTenantId = user.tenantId;
    if (user.role === "superadmin") {
      if (!requestedTenantId || requestedTenantId === "all") {
        const allServices = await db.select().from(services);
        return c.json({ success: true, data: allServices });
      }
      targetTenantId = requestedTenantId;
    } else if (user.role === "tenant_owner" && requestedTenantId && requestedTenantId !== "all") {
      if (!(await isBranchOwnedByUser(requestedTenantId, user.userId))) {
        return c.json({ success: false, message: "Akses cabang ditolak" }, 403);
      }
      targetTenantId = requestedTenantId;
    }

    if (!targetTenantId) {
      return c.json({ success: false, message: "Cabang tidak ditemukan" }, 400);
    }

    let existingServices = await db
      .select()
      .from(services)
      .where(eq(services.tenantId, targetTenantId));

    // Auto-seed default services for tenant if none exist yet (serialized per tenant)
    if (existingServices.length === 0) {
      const [branch] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, targetTenantId));
      if (!branch) {
        return c.json({ success: true, data: [] });
      }
      const nowIso = new Date().toISOString();
      existingServices = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`services-seed:${targetTenantId}`}))`);
        const current = await tx.select().from(services).where(eq(services.tenantId, targetTenantId));
        if (current.length > 0) return current;
        await tx
          .insert(services)
          .values(
            DEFAULT_PRESET_SERVICES.map((def, idx) => ({
              id: `srv-${targetTenantId}-${idx + 1}-${crypto.randomUUID().slice(0, 6)}`,
              tenantId: targetTenantId,
              name: def.name,
              unit: def.unit,
              pricePerUnit: def.pricePerUnit,
              minOrder: def.minOrder,
              durationHours: def.durationHours,
              status: "active",
              createdAt: nowIso,
            })),
          )
          .onConflictDoNothing();
        return tx.select().from(services).where(eq(services.tenantId, targetTenantId));
      });
    }

    return c.json({ success: true, data: existingServices });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.post("/api/services", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const body = await c.req.json();
    const { name, unit, pricePerUnit, minOrder, durationHours, status } = body;
    const targetTenantId =
      user.role === "superadmin" && body.tenantId
        ? String(body.tenantId)
        : user.role === "tenant_owner" && body.tenantId
          ? String(body.tenantId)
          : user.tenantId;

    if (!targetTenantId || targetTenantId === "all") {
      return c.json({ success: false, message: "Pilih cabang yang valid sebelum menambah layanan" }, 400);
    }
    if (user.role === "tenant_owner" && !(await isBranchOwnedByUser(targetTenantId, user.userId))) {
      return c.json({ success: false, message: "Akses cabang ditolak" }, 403);
    }
    const [branch] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, targetTenantId));
    if (!branch) {
      return c.json({ success: false, message: "Cabang tidak ditemukan" }, 404);
    }

    const cleanName = typeof name === "string" ? name.trim() : "";
    const parsedPrice = Number(pricePerUnit);
    const parsedMinOrder = minOrder !== undefined ? Number(minOrder) : 1;
    const parsedDuration = durationHours !== undefined ? Number(durationHours) : 48;
    if (!cleanName || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return c.json({ success: false, message: "Nama layanan dan tarif valid wajib diisi" }, 400);
    }
    if (!Number.isFinite(parsedMinOrder) || parsedMinOrder < 0.1 || !Number.isFinite(parsedDuration) || parsedDuration < 1) {
      return c.json({ success: false, message: "Minimum order (>= 0.1) dan durasi SLA (>= 1 jam) harus valid" }, 400);
    }

    const newService = {
      id: `srv-${crypto.randomUUID().slice(0, 12)}`,
      tenantId: targetTenantId,
      name: cleanName,
      unit: typeof unit === "string" && unit.trim() ? unit.trim() : "kg",
      pricePerUnit: Math.round(parsedPrice),
      minOrder: parsedMinOrder,
      durationHours: Math.round(parsedDuration),
      status: status === "inactive" ? "inactive" : "active",
      createdAt: new Date().toISOString(),
    };

    await db.insert(services).values(newService);
    return c.json({ success: true, message: "Layanan berhasil ditambahkan", data: newService });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.put("/api/services/:id", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");
    const [existing] = await db.select().from(services).where(eq(services.id, id));
    if (!existing) {
      return c.json({ success: false, message: "Layanan tidak ditemukan" }, 404);
    }
    if (user.role !== "superadmin" && !(await isBranchOwnedByUser(existing.tenantId, user.userId))) {
      return c.json({ success: false, message: "Akses ditolak: Layanan bukan milik outlet Anda" }, 403);
    }

    const body = await c.req.json();
    const updateData: Record<string, any> = {};
    if (body.name !== undefined) {
      const cleanName = String(body.name).trim();
      if (!cleanName) return c.json({ success: false, message: "Nama layanan tidak boleh kosong" }, 400);
      updateData.name = cleanName;
    }
    if (body.unit !== undefined) updateData.unit = String(body.unit).trim() || existing.unit;
    if (body.pricePerUnit !== undefined) {
      const p = Number(body.pricePerUnit);
      if (!Number.isFinite(p) || p < 0) return c.json({ success: false, message: "Tarif layanan tidak valid" }, 400);
      updateData.pricePerUnit = Math.round(p);
    }
    if (body.minOrder !== undefined) {
      const m = Number(body.minOrder);
      if (!Number.isFinite(m) || m < 0.1) return c.json({ success: false, message: "Minimum order harus >= 0.1" }, 400);
      updateData.minOrder = m;
    }
    if (body.durationHours !== undefined) {
      const d = Number(body.durationHours);
      if (!Number.isFinite(d) || d < 1) return c.json({ success: false, message: "Durasi SLA minimal 1 jam" }, 400);
      updateData.durationHours = Math.round(d);
    }
    if (body.status !== undefined) updateData.status = body.status === "inactive" ? "inactive" : "active";

    if (Object.keys(updateData).length > 0) {
      await db.update(services).set(updateData).where(eq(services.id, id));
    }
    return c.json({ success: true, message: "Layanan berhasil diperbarui" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.delete("/api/services/:id", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");
    const [existing] = await db.select().from(services).where(eq(services.id, id));
    if (!existing) {
      return c.json({ success: false, message: "Layanan tidak ditemukan" }, 404);
    }
    if (user.role !== "superadmin" && !(await isBranchOwnedByUser(existing.tenantId, user.userId))) {
      return c.json({ success: false, message: "Akses ditolak: Layanan bukan milik outlet Anda" }, 403);
    }

    await db.delete(services).where(eq(services.id, id));
    return c.json({ success: true, message: "Layanan berhasil dihapus" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// 2. Tenants & Users (Superadmin view)
app.get("/api/tenants", authMiddleware, requireRole(["superadmin"]), async (c) => {
  try {
    const allTenants = await db.select().from(tenants);
    const tenantIds = allTenants.map((t) => t.id);
    const allUsers = await db.select().from(users);
    const allServices = tenantIds.length ? await db.select().from(services).where(inArray(services.tenantId, tenantIds)) : [];
    const orderStats = tenantIds.length
      ? await db
          .select({
            tenantId: orders.tenantId,
            totalOrders: sql<number>`count(*)::int`,
            totalOmset: sql<number>`coalesce(sum(case when ${orders.paymentStatus} = 'paid' then ${orders.totalAmount} else 0 end), 0)::bigint`,
          })
          .from(orders)
          .groupBy(orders.tenantId)
      : [];
    const statsByTenant = new Map(orderStats.map((s) => [s.tenantId, s]));
    const servicesByTenant = new Map<string, ReturnType<typeof mapCatalogService>[]>();
    for (const s of allServices) {
      const list = servicesByTenant.get(s.tenantId) || [];
      list.push(mapCatalogService(s));
      servicesByTenant.set(s.tenantId, list);
    }

    const enriched = allTenants.map((tenant) => {
      const owner = allUsers.find((u) => u.id === tenant.userId);
      const tStats = statsByTenant.get(tenant.id);
      return {
        ...tenant,
        services: servicesByTenant.get(tenant.id) || [],
        owner: owner
          ? { id: owner.id, name: owner.name, email: owner.email, role: owner.role }
          : null,
        totalOrders: Number(tStats?.totalOrders || 0),
        totalOmset: Number(tStats?.totalOmset || 0),
      };
    });

    return c.json({ success: true, data: enriched });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// 2b. My Branches (Owner multi-branch view)
app.get("/api/my-branches", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const branches = await db.select().from(tenants).where(eq(tenants.userId, user.userId));
    const [owner] = await db.select({ tier: users.tier }).from(users).where(eq(users.id, user.userId));
    const [plan] = await db.select().from(plans).where(eq(plans.code, "premium"));
    return c.json({ success: true, data: branches, maxBranches: owner?.tier === "premium" ? Math.min(5, plan?.maxBranches ?? 0) : 1 });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.post("/api/my-branches", authMiddleware, requireRole(["tenant_owner"]), async (c) => {
  const parsed = branchInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ success: false, message: "Nama, telepon dan alamat cabang wajib valid" }, 400);
  try {
    const branch = await createOwnerBranch(getUser(c).userId, parsed.data);
    return c.json({ success: true, data: branch }, 201);
  } catch (err) {
    console.warn("[branches] creation refused", { ownerId: getUser(c).userId, error: String(err) });
    return c.json({ success: false, message: err instanceof Error ? err.message : "Cabang tidak dapat dibuat" }, 409);
  }
});

// 2d. Single Tenant Detail (Superadmin or Tenant Owner/Staff of that tenant)
app.get("/api/tenants/:id", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");

    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, id));
    if (!tenant) {
      return c.json({ success: false, message: "Tenant tidak ditemukan" }, 404);
    }

    if (!(await canAccessTenant(user, id))) {
      return c.json({ success: false, message: "Akses ditolak: Anda hanya dapat melihat data outlet Anda sendiri" }, 403);
    }

    const [owner] = tenant.userId
      ? await db
          .select({ id: users.id, name: users.name, email: users.email, role: users.role })
          .from(users)
          .where(eq(users.id, tenant.userId))
      : [];
    const catalogServices = await db.select().from(services).where(eq(services.tenantId, tenant.id));

    return c.json({
      success: true,
      data: {
        ...tenant,
        services: catalogServices.map(mapCatalogService),
        owner: owner
          ? { id: owner.id, name: owner.name, email: owner.email, role: owner.role }
          : null,
      },
    });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.post("/api/tenants", authMiddleware, requireRole(["superadmin"]), async (c) => {
  try {
    const body = await c.req.json();
    const {
      bankName, bankAccountNumber, bankAccountName, qrisInfo, openingHours,
      ewalletName, ewalletNumber, ewalletAccountName,
    } = body;

    const parsed = z.object({ ownerName:z.string().trim().min(1).max(120),ownerEmail:z.email().max(254),password:z.string().min(10).max(128),outletName:z.string().trim().min(1).max(120),phone:z.string().min(6).max(30),address:z.string().max(500),city:z.string().trim().min(1).max(120) }).safeParse(body);
    if(!parsed.success)return c.json({success:false,message:"Data outlet harus lengkap; sandi minimal 10 karakter dan kota wajib diisi"},400);
    const result=await registerNewTenant({ ...parsed.data,ownerName:parsed.data.ownerName,email:parsed.data.ownerEmail });
    if (result.success && result.data?.tenantId) {
      const extraFields: Record<string, string | null> = {};
      if (bankName) extraFields.bankName = String(bankName);
      if (bankAccountNumber) extraFields.bankAccountNumber = String(bankAccountNumber);
      if (bankAccountName) extraFields.bankAccountName = String(bankAccountName);
      if (qrisInfo) extraFields.qrisInfo = String(qrisInfo);
      if (ewalletName) extraFields.ewalletName = String(ewalletName);
      if (ewalletNumber) extraFields.ewalletNumber = String(ewalletNumber);
      if (ewalletAccountName) extraFields.ewalletAccountName = String(ewalletAccountName);
      if (openingHours) {
        extraFields.openingHours = typeof openingHours === "string" ? openingHours : JSON.stringify(openingHours);
      }
      if (Object.keys(extraFields).length > 0) {
        await db.update(tenants).set(extraFields).where(eq(tenants.id, result.data.tenantId));
      }
    }
    return c.json(result,result.success?201:409);

  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.put("/api/tenants/:id", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");

    if (user.role !== "superadmin" && user.tenantId !== id) {
      const [tRow] = await db.select().from(tenants).where(eq(tenants.id, id));
      if (!tRow || tRow.userId !== user.userId) {
        return c.json({ success: false, message: "Akses ditolak: Anda hanya dapat mengelola data outlet Anda sendiri" }, 403);
      }
    }

    const body = await c.req.json();
    const {
      outletName, phone, address, status, subscriptionUntil, ownerName, enableCashierShift,
      city, bankName, bankAccountNumber, bankAccountName, qrisInfo, openingHours,
      ewalletName, ewalletNumber, ewalletAccountName
    } = body;

    const updateData: any = {};
    if (outletName !== undefined) updateData.outletName = outletName;
    if (phone !== undefined) updateData.phone = phone;
    if (address !== undefined) updateData.address = address;
    if (city !== undefined) updateData.city = city || null;
    if (enableCashierShift !== undefined) {
      updateData.enableCashierShift = String(enableCashierShift);
    }
    // Informasi rekening bank & e-wallet
    if (bankName !== undefined) updateData.bankName = bankName || null;
    if (bankAccountNumber !== undefined) updateData.bankAccountNumber = bankAccountNumber || null;
    if (bankAccountName !== undefined) updateData.bankAccountName = bankAccountName || null;
    if (qrisInfo !== undefined) updateData.qrisInfo = qrisInfo || null;
    if (ewalletName !== undefined) updateData.ewalletName = ewalletName || null;
    if (ewalletNumber !== undefined) updateData.ewalletNumber = ewalletNumber || null;
    if (ewalletAccountName !== undefined) updateData.ewalletAccountName = ewalletAccountName || null;
    if (openingHours !== undefined) {
      updateData.openingHours = openingHours
        ? (typeof openingHours === "string" ? openingHours : JSON.stringify(openingHours))
        : null;
    }
    if (body.customExpenseCategories !== undefined) {
      updateData.customExpenseCategories =
        typeof body.customExpenseCategories === "string"
          ? body.customExpenseCategories
          : JSON.stringify(body.customExpenseCategories);
    }
    if (body.customSopRatios !== undefined) {
      updateData.customSopRatios =
        typeof body.customSopRatios === "string"
          ? body.customSopRatios
          : JSON.stringify(body.customSopRatios);
    }

    // Hanya Super Admin yang boleh mengubah status aktif dan masa langganan secara langsung
    if (user.role === "superadmin") {
      const [existingBranch]=await db.select().from(tenants).where(eq(tenants.id,id));
      if(!existingBranch)return c.json({success:false,message:"Cabang tidak ditemukan"},404);
      if(subscriptionUntil!==undefined && subscriptionUntil!==existingBranch.subscriptionUntil)return c.json({success:false,message:"Perubahan masa aktif melalui billing"},409);
      if(status!==undefined && status!==existingBranch.status) {if(!["active","inactive"].includes(status))return c.json({success:false,message:"Status tidak valid"},400); await changeLifecycle("branch",id,status,user.userId);}
    }

    await db.update(tenants).set(updateData).where(eq(tenants.id, id));
    invalidateTenantAuthCache(id);

    if (ownerName && typeof ownerName === "string" && ownerName.trim()) {
      const tenantRow = (await db.select().from(tenants).where(eq(tenants.id, id)))[0];
      if (tenantRow && tenantRow.userId) {
        await db.update(users).set({ name: ownerName.trim() }).where(eq(users.id, tenantRow.userId));
      }
    }

    return c.json({ success: true, message: "Data tenant berhasil diperbarui" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.patch("/api/tenants/:id/status", authMiddleware, requireRole(["superadmin"]), async (c) => {
  try {
    const id = routeParam(c, "id");
    const body = await c.req.json();
    const { status, subscriptionUntil } = body;

    if (!["active", "inactive"].includes(status)) return c.json({ success: false, message: "Status tidak valid" }, 400);
    await changeLifecycle("branch", id, status, getUser(c).userId);
    invalidateTenantAuthCache(id);
    return c.json({ success: true, message: "Status cabang / langganan berhasil diperbarui" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.delete("/api/tenants/:id", authMiddleware, requireRole(["superadmin"]), async (c) => {
  try {
    const id = routeParam(c, "id");
    await changeLifecycle("branch", id, "archive", getUser(c).userId);
    invalidateTenantAuthCache(id);
    return c.json({ success: true, message: "Cabang diarsipkan; histori tetap tersimpan" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

async function resolveUserEntitlementState(
  foundUser: typeof users.$inferSelect,
  userTenant: typeof tenants.$inferSelect | null | undefined,
) {
  let branchOwner: typeof users.$inferSelect | null = null;
  if (foundUser.role === "staff" && userTenant?.userId) {
    branchOwner = (await db.select().from(users).where(eq(users.id, userTenant.userId)))[0] ?? null;
  }
  const ownerAccount =
    foundUser.role === "tenant_owner" ? foundUser : foundUser.role === "staff" ? branchOwner : null;
  const subDate = ownerAccount?.subscriptionUntil || foundUser.subscriptionUntil || userTenant?.subscriptionUntil || null;
  const isTrial = ownerAccount ? ownerAccount.isTrial === "true" : userTenant?.isTrial === "true";

  let isExpired = false;
  let daysRemaining = 0;
  if (foundUser.role !== "superadmin" && foundUser.role !== "marketing") {
    if (subDate && /^\d{4}-\d{2}-\d{2}$/.test(subDate)) {
      isExpired = subDate < today();
      daysRemaining = daysRemainingWib(subDate);
    } else {
      isExpired = true;
    }
  } else if (subDate && /^\d{4}-\d{2}-\d{2}$/.test(subDate)) {
    isExpired = subDate < today();
    daysRemaining = daysRemainingWib(subDate);
  }

  const tier = isExpired
    ? "free"
    : ownerAccount?.tier || foundUser.tier || userTenant?.tier || "pro";

  return {
    branchOwner,
    subscriptionUntil: subDate,
    isTrial,
    isExpired,
    daysRemaining,
    tier,
    premiumComingSoon: isPremiumComingSoon(),
  };
}

// Authentication & Login (Validasi Status Aktif & Langganan Offline)
app.post("/api/auth/login", bodyLimit({ maxSize: 16384 }), rateLimit({ max: 10, windowMs: 900000 }), async (c) => {
  if (!validRequestOrigin(c)) return c.json({ success: false, message: "Origin tidak diizinkan" }, 403);
  try {
    const { email, password } = await c.req.json();
    if (typeof email !== "string" || email.length > 254 || typeof password !== "string" || password.length > 128 || !password) return c.json({ success: false, message: "Email atau sandi tidak valid" }, 400);
    const foundUser = (await db.select().from(users).where(eq(users.email, email)))[0];
    if (!foundUser) {
      return c.json({ success: false, message: "Email atau kata sandi tidak ditemukan." }, 401);
    }
    let isPasswordValid = false;
    if (typeof password === "string" && password.length <= 128 && /^\$(2[aby]|argon2(?:id|i|d))\$/.test(foundUser.passwordHash)) {
      try { isPasswordValid = await Bun.password.verify(password, foundUser.passwordHash); } catch {}
    }
    if (!isPasswordValid) return c.json({ success: false, message: "Email atau kata sandi tidak valid" }, 401);

    let userTenant = null;
    if (foundUser.tenantId) {
      userTenant = (await db.select().from(tenants).where(eq(tenants.id, foundUser.tenantId)))[0];
    }
    if (!userTenant) {
      userTenant = (await db.select().from(tenants).where(eq(tenants.userId, foundUser.id)))[0];
    }

    if (foundUser.role === "tenant_owner" && (userTenant?.archivedAt || userTenant?.suspendedAt || userTenant?.status !== "active")) {
      const candidates = await db.select().from(tenants).where(eq(tenants.userId, foundUser.id));
      userTenant = candidates.find(branch => branch.status === "active" && !branch.archivedAt && !branch.suspendedAt) || userTenant;
    }

    const entitlement = await resolveUserEntitlementState(foundUser, userTenant);

    const userSummary = {
      id: foundUser.id,
      name: foundUser.name,
      email: foundUser.email,
      role: foundUser.role,
      status: foundUser.status || "active",
      subscriptionUntil: entitlement.subscriptionUntil,
      isTrial: entitlement.isTrial,
      tenantId: userTenant ? userTenant.id : foundUser.tenantId || null,
      tenantName: userTenant ? userTenant.outletName : null,
      tutorialCompleted: foundUser.tutorialCompleted === "true",
      metadata: foundUser.metadata || null,
      premiumComingSoon: entitlement.premiumComingSoon,
    };

    if (foundUser.status !== "active" || foundUser.archivedAt || foundUser.suspendedAt) {
      return c.json({
        success: false,
        code: "ACCOUNT_SUSPENDED",
        message: "Akun Anda berstatus NONAKTIF. Hubungi Super Admin untuk aktivasi langganan offline Anda.",
        user: userSummary,
      }, 403);
    }

    if (
      foundUser.role === "staff" &&
      (!userTenant || userTenant.status !== "active" || userTenant.archivedAt || userTenant.suspendedAt || !entitlement.branchOwner || entitlement.branchOwner.status !== "active" || entitlement.branchOwner.archivedAt || entitlement.branchOwner.suspendedAt)
    ) {
      return c.json({
        success: false,
        code: "ACCOUNT_SUSPENDED",
        message: "Outlet Anda berstatus NONAKTIF. Hubungi Super Admin untuk aktivasi.",
        user: userSummary,
      }, 403);
    }

    const enrichedUserSummary = {
      ...userSummary,
      isExpired: entitlement.isExpired,
      tier: entitlement.tier,
    };

    if (entitlement.isExpired && foundUser.role === "staff") {
      return c.json({ success: false, code: "SUBSCRIPTION_EXPIRED", message: "Langganan berakhir; hubungi Owner untuk perpanjangan." }, 403);
    }
    await issueSession(c, foundUser.id);

    return c.json({
      success: true,
      message: entitlement.isExpired ? "Login berhasil (Akun Memerlukan Langganan Aktif)" : "Login berhasil",
      user: enrichedUserSummary,
    });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// Cek status masa aktif user secara realtime
async function currentSessionStatus(c: Context) {
  try {
    const actor = getUser(c);
    const userId = c.req.query("userId") || actor.userId;
    if (userId !== actor.userId && actor.role !== "superadmin") return c.json({ success: false, message: "Akses profil ditolak" }, 403);
    if (!userId) {
      return c.json({ success: false, message: "userId diperlukan" }, 400);
    }
    const foundUser = (await db.select().from(users).where(eq(users.id, userId)))[0];
    if (!foundUser) {
      return c.json({ success: false, message: "User tidak ditemukan" }, 404);
    }
    let userTenant = null;
    if (foundUser.tenantId) {
      userTenant = (await db.select().from(tenants).where(eq(tenants.id, foundUser.tenantId)))[0];
    }
    if (!userTenant) {
      userTenant = (await db.select().from(tenants).where(eq(tenants.userId, foundUser.id)))[0];
    }

    if (foundUser.role === "tenant_owner" && actor.userId === foundUser.id && actor.tenantId) {
      const [activeBranch] = await db.select().from(tenants).where(and(eq(tenants.id, actor.tenantId), eq(tenants.userId, foundUser.id)));
      if (activeBranch) userTenant = activeBranch;
    }

    const entitlement = await resolveUserEntitlementState(foundUser, userTenant);
    const isInactive =
      foundUser.role !== "superadmin" && (foundUser.status === "inactive" || entitlement.isExpired);

    return c.json({
      success: true,
      user: {
        id: foundUser.id,
        name: foundUser.name,
        email: foundUser.email,
        role: foundUser.role,
        status: foundUser.status || "active",
        subscriptionUntil: entitlement.subscriptionUntil,
        isTrial: entitlement.isTrial,
        tenantId: userTenant ? userTenant.id : null,
        tenantName: userTenant ? userTenant.outletName : null,
        tutorialCompleted: foundUser.tutorialCompleted === "true",
        metadata: foundUser.metadata || null,
        tier: entitlement.tier,
        isExpired: entitlement.isExpired,
        premiumComingSoon: entitlement.premiumComingSoon,
      },
      statusInfo: {
        isInactive,
        isExpired: entitlement.isExpired,
        daysRemaining: entitlement.daysRemaining,
      },
    });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
}
app.get("/api/auth/status", authMiddleware, currentSessionStatus);
app.get("/api/auth/me", authMiddleware, currentSessionStatus);

app.post("/api/auth/logout", authMiddleware, async c => {
  await revokeSession(c);
  return c.json({ success: true, message: "Logout berhasil" });
});

// User Management (Super Admin)
app.get("/api/users", authMiddleware, requireRole(["superadmin"]), async (c) => {
  try {
    const [allUsers, allTenants] = await Promise.all([
      db.select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        status: users.status,
        tier: users.tier,
        isTrial: users.isTrial,
        subscriptionUntil: users.subscriptionUntil,
        createdAt: users.createdAt,
        tenantId: users.tenantId,
      }).from(users),
      db.select({
        id: tenants.id,
        userId: tenants.userId,
        outletName: tenants.outletName,
      }).from(tenants),
    ]);

    const tenantById = new Map(allTenants.map((t) => [t.id, t]));
    const tenantByUserId = new Map<string, (typeof allTenants)[number]>();
    for (const t of allTenants) {
      if (t.userId && !tenantByUserId.has(t.userId)) tenantByUserId.set(t.userId, t);
    }

    const enrichedUsers = allUsers.map((u) => {
      const userTenant = u.tenantId ? tenantById.get(u.tenantId) : tenantByUserId.get(u.id);
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        status: u.status || "active",
        tier: u.tier,
        isTrial: u.isTrial === "true",
        subscriptionUntil: u.subscriptionUntil || null,
        createdAt: u.createdAt,
        tenantId: userTenant ? userTenant.id : u.tenantId || null,
        tenantName: userTenant ? userTenant.outletName : null,
      };
    });

    return c.json({ success: true, data: enrichedUsers });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.post("/api/users", authMiddleware, requireRole(["superadmin"]), async (c) => {
  try {
    const body = await c.req.json();
    const {
      name,
      email,
      password,
      role,
      tenantId,
      newOutletName,
      status,
      subscriptionUntil,
      phone,
      commissionRateDefault,
      notes,
    } = body;

    const parsed=z.object({name:z.string().trim().min(1).max(120),email:z.email().max(254).transform(v=>v.toLowerCase()),password:z.string().min(10).max(128),role:z.enum(["superadmin","tenant_owner","staff","marketing"]) }).safeParse(body);
    if(!parsed.success)return c.json({success:false,message:"Identitas/role tidak valid; sandi minimal 10 karakter"},400);
    if(parsed.data.role==="staff") {
      if(typeof tenantId!=="string")return c.json({success:false,message:"Cabang staf diperlukan"},400);
      const staff=await createBranchStaff(tenantId,getUser(c).userId,true,parsed.data);
      return c.json({success:true,data:staff},201);
    }
    if(parsed.data.role==="tenant_owner") {
      if(tenantId)return c.json({success:false,message:"Pemindahan Owner membutuhkan review pembayaran dan histori; gunakan outlet baru"},409);
      const result=await registerNewTenant({outletName:newOutletName,ownerName:parsed.data.name,email:parsed.data.email,password:parsed.data.password,phone:typeof phone==="string"?phone:"",city:body.city,address:body.address});
      return c.json(result,result.success?201:409);
    }
    const newUserId=crypto.randomUUID();
    const hash=await Bun.password.hash(parsed.data.password,{algorithm:"bcrypt",cost:12});
    await db.transaction(async tx=>{
      await tx.insert(users).values({id:newUserId,name:parsed.data.name,email:parsed.data.email,passwordHash:hash,role:parsed.data.role,status:"active"});
      if(parsed.data.role==="marketing") {
        if(typeof phone!=="string" || phone.length<6 || phone.length>30)throw new Error("Nomor marketing wajib valid");
        await tx.insert(marketingProfiles).values({id:crypto.randomUUID(),userId:newUserId,phone,commissionRateDefault:0,notes:typeof notes==="string"?notes.slice(0,1000):null});
      }
    });
    return c.json({success:true,data:{id:newUserId,name:parsed.data.name,email:parsed.data.email,role:parsed.data.role,status:"active"}},201);

  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.put("/api/users/:id", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");
    const body = await c.req.json();
    const { name, email, role, password, tenantId, status, subscriptionUntil, tutorialCompleted, metadata } = body;

    if (user.role !== "superadmin" && user.userId !== id) {
      return c.json({ success: false, message: "Akses ditolak: Anda hanya dapat mengedit akun Anda sendiri" }, 403);
    }

    const [existing]=await db.select().from(users).where(eq(users.id,id));
    if(!existing)return c.json({success:false,message:"Akun tidak ditemukan"},404);
    if(user.role==="superadmin" && ((role!==undefined && role!==existing.role) || (tenantId!==undefined && tenantId!==existing.tenantId) || (subscriptionUntil!==undefined && subscriptionUntil!==existing.subscriptionUntil)))return c.json({success:false,message:"Perubahan role/kepemilikan memerlukan review; masa aktif melalui billing"},409);
    const trimmedPassword = typeof password === "string" ? password.trim() : "";
    if(password!==undefined && password!=="" && (typeof password!=="string" || trimmedPassword.length<10 || trimmedPassword.length>128))return c.json({success:false,message:"Sandi minimal 10 karakter dan maksimal 128 karakter"},400);
    const updatePayload: any = {};
    if (name !== undefined) updatePayload.name = name;
    if (email !== undefined) updatePayload.email = email;
    if (password !== undefined && trimmedPassword) {
      updatePayload.passwordHash = await Bun.password.hash(trimmedPassword, { algorithm: "bcrypt", cost: 12 });
      updatePayload.authVersion = (existing.authVersion ?? 0) + 1;
    }
    if (tutorialCompleted !== undefined) {
      updatePayload.tutorialCompleted = tutorialCompleted === true || tutorialCompleted === "true" ? "true" : "false";
    }
    if (metadata !== undefined) {
      updatePayload.metadata = typeof metadata === "string" ? metadata : JSON.stringify(metadata);
    }

    // Hanya superadmin yang boleh mengubah role, status, masa aktif, atau asosiasi tenant
    if (user.role === "superadmin") {
      if (role !== undefined) updatePayload.role = role;
      if (status !== undefined && status !== existing.status) { if(!["active","inactive"].includes(status))return c.json({success:false,message:"Status tidak valid"},400); await changeLifecycle("user",id,status,user.userId); }
      if (subscriptionUntil !== undefined) updatePayload.subscriptionUntil = subscriptionUntil;
      if (tenantId !== undefined) updatePayload.tenantId = tenantId;
    }

    if (Object.keys(updatePayload).length > 0) {
      await db.update(users).set(updatePayload).where(eq(users.id, id));
    }
    if (updatePayload.passwordHash) {
      await db.delete(authSessions).where(eq(authSessions.userId, id));
      if (user.userId === id) {
        await issueSession(c, id);
      }
    }



    return c.json({ success: true, message: "Data pengguna berhasil diperbarui" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// Tandai tutorial onboarding selesai untuk user yang sedang login
app.post("/api/users/tutorial-complete", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    await db.update(users).set({ tutorialCompleted: "true" }).where(eq(users.id, user.userId));
    return c.json({ success: true, message: "Tutorial berhasil diselesaikan" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.patch("/api/users/:id/status", authMiddleware, requireRole(["superadmin"]), async (c) => {
  try {
    const id = routeParam(c, "id");
    const body = await c.req.json();
    const { status, subscriptionUntil } = body;

    if (!["active", "inactive"].includes(status)) return c.json({ success: false, message: "Status tidak valid" }, 400);
    await changeLifecycle("user", id, status, getUser(c).userId);
    invalidateTenantAuthCache(undefined, id);

    return c.json({ success: true, message: `Status akun berhasil diperbarui (${status === "active" ? "Aktif" : "Nonaktif"})` });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// Perpanjang masa aktif pengguna (+X hari atau tanggal tertentu) - Khusus Superadmin
app.post("/api/users/:id/extend", authMiddleware, requireRole(["superadmin"]), c => c.json({success:false,message:"Gunakan konfirmasi billing dengan idempotency key agar perpanjangan dapat diaudit."},409));

app.delete("/api/users/:id", authMiddleware, requireRole(["superadmin"]), async (c) => {
  try {
    const id = routeParam(c, "id");
    await changeLifecycle("user", id, "archive", getUser(c).userId);
    return c.json({ success: true, message: "Pengguna diarsipkan" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// Reset Password Pengguna (Khusus Admin atau Pemilik Outlet untuk Stafnya)
app.post("/api/users/:id/reset-password", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");
    const body = await c.req.json();
    const { newPassword } = body;

    const trimmedNewPassword = typeof newPassword === "string" ? newPassword.trim() : "";
    if (!trimmedNewPassword || trimmedNewPassword.length < 10 || trimmedNewPassword.length > 128) {
      return c.json(
        { success: false, message: "Kata sandi baru minimal harus 10 karakter dan maksimal 128 karakter." },
        400
      );
    }

    const foundUsers = await db.select().from(users).where(eq(users.id, id));
    const targetUser = foundUsers[0];
    if (!targetUser) {
      return c.json({ success: false, message: "Pengguna tidak ditemukan." }, 404);
    }

    // Jika bukan superadmin, hanya izinkan tenant_owner mereset password staf di cabang miliknya atau akun miliknya sendiri
    if (user.role !== "superadmin") {
      const isSelf = user.userId === id;
      const isOwnerOfStaff =
        user.role === "tenant_owner" &&
        targetUser.role === "staff" &&
        (await isBranchOwnedByUser(targetUser.tenantId, user.userId));

      if (!isSelf && !isOwnerOfStaff) {
        return c.json(
          { success: false, message: "Akses ditolak: Anda tidak memiliki wewenang mereset password pengguna ini." },
          403
        );
      }
    }

    const hashedPassword = await Bun.password.hash(trimmedNewPassword, { algorithm: "bcrypt", cost: 12 });
    await db.transaction(async tx => {
      await tx
        .update(users)
        .set({ passwordHash: hashedPassword, authVersion: (targetUser.authVersion ?? 0) + 1 })
        .where(eq(users.id, id));
      await tx.delete(authSessions).where(eq(authSessions.userId, id));
    });

    return c.json({
      success: true,
      message: `Kata sandi untuk ${targetUser.name} (${targetUser.email}) berhasil direset.`,
    });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// ==========================================
// 2B. Staff Kasir Management per Outlet (Tenant Owner & Superadmin)
// ==========================================
app.use("/api/staff/*", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c, next) => {
  const actor = getUser(c);
  if (actor.role !== "superadmin") {
    const [owner] = await db.select({ tier: users.tier }).from(users).where(eq(users.id, actor.userId));
    if (owner?.tier !== "premium") return c.json({ success: false, message: "Paket Premium diperlukan" }, 403);
  }
  await next();
});
app.get("/api/tenants/:id/staff", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const tenantId = routeParam(c, "id");

    if (user.role !== "superadmin" && !(await isBranchOwnedByUser(tenantId, user.userId))) {
      return c.json({ success: false, message: "Akses ditolak untuk data cabang ini" }, 403);
    }

    const staffList = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        status: users.status,
        tenantId: users.tenantId,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(eq(users.role, "staff"), eq(users.tenantId, tenantId)));
    return c.json({ success: true, data: staffList });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.post("/api/tenants/:id/staff", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  const parsed = staffInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ success: false, message: "Nama/email harus valid dan sandi minimal 10 karakter" }, 400);
  try {
    const actor = getUser(c);
    const created = await createBranchStaff(routeParam(c, "id"), actor.userId, actor.role === "superadmin", parsed.data);
    return c.json({ success: true, data: created }, 201);
  } catch (error) {
    console.warn("[staff] creation refused", { actorId: getUser(c).userId });
    return c.json({ success: false, message: "Staf tidak dapat dibuat. Periksa kuota, email, dan akses cabang." }, 409);
  }
});

app.delete("/api/staff/:id", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");
    const target = (await db.select().from(users).where(eq(users.id, id)))[0];
    if (!target) return c.json({ success: false, message: "Pengguna tidak ditemukan" }, 404);
    if (target.role !== "staff") {
      return c.json({ success: false, message: "Hanya akun staf kasir yang dapat dihapus dari menu ini" }, 400);
    }
    if (user.role !== "superadmin" && !(await isBranchOwnedByUser(target.tenantId, user.userId))) {
      return c.json({ success: false, message: "Akses ditolak: Staf bukan milik outlet Anda" }, 403);
    }

    await changeLifecycle("user", id, "archive", getUser(c).userId);
    return c.json({ success: true, message: "Akun staf diarsipkan" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.put("/api/staff/:id", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");
    const target = (await db.select().from(users).where(eq(users.id, id)))[0];
    if (!target) return c.json({ success: false, message: "Pengguna tidak ditemukan" }, 404);
    if (target.role !== "staff") {
      return c.json({ success: false, message: "Hanya akun staf kasir yang dapat diedit dari menu ini" }, 400);
    }
    if (user.role !== "superadmin" && !(await isBranchOwnedByUser(target.tenantId, user.userId))) {
      return c.json({ success: false, message: "Akses ditolak: Staf bukan milik outlet Anda" }, 403);
    }

    const body = await c.req.json();
    const { name, email, status, password } = body;
    const updatePayload: any = {};

    if (name !== undefined) {
      const cleanName = String(name).trim();
      if (!cleanName || cleanName.length > 120) {
        return c.json({ success: false, message: "Nama staf tidak valid" }, 400);
      }
      updatePayload.name = cleanName;
    }
    if (email !== undefined) {
      const cleanEmail = String(email).trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 254) {
        return c.json({ success: false, message: "Format email staf tidak valid" }, 400);
      }
      if (cleanEmail !== target.email) {
        const duplicate = (await db.select().from(users).where(eq(users.email, cleanEmail)))[0];
        if (duplicate) {
          return c.json({ success: false, message: "Email sudah terdaftar oleh pengguna lain" }, 400);
        }
      }
      updatePayload.email = cleanEmail;
    }
    const trimmedPassword = typeof password === "string" ? password.trim() : "";
    if (password !== undefined && password !== "") {
      if (typeof password !== "string" || trimmedPassword.length < 10 || trimmedPassword.length > 128) {
        return c.json({ success: false, message: "Kata sandi staf minimal 10 karakter dan maksimal 128 karakter" }, 400);
      }
      updatePayload.passwordHash = await Bun.password.hash(trimmedPassword, { algorithm: "bcrypt", cost: 12 });
      updatePayload.authVersion = (target.authVersion ?? 0) + 1;
    }
    if (status !== undefined && status !== target.status) {
      if (!["active", "inactive"].includes(status)) {
        return c.json({ success: false, message: "Status staf tidak valid" }, 400);
      }
      await changeLifecycle("user", id, status, user.userId);
    }

    if (Object.keys(updatePayload).length > 0) {
      await db.update(users).set(updatePayload).where(eq(users.id, id));
    }
    if (updatePayload.passwordHash) {
      await db.delete(authSessions).where(eq(authSessions.userId, id));
    }
    return c.json({ success: true, message: "Data staf kasir berhasil diperbarui" });
  } catch (error: any) {
    const statusCode = error?.message?.includes("Kuota") || error?.message?.includes("Premium") ? 409 : 500;
    return c.json({ success: false, message: error.message }, statusCode);
  }
});

app.post("/api/staff/:id/reset-password", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");
    const target = (await db.select().from(users).where(eq(users.id, id)))[0];
    if (!target) return c.json({ success: false, message: "Pengguna tidak ditemukan" }, 404);
    if (target.role !== "staff") {
      return c.json({ success: false, message: "Hanya akun staf kasir yang dapat direset dari menu ini" }, 400);
    }
    if (user.role !== "superadmin" && !(await isBranchOwnedByUser(target.tenantId, user.userId))) {
      return c.json({ success: false, message: "Akses ditolak: Staf bukan milik outlet Anda" }, 403);
    }

    const body = await c.req.json();
    const { newPassword } = body;
    const trimmed = typeof newPassword === "string" ? newPassword.trim() : "";
    if (!trimmed || trimmed.length < 10 || trimmed.length > 128) {
      return c.json({ success: false, message: "Kata sandi baru minimal 10 karakter" }, 400);
    }

    const passwordHash = await Bun.password.hash(trimmed, { algorithm: "bcrypt", cost: 12 });
    await db.transaction(async tx => {
      await tx.update(users).set({ passwordHash, authVersion: (target.authVersion ?? 0) + 1 }).where(eq(users.id, id));
      await tx.delete(authSessions).where(eq(authSessions.userId, id));
    });
    return c.json({ success: true, message: "Kata sandi staf kasir berhasil direset" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.patch("/api/staff/:id/status", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");
    const target = (await db.select().from(users).where(eq(users.id, id)))[0];
    if (!target) return c.json({ success: false, message: "Pengguna tidak ditemukan" }, 404);
    if (target.role !== "staff") {
      return c.json({ success: false, message: "Hanya akun staf kasir yang dapat diubah dari menu ini" }, 400);
    }
    if (user.role !== "superadmin" && !(await isBranchOwnedByUser(target.tenantId, user.userId))) {
      return c.json({ success: false, message: "Akses ditolak: Staf bukan milik outlet Anda" }, 403);
    }

    const nextStatus = target.status === "active" ? "inactive" : "active";
    await changeLifecycle("user", id, nextStatus, user.userId);
    return c.json({ success: true, message: `Status staf berhasil diubah menjadi ${nextStatus}`, data: { status: nextStatus } });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// ==========================================
// 2C. Cashier Shift & Cash Reconciliation Endpoints
// ==========================================
// ==========================================
// 2C. Cashier Shift & Cash Reconciliation Endpoints
// ==========================================
app.get("/api/shifts/active", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const resolved = await resolveReadableTenantId(user, c.req.query("tenantId"));
    if (resolved.denied) {
      return c.json({ success: false, message: "Akses ditolak: Anda hanya dapat melihat shift outlet Anda sendiri" }, 403);
    }
    const tenantId = resolved.tenantId || user.tenantId || "tenant-01";
    const userId = user.role === "superadmin" && c.req.query("userId")
      ? c.req.query("userId")
      : user.userId;

    const conditions = [eq(shifts.tenantId, tenantId), eq(shifts.status, "open")];
    if (userId) {
      conditions.push(eq(shifts.userId, userId));
    }

    const activeShifts = await db
      .select()
      .from(shifts)
      .where(and(...conditions))
      .orderBy(desc(shifts.openedAt));
    const active = activeShifts[0] || null;

    if (!active) {
      return c.json({ success: true, data: null });
    }

    // Get cashier info (projected without passwordHash)
    const cashierUser = (
      await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, active.userId))
    )[0];

    const totals = await shiftCashTotals(db, active);

    return c.json({
      success: true,
      data: {
        ...active,
        cashierName: cashierUser?.name || "Kasir",
        ...totals,
        expectedCash: active.startingCash + totals.systemCashTotal,
      },
    });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.post("/api/shifts/open", authMiddleware, async (c) => {
  try {
    const actor = getUser(c);
    const input = z.object({
      tenantId: z.string().max(100).optional(),
      startingCash: rupiahAmount.default(0), notes: z.string().trim().max(1000).optional(),
    }).safeParse(await c.req.json().catch(() => null));
    if (!input.success) throw new OrderError("Modal awal atau catatan shift tidak valid.", 400);
    const { startingCash, notes } = input.data;
    const tenantId = actor.role === "superadmin" ? input.data.tenantId || actor.tenantId : actor.tenantId;
    if (!tenantId) throw new OrderError("Cabang tidak ditemukan.", 400);
    const result = await db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${tenantId + ":" + actor.userId}))`);
      const [existing] = await tx.select({ id: shifts.id }).from(shifts).where(and(
        eq(shifts.tenantId, tenantId), eq(shifts.userId, actor.userId), eq(shifts.status, "open"),
      )).limit(1);
      if (existing) throw new OrderError("Tutup shift Anda sebelum membuka shift baru.");
      const newShift = {
        id: crypto.randomUUID(), tenantId, userId: actor.userId, startingCash,
        status: "open", notes: notes || "", systemCashTotal: 0,
      };
      const [shift] = await tx.insert(shifts).values(newShift).returning();
      return shift!;
    });
    return c.json({ success: true, message: "Shift dibuka.", data: { ...result, expectedCash: result.startingCash, ordersCount: 0 } });
  } catch (error) {
    return orderMutationError(c, error);
  }
});

app.post("/api/shifts/close", authMiddleware, async (c) => {
  try {
    const actor = getUser(c);
    const input = z.object({
      shiftId: z.string().min(1).max(100),
      actualCashTotal: rupiahAmount.default(0), notes: z.string().trim().max(1000).optional(),
    }).safeParse(await c.req.json().catch(() => null));
    if (!input.success) throw new OrderError("Saldo akhir atau catatan shift tidak valid.", 400);
    const { shiftId, actualCashTotal, notes } = input.data;
    const result = await db.transaction(async tx => {
      const [shift] = await tx.select().from(shifts).where(and(
        eq(shifts.id, shiftId),
        actor.role === "superadmin" ? undefined : eq(shifts.tenantId, actor.tenantId || ""),
      )).for("update");
      if (!shift) throw new OrderError("Shift tidak ditemukan.", 404);
      if (actor.role === "staff" && shift.userId !== actor.userId) {
        throw new OrderError("Kasir hanya dapat menutup shift miliknya.", 403);
      }
      if (shift.status !== "open") throw new OrderError("Shift sudah ditutup.");
      const totals = await shiftCashTotals(tx, shift);
      const expectedCash = shift.startingCash + totals.systemCashTotal;
      const discrepancy = actualCashTotal - expectedCash;
      const closedAt = new Date().toISOString();
      await tx.update(shifts).set({
        closedAt, systemCashTotal: totals.systemCashTotal, actualCashTotal, discrepancy,
        status: "closed", notes: notes ?? shift.notes,
      }).where(eq(shifts.id, shiftId));
      return { ...totals, shiftId, openedAt: shift.openedAt, closedAt, startingCash: shift.startingCash, expectedCash, actualCashTotal, discrepancy };
    });
    return c.json({ success: true, message: "Shift ditutup.", data: result });
  } catch (error) {
    return orderMutationError(c, error);
  }
});


app.get("/api/shifts/history", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const resolved = await resolveReadableTenantId(user, c.req.query("tenantId"));
    if (resolved.denied) {
      return c.json({ success: false, message: "Akses ditolak: Anda hanya dapat melihat riwayat shift outlet Anda sendiri" }, 403);
    }
    const tenantId = resolved.tenantId;

    const shiftRows = await db.select().from(shifts).where(and(
      tenantId ? eq(shifts.tenantId, tenantId) : undefined,
      user.role === "staff" ? eq(shifts.userId, user.userId) : undefined,
    )).orderBy(desc(shifts.openedAt)).limit(200);

    const userIds = Array.from(new Set(shiftRows.map((s) => s.userId)));
    const userRows = userIds.length
      ? await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, userIds))
      : [];
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    const openLiveTotals = new Map<string, { systemCashTotal: number; ordersCount: number }>();
    const openShifts = shiftRows.filter((s) => s.status === "open");
    await Promise.all(
      openShifts.map(async (s) => {
        openLiveTotals.set(s.id, await shiftCashTotals(db, s));
      }),
    );

    const enriched = shiftRows.map((s) => {
      const u = userMap.get(s.userId);
      const live = openLiveTotals.get(s.id);
      const systemCashTotal = live ? live.systemCashTotal : s.systemCashTotal;
      return {
        ...s,
        systemCashTotal,
        expectedCash: s.startingCash + systemCashTotal,
        cashierName: u ? u.name : "Kasir",
        cashierEmail: u ? u.email : "",
      };
    });
    return c.json({ success: true, data: enriched });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// ==========================================
// 2D. WhatsApp Delivery Audit Logs
// ==========================================
app.get("/api/orders/:id/wa-logs", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const orderId = routeParam(c, "id");
    const [order] = await db
      .select({ id: orders.id, tenantId: orders.tenantId })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    if (!order) {
      return c.json({ success: false, message: "Pesanan tidak ditemukan" }, 404);
    }
    if (!(await canAccessTenant(user, order.tenantId))) {
      return c.json({ success: false, message: "Akses ditolak" }, 403);
    }
    const logs = await db.select().from(waLogs).where(eq(waLogs.orderId, orderId)).orderBy(desc(waLogs.createdAt));
    return c.json({ success: true, data: logs });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.get("/api/tenants/:id/wa-logs", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const tenantId = routeParam(c, "id");

    if (!(await canAccessTenant(user, tenantId))) {
      return c.json({ success: false, message: "Akses ditolak" }, 403);
    }

    const logs =
      tenantId === "all"
        ? await db.select().from(waLogs).orderBy(desc(waLogs.createdAt)).limit(200)
        : await db.select().from(waLogs).where(eq(waLogs.tenantId, tenantId)).orderBy(desc(waLogs.createdAt)).limit(200);
    return c.json({ success: true, data: logs });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.post("/api/whatsapp/log", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const body = await c.req.json();
    const { tenantId: rawTenantId, orderId, recipientPhone, recipientName, messagePreview, status, mode, errorMessage } = body;
    const requestedTenantId = typeof rawTenantId === "string" && rawTenantId.trim() ? rawTenantId.trim() : undefined;
    if (requestedTenantId && !(await canAccessTenant(user, requestedTenantId))) {
      return c.json({ success: false, message: "Akses ditolak" }, 403);
    }
    const targetTenantId = requestedTenantId || user.tenantId || (user.role === "superadmin" ? "tenant-01" : null);
    if (!targetTenantId) {
      return c.json({ success: false, message: "Cabang tidak ditemukan" }, 400);
    }
    if (orderId) {
      const [ord] = await db.select({ tenantId: orders.tenantId }).from(orders).where(eq(orders.id, String(orderId))).limit(1);
      if (!ord || ord.tenantId !== targetTenantId) {
        return c.json({ success: false, message: "Order bukan milik cabang ini" }, 403);
      }
    }

    const newLog = {
      id: `walog-${crypto.randomUUID().slice(0, 12)}`,
      tenantId: targetTenantId,
      orderId: orderId || null,
      recipientPhone: recipientPhone || "",
      recipientName: recipientName || null,
      messagePreview: messagePreview ? String(messagePreview).slice(0, 200) : null,
      status: status || "sent",
      mode: mode || "manual",
      errorMessage: errorMessage || null,
      createdAt: new Date().toISOString(),
    };
    await db.insert(waLogs).values(newLog);
    return c.json({ success: true, data: newLog });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// 3. Customers
app.get("/api/customers", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const resolved = await resolveReadableTenantId(user, c.req.query("tenantId"));
    if (resolved.denied) {
      return c.json({ success: false, message: "Akses ditolak: Anda hanya dapat melihat pelanggan outlet Anda sendiri" }, 403);
    }
    const tenantId = resolved.tenantId;

    const custList = tenantId
      ? await db.select().from(customers).where(eq(customers.tenantId, tenantId))
      : await db.select().from(customers);

    return c.json({ success: true, data: custList });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.post("/api/customers", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const body = await c.req.json();
    const requestedTenantId = typeof body.tenantId === "string" && body.tenantId.trim() ? body.tenantId.trim() : undefined;
    if (requestedTenantId && !(await canAccessTenant(user, requestedTenantId))) {
      return c.json({ success: false, message: "Akses ditolak: Cabang bukan milik Anda" }, 403);
    }
    const targetTenantId = requestedTenantId || user.tenantId || (user.role === "superadmin" ? "tenant-01" : null);
    if (!targetTenantId) {
      return c.json({ success: false, message: "Cabang tidak ditemukan" }, 400);
    }
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    if (!name || !phone) {
      return c.json({ success: false, message: "Nama dan nomor telepon pelanggan wajib diisi" }, 400);
    }

    const newCust = {
      id: `cust-${crypto.randomUUID().slice(0, 12)}`,
      tenantId: targetTenantId,
      name,
      phone,
      address: typeof body.address === "string" ? body.address.trim() : "",
      notes: typeof body.notes === "string" ? body.notes.trim() : "",
    };

    await db.insert(customers).values(newCust);
    return c.json({ success: true, message: "Customer berhasil ditambahkan", data: newCust });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.put("/api/customers/:id", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");
    const [existing] = await db.select().from(customers).where(eq(customers.id, id));
    if (!existing) return c.json({ success: false, message: "Pelanggan tidak ditemukan" }, 404);

    if (!(await canAccessTenant(user, existing.tenantId))) {
      return c.json({ success: false, message: "Akses ditolak: Pelanggan bukan milik outlet Anda" }, 403);
    }

    const body = await c.req.json();
    const { name, phone, address, notes } = body;

    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (phone !== undefined) updateData.phone = phone;
    if (address !== undefined) updateData.address = address;
    if (notes !== undefined) updateData.notes = notes;

    await db.update(customers).set(updateData).where(eq(customers.id, id));
    return c.json({ success: true, message: "Data pelanggan berhasil diperbarui" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.delete("/api/customers/:id", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");
    const [existing] = await db.select().from(customers).where(eq(customers.id, id));
    if (!existing) return c.json({ success: false, message: "Pelanggan tidak ditemukan" }, 404);

    if (!(await canAccessTenant(user, existing.tenantId))) {
      return c.json({ success: false, message: "Akses ditolak: Pelanggan bukan milik outlet Anda" }, 403);
    }

    await db.delete(customers).where(eq(customers.id, id));
    return c.json({ success: true, message: "Pelanggan berhasil dihapus" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// 4. Orders
app.get("/api/orders", authMiddleware, async (c) => {
  try {
    const user = getUser(c);
    const resolved = await resolveReadableTenantId(user, c.req.query("tenantId"));
    if (resolved.denied) {
      return c.json({ success: false, message: "Akses ditolak: Anda hanya dapat melihat pesanan outlet Anda sendiri" }, 403);
    }
    const targetTenantId = resolved.tenantId;

    const [orderList, custList, allWaLogs, cash] = await Promise.all([
      targetTenantId
        ? db.select().from(orders).where(eq(orders.tenantId, targetTenantId)).orderBy(desc(orders.createdAt))
        : db.select().from(orders).orderBy(desc(orders.createdAt)),
      targetTenantId
        ? db.select({ id: customers.id, name: customers.name, phone: customers.phone }).from(customers).where(eq(customers.tenantId, targetTenantId))
        : db.select({ id: customers.id, name: customers.name, phone: customers.phone }).from(customers),
      targetTenantId
        ? db.select({
            id: waLogs.id, orderId: waLogs.orderId, status: waLogs.status,
            mode: waLogs.mode, errorMessage: waLogs.errorMessage, createdAt: waLogs.createdAt,
          }).from(waLogs).where(eq(waLogs.tenantId, targetTenantId)).orderBy(asc(waLogs.createdAt))
        : db.select({
            id: waLogs.id, orderId: waLogs.orderId, status: waLogs.status,
            mode: waLogs.mode, errorMessage: waLogs.errorMessage, createdAt: waLogs.createdAt,
          }).from(waLogs).orderBy(asc(waLogs.createdAt)),
      cashEntriesByOrder(targetTenantId),
    ]);

    const custMap = new Map(custList.map((cust) => [cust.id, cust]));
    const waLogsByOrder = new Map<string, (typeof allWaLogs)[number][]>();
    for (const log of allWaLogs) {
      if (!log.orderId) continue;
      const list = waLogsByOrder.get(log.orderId) || [];
      list.push(log);
      waLogsByOrder.set(log.orderId, list);
    }

    const replacements = new Map(orderList.flatMap(order => order.replacesOrderId ? [[order.replacesOrderId, order.id]] : []));
    const enriched = orderList.map((ord) => {
      const financial = orderCashState(ord, cash.get(ord.id) || []);
      const cust = custMap.get(ord.customerId) || null;
      const orderWaLogs = waLogsByOrder.get(ord.id) || [];
      const waSent = orderWaLogs.some((w) => w.status === "sent");
      const latestWaLog = orderWaLogs.length > 0 ? orderWaLogs[orderWaLogs.length - 1] : null;

      let parsedItems = null;
      if (ord.items) {
        try {
          parsedItems = typeof ord.items === "string" ? JSON.parse(ord.items) : ord.items;
        } catch {
          parsedItems = null;
        }
      }
      return {
        ...ord,
        items: parsedItems,
        paymentNeedsReview: financial.paymentNeedsReview,
        replacementOrderId: replacements.get(ord.id) || null,
        ...(user.role === "staff" ? {} : { cashEntries: financial.cashEntries }),
        customer: cust ? { id: cust.id, name: cust.name, phone: cust.phone } : null,
        waSent,
        waLogsCount: orderWaLogs.length,
        latestWaLog,
      };
    });

    return c.json({ success: true, data: enriched });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

function orderMutationError(c: Context, error: unknown) {
  if (error instanceof OrderError) return c.json({ success: false, message: error.message }, error.status);
  console.error("[order-cash] mutation failed", { code: error && typeof error === "object" && "code" in error ? error.code : undefined });
  return c.json({ success: false, message: "Perubahan belum dapat disimpan. Coba lagi." }, 500);
}

async function generateOrderInvoiceNo(executor: Parameters<Parameters<typeof db.transaction>[0]>[0]): Promise<string> {
  const monthPrefix = `INV-${today().slice(0, 7).replace("-", "")}-`;
  // Serialize numbering in the same transaction as order and notification persistence.
  await executor.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${monthPrefix}))`);
  const existingInvoices = await executor
    .select({ invoiceNo: orders.invoiceNo })
    .from(orders)
    .where(like(orders.invoiceNo, `${monthPrefix}%`));

  const usedSet = new Set(existingInvoices.map((i) => i.invoiceNo));

  let maxSeq = 0;
  for (const inv of existingInvoices) {
    const parts = inv.invoiceNo.split("-");
    if (parts.length >= 3) {
      const num = parseInt(parts[2], 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  let candidateSeq = Math.max(maxSeq + 1, existingInvoices.length + 1);
  let candidate = `${monthPrefix}${String(candidateSeq).padStart(3, "0")}`;

  while (usedSet.has(candidate)) {
    candidateSeq++;
    candidate = `${monthPrefix}${String(candidateSeq).padStart(3, "0")}`;
  }

  return candidate;
}

app.post("/api/orders", authMiddleware, async (c) => {
  try {
    return await db.transaction(async tx => {
    const user = getUser(c);
    const parsed = orderDetails.extend({
      tenantId: z.string().max(100).optional(),
      durationHours: z.number().positive().max(10000).optional(),
      paymentStatus: z.enum(["paid", "unpaid"]).default("unpaid"),
      paymentMethod: orderPaymentMethod.default("cash"),
      replacesOrderId: z.string().trim().min(1).max(100).optional(),
      newCustomer: z.object({
        name: z.string().trim().min(1).max(120), phone: z.string().trim().min(6).max(30),
        address: z.string().max(500).optional(), notes: z.string().max(1000).optional(),
      }).optional(),
    }).safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) throw new OrderError("Item, nominal, pembayaran, atau pelanggan tidak valid.", 400);
    const body = parsed.data;
    const tenantId = user.role === "superadmin" ? (body.tenantId || user.tenantId || "tenant-01") : user.tenantId;
    if (!tenantId) throw new OrderError("Cabang tidak ditemukan.", 400);

    const replacement = body.replacesOrderId ? await lockOrder(tx, body.replacesOrderId, user) : null;
    if (replacement) {
      requireOrderOwner(user);
      const state = await orderCashInTransaction(tx, replacement);
      if (!state.refund) throw new OrderError("Catat refund penuh sebelum membuat nota pengganti.");
      const [next] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.replacesOrderId, replacement.id));
      if (next) throw new OrderError("Nota pengganti sudah dibuat.");
      if (body.newCustomer || body.customerId !== replacement.customerId) {
        throw new OrderError("Nota pengganti harus untuk pelanggan yang sama.", 400);
      }
    }

    let customerId = body.customerId;

    if (!customerId && body.newCustomer) {
      if (!body.newCustomer.name || !body.newCustomer.phone) {
        return c.json({ success: false, message: "Nama dan nomor telepon pelanggan baru wajib diisi" }, 400);
      }
      const newCust = {
        id: crypto.randomUUID(),
        tenantId,
        name: String(body.newCustomer.name).trim(),
        phone: String(body.newCustomer.phone).trim(),
        address: body.newCustomer.address ? String(body.newCustomer.address).trim() : "",
        notes: body.newCustomer.notes ? String(body.newCustomer.notes).trim() : "",
        createdAt: new Date().toISOString(),
      };
      await tx.insert(customers).values(newCust);
      customerId = newCust.id;
    }

    if (!customerId) {
      return c.json({ success: false, message: "Pelanggan belum dipilih atau belum diisi" }, 400);
    }

    // Verify customer exists and belongs to the tenant
    const custResults = await tx.select().from(customers).where(eq(customers.id, customerId));
    const cust = custResults[0];
    if (!cust) {
      return c.json({ success: false, message: "Data pelanggan tidak ditemukan" }, 404);
    }
    if (cust.tenantId !== tenantId) throw new OrderError("Pelanggan bukan milik Cabang ini.", 403);

    const pricing = await priceOrder(tx, tenantId, user.role, body);
    const { serviceType: finalServiceType, totalAmount: finalTotalAmount, weightOrQty: finalWeightOrQty, unit: finalUnit } = pricing;
    const durationHours = body.durationHours || (finalServiceType.toLowerCase().includes("express") ? 6 :
      finalServiceType.toLowerCase().includes("kilat") ? 24 : 48);
    const estimatedCompletionAt = body.estimatedCompletionAt ||
      new Date(Date.now() + durationHours * 3600 * 1000).toISOString();
    const invoiceNo = await generateOrderInvoiceNo(tx);
    const paidShiftId = body.paymentStatus === "paid" ? await selectReceiptShift(tx, tenantId, user) : null;
    const now = new Date().toISOString();
    const paidAt = body.paymentStatus === "paid" ? now : null;
    const newOrder = {
      id: crypto.randomUUID(), tenantId, customerId, invoiceNo, ...pricing,
      status: "process", paymentStatus: body.paymentStatus, paymentMethod: body.paymentMethod,
      notes: body.notes || "", paidAt, paidShiftId, createdAt: now, estimatedCompletionAt,
      replacesOrderId: replacement?.id || null,
    };
    await tx.insert(orders).values(newOrder);
    if (paidAt) {
      const entry = await insertOrderReceipt(tx, newOrder, body.paymentMethod, paidAt, paidShiftId);
      await auditOrder(tx, newOrder, user, "payment_received", "Pembayaran saat pesanan dibuat", {}, entry);
    }
    if (replacement) {
      await auditOrder(tx, newOrder, user, "replacement", "Nota pengganti setelah refund penuh",
        { orderId: replacement.id }, { orderId: newOrder.id });
    }

    // -------------------------------------------------------------
    // Auto WhatsApp on Order Creation (Konfirmasi Pesanan / Struk Digital)
    // -------------------------------------------------------------
    let waData = null;
    const tenantResults = await tx.select().from(tenants).where(eq(tenants.id, tenantId));
    const tenant = tenantResults[0];

    if (cust && cust.phone) {
      const cleanPhone = cust.phone.replace(/[^0-9]/g, "").replace(/^0/, "62");
      const outletName = tenant ? tenant.outletName : "Laundry Cleanique";
      const paymentNote = (body.paymentStatus === "paid") ? "✅ LUNAS" : `⚠️ BELUM LUNAS (Rp ${finalTotalAmount.toLocaleString("id-ID")})`;

      let itemsFormattedText = `🧺 *Layanan:* ${finalServiceType} (${finalWeightOrQty} ${finalUnit})`;
      if (body.items && Array.isArray(body.items) && body.items.length > 0) {
        itemsFormattedText =
          `🧺 *Rincian Cucian:*\n` +
          body.items
            .map(
              (it: any) =>
                `• ${it.serviceType}: ${it.weightOrQty} ${it.unit} @ Rp ${(it.pricePerUnit || 0).toLocaleString("id-ID")} = Rp ${(it.subtotal || (Number(it.weightOrQty) * Number(it.pricePerUnit))).toLocaleString("id-ID")}`
            )
            .join("\n");
      }

      const formattedDate = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date());

      const slaText = estimatedCompletionAt
        ? new Intl.DateTimeFormat("id-ID", {
            timeZone: "Asia/Jakarta",
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }).format(new Date(estimatedCompletionAt))
        : "-";

      let paymentInstructions = "";
      if (body.paymentStatus !== "paid" && tenant) {
        const payList: string[] = [];
        if (tenant.bankAccountNumber) payList.push(`• Transfer ${tenant.bankName || "Bank"}: *${tenant.bankAccountNumber}* a/n ${tenant.bankAccountName || outletName}`);
        if (tenant.ewalletNumber) payList.push(`• E-Wallet ${tenant.ewalletName || ""}: *${tenant.ewalletNumber}* a/n ${tenant.ewalletAccountName || outletName}`);
        if (tenant.qrisInfo) payList.push(`• QRIS: Tersedia di outlet / scan online`);
        if (payList.length > 0) {
          paymentInstructions = `\n💳 *Cara Pembayaran Non-Tunai:*\n${payList.join("\n")}\n`;
        }
      }

      const openingHoursText = parseOpeningHours(tenant?.openingHours).summaryText;
      const messageText = `Halo Kak ${cust.name}! 👋 Terima kasih telah mencuci di *${outletName}*.\n\nPesanan cucian Anda telah kami terima dengan rincian nota digital berikut:\n\n📄 *No. Nota:* ${invoiceNo}\n📅 *Waktu Masuk:* ${formattedDate}\n${itemsFormattedText}\n💵 *Total Biaya:* Rp ${finalTotalAmount.toLocaleString("id-ID")}\n💰 *Status Bayar:* ${paymentNote}\n⏱️ *Estimasi Selesai:* ${slaText}${paymentInstructions}\n⏰ *Jam Buka Outlet:*\n${openingHoursText}\n\nKami akan mengabari Anda kembali via WhatsApp begitu cucian selesai dan siap diambil. Terima kasih! 🙏`;

      waData = {
        phone: cleanPhone,
        message: messageText,
        waUrl: `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`,
      };

      await enqueueWaDelivery({ tenantId: tenantId, orderId: newOrder.id, phone: cleanPhone, name: cust.name, message: messageText, event: "created", automatic: tenant?.waMode === "baileys" || getWhatsAppStatus(tenantId).status === "connected" }, tx);
      (waData as any).queued = tenant?.waMode === "baileys" || getWhatsAppStatus(tenantId).status === "connected";
    }

    return c.json({
      success: true,
      message: "Order berhasil dibuat",
      data: {
        ...newOrder,
        items: JSON.parse(pricing.items),
      },
      waData,
    });
    });
  } catch (error) {
    return orderMutationError(c, error);
  }
});

// Update Order Status & Generate WhatsApp notification template
app.patch("/api/orders/:id/status", authMiddleware, async (c) => {
  try {
    return await db.transaction(async tx => {
    const user = getUser(c);
    const id = routeParam(c, "id");
    const parsed = z.object({
      status: z.enum(["process", "washing", "drying_ironing", "ready", "completed", "cancelled"]),
      reason: financialReason.optional(),
      sendWa: z.boolean().optional().default(true),
    }).safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) throw new OrderError("Status atau alasan tidak valid.", 400);
    const { status, reason, sendWa } = parsed.data;
    const existing = await lockOrder(tx, id, user);
    if (existing.status === status) return c.json({ success: true, message: "Status sudah tercatat." });
    if (existing.status === "cancelled" || existing.status === "completed") {
      throw new OrderError("Status nota sudah final.");
    }
    const state = await orderCashInTransaction(tx, existing);
    const cancellationNeedsOwner = status === "cancelled" && existing.paymentStatus !== "unpaid";
    const handoverWithDebt = status === "completed" && !state.receipt;
    if (cancellationNeedsOwner || handoverWithDebt) {
      requireOrderOwner(user);
      if (!reason) throw new OrderError("Alasan Owner wajib diisi.", 400);
      if (handoverWithDebt && state.paymentNeedsReview) {
        throw new OrderError("Rekonsiliasi pembayaran lama sebelum serah terima.");
      }
      if (cancellationNeedsOwner && state.receipt) await preserveReceipt(tx, state.receipt);
      await auditOrder(tx, existing, user, handoverWithDebt ? "handover_on_credit" : "cancel_order", reason,
        { status: existing.status, paymentStatus: existing.paymentStatus, receipt: state.receipt || null },
        { status, paymentStatus: existing.paymentStatus });
    }
    if (status === "completed" && state.refund) throw new OrderError("Nota yang direfund tidak dapat diserahkan.");
    const completedAt = status === "completed" ? new Date().toISOString() : existing.completedAt;
    await tx.update(orders).set({ status, completedAt }).where(eq(orders.id, id));

    // Get customer info for WA notification
    const custResults = await tx.select().from(customers).where(eq(customers.id, existing.customerId));
    const cust = custResults[0];
    const tenantResults = await tx.select().from(tenants).where(eq(tenants.id, existing.tenantId));
    const tenant = tenantResults[0];

    // WhatsApp notification ONLY prepared and sent when status is "ready" (Siap Diambil) and sendWa is true
    let waData = null;
    if (status === "ready" && sendWa && cust && cust.phone) {
      const cleanPhone = cust.phone.replace(/[^0-9]/g, "").replace(/^0/, "62");
      const outletName = tenant ? tenant.outletName : "Laundry Cleanique";
      const paymentNote = existing.paymentStatus === "paid" ? "✅ LUNAS" : `⚠️ BELUM LUNAS (Rp ${existing.totalAmount.toLocaleString("id-ID")})`;
      let parsedOrderItems = null;
      if (existing.items) {
        try {
          parsedOrderItems = typeof existing.items === "string" ? JSON.parse(existing.items) : existing.items;
        } catch {}
      }

      let itemsFormattedText = `🧺 *Layanan:* ${existing.serviceType} (${existing.weightOrQty} ${existing.unit})`;
      if (parsedOrderItems && Array.isArray(parsedOrderItems) && parsedOrderItems.length > 0) {
        itemsFormattedText =
          `🧺 *Rincian Cucian:*\n` +
          parsedOrderItems
            .map(
              (it: any) =>
                `• ${it.serviceType}: ${it.weightOrQty} ${it.unit} @ Rp ${(it.pricePerUnit || 0).toLocaleString("id-ID")} = Rp ${(it.subtotal || (Number(it.weightOrQty) * Number(it.pricePerUnit))).toLocaleString("id-ID")}`
            )
            .join("\n");
      }

      let paymentInstructions = "";
      if (existing.paymentStatus !== "paid" && tenant) {
        const payList: string[] = [];
        if (tenant.bankAccountNumber) payList.push(`• Transfer ${tenant.bankName || "Bank"}: *${tenant.bankAccountNumber}* a/n ${tenant.bankAccountName || outletName}`);
        if (tenant.ewalletNumber) payList.push(`• E-Wallet ${tenant.ewalletName || ""}: *${tenant.ewalletNumber}* a/n ${tenant.ewalletAccountName || outletName}`);
        if (tenant.qrisInfo) payList.push(`• QRIS: Tersedia di outlet / scan online`);
        if (payList.length > 0) {
          paymentInstructions = `\n💳 *Cara Pembayaran:*\n${payList.join("\n")}\n`;
        }
      }

      const openingHoursText = parseOpeningHours(tenant?.openingHours).summaryText;
      const messageText = `Halo Kak ${cust.name}! 👋\n\nKabar gembira, cucian Anda di *${outletName}* sudah *SELESAI & SIAP DIAMBIL* 🧺✨\n\n📄 *No. Nota:* ${existing.invoiceNo}\n${itemsFormattedText}\n💰 *Status Bayar:* ${paymentNote}${paymentInstructions}\n⏰ *Jam Buka Outlet:*\n${openingHoursText}\n\nTerima kasih telah mempercayakan pakaian Anda kepada kami! 🙏`;

      waData = {
        phone: cleanPhone,
        message: messageText,
        waUrl: `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`,
      };

      await enqueueWaDelivery({ tenantId: existing.tenantId, orderId: existing.id, phone: cleanPhone, name: cust.name, message: messageText, event: "ready", automatic: tenant?.waMode === "baileys" || getWhatsAppStatus(existing.tenantId).status === "connected" }, tx);
      (waData as any).queued = tenant?.waMode === "baileys" || getWhatsAppStatus(existing.tenantId).status === "connected";
    }

    return c.json({
      success: true,
      message: `Status order berhasil diubah menjadi ${status}`,
      waData,
    });
    });
  } catch (error) {
    return orderMutationError(c, error);
  }
});

// Payment is a separate event. Handover is allowed to precede later collection of approved credit.
app.patch("/api/orders/:id/payment", authMiddleware, async (c) => {
  try {
    const payment = z.object({ paymentStatus: z.literal("paid"), paymentMethod: orderPaymentMethod })
      .safeParse(await c.req.json().catch(() => null));
    if (!payment.success) throw new OrderError("Pilih metode pelunasan yang valid.", 400);
    const actor = getUser(c);
    await db.transaction(async tx => {
      const order = await lockOrder(tx, routeParam(c, "id"), actor);
      await collectOrderPayment(tx, order, actor, payment.data.paymentMethod);
    });
    return c.json({ success: true, message: "Pembayaran tercatat." });
  } catch (error) {
    return orderMutationError(c, error);
  }
});

app.post("/api/orders/:id/financial-actions", authMiddleware, requireRole(["tenant_owner"]), async c => {
  try {
    const input = orderCorrectionInput.safeParse(await c.req.json().catch(() => null));
    if (!input.success) throw new OrderError("Lengkapi alasan dan rincian transaksi yang valid.", 400);
    const actor = getUser(c);
    await db.transaction(async tx => {
      const order = await lockOrder(tx, routeParam(c, "id"), actor);
      await correctOrderCash(tx, order, actor, input.data);
    });
    return c.json({ success: true, message: "Perubahan transaksi tercatat." });
  } catch (error) {
    return orderMutationError(c, error);
  }
});

app.get("/api/orders/:id/financial-history", authMiddleware, requireRole(["tenant_owner"]), async c => {
  try {
    const actor = getUser(c);
    const id = routeParam(c, "id");
    const [order] = await db.select({ id: orders.id }).from(orders)
      .where(and(eq(orders.id, id), eq(orders.tenantId, actor.tenantId || "")));
    if (!order) throw new OrderError("Pesanan tidak ditemukan.", 404);
    const history = await db.select().from(orderFinancialAudit).where(eq(orderFinancialAudit.orderId, order.id))
      .orderBy(desc(orderFinancialAudit.createdAt));
    return c.json({ success: true, data: history });
  } catch (error) {
    return orderMutationError(c, error);
  }
});

// Details can be corrected before payment. Payment and handover use their dedicated routes.
app.put("/api/orders/:id", authMiddleware, async (c) => {
  try {
    const parsed = orderDetails.extend({
      paymentStatus: z.enum(["paid", "unpaid"]).optional(),
      paymentMethod: orderPaymentMethod.optional(),
      status: z.string().max(24).optional(),
    }).safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) throw new OrderError("Rincian pesanan tidak valid.", 400);
    const actor = getUser(c);
    const body = parsed.data;
    await db.transaction(async tx => {
      const order = await lockOrder(tx, routeParam(c, "id"), actor);
      if (order.status === "cancelled" || order.status === "completed" || order.paymentStatus !== "unpaid") {
        throw new OrderError("Gunakan koreksi Owner untuk nota yang sudah dibayar.");
      }
      if ((body.status && body.status !== order.status) ||
          (body.paymentStatus && body.paymentStatus !== order.paymentStatus) ||
          (body.paymentMethod && body.paymentMethod !== order.paymentMethod)) {
        throw new OrderError("Ubah status atau pembayaran dari tabel pesanan.");
      }
      if (body.customerId && body.customerId !== order.customerId) {
        const [customer] = await tx.select({ id: customers.id }).from(customers)
          .where(and(eq(customers.id, body.customerId), eq(customers.tenantId, order.tenantId)));
        if (!customer) throw new OrderError("Pelanggan tidak ditemukan di Cabang ini.", 400);
      }
      const hasPricing = body.items || body.serviceType || body.unit ||
        body.weightOrQty !== undefined || body.pricePerUnit !== undefined;
      const pricing = hasPricing ? await priceOrder(tx, order.tenantId, actor.role, {
        serviceType: order.serviceType, weightOrQty: order.weightOrQty,
        unit: order.unit, pricePerUnit: order.pricePerUnit, ...body,
      }) : {};
      const change = {
        ...pricing, customerId: body.customerId, notes: body.notes,
        estimatedCompletionAt: body.estimatedCompletionAt,
      };
      if (Object.values(change).some(value => value !== undefined)) {
        await tx.update(orders).set(change).where(eq(orders.id, order.id));
      }
    });
    return c.json({ success: true, message: "Pesanan diperbarui." });
  } catch (error) {
    return orderMutationError(c, error);
  }
});


// Delete Order: only authenticated superadmins and tenant owners may delete orders.
// The role is taken exclusively from the verified token by requireRole; client-supplied
// headers/query parameters are intentionally ignored.
app.delete(
  "/api/orders/:id",
  authMiddleware,
  requireRole(["superadmin", "tenant_owner"]),
  async (c) => {
    try {
      const user = getUser(c);
      const id = routeParam(c, "id");

      await db.transaction(async tx => {
        const existing = await lockOrder(tx, id, user);
        const [history] = await tx.select({ id: orderFinancialAudit.id }).from(orderFinancialAudit)
          .where(eq(orderFinancialAudit.orderId, id)).limit(1);
        if (existing.status !== "cancelled" || existing.paymentStatus !== "unpaid" || existing.replacesOrderId || history) {
          throw new OrderError("Riwayat transaksi harus dipertahankan.");
        }
        await tx.delete(waLogs).where(eq(waLogs.orderId, id));
        await tx.delete(orders).where(eq(orders.id, id));
      });
      return c.json({ success: true, message: "Order berhasil dihapus" });
    } catch (error) {
      return orderMutationError(c, error);
    }
  }
);

// 5. Expenses & Income (Buku Arus Kas - Protected: Super Admin & Tenant Owner Only)
app.get("/api/expenses", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const resolved = await resolveReadableTenantId(user, c.req.query("tenantId"));
    if (resolved.denied) {
      return c.json({ success: false, message: "Akses ditolak: Anda hanya dapat melihat kas outlet Anda sendiri" }, 403);
    }
    const targetTenantId = resolved.tenantId;

    const expList = targetTenantId
      ? await db
          .select()
          .from(expenses)
          .where(eq(expenses.tenantId, targetTenantId))
          .orderBy(desc(expenses.expenseDate))
      : await db.select().from(expenses).orderBy(desc(expenses.expenseDate));

    return c.json({ success: true, data: expList });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.post("/api/expenses", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const body = await c.req.json();
    const requestedTenantId = typeof body.tenantId === "string" ? body.tenantId : undefined;
    let tenantId = user.role === "superadmin" ? (requestedTenantId && requestedTenantId !== "all" ? requestedTenantId : user.tenantId || "tenant-01") : user.tenantId;
    if (user.role === "tenant_owner" && requestedTenantId && requestedTenantId !== tenantId) {
      if (!(await isBranchOwnedByUser(requestedTenantId, user.userId))) {
        return c.json({ success: false, message: "Akses cabang ditolak" }, 403);
      }
      tenantId = requestedTenantId;
    }
    if (!tenantId) {
      return c.json({ success: false, message: "Tenant ID tidak valid" }, 400);
    }

    const type = body.type === "income" ? "income" : "expense";
    const amount = Number(body.amount);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return c.json({ success: false, message: "Nominal kas harus bilangan bulat lebih dari 0" }, 400);
    }
    const cleanCategory = typeof body.category === "string" && body.category.trim() ? body.category.trim() : (type === "income" ? "Penjualan Retail" : "Lain-lain");
    const allowedMethods = new Set(["cash", "qris", "transfer", "ewallet"]);
    const rawMethod = typeof body.paymentMethod === "string" ? body.paymentMethod : undefined;
    const paymentMethod = rawMethod && allowedMethods.has(rawMethod) ? rawMethod : (body.shiftId ? "cash" : null);
    const shiftId = typeof body.shiftId === "string" && body.shiftId.trim() ? body.shiftId.trim() : null;

    if (shiftId) {
      if (paymentMethod !== "cash") {
        return c.json({ success: false, message: "Hanya pengeluaran/pemasukan tunai yang memengaruhi laci shift" }, 400);
      }
      const [drawer] = await db.select().from(shifts).where(and(eq(shifts.id, shiftId), eq(shifts.tenantId, tenantId)));
      if (!drawer || drawer.status !== "open") {
        return c.json({ success: false, message: "Pilih shift kasir yang masih aktif (open)" }, 409);
      }
    }

    const newExpense = {
      id: `exp-${crypto.randomUUID().slice(0, 12)}`,
      tenantId,
      type,
      category: cleanCategory,
      amount,
      notes: typeof body.notes === "string" ? body.notes.trim() : "",
      expenseDate: typeof body.expenseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.expenseDate) ? body.expenseDate : today(),
      shiftId,
      paymentMethod,
      rentDurationMonths: body.rentDurationMonths ? Number(body.rentDurationMonths) : null,
      rentStartDate: body.rentStartDate || null,
      isAutoGenerated: "false",
      createdAt: new Date().toISOString(),
    };

    await db.insert(expenses).values(newExpense);
    return c.json({
      success: true,
      message: type === "income" ? "Pemasukan berhasil dicatat" : "Pengeluaran berhasil dicatat",
      data: newExpense,
    });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// Endpoint Analisa Kesehatan Bisnis & Audit Bahan
app.get("/api/reports/business-health", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const queryTenantId = c.req.query("tenantId");
    let targetTenantId = user.role === "superadmin" ? (queryTenantId && queryTenantId !== "all" ? queryTenantId : null) : user.tenantId;
    if (user.role === "tenant_owner" && queryTenantId && queryTenantId !== "all" && queryTenantId !== targetTenantId) {
      if (!(await isBranchOwnedByUser(queryTenantId, user.userId))) {
        return c.json({ success: false, message: "Akses cabang ditolak" }, 403);
      }
      targetTenantId = queryTenantId;
    }
    if (!targetTenantId && user.role !== "superadmin") {
      return c.json({ success: false, message: "Tenant ID diperlukan" }, 400);
    }

    const startDate = c.req.query("startDate");
    const endDate = c.req.query("endDate");
    const inPeriod = (dateKey: string) =>
      (!startDate || dateKey >= startDate) && (!endDate || dateKey <= endDate);

    const [tenant] = targetTenantId
      ? await db.select().from(tenants).where(eq(tenants.id, targetTenantId))
      : await db.select().from(tenants).limit(1);

    const allOrders = targetTenantId
      ? await db.select().from(orders).where(eq(orders.tenantId, targetTenantId))
      : await db.select().from(orders);
    const allExpenses = targetTenantId
      ? await db.select().from(expenses).where(eq(expenses.tenantId, targetTenantId))
      : await db.select().from(expenses);
    const cash = await cashEntriesByOrder(targetTenantId);

    const filteredOrders = allOrders.filter((o) => {
      const d = o.createdAt ? toDateOnly(new Date(o.createdAt)) : "";
      return !d || inPeriod(d);
    });
    const filteredExpenses = allExpenses.filter((e) => !e.expenseDate || inPeriod(e.expenseDate));

    let settledOrderRevenue = 0;
    let unpaidOutstanding = 0;
    for (const order of allOrders) {
      const state = orderCashState(order, cash.get(order.id) || []);
      if (state.receipt) {
        const d = toDateOnly(new Date(state.receipt.occurredAt));
        if (inPeriod(d)) settledOrderRevenue += state.receipt.amount;
      }
      if (state.refund) {
        const d = toDateOnly(new Date(state.refund.occurredAt));
        if (inPeriod(d)) settledOrderRevenue -= state.refund.amount;
      }
      if (order.paymentStatus === "unpaid" && order.status !== "cancelled") {
        const d = order.createdAt ? toDateOnly(new Date(order.createdAt)) : "";
        if (!d || inPeriod(d)) unpaidOutstanding += order.totalAmount;
      }
    }

    let customRatios = null;
    if (tenant?.customSopRatios) {
      try {
        customRatios = JSON.parse(tenant.customSopRatios);
      } catch {}
    }

    const health = calculateBusinessHealth({
      orders: filteredOrders,
      expenses: filteredExpenses,
      settledOrderRevenue,
      unpaidOutstanding,
      customRatios,
    });

    let customCategories: string[] = [];
    if (tenant?.customExpenseCategories) {
      try {
        customCategories = JSON.parse(tenant.customExpenseCategories);
      } catch {}
    }

    return c.json({
      success: true,
      data: {
        ...health,
        customExpenseCategories: customCategories,
      },
    });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// Endpoint Pengaturan Skema Biaya & Takaran SOP Bahan Outlet
app.put("/api/tenants/:id/expense-settings", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");
    const applyAll = c.req.query("applyAll") === "true" || id === "all";

    if (id !== "all" && user.role !== "superadmin" && user.tenantId !== id) {
      const [tRow] = await db.select().from(tenants).where(eq(tenants.id, id));
      if (!tRow || tRow.userId !== user.userId) {
        return c.json({ success: false, message: "Akses ditolak: Anda hanya dapat mengelola data outlet Anda sendiri" }, 403);
      }
    }

    const body = await c.req.json();
    const updateData: any = {};
    if (body.customExpenseCategories !== undefined) {
      updateData.customExpenseCategories =
        typeof body.customExpenseCategories === "string"
          ? body.customExpenseCategories
          : JSON.stringify(body.customExpenseCategories);
    }
    if (body.customSopRatios !== undefined) {
      updateData.customSopRatios =
        typeof body.customSopRatios === "string"
          ? body.customSopRatios
          : JSON.stringify(body.customSopRatios);
    }

    if (applyAll && user.role === "tenant_owner") {
      // Opsi B: Terapkan ke seluruh cabang milik akun Owner yang sedang login
      await db.update(tenants).set(updateData).where(eq(tenants.userId, user.userId));
      if (id !== "all") invalidateTenantAuthCache(id);
    } else if (id !== "all") {
      await db.update(tenants).set(updateData).where(eq(tenants.id, id));
      invalidateTenantAuthCache(id);
    } else if (user.tenantId) {
      await db.update(tenants).set(updateData).where(eq(tenants.id, user.tenantId));
      invalidateTenantAuthCache(user.tenantId);
    }

    return c.json({ success: true, message: "Pengaturan biaya berhasil diperbarui" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

app.delete("/api/expenses/:id", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const id = routeParam(c, "id");

    const [existing] = await db.select().from(expenses).where(eq(expenses.id, id));
    if (!existing) {
      return c.json({ success: false, message: "Catatan transaksi tidak ditemukan" }, 404);
    }

    if (user.role !== "superadmin" && !(await isBranchOwnedByUser(existing.tenantId, user.userId))) {
      return c.json({ success: false, message: "Akses ditolak: Catatan transaksi bukan milik outlet Anda" }, 403);
    }
    if (existing.isAutoGenerated === "true") {
      return c.json({ success: false, message: "Catatan otomatis sistem tidak dapat dihapus secara manual" }, 409);
    }
    if (existing.shiftId) {
      const [drawer] = await db.select({ status: shifts.status }).from(shifts).where(eq(shifts.id, existing.shiftId));
      if (drawer && drawer.status !== "open") {
        return c.json({ success: false, message: "Transaksi yang tercatat pada shift kasir tertutup tidak dapat dihapus" }, 409);
      }
    }

    await db.delete(expenses).where(eq(expenses.id, id));
    return c.json({ success: true, message: "Catatan transaksi berhasil dihapus" });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// 6. Cashflow Statistics & Dashboard (Protected: Super Admin & Tenant Owner Only)
app.get("/api/stats/cashflow", authMiddleware, requireRole(["superadmin", "tenant_owner"]), async (c) => {
  try {
    const user = getUser(c);
    const resolved = await resolveReadableTenantId(user, c.req.query("tenantId"));
    if (resolved.denied) {
      return c.json({ success: false, message: "Akses ditolak: Anda hanya dapat melihat ringkasan kas outlet Anda sendiri" }, 403);
    }
    const targetTenantId = resolved.tenantId;

    const [orderList, expList, cash] = await Promise.all([
      targetTenantId
        ? db.select().from(orders).where(eq(orders.tenantId, targetTenantId))
        : db.select().from(orders),
      targetTenantId
        ? db.select().from(expenses).where(eq(expenses.tenantId, targetTenantId))
        : db.select().from(expenses),
      cashEntriesByOrder(targetTenantId),
    ]);
    const states = orderList.map(order => ({ order, ...orderCashState(order, cash.get(order.id) || []) }));
    const orderIncome = states.reduce((sum, state) => sum + (state.receipt?.amount || 0), 0);
    const refunds = states.reduce((sum, state) => sum + (state.refund?.amount || 0), 0);
    const manualIncome = expList.filter(entry => entry.type === "income").reduce((sum, entry) => sum + entry.amount, 0);
    const totalIncome = orderIncome + manualIncome;
    const pendingPaymentAmount = states.filter(({ order }) => order.paymentStatus === "unpaid" && order.status !== "cancelled")
      .reduce((sum, { order }) => sum + order.totalAmount, 0);
    const totalExpense = refunds + expList.filter(entry => entry.type !== "income").reduce((sum, entry) => sum + entry.amount, 0);

    const netProfit = totalIncome - totalExpense;

    const activeOrdersCount = orderList.filter((o) =>
      ["process", "diproses", "pending", "washing", "drying_ironing", "ready"].includes(o.status)
    ).length;

    const readyOrdersCount = orderList.filter((o) => o.status === "ready").length;
    const completedOrdersCount = orderList.filter((o) => o.status === "completed").length;
    const cancelledOrdersCount = orderList.filter((o) => o.status === "cancelled").length;

    return c.json({
      success: true,
      data: {
        totalIncome,
        orderIncome,
        manualIncome,
        pendingPaymentAmount,
        paymentReviewCount: states.filter(state => state.paymentNeedsReview).length,
        totalExpense,
        netProfit,
        totalOrdersCount: orderList.filter((o) => o.status !== "cancelled").length,
        activeOrdersCount,
        readyOrdersCount,
        completedOrdersCount,
        cancelledOrdersCount,
      },
    });
  } catch (error: any) {
    return c.json({ success: false, message: error.message }, 500);
  }
});

// -------------------------------------------------------------
// AI Operational Assistant (In-Web Dashboard)
// -------------------------------------------------------------
app.post(
  "/api/ai/chat",
  bodyLimit({ maxSize: 16384 }),
  authMiddleware,
  rateLimit({ max: 30, windowMs: 60 * 1000 }),
  async (c) => {
    try {
      const user = getUser(c);
      const body = await c.req.json();
      const { message, history } = body;

      if (!message || typeof message !== "string" || !message.trim() || message.length > 2000 || (history !== undefined && (!Array.isArray(history) || history.length > 6 || history.some((m: any) => !m || typeof m.content !== "string" || m.content.length > 2000 || !["user","model","assistant"].includes(m.role))))) {
        return c.json({ success: false, message: "Pesan tidak boleh kosong" }, 400);
      }

      const requestedTenantId = typeof body.tenantId === "string" && body.tenantId.trim() ? body.tenantId.trim() : undefined;
      if (requestedTenantId && !(await canAccessTenant(user, requestedTenantId))) {
        return c.json({ success: false, message: "Akses cabang ditolak" }, 403);
      }
      const tenantId = requestedTenantId || user.tenantId;

      const aiResult = await askLaundryAssistant({
        message: message.trim(),
        tenantId,
        user: {
          userId: user.userId,
          role: user.role,
        },
        history: Array.isArray(history) ? history : [],
      });

      return c.json({
        success: true,
        data: aiResult,
      });
    } catch (error: any) {
      console.error("[/api/ai/chat ERROR]:", error);
      return c.json({ success: false, message: error.message }, 500);
    }
  }
);

const port = Number(process.env.PORT) || 5000;
if (import.meta.main) {
  await initializeApplication();
  setInterval(() => { if (!localMaintenanceActive()) void processWaQueue().catch(() => console.error("[wa-queue] worker failed")); }, 5000).unref();
  setInterval(async () => {
    if (localMaintenanceActive()) return;
    try {
      const { runTrialReminderCheck } = await import("./jobs/trialReminder");
      await runTrialReminderCheck();
      await expireSubscriptionInvoices();
      await db.delete(authSessions).where(sql`${authSessions.expiresAt} < now()`);
      const { reconcilePendingPayments } = await import("./services/subscriptionPayments");
      await reconcilePendingPayments();
    } catch { console.error("[maintenance] scheduled work failed"); }
  }, 60000).unref();
  console.info("[startup] application ready", { port });
}

export { app };
export default {
  port,
  fetch: app.fetch,
};
