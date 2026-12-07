import { db } from "../db/index";
import { tenants, users, subscriptionEvents } from "../db/schema";
import { eq, and, or, isNull } from "drizzle-orm";
import { daysRemaining, today } from "../utils/date";

export interface TrialReminderResult {
  h3RemindersSent: number;
  h1RemindersSent: number;
  expiredMarked: number;
  totalChecked: number;
}

/**
 * Job pemeriksa masa trial secara berkala per Owner:
 * - H-3: Reminder sisa 3 hari (anti-duplikat per tanggal/target)
 * - H-1: Reminder sisa 1 hari (anti-duplikat per tanggal/target)
 * - H-0: Pengingat hari terakhir tanpa memblokir operasional hingga hari berakhir
 * - Lewat H-0 (< 0): Tandai trial_expired tanpa menghentikan akses renew Owner
 */
export async function runTrialReminderCheck(): Promise<TrialReminderResult> {
  const rows = await db
    .select({
      ownerId: users.id,
      ownerName: users.name,
      ownerStatus: users.status,
      ownerArchivedAt: users.archivedAt,
      ownerSuspendedAt: users.suspendedAt,
      ownerIsTrial: users.isTrial,
      ownerUntil: users.subscriptionUntil,
      ownerPrimaryBranchId: users.tenantId,
      branchId: tenants.id,
      outletName: tenants.outletName,
      branchStatus: tenants.status,
      branchIsTrial: tenants.isTrial,
      branchUntil: tenants.subscriptionUntil,
    })
    .from(tenants)
    .innerJoin(users, eq(tenants.userId, users.id))
    .where(
      and(
        eq(users.role, "tenant_owner"),
        isNull(users.archivedAt),
        isNull(tenants.archivedAt),
        or(eq(users.isTrial, "true"), eq(tenants.isTrial, "true")),
      ),
    );

  // Konsolidasikan per Owner agar cabang tambahan tidak memicu reminder ganda.
  const perOwner = new Map<string, typeof rows[number]>();
  for (const row of rows) {
    const existing = perOwner.get(row.ownerId);
    if (!existing || row.branchId === row.ownerPrimaryBranchId) {
      perOwner.set(row.ownerId, row);
    }
  }

  let h3RemindersSent = 0;
  let h1RemindersSent = 0;
  let expiredMarked = 0;
  const todayStr = today();
  const nowIso = new Date().toISOString();

  for (const entry of perOwner.values()) {
    const isTrial = entry.ownerIsTrial === "true" || entry.branchIsTrial === "true";
    const until = entry.ownerUntil || entry.branchUntil;
    if (!isTrial || !until || !/^\d{4}-\d{2}-\d{2}$/.test(until)) continue;

    const remaining = daysRemaining(until);
    let eventType: string | null = null;
    let messageSent = "";

    if (remaining === 3) {
      eventType = "trial_reminder_h3";
      messageSent = `Halo ${entry.outletName}, masa trial gratis Anda tersisa 3 hari lagi (hingga ${until}). Perpanjang sekarang agar operasional laundry tidak terhenti!`;
    } else if (remaining === 1) {
      eventType = "trial_reminder_h1";
      messageSent = `PERHATIAN: Masa trial ${entry.outletName} berakhir BESOK (${until}). Segera pilih paket langganan untuk terus menggunakan aplikasi!`;
    } else if (remaining === 0 && entry.ownerStatus === "active" && !entry.ownerSuspendedAt) {
      eventType = "trial_reminder_h0";
      messageSent = `HARI TERAKHIR: Masa trial ${entry.outletName} berakhir hari ini (${until}). Segera perpanjang sebelum ganti hari agar operasional tetap lancar.`;
    } else if (remaining < 0 && entry.ownerStatus === "active" && entry.branchStatus === "active") {
      eventType = "trial_expired";
      messageSent = `Masa trial ${entry.outletName} telah berakhir pada ${until}. Operasional dibatasi; Owner tetap dapat memperpanjang.`;
    }

    if (!eventType) continue;

    const inserted = await db
      .insert(subscriptionEvents)
      .values({
        id: `trial:${entry.branchId}:${remaining}:${until}`,
        tenantId: entry.branchId,
        eventType,
        eventDate: todayStr,
        messageSent,
        metadata: JSON.stringify({ ownerId: entry.ownerId }),
        createdAt: nowIso,
      })
      .onConflictDoNothing()
      .returning({ id: subscriptionEvents.id });

    if (inserted.length > 0) {
      if (remaining === 3) h3RemindersSent++;
      else if (remaining === 1) h1RemindersSent++;
      else if (remaining < 0) expiredMarked++;
    }
  }

  return {
    h3RemindersSent,
    h1RemindersSent,
    expiredMarked,
    totalChecked: perOwner.size,
  };
}
