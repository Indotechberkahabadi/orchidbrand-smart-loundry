import { today, toDateOnly } from "../../utils/date";
import { db } from "../../db/index";
import {
  orders,
  orderCashEntries,
  tenants,
  expenses,
  customers,
  services,
  users,
  subscriptionInvoices,
  signupRequests,
  marketingProfiles,
  referralCodes,
} from "../../db/schema";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { OperationalContext, SuperadminDatabaseStats } from "./types";
import { calculateBusinessHealth, SopRatios } from "../../utils/businessHealth";

/**
 * Mengambil ringkasan data statistik database platform khusus untuk Super Admin via SQL agregasi
 */
async function fetchSuperadminStats(): Promise<SuperadminDatabaseStats | undefined> {
  try {
    const nowIso = today();
    const [
      [userAgg],
      usersPreview,
      [tenantAgg],
      tenantsPreview,
      [invoiceAgg],
      pendingInvoices,
      [signupAgg],
      recentSignups,
      [orderAgg],
      [marketingAgg],
      [referralAgg],
    ] = await Promise.all([
      db.select({
        total: sql<number>`count(*)::int`,
        active: sql<number>`count(*) filter (where ${users.status} = 'active')::int`,
        superadmin: sql<number>`count(*) filter (where ${users.role} = 'superadmin')::int`,
        tenantOwner: sql<number>`count(*) filter (where ${users.role} in ('tenant_owner', 'owner'))::int`,
        staff: sql<number>`count(*) filter (where ${users.role} in ('staff', 'kasir', 'cashier'))::int`,
        marketing: sql<number>`count(*) filter (where ${users.role} = 'marketing')::int`,
      }).from(users),
      db.select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        status: users.status,
        tenantId: users.tenantId,
      }).from(users).limit(60),
      db.select({
        total: sql<number>`count(*)::int`,
        active: sql<number>`count(*) filter (where ${tenants.status} = 'active')::int`,
        trial: sql<number>`count(*) filter (where ${tenants.isTrial} = 'true')::int`,
        expired: sql<number>`count(*) filter (where ${tenants.subscriptionUntil} is not null and ${tenants.subscriptionUntil} < ${nowIso})::int`,
      }).from(tenants),
      db.select({
        id: tenants.id,
        outletName: tenants.outletName,
        city: tenants.city,
        tier: tenants.tier,
        status: tenants.status,
        isTrial: tenants.isTrial,
        subscriptionUntil: tenants.subscriptionUntil,
        userId: tenants.userId,
        phone: tenants.phone,
      }).from(tenants).limit(100),
      db.select({
        total: sql<number>`count(*)::int`,
        pendingVerification: sql<number>`count(*) filter (where ${subscriptionInvoices.status} = 'pending_verification')::int`,
        paid: sql<number>`count(*) filter (where ${subscriptionInvoices.status} = 'paid')::int`,
        rejected: sql<number>`count(*) filter (where ${subscriptionInvoices.status} = 'rejected')::int`,
        totalPaidRevenue: sql<number>`coalesce(sum(${subscriptionInvoices.finalAmount}) filter (where ${subscriptionInvoices.status} = 'paid'), 0)::bigint`,
      }).from(subscriptionInvoices),
      db.select({
        invoiceNo: subscriptionInvoices.invoiceNo,
        tenantId: subscriptionInvoices.tenantId,
        finalAmount: subscriptionInvoices.finalAmount,
        durationMonths: subscriptionInvoices.durationMonths,
        createdAt: subscriptionInvoices.createdAt,
      }).from(subscriptionInvoices)
        .where(inArray(subscriptionInvoices.status, ["pending_verification", "unpaid", "review_required"]))
        .orderBy(desc(subscriptionInvoices.createdAt))
        .limit(15),
      db.select({
        total: sql<number>`count(*)::int`,
        pending: sql<number>`count(*) filter (where ${signupRequests.status} = 'pending')::int`,
        activated: sql<number>`count(*) filter (where ${signupRequests.status} = 'activated')::int`,
      }).from(signupRequests),
      db.select({
        outletName: signupRequests.outletName,
        ownerName: signupRequests.ownerName,
        phone: signupRequests.phone,
        status: signupRequests.status,
        createdAt: signupRequests.createdAt,
      }).from(signupRequests).orderBy(desc(signupRequests.createdAt)).limit(15),
      db.select({
        total: sql<number>`count(*)::int`,
        paidVolume: sql<number>`coalesce(sum(${orders.totalAmount}) filter (where ${orders.paymentStatus} = 'paid' or ${orders.status} = 'completed'), 0)::bigint`,
        activeOrders: sql<number>`count(*) filter (where ${orders.status} in ('process', 'diproses', 'washing', 'drying_ironing', 'ready'))::int`,
      }).from(orders),
      db.select({ total: sql<number>`count(*)::int` }).from(marketingProfiles),
      db.select({
        total: sql<number>`count(*)::int`,
        active: sql<number>`count(*) filter (where ${referralCodes.isActive} = 'true')::int`,
      }).from(referralCodes),
    ]);

    const ownerIds = Array.from(new Set(tenantsPreview.map((t) => t.userId).filter(Boolean)));
    const tenantIdsForInvoices = Array.from(new Set([
      ...usersPreview.map((u) => u.tenantId).filter((v): v is string => Boolean(v)),
      ...pendingInvoices.map((i) => i.tenantId).filter(Boolean),
    ]));

    const [ownerRows, lookupTenantRows] = await Promise.all([
      ownerIds.length > 0
        ? db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ownerIds))
        : Promise.resolve([]),
      tenantIdsForInvoices.length > 0
        ? db.select({ id: tenants.id, outletName: tenants.outletName }).from(tenants).where(inArray(tenants.id, tenantIdsForInvoices))
        : Promise.resolve([]),
    ]);

    const userMap = new Map(ownerRows.map((u) => [u.id, u.name]));
    const tenantMap = new Map([
      ...tenantsPreview.map((t) => [t.id, t.outletName] as const),
      ...lookupTenantRows.map((t) => [t.id, t.outletName] as const),
    ]);

    return {
      totalUsers: Number(userAgg?.total || 0),
      activeUsers: Number(userAgg?.active || 0),
      usersByRole: {
        superadmin: Number(userAgg?.superadmin || 0),
        tenant_owner: Number(userAgg?.tenantOwner || 0),
        staff: Number(userAgg?.staff || 0),
        marketing: Number(userAgg?.marketing || 0),
      },
      usersList: usersPreview.map((u) => ({
        name: u.name,
        email: u.email,
        role: u.role,
        status: u.status,
        outletName: u.tenantId ? tenantMap.get(u.tenantId) : undefined,
      })),
      totalTenants: Number(tenantAgg?.total || 0),
      activeTenants: Number(tenantAgg?.active || 0),
      trialTenants: Number(tenantAgg?.trial || 0),
      expiredTenants: Number(tenantAgg?.expired || 0),
      tenantsList: tenantsPreview.map((t) => ({
        id: t.id,
        outletName: t.outletName,
        city: t.city,
        tier: t.tier,
        status: t.status,
        isTrial: t.isTrial === "true",
        subscriptionUntil: t.subscriptionUntil,
        ownerName: userMap.get(t.userId),
        phone: t.phone,
      })),
      totalOrdersAllPlatform: Number(orderAgg?.total || 0),
      totalVolumeAllPlatform: Number(orderAgg?.paidVolume || 0),
      activeOrdersAllPlatform: Number(orderAgg?.activeOrders || 0),
      invoices: {
        total: Number(invoiceAgg?.total || 0),
        pendingVerification: Number(invoiceAgg?.pendingVerification || 0),
        paid: Number(invoiceAgg?.paid || 0),
        rejected: Number(invoiceAgg?.rejected || 0),
        totalPaidRevenue: Number(invoiceAgg?.totalPaidRevenue || 0),
        pendingList: pendingInvoices.map((i) => ({
          invoiceNo: i.invoiceNo,
          outletName: tenantMap.get(i.tenantId),
          finalAmount: Number(i.finalAmount) || 0,
          durationMonths: Number(i.durationMonths) || 1,
          createdAt: i.createdAt,
        })),
      },
      signups: {
        total: Number(signupAgg?.total || 0),
        pending: Number(signupAgg?.pending || 0),
        activated: Number(signupAgg?.activated || 0),
        recentList: recentSignups.map((s) => ({
          outletName: s.outletName,
          ownerName: s.ownerName,
          phone: s.phone,
          status: s.status,
          createdAt: s.createdAt,
        })),
      },
      marketing: {
        totalProfiles: Number(marketingAgg?.total || 0),
        totalReferralCodes: Number(referralAgg?.total || 0),
        activeReferralCodes: Number(referralAgg?.active || 0),
      },
    };
  } catch (err: any) {
    console.warn("[getOperationalContext] Failed to fetch superadminStats:", err?.message);
    return undefined;
  }
}

