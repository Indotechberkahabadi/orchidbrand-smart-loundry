import crypto from "node:crypto";
import { changeLifecycle } from "../services/accountLifecycle";
import { commissionAdjustments, requestWithdrawal, processWithdrawal } from "../services/financialReview";
import { Hono } from "hono";
import { db } from "../db/index";
import {
  users,
  marketingProfiles,
  referralCodes,
  referralAssignments,
  marketingCommissions,
  marketingWithdrawals,
  tenants,
  subscriptionInvoices,
  platformCashflow,
} from "../db/schema";
import { eq, desc, and, sql, isNull } from "drizzle-orm";
import { authMiddleware, getUser } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { newId } from "../utils/id";
import { today } from "../utils/date";

const marketingRoutes = new Hono();

marketingRoutes.use("*", authMiddleware);

/**
 * 1. GET /api/marketing/me
 * Mengambil profil marketing pengguna yang sedang login beserta ringkasan statistik
 */
marketingRoutes.get("/me", requireRole(["marketing", "superadmin"]), async (c) => {
  try {
    const user = getUser(c);

    let profile = null;
    const profiles = await db
      .select()
      .from(marketingProfiles)
      .where(eq(marketingProfiles.userId, user.userId));

    if (profiles.length > 0) {
      profile = profiles[0];
    } else if (user.role === "superadmin") {
      return c.json({
        success: true,
        data: {
          isSuperadmin: true,
          message: "Anda masuk sebagai Superadmin",
        },
      });
    } else {
      return c.json({ success: false, message: "Profil marketing tidak ditemukan" }, 404);
    }

    // Ambil kode referral milik profil ini
    const codes = await db
      .select()
      .from(referralCodes)
      .where(eq(referralCodes.marketingProfileId, profile.id))
      .orderBy(desc(referralCodes.createdAt));

    // Ambil daftar tenant unik per Owner yang memakai kode referral marketing ini
    const allTenants = await db
      .select()
      .from(tenants)
      .where(isNull(tenants.archivedAt))
      .orderBy(tenants.createdAt, tenants.id);
    const activeAssignments = await db
      .select({ ownerId: referralAssignments.ownerId, referralCodeId: referralAssignments.referralCodeId })
      .from(referralAssignments)
      .where(eq(referralAssignments.active, true));

    const codeIdSet = new Set(codes.map((c) => c.id));
    const codeMap = new Map(codes.map((c) => [c.id, c.code]));
    const assignmentByOwner = new Map(activeAssignments.map((a) => [a.ownerId, a.referralCodeId]));

    // Konsolidasikan cabang agar 1 Owner = 1 pelanggan referral yang akurat
    const primaryBranchByOwner = new Map<string, typeof allTenants[number]>();
    for (const t of allTenants) {
      const assignedCodeId = assignmentByOwner.get(t.userId) ?? t.referralCodeId;
      if (!assignedCodeId || !codeIdSet.has(assignedCodeId)) continue;
      if (!primaryBranchByOwner.has(t.userId)) {
        primaryBranchByOwner.set(t.userId, { ...t, referralCodeId: assignedCodeId });
      }
    }
    const associatedTenants = Array.from(primaryBranchByOwner.values());

    const codesWithTenants = codes.map((rc) => {
      const tenantList = associatedTenants.filter((t) => t.referralCodeId === rc.id);
      return {
        ...rc,
        tenantCount: tenantList.length,
        tenants: tenantList.map((t) => ({
          id: t.id,
          outletName: t.outletName,
          phone: t.phone,
          city: t.city,
          status: t.status,
          isTrial: t.isTrial === "true",
          subscriptionUntil: t.subscriptionUntil,
          referralCode: rc.code,
          createdAt: t.createdAt,
        })),
      };
    });

    // Ambil rekap komisi
    const commissions = await db
      .select()
      .from(marketingCommissions)
      .where(eq(marketingCommissions.marketingProfileId, profile.id))
      .orderBy(desc(marketingCommissions.createdAt));

    let pendingCommission = 0;
    let approvedCommission = 0;
    let paidCommission = 0;

    for (const comm of commissions) {
      if (comm.status === "pending") pendingCommission += comm.commissionAmount;
      if (comm.status === "approved") approvedCommission += comm.commissionAmount;
      if (comm.status === "paid") paidCommission += comm.commissionAmount;
    }

    // Ambil rekap penarikan saldo
    const withdrawals = await db
      .select()
      .from(marketingWithdrawals)
      .where(eq(marketingWithdrawals.marketingProfileId, profile.id))
      .orderBy(desc(marketingWithdrawals.createdAt));

    let pendingWithdrawals = 0;
    let paidWithdrawals = 0;
    for (const w of withdrawals) {
      if (w.status === "pending") pendingWithdrawals += w.amount;
      if (w.status === "paid") paidWithdrawals += w.amount;
    }

    const effectiveTotalEarned = Math.max(profile.totalEarned, approvedCommission + paidCommission) - await commissionAdjustments(profile.id);
    const effectiveTotalWithdrawn = Math.max(profile.totalWithdrawn, paidWithdrawals);
    const availableBalance = Math.max(0, effectiveTotalEarned - effectiveTotalWithdrawn - pendingWithdrawals);

    return c.json({
      success: true,
      data: {
        profile: {
          ...profile,
          totalEarned: effectiveTotalEarned,
          totalWithdrawn: effectiveTotalWithdrawn,
        },
        codes: codesWithTenants,
        totalTenantsCount: associatedTenants.length,
        tenants: associatedTenants.map((t) => ({
          id: t.id,
          outletName: t.outletName,
          phone: t.phone,
          city: t.city,
          status: t.status,
          isTrial: t.isTrial === "true",
          subscriptionUntil: t.subscriptionUntil,
          referralCode: t.referralCodeId ? codeMap.get(t.referralCodeId) || null : null,
          createdAt: t.createdAt,
        })),
        commissionsSummary: {
          totalEarned: effectiveTotalEarned,
          totalWithdrawn: effectiveTotalWithdrawn,
          pendingWithdrawals,
          availableBalance,
          pendingCommission,
          approvedCommission,
          paidCommission,
          totalCommissionsCount: commissions.length,
        },
        recentCommissions: commissions.slice(0, 10),
        withdrawals,
      },
    });
  } catch (err: any) {
    return c.json({ success: false, message: err.message }, 500);
  }
});

