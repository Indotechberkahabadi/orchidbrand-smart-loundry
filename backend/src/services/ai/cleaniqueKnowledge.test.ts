import { describe, expect, it } from "bun:test";
import { buildCloudInput } from "./privacy";
import { generateLocalFallbackReply } from "./localKnowledgeEngine";
import type { OperationalContext } from "./types";

const sampleContext: OperationalContext = {
  outletName: "Outlet Uji Privacy",
  todayStr: "2026-11-26",
  ordersTodayCount: 4,
  revenueToday: 120000,
  processCount: 2,
  readyCount: 1,
  completedCount: 1,
  unpaidCount: 0,
};

describe("Cleanique AI knowledge & cloud privacy", () => {
  it("buildCloudInput mengklasifikasikan topik langganan/QRIS tanpa membocorkan PII", () => {
    const payload = buildCloudInput(
      "Bagaimana cara perpanjang Paket Pro dan bayar QRIS untuk Outlet Uji Privacy 08123456789 budi@example.com?",
      {
        ...sampleContext,
        outletName: "SECRET OUTLET NAME",
        superadminStats: { usersList: [{ email: "secret@example.com", name: "SECRET" }] } as any,
      },
      "tenant_owner",
    );

    const serialized = JSON.stringify(payload);
    expect(payload.message).toContain("Paket Pro");
    expect(payload.message).toContain("QRIS");
    expect(payload.systemPrompt).toContain("QRIS Saurus");
    expect(payload.systemPrompt).toContain("[ACTION:NAVIGATE:subscription]");
    expect(payload.systemPrompt).toContain("Paket Premium (Segera Hadir / Coming Soon)");
    for (const secret of ["SECRET OUTLET NAME", "08123456789", "budi@example.com", "secret@example.com", "usersList"]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("localKnowledgeEngine Owner: panduan langganan dan keuangan sesuai rute terbaru", () => {
    const subReply = generateLocalFallbackReply("Bagaimana cara perpanjang langganan lewat QRIS?", sampleContext, "tenant_owner");
    expect(subReply).toContain("Status Langganan");
    expect(subReply).toContain("Rp 60.000");
    expect(subReply).toContain("QRIS Dinamis");
    expect(subReply).toContain("24 jam");
    expect(subReply).toContain("Batalkan tagihan ini");
    expect(subReply).toContain("[ACTION:NAVIGATE:subscription]");

    const financeReply = generateLocalFallbackReply("Bagaimana cara memakai menu buku kas dan laporan?", sampleContext, "tenant_owner");
    expect(financeReply).toContain("Keuangan & Laporan");
    expect(financeReply).toContain("[ACTION:NAVIGATE:finance]");

    const premiumReply = generateLocalFallbackReply("Cara tambah kasir dan pakai printer thermal bluetooth", sampleContext, "tenant_owner");
    expect(premiumReply).toContain("Coming Soon");
  });

  it("localKnowledgeEngine Superadmin: menjelaskan Arus Kas & Setting Platform terbaru", () => {
    const adminInvReply = generateLocalFallbackReply("Cara verifikasi invoice langganan dan tinjau aktivasi", sampleContext, "superadmin");
    expect(adminInvReply).toContain("Arus Kas & Rekap Langganan");
    expect(adminInvReply).toContain("Tinjau Aktivasi");
    expect(adminInvReply).toContain("Buka 24 Jam");
    expect(adminInvReply).toContain("Catat Mutasi");
    expect(adminInvReply).toContain("[ACTION:NAVIGATE:invoices]");

    const platformQris = generateLocalFallbackReply("Bagaimana mengatur rekening dan QRIS Saurus pusat?", sampleContext, "superadmin");
    expect(platformQris).toContain("Setting Platform");
    expect(platformQris).toContain("QRIS Saurus");
    expect(platformQris).toContain("[ACTION:NAVIGATE:settings_platform]");
  });

  it("buildCloudInput meneruskan pertanyaan & riwayat asli ke LLM dengan knowledge kontekstual tanpa membocorkan PII", () => {
    const payload = buildCloudInput(
      "Kenapa pemakaian deterjen di Outlet Uji Privacy minggu ini boros? Hitung juga 1 + 3 berapa ya",
      {
        ...sampleContext,
        outletName: "OUTLET RAHASIA 99",
        businessHealth: {
          healthScore: 82,
          ratingText: "Cukup Sehat",
          totalWashKg: 210,
          monthlyRevenue: 2400000,
          monthlyExpense: 1800000,
          monthlyNetProfit: 600000,
          netMarginPct: 25,
          chemicalRatioPct: 16,
          materials: [
            {
              name: "Deterjen Cair",
              estimatedQty: 6.3,
              unitLabel: "liter",
              estimatedCost: 150000,
              actualCost: 220000,
              statusText: "Melebihi batas SOP",
            },
          ],
          rent: { hasRent: false, remainingMonths: 0, endDate: null, monthlyAmortization: 0 },
          recommendations: ["Evaluasi takaran deterjen per kg cucian"],
        },
      },
      "tenant_owner",
      [
        { role: "user", content: "Halo, hubungi OUTLET RAHASIA 99 via 081234567890" },
        { role: "model", content: "Baik, silakan ceritakan kendala operasionalnya." },
      ]
    );

    expect(payload.message).toContain("1 + 3");
    expect(payload.message).toContain("deterjen");
    expect(payload.systemPrompt).toContain("Deterjen Cair");
    expect(payload.systemPrompt).toContain("Melebihi batas SOP");
    expect(payload.history).toHaveLength(2);
    expect(payload.history[0].content).not.toContain("OUTLET RAHASIA 99");
    expect(payload.history[0].content).not.toContain("081234567890");
    expect(JSON.stringify(payload)).not.toContain("OUTLET RAHASIA 99");
  });
});