/**
 * Mengumpulkan data operasional outlet secara realtime untuk konteks AI
 */
export async function getOperationalContext(
  tenantId: string | null,
  userRole: string = "staff"
): Promise<OperationalContext> {
  const isSuperadmin = userRole === "superadmin";

  if (!tenantId) {
    let superadminStats: SuperadminDatabaseStats | undefined = undefined;
    if (isSuperadmin) {
      superadminStats = await fetchSuperadminStats();
    }
    return {
      outletName: isSuperadmin ? "Pusat Platform Laundry Cleanique (Super Admin HQ)" : "Pusat / Superadmin",
      todayStr: new Date().toLocaleDateString("id-ID", { dateStyle: "full", timeZone: "Asia/Jakarta" }),
      ordersTodayCount: 0,
      revenueToday: 0,
      processCount: superadminStats ? superadminStats.activeOrdersAllPlatform : 0,
      readyCount: 0,
      completedCount: 0,
      unpaidCount: 0,
      superadminStats,
    };
  }

  try {
    let superadminStats: SuperadminDatabaseStats | undefined = undefined;
    if (isSuperadmin) {
      superadminStats = await fetchSuperadminStats();
    }
    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, tenantId));
    const tenant = tenantRows[0];
    const outletName = tenant ? tenant.outletName : "Cleanique Laundry";

    const todayIsoPrefix = today();
    const [allOrders, tenantCashEntries] = await Promise.all([
      db.select().from(orders).where(eq(orders.tenantId, tenantId)),
      db.select().from(orderCashEntries).where(eq(orderCashEntries.tenantId, tenantId)),
    ]);

    const ordersToday = allOrders.filter(
      (o) => o.createdAt && toDateOnly(new Date(o.createdAt)) === todayIsoPrefix
    );

    const cashTodayNet = tenantCashEntries
      .filter((entry) => entry.occurredAt && toDateOnly(new Date(entry.occurredAt)) === todayIsoPrefix)
      .reduce((sum, entry) => sum + (entry.kind === "refund" ? -Number(entry.amount || 0) : Number(entry.amount || 0)), 0);
    const revenueToday = Math.max(0, cashTodayNet);

    const settledOrderRevenue = Math.max(
      0,
      tenantCashEntries.reduce(
        (sum, entry) => sum + (entry.kind === "refund" ? -Number(entry.amount || 0) : Number(entry.amount || 0)),
        0
      )
    );
    const unpaidOutstanding = allOrders
      .filter((o) => o.paymentStatus === "unpaid" && o.status !== "cancelled")
      .reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);

    const processCount = allOrders.filter((o) => ["process", "diproses", "washing", "drying_ironing"].includes(o.status)).length;
    const readyCount = allOrders.filter((o) => o.status === "ready").length;
    const completedCount = ordersToday.filter((o) => o.status === "completed").length;
    const unpaidCount = allOrders.filter((o) => o.paymentStatus === "unpaid" && o.status !== "cancelled").length;

  let businessHealth: OperationalContext["businessHealth"] = undefined;

  // Hanya jika pemanggil adalah Pemilik Outlet atau Superadmin: sediakan data finansial mendalam & kesehatan bisnis
  const isOwnerOrSuper = userRole === "tenant_owner" || userRole === "superadmin" || userRole === "owner";
  if (isOwnerOrSuper) {
    try {
      const allExpenses = await db.select().from(expenses).where(eq(expenses.tenantId, tenantId));

      let customRatios: Partial<SopRatios> | null = null;
      if (tenant?.customSopRatios) {
        try {
          customRatios = JSON.parse(tenant.customSopRatios);
        } catch {
          // ignore json parse error
        }
      }

      const health = calculateBusinessHealth({
        orders: allOrders,
        expenses: allExpenses,
        settledOrderRevenue,
        unpaidOutstanding,
        customRatios,
      });

      businessHealth = {
        healthScore: health.healthScore,
        ratingText: health.ratingText,
        totalWashKg: health.totalWashKg,
        monthlyRevenue: health.paidRevenue,
        monthlyExpense: health.effectiveMonthlyExpense,
        monthlyNetProfit: health.netProfit,
        netMarginPct: health.netMarginPct,
        chemicalRatioPct: health.chemicalRatioPct,
        materials: health.materials.map((m) => ({
          name: m.name,
          estimatedQty: m.estimatedQty,
          unitLabel: m.unitLabel,
          estimatedCost: m.estimatedCost,
          actualCost: m.actualCost,
          statusText: m.statusText,
        })),
        rent: {
          hasRent: health.rent.hasRent,
          remainingMonths: health.rent.remainingMonths,
          endDate: health.rent.endDate,
          monthlyAmortization: health.rent.monthlyAmortization,
        },
        recommendations: health.recommendations,
      };
    } catch (err) {
      console.warn("[getOperationalContext] Failed to compute businessHealth:", err);
    }

    // Hitung Metrik Analitik Pemasaran & Promo Outlet
    let marketingMetrics: OperationalContext["marketingMetrics"] = undefined;
    try {
      const allServices = await db.select().from(services).where(eq(services.tenantId, tenantId));
      const allCustomers = await db.select().from(customers).where(eq(customers.tenantId, tenantId));

      // 1. Distribusi hari dalam sepekan (Day-of-Week)
      const dayNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
      const dayCounts: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
      allOrders.forEach((o) => {
        if (o.createdAt) {
          const wibDate = toDateOnly(new Date(o.createdAt));
          const d = new Date(`${wibDate}T00:00:00Z`).getUTCDay();
          if (!isNaN(d)) dayCounts[d] = (dayCounts[d] || 0) + 1;
        }
      });

      const sortedDays = Object.entries(dayCounts)
        .map(([dayNum, count]) => ({ day: dayNames[Number(dayNum)], count }))
        .sort((a, b) => a.count - b.count);

      // Hari terendah (quiet days) vs hari tertinggi (busiest)
      const quietDays = sortedDays.slice(0, 2).map((d) => d.day);
      const busiestDays = sortedDays.slice(-2).reverse().map((d) => d.day);

      // 2. Popularitas Layanan
      const serviceStats: Record<string, { count: number; revenue: number }> = {};
      allOrders.forEach((o) => {
        const sName = o.serviceType || "Layanan Lain";
        if (!serviceStats[sName]) serviceStats[sName] = { count: 0, revenue: 0 };
        serviceStats[sName].count += 1;
        serviceStats[sName].revenue += Number(o.totalAmount) || 0;
      });

      const topServices = Object.entries(serviceStats)
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 3)
        .map(([name, stat]) => ({ name, orderCount: stat.count, revenue: stat.revenue }));

      // Layanan aktif yang penjualannya rendah (underperforming)
      const underperformingServices = allServices
        .filter((s) => s.status === "active")
        .map((s) => ({
          name: s.name,
          currentPrice: s.pricePerUnit,
          unit: s.unit,
          orderCount: serviceStats[s.name]?.count || 0,
        }))
        .sort((a, b) => a.orderCount - b.orderCount)
        .slice(0, 3);

      // 3. Pelanggan pasif (> 30 hari tidak mencuci)
      const now = Date.now();
      const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
      const lastOrderPerCust: Record<string, number> = {};
      allOrders.forEach((o) => {
        if (o.customerId && o.createdAt) {
          const t = new Date(o.createdAt).getTime();
          if (!lastOrderPerCust[o.customerId] || t > lastOrderPerCust[o.customerId]) {
            lastOrderPerCust[o.customerId] = t;
          }
        }
      });

      const inactiveCount = allCustomers.filter((c) => {
        const lastOrderTime = lastOrderPerCust[c.id];
        return !lastOrderTime || (now - lastOrderTime > thirtyDaysMs);
      }).length;

      // 4. Batas aman diskon berdasarkan margin laba
      let safeMaxDiscountPct = 15;
      if (businessHealth) {
        if (businessHealth.netMarginPct >= 35) safeMaxDiscountPct = 20;
        else if (businessHealth.netMarginPct >= 20) safeMaxDiscountPct = 15;
        else if (businessHealth.netMarginPct >= 10) safeMaxDiscountPct = 10;
        else safeMaxDiscountPct = 5;
      }

      const totalRevenue = allOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
      const averageOrderValue = allOrders.length > 0 ? Math.round(totalRevenue / allOrders.length) : 0;

      marketingMetrics = {
        quietDays,
        busiestDays,
        topServices,
        underperformingServices,
        inactiveCustomersCount: inactiveCount,
        totalCustomersCount: allCustomers.length,
        averageOrderValue,
        safeMaxDiscountPct,
      };
    } catch (mErr) {
      console.warn("[getOperationalContext] Failed to compute marketingMetrics:", mErr);
    }

    return {
      outletName,
      todayStr: new Date().toLocaleDateString("id-ID", { dateStyle: "full", timeZone: "Asia/Jakarta" }),
      ordersTodayCount: ordersToday.length,
      revenueToday,
      processCount,
      readyCount,
      completedCount,
      unpaidCount,
      businessHealth,
      marketingMetrics,
      superadminStats,
    };
  }

    return {
      outletName,
      todayStr: new Date().toLocaleDateString("id-ID", { dateStyle: "full", timeZone: "Asia/Jakarta" }),
      ordersTodayCount: ordersToday.length,
      revenueToday,
      processCount,
      readyCount,
      completedCount,
      unpaidCount,
      businessHealth,
      superadminStats,
    };
  } catch (err: any) {
    console.warn("[getOperationalContext] Failed to fetch DB context, using fallback:", err?.message);
    return {
      outletName: "Cleanique Laundry",
      todayStr: new Date().toLocaleDateString("id-ID", { dateStyle: "full", timeZone: "Asia/Jakarta" }),
      ordersTodayCount: 0,
      revenueToday: 0,
      processCount: 0,
      readyCount: 0,
      completedCount: 0,
      unpaidCount: 0,
    };
  }
}