/**
 * 2. GET /api/marketing/profiles
 * Daftar seluruh profil marketing (Superadmin)
 */
marketingRoutes.get("/profiles", requireRole(["superadmin"]), async (c) => {
  try {
    const allProfiles = await db
      .select({
        id: marketingProfiles.id,
        userId: marketingProfiles.userId,
        phone: marketingProfiles.phone,
        bankName: marketingProfiles.bankName,
        bankAccountNumber: marketingProfiles.bankAccountNumber,
        bankAccountName: marketingProfiles.bankAccountName,
        commissionRateDefault: marketingProfiles.commissionRateDefault,
        totalEarned: marketingProfiles.totalEarned,
        totalWithdrawn: marketingProfiles.totalWithdrawn,
        notes: marketingProfiles.notes,
        createdAt: marketingProfiles.createdAt,
        userName: users.name,
        userEmail: users.email,
        userStatus: users.status,
      })
      .from(marketingProfiles)
      .leftJoin(users, eq(marketingProfiles.userId, users.id))
      .orderBy(desc(marketingProfiles.createdAt));

    // Dapatkan data penarikan pending untuk menghitung saldo tersedia
    const pendingWithdrawalsList = await db
      .select({
        marketingProfileId: marketingWithdrawals.marketingProfileId,
        amount: marketingWithdrawals.amount,
      })
      .from(marketingWithdrawals)
      .where(eq(marketingWithdrawals.status, "pending"));

    const pendingMap = new Map<string, number>();
    for (const pw of pendingWithdrawalsList) {
      pendingMap.set(pw.marketingProfileId, (pendingMap.get(pw.marketingProfileId) || 0) + pw.amount);
    }

    const profilesWithBalance = await Promise.all(
      allProfiles.map(async (p) => {
        const pendingWithdrawn = pendingMap.get(p.id) || 0;
        const adjustmentsTotal = await commissionAdjustments(p.id);
        const effectiveTotalEarned = Math.max(0, (p.totalEarned || 0) - adjustmentsTotal);
        const availableBalance = Math.max(0, effectiveTotalEarned - (p.totalWithdrawn || 0) - pendingWithdrawn);
        return {
          ...p,
          totalEarned: effectiveTotalEarned,
          pendingWithdrawals: pendingWithdrawn,
          availableBalance,
        };
      }),
    );

    return c.json({ success: true, data: profilesWithBalance });
  } catch (err: any) {
    return c.json({ success: false, message: err.message }, 500);
  }
});

/**
 * 3. POST /api/marketing/profiles
 * Buat akun marketing baru + profil marketing (Superadmin)
 */
