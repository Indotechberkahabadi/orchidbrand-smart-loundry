import { eq, inArray, or } from "drizzle-orm";
import { db, initPostgresTables } from "../db/index";
import {
  aiConversations,
  aiMessages,
  aiUsageDaily,
  authSessions,
  customers,
  expenses,
  invoiceLifecycleEvents,
  invoiceRequestKeys,
  manualPaymentReceipts,
  marketingCommissions,
  marketingProfiles,
  marketingWithdrawals,
  orderCashEntries,
  orderFinancialAudit,
  orders,
  paymentAdjustments,
  paymentAttempts,
  paymentEvents,
  platformCashflow,
  platformSettings,
  referralAssignments,
  referralCodeTenants,
  referralCodes,
  referralEvents,
  services,
  shifts,
  signupRequests,
  storedFiles,
  subscriptionEvents,
  subscriptionInvoices,
  tenants,
  users,
  waLogs,
  waMessages,
  waNumbers,
} from "../db/schema";
import { seedMarketingUsers } from "../db/seedMarketingUsers";
import { createSession } from "../services/sessions";

let baselinePromise: Promise<void> | null = null;

/** Build authenticated Cookie + CSRF headers backed by a real auth_sessions row. */
export async function sessionHeaders(
  userId: string,
  extra: Record<string, string> = {}
): Promise<Record<string, string>> {
  const session = await createSession(userId);
  return {
    Cookie: `cleanique_session=${session.token}`,
    "X-CSRF-Token": session.csrfToken,
    Origin: "http://localhost:5000",
    "Content-Type": "application/json",
    ...extra,
  };
}

/**
 * Idempotently ensure cleanique_test has baseline schema, default settings,
 * plans, baseline admin/owner/tenant, and the 17 MARKETING_SEEDS.
 */
export async function ensureTestBaseline(): Promise<void> {
  if (!baselinePromise) {
    baselinePromise = seedTestBaselineOnce().catch((err) => {
      baselinePromise = null;
      throw err;
    });
  }
  await baselinePromise;
}

async function seedTestBaselineOnce(): Promise<void> {
  await initPostgresTables();

  await db
    .insert(platformSettings)
    .values({
      id: "default",
      platformName: "Laundry Cleanique",
      qrisInfo: "/qris.png",
      defaultTrialDays: 7,
      defaultAiDailyQuota: 50,
    })
    .onConflictDoNothing();

  const defaultPassHash = await Bun.password.hash("TestBaseline!2026", {
    algorithm: "bcrypt",
    cost: 4,
  });

  await db
    .insert(users)
    .values({
      id: "user-admin-01",
      name: "Superadmin Cleanique",
      email: "admin@cleaniquelaundry.com",
      passwordHash: defaultPassHash,
      role: "superadmin",
      status: "active",
      tier: "pro",
    })
    .onConflictDoNothing();

  await db
    .insert(users)
    .values({
      id: "user-owner-01",
      name: "Pemilik Cabang Utama",
      email: "owner.jongke@cleaniquelaundry.com",
      passwordHash: defaultPassHash,
      role: "tenant_owner",
      status: "active",
      tenantId: "tenant-01",
      tier: "pro",
      subscriptionUntil: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    })
    .onConflictDoNothing();

  await db
    .insert(tenants)
    .values({
      id: "tenant-01",
      userId: "user-owner-01",
      outletName: "Cleanique Laundry - Cabang Jongke",
      phone: "081234567890",
      address: "Jl. Magelang Km 7, Yogyakarta",
      status: "active",
      tier: "pro",
      subscriptionUntil: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    })
    .onConflictDoNothing();

  const [existingMarketingSeed] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, "user-marketing-01"))
    .limit(1);

  if (!existingMarketingSeed) {
    const prevAllow = process.env.ALLOW_DEMO_RESET;
    process.env.ALLOW_DEMO_RESET = "yes-local-only";
    try {
      await seedMarketingUsers();
    } finally {
      if (prevAllow === undefined) delete process.env.ALLOW_DEMO_RESET;
      else process.env.ALLOW_DEMO_RESET = prevAllow;
    }
  }
}

export interface CleanupTargets {
  userIds?: string[];
  tenantIds?: string[];
  referralCodeIds?: string[];
  marketingProfileIds?: string[];
  invoiceIds?: string[];
}