marketingRoutes.post("/profiles", requireRole(["superadmin"]), async (c) => {
  try {
    const body = await c.req.json();
    const {
      name,
      email,
      password,
      phone,
      bankName,
      bankAccountNumber,
      bankAccountName,
      commissionRateDefault = 5000,
      notes,
    } = body;

    if (!name || !email || !password || !phone) {
      return c.json(
        { success: false, message: "Nama, email, password, dan nomor telepon wajib diisi" },
        400
      );
    }

    const trimmedPassword = typeof password === "string" ? password.trim() : "";
    if (trimmedPassword.length < 10 || trimmedPassword.length > 128) {
      return c.json(
        { success: false, message: "Kata sandi minimal 10 karakter dan maksimal 128 karakter" },
        400
      );
    }

    const cleanEmail = String(email).trim().toLowerCase();

    // Cek email duplikat
    const existing = await db.select().from(users).where(eq(users.email, cleanEmail));
    if (existing.length > 0) {
      return c.json({ success: false, message: "Email sudah terdaftar dalam sistem" }, 400);
    }

    const passwordHash = await Bun.password.hash(trimmedPassword, { algorithm: "bcrypt", cost: 12 });
    const userId = newId("usr-mkt");
    const profileId = newId("mkt-prof");
    const nowIso = new Date().toISOString();

    const createdResult = await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id: userId,
        name: String(name).trim(),
        email: cleanEmail,
        passwordHash,
        role: "marketing",
        status: "active",
        createdAt: nowIso,
      });

      const [profile] = await tx
        .insert(marketingProfiles)
        .values({
          id: profileId,
          userId,
          phone: String(phone).trim(),
          bankName: bankName ? String(bankName).trim() : null,
          bankAccountNumber: bankAccountNumber ? String(bankAccountNumber).trim() : null,
          bankAccountName: bankAccountName ? String(bankAccountName).trim() : null,
          commissionRateDefault: Number(commissionRateDefault) || 5000,
          totalEarned: 0,
          totalWithdrawn: 0,
          notes: notes ? String(notes).trim() : null,
          createdAt: nowIso,
          updatedAt: nowIso,
        })
        .returning();

      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let generatedCode = "";
      let isUnique = false;
      while (!isUnique) {
        let candidate = "";
        for (let i = 0; i < 6; i++) {
          candidate += chars.charAt(crypto.randomInt(chars.length));
        }
        const dup = await tx
          .select({ id: referralCodes.id })
          .from(referralCodes)
          .where(eq(sql`UPPER(${referralCodes.code})`, candidate));
        if (dup.length === 0) {
          generatedCode = candidate;
          isUnique = true;
        }
      }

      const codeId = newId("ref-code");
      await tx.insert(referralCodes).values({
        id: codeId,
        code: generatedCode,
        name: `Kode Referral ${String(name).trim()}`,
        description: `Diskon Rp 5.000 per periode dari harga normal Rp 60.000. Insentif Rp 5.000/periode untuk ${String(name).trim()}.`,
        discountType: "fixed",
        discountValue: 5000,
        commissionType: "fixed",
        commissionValue: 5000,
        maxUsage: null,
        currentUsage: 0,
        isActive: "true",
        appliesToAllTenants: "true",
        marketingProfileId: profile.id,
        createdByUserId: userId,
        createdAt: nowIso,
      });

      return { profile, generatedCode };
    });

    return c.json({
      success: true,
      message: "Anggota tim marketing berhasil didaftarkan dan kode referral resmi otomatis dibuat",
      data: {
        userId,
        profileId: createdResult.profile.id,
        name,
        email: cleanEmail,
        referralCode: createdResult.generatedCode,
      },
    });
  } catch (err: any) {
    return c.json({ success: false, message: err.message }, 500);
  }
});

/**
 * 4. PUT /api/marketing/profiles/:id
 * Edit profil marketing (bank, telepon, komisi default)
 */
marketingRoutes.put("/profiles/:id", requireRole(["superadmin", "marketing"]), async (c) => {
  try {
    const user = getUser(c);
    const id = c.req.param("id");
    if (!id) return c.json({ success: false, message: "ID profil diperlukan" }, 400);
    const body = await c.req.json();

    const [existing] = await db
      .select()
      .from(marketingProfiles)
      .where(eq(marketingProfiles.id, id));

    if (!existing) {
      return c.json({ success: false, message: "Profil marketing tidak ditemukan" }, 404);
    }

    // Jika marketing, hanya boleh edit profilnya sendiri
    if (user.role === "marketing" && existing.userId !== user.userId) {
      return c.json({ success: false, message: "Akses ditolak" }, 403);
    }

    const updates: Partial<typeof marketingProfiles.$inferInsert> = {
      phone: body.phone !== undefined ? String(body.phone).trim() : existing.phone,
      bankName: body.bankName !== undefined ? body.bankName : existing.bankName,
      bankAccountNumber:
        body.bankAccountNumber !== undefined ? body.bankAccountNumber : existing.bankAccountNumber,
      bankAccountName:
        body.bankAccountName !== undefined ? body.bankAccountName : existing.bankAccountName,
      notes: body.notes !== undefined ? body.notes : existing.notes,
      updatedAt: new Date().toISOString(),
    };

    // Hanya superadmin yang boleh ganti komisi default
    if (user.role === "superadmin" && body.commissionRateDefault !== undefined) {
      updates.commissionRateDefault = Number(body.commissionRateDefault) || 0;
    }

    const [updated] = await db
      .update(marketingProfiles)
      .set(updates)
      .where(eq(marketingProfiles.id, id))
      .returning();

    // Jika nama juga diubah
    if (body.name && existing.userId) {
      await db
        .update(users)
        .set({ name: String(body.name).trim() })
        .where(eq(users.id, existing.userId));
    }

    return c.json({
      success: true,
      message: "Profil marketing berhasil diperbarui",
      data: updated,
    });
  } catch (err: any) {
    return c.json({ success: false, message: err.message }, 500);
  }
});

/**
 * 5. GET /api/marketing/commissions
 * Riwayat pencairan & komisi referral
 */
marketingRoutes.get("/commissions", requireRole(["superadmin", "marketing"]), async (c) => {
  try {
    const user = getUser(c);
    const status = c.req.query("status"); // 'pending' | 'approved' | 'paid' | 'rejected'

    let profileId: string | null = null;
    if (user.role === "marketing") {
      const profiles = await db
        .select()
        .from(marketingProfiles)
        .where(eq(marketingProfiles.userId, user.userId));
      if (profiles.length === 0) {
        return c.json({ success: true, data: [] });
      }
      profileId = profiles[0].id;
    }

    let query = db
      .select({
        id: marketingCommissions.id,
        marketingProfileId: marketingCommissions.marketingProfileId,
        referralCodeId: marketingCommissions.referralCodeId,
        subscriptionInvoiceId: marketingCommissions.subscriptionInvoiceId,
        tenantId: marketingCommissions.tenantId,
        baseAmount: marketingCommissions.baseAmount,
        commissionAmount: marketingCommissions.commissionAmount,
        status: marketingCommissions.status,
        paidAt: marketingCommissions.paidAt,
        notes: marketingCommissions.notes,
        createdAt: marketingCommissions.createdAt,
        codeName: referralCodes.code,
        marketingName: users.name,
      })
      .from(marketingCommissions)
      .leftJoin(referralCodes, eq(marketingCommissions.referralCodeId, referralCodes.id))
      .leftJoin(marketingProfiles, eq(marketingCommissions.marketingProfileId, marketingProfiles.id))
      .leftJoin(users, eq(marketingProfiles.userId, users.id))
      .orderBy(desc(marketingCommissions.createdAt));

    const records = await query;
    let filtered = records;

    if (profileId) {
      filtered = filtered.filter((r) => r.marketingProfileId === profileId);
    }

    if (status) {
      filtered = filtered.filter((r) => r.status === status);
    }

    return c.json({ success: true, data: filtered });
  } catch (err: any) {
    return c.json({ success: false, message: err.message }, 500);
  }
});

/**
 * 6. PUT /api/marketing/commissions/:id/status
 * Ubah status komisi (Superadmin: approved, paid, rejected)
 */
marketingRoutes.put("/commissions/:id/status", requireRole(["superadmin"]), async c => {
  return c.json({ success: false, message: "Komisi disetujui melalui pembayaran invoice. Pencairan melalui penarikan; koreksi melalui jurnal refund." }, 409);
});

/**
 * 7. PATCH /api/marketing/profiles/:id/status
 * Toggle aktif / nonaktif akun marketing (Superadmin only)
 */
marketingRoutes.patch("/profiles/:id/status", requireRole(["superadmin"]), async (c) => {
  try {
    const id = c.req.param("id");
    if (!id) return c.json({ success: false, message: "ID profil diperlukan" }, 400);

    const [profile] = await db
      .select()
      .from(marketingProfiles)
      .where(eq(marketingProfiles.id, id));

    if (!profile) {
      return c.json({ success: false, message: "Profil marketing tidak ditemukan" }, 404);
    }

    const [currentUser] = await db
      .select({ status: users.status })
      .from(users)
      .where(eq(users.id, profile.userId));

    const newStatus: "active" | "inactive" =
      currentUser?.status === "active" ? "inactive" : "active";

    await changeLifecycle("user", profile.userId, newStatus, getUser(c).userId);

    return c.json({
      success: true,
      message: `Akun marketing berhasil ${newStatus === "active" ? "diaktifkan" : "dinonaktifkan"}`,
      data: { userId: profile.userId, status: newStatus },
    });
  } catch (err: any) {
    return c.json({ success: false, message: err.message }, 500);
  }
});