/** Delete test entities in strict foreign-key order without touching unrelated rows. */
export async function cleanupTestEntities(targets: CleanupTargets): Promise<void> {
  const userIds = Array.from(new Set((targets.userIds || []).filter(Boolean)));
  const tenantIds = Array.from(new Set((targets.tenantIds || []).filter(Boolean)));
  const referralCodeIds = new Set((targets.referralCodeIds || []).filter(Boolean));
  const marketingProfileIds = new Set((targets.marketingProfileIds || []).filter(Boolean));
  const invoiceIds = new Set((targets.invoiceIds || []).filter(Boolean));

  if (
    userIds.length === 0 &&
    tenantIds.length === 0 &&
    referralCodeIds.size === 0 &&
    marketingProfileIds.size === 0 &&
    invoiceIds.size === 0
  ) {
    return;
  }

  if (userIds.length > 0) {
    const profiles = await db
      .select({ id: marketingProfiles.id })
      .from(marketingProfiles)
      .where(inArray(marketingProfiles.userId, userIds));
    for (const p of profiles) marketingProfileIds.add(p.id);

    const createdCodes = await db
      .select({ id: referralCodes.id })
      .from(referralCodes)
      .where(inArray(referralCodes.createdByUserId, userIds));
    for (const c of createdCodes) referralCodeIds.add(c.id);
  }

  const profileList = Array.from(marketingProfileIds);
  if (profileList.length > 0) {
    const profileUsers = await db
      .select({ userId: marketingProfiles.userId })
      .from(marketingProfiles)
      .where(inArray(marketingProfiles.id, profileList));
    for (const p of profileUsers) {
      if (!userIds.includes(p.userId)) userIds.push(p.userId);
    }
    const profileCodes = await db
      .select({ id: referralCodes.id })
      .from(referralCodes)
      .where(inArray(referralCodes.marketingProfileId, profileList));
    for (const c of profileCodes) referralCodeIds.add(c.id);
  }

  const codeList = Array.from(referralCodeIds);

  if (tenantIds.length > 0 || userIds.length > 0) {
    const conds = [];
    if (tenantIds.length > 0) conds.push(inArray(subscriptionInvoices.tenantId, tenantIds));
    if (userIds.length > 0) {
      conds.push(inArray(subscriptionInvoices.userId, userIds));
      conds.push(inArray(subscriptionInvoices.verifiedByUserId, userIds));
      conds.push(inArray(subscriptionInvoices.activationReviewedBy, userIds));
    }
    const foundInvoices = await db
      .select({ id: subscriptionInvoices.id })
      .from(subscriptionInvoices)
      .where(or(...conds));
    for (const inv of foundInvoices) invoiceIds.add(inv.id);
  }

  const invoiceList = Array.from(invoiceIds);

  if (invoiceList.length > 0) {
    const attempts = await db
      .select({ id: paymentAttempts.id })
      .from(paymentAttempts)
      .where(inArray(paymentAttempts.invoiceId, invoiceList));
    const attemptIds = attempts.map((a) => a.id);
    if (attemptIds.length > 0) {
      await db.delete(paymentEvents).where(inArray(paymentEvents.attemptId, attemptIds));
      await db.delete(paymentAttempts).where(inArray(paymentAttempts.id, attemptIds));
    }
    await db
      .delete(invoiceLifecycleEvents)
      .where(inArray(invoiceLifecycleEvents.invoiceId, invoiceList));
    await db
      .delete(manualPaymentReceipts)
      .where(inArray(manualPaymentReceipts.invoiceId, invoiceList));
    await db
      .delete(invoiceRequestKeys)
      .where(inArray(invoiceRequestKeys.invoiceId, invoiceList));
    await db
      .delete(paymentAdjustments)
      .where(inArray(paymentAdjustments.invoiceId, invoiceList));
    await db
      .delete(marketingCommissions)
      .where(inArray(marketingCommissions.subscriptionInvoiceId, invoiceList));
  }

  if (userIds.length > 0) {
    await db.delete(invoiceLifecycleEvents).where(inArray(invoiceLifecycleEvents.actorId, userIds));
    await db.delete(manualPaymentReceipts).where(inArray(manualPaymentReceipts.actorId, userIds));
    await db.delete(paymentAdjustments).where(inArray(paymentAdjustments.createdBy, userIds));
    await db.delete(marketingWithdrawals).where(inArray(marketingWithdrawals.processedByUserId, userIds));
  }

  if (profileList.length > 0) {
    await db
      .delete(marketingCommissions)
      .where(inArray(marketingCommissions.marketingProfileId, profileList));
    await db
      .delete(marketingWithdrawals)
      .where(inArray(marketingWithdrawals.marketingProfileId, profileList));
  }

  if (codeList.length > 0) {
    await db
      .delete(marketingCommissions)
      .where(inArray(marketingCommissions.referralCodeId, codeList));
  }

  if (tenantIds.length > 0) {
    await db.delete(marketingCommissions).where(inArray(marketingCommissions.tenantId, tenantIds));
  }

  if (invoiceList.length > 0) {
    await db.delete(subscriptionInvoices).where(inArray(subscriptionInvoices.id, invoiceList));
  }

  if (tenantIds.length > 0) {
    await db.delete(orderCashEntries).where(inArray(orderCashEntries.tenantId, tenantIds));
    const tenantOrders = await db
      .select({ id: orders.id })
      .from(orders)
      .where(inArray(orders.tenantId, tenantIds));
    const orderIds = tenantOrders.map((o) => o.id);
    if (orderIds.length > 0) {
      await db
        .delete(orderFinancialAudit)
        .where(inArray(orderFinancialAudit.orderId, orderIds));
      await db.delete(waMessages).where(inArray(waMessages.relatedOrderId, orderIds));
      await db.delete(waLogs).where(inArray(waLogs.orderId, orderIds));
    }
    await db.delete(waMessages).where(inArray(waMessages.tenantId, tenantIds));
    await db.delete(waLogs).where(inArray(waLogs.tenantId, tenantIds));
    await db.delete(waNumbers).where(inArray(waNumbers.tenantId, tenantIds));
    await db
      .update(orders)
      .set({ replacesOrderId: null })
      .where(inArray(orders.tenantId, tenantIds));
    await db.delete(orders).where(inArray(orders.tenantId, tenantIds));
    await db.delete(shifts).where(inArray(shifts.tenantId, tenantIds));
    await db.delete(expenses).where(inArray(expenses.tenantId, tenantIds));
    await db.delete(services).where(inArray(services.tenantId, tenantIds));
    await db.delete(customers).where(inArray(customers.tenantId, tenantIds));
    await db.delete(subscriptionEvents).where(inArray(subscriptionEvents.tenantId, tenantIds));
    await db.delete(platformCashflow).where(inArray(platformCashflow.tenantId, tenantIds));
    await db.delete(referralCodeTenants).where(inArray(referralCodeTenants.tenantId, tenantIds));
    await db.delete(referralEvents).where(inArray(referralEvents.tenantId, tenantIds));
    await db.delete(signupRequests).where(inArray(signupRequests.createdTenantId, tenantIds));
    await db.delete(aiUsageDaily).where(inArray(aiUsageDaily.tenantId, tenantIds));

    const tenantConvos = await db
      .select({ id: aiConversations.id })
      .from(aiConversations)
      .where(inArray(aiConversations.tenantId, tenantIds));
    if (tenantConvos.length > 0) {
      const cids = tenantConvos.map((c) => c.id);
      await db.delete(aiMessages).where(inArray(aiMessages.conversationId, cids));
      await db.delete(aiConversations).where(inArray(aiConversations.id, cids));
    }
  }

  if (userIds.length > 0) {
    await db.delete(orderFinancialAudit).where(inArray(orderFinancialAudit.actorId, userIds));
    await db.delete(shifts).where(inArray(shifts.userId, userIds));
    await db.delete(platformCashflow).where(inArray(platformCashflow.createdByUserId, userIds));
    await db.delete(signupRequests).where(inArray(signupRequests.createdUserId, userIds));
    await db.delete(aiUsageDaily).where(inArray(aiUsageDaily.userId, userIds));

    const userConvos = await db
      .select({ id: aiConversations.id })
      .from(aiConversations)
      .where(inArray(aiConversations.userId, userIds));
    if (userConvos.length > 0) {
      const cids = userConvos.map((c) => c.id);
      await db.delete(aiMessages).where(inArray(aiMessages.conversationId, cids));
      await db.delete(aiConversations).where(inArray(aiConversations.id, cids));
    }

    await db.delete(referralAssignments).where(inArray(referralAssignments.ownerId, userIds));
    await db.delete(storedFiles).where(inArray(storedFiles.ownerId, userIds));
    await db.delete(authSessions).where(inArray(authSessions.userId, userIds));
  }

  if (codeList.length > 0) {
    await db.delete(referralCodeTenants).where(inArray(referralCodeTenants.referralCodeId, codeList));
    await db.delete(referralEvents).where(inArray(referralEvents.referralCodeId, codeList));
    await db
      .delete(referralAssignments)
      .where(inArray(referralAssignments.referralCodeId, codeList));
    await db.delete(signupRequests).where(inArray(signupRequests.referralCodeId, codeList));
    await db.delete(referralCodes).where(inArray(referralCodes.id, codeList));
  }

  if (profileList.length > 0) {
    await db.delete(marketingProfiles).where(inArray(marketingProfiles.id, profileList));
  }

  if (tenantIds.length > 0) {
    await db.delete(tenants).where(inArray(tenants.id, tenantIds));
  }

  if (userIds.length > 0) {
    await db.delete(tenants).where(inArray(tenants.userId, userIds));
    await db.delete(users).where(inArray(users.id, userIds));
  }
}