/**
 * 8. DELETE /api/marketing/profiles/:id
 * Hapus permanen akun marketing (Superadmin only)
 * Kode referral yang sudah dipakai tenant tetap disimpan (marketingProfileId di-null)
 */
marketingRoutes.delete("/profiles/:id", requireRole(["superadmin"]), async (c) => {
  try {
    const id = c.req.param("id");
    if (!id) return c.json({ success: false, message: "ID profil diperlukan" }, 400);

    const [profile] = await db
      .select()
      .from(marketingProfiles)
      .where(eq(marketingProfiles.id, id));

    if (!profile) {
      return c.json({ success: false, message: "Profil marketing tidak ditemukan" }, 404);
    }

    await changeLifecycle("user", profile.userId, "archive", getUser(c).userId);
    return c.json({ success: true, message: "Akun marketing diarsipkan; histori dipertahankan" });
  } catch (err: any) {
    return c.json({ success: false, message: err.message }, 500);
  }
});

/**
 * 9. GET /api/marketing/withdrawals
 * Daftar permohonan penarikan saldo (Superadmin melihat semua, Marketing hanya miliknya)
 */
marketingRoutes.get("/withdrawals", requireRole(["superadmin", "marketing"]), async (c) => {
  try {
    const user = getUser(c);
    let profileId: string | null = null;
    if (user.role === "marketing") {
      const [profile] = await db
        .select()
        .from(marketingProfiles)
        .where(eq(marketingProfiles.userId, user.userId));
      if (!profile) return c.json({ success: true, data: [] });
      profileId = profile.id;
    }

    const records = await db
      .select({
        id: marketingWithdrawals.id,
        marketingProfileId: marketingWithdrawals.marketingProfileId,
        amount: marketingWithdrawals.amount,
        bankName: marketingWithdrawals.bankName,
        bankAccountNumber: marketingWithdrawals.bankAccountNumber,
        bankAccountName: marketingWithdrawals.bankAccountName,
        status: marketingWithdrawals.status,
        proofUrl: marketingWithdrawals.proofUrl,
        notes: marketingWithdrawals.notes,
        processedByUserId: marketingWithdrawals.processedByUserId,
        processedAt: marketingWithdrawals.processedAt,
        createdAt: marketingWithdrawals.createdAt,
        marketingName: users.name,
        marketingEmail: users.email,
        marketingPhone: marketingProfiles.phone,
      })
      .from(marketingWithdrawals)
      .leftJoin(marketingProfiles, eq(marketingWithdrawals.marketingProfileId, marketingProfiles.id))
      .leftJoin(users, eq(marketingProfiles.userId, users.id))
      .orderBy(desc(marketingWithdrawals.createdAt));

    const filtered = profileId ? records.filter((r) => r.marketingProfileId === profileId) : records;

    return c.json({ success: true, data: filtered });
  } catch (err: any) {
    return c.json({ success: false, message: err.message }, 500);
  }
});

/**
 * 10. POST /api/marketing/withdrawals
 * Ajukan penarikan saldo oleh tim marketing
 */
marketingRoutes.post("/withdrawals", requireRole(["marketing"]), async c => {
  try { return c.json({ success: true, data: await requestWithdrawal(getUser(c).userId, await c.req.json()) }); }
  catch (error) { return c.json({ success: false, message: error instanceof Error ? error.message : "Penarikan gagal" }, 409); }
});
marketingRoutes.put("/withdrawals/:id/status", requireRole(["superadmin"]), async c => {
  const body = await c.req.json();
  if (!["paid","rejected"].includes(body.status)) return c.json({ success: false, message: "Status tidak valid" },400);
  try { return c.json({ success: true, data: await processWithdrawal(c.req.param("id")!, getUser(c).userId, body.status, body.notes, body.proofUrl) }); }
  catch (error) { return c.json({ success: false, message: error instanceof Error ? error.message : "Penarikan gagal diproses" },409); }
});
marketingRoutes.post("/sync-balances", requireRole(["superadmin"]), c => c.json({ success:false, message:"Sinkronisasi massal dihentikan. Review invoice dan jurnal sebelum koreksi komisi." },409));
export default marketingRoutes;
