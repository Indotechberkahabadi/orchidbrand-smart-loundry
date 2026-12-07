import React, { useState, useEffect } from "react";
import { AlertTriangle, Clock, Gift, ArrowRight, X } from "lucide-react";
import { TabType } from "../../../types";

interface TrialBannerProps {
  userId?: string;
  isTrial: boolean;
  isExpired?: boolean;
  daysRemaining: number;
  subscriptionUntil?: string | null;
  setActiveTab: (tab: TabType) => void;
}

export const TrialBanner: React.FC<TrialBannerProps> = ({
  userId,
  isTrial,
  isExpired,
  daysRemaining,
  subscriptionUntil,
  setActiveTab,
}) => {
  const [isDismissed, setIsDismissed] = useState<boolean>(true);

  useEffect(() => {
    if (!userId) {
      setIsDismissed(false);
      return;
    }
    const storageKey = `cleanique_trial_banner_dismissed_${userId}`;
    const dismissedUntil = localStorage.getItem(storageKey);
    if (dismissedUntil && Date.now() < Number(dismissedUntil)) {
      setIsDismissed(true);
    } else {
      setIsDismissed(false);
    }
  }, [userId]);

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (userId) {
      const storageKey = `cleanique_trial_banner_dismissed_${userId}`;
      const expireTime = Date.now() + 24 * 60 * 60 * 1000; // Sembunyikan 24 jam
      localStorage.setItem(storageKey, String(expireTime));
    }
    setIsDismissed(true);
  };

  const effectiveExpired = isExpired ?? daysRemaining < 0;
  const expiresToday = !effectiveExpired && daysRemaining === 0;
  const isUrgent = !effectiveExpired && daysRemaining <= 2;

  // Jangan tampilkan jika sudah ditutup dalam 24 jam terakhir
  if (isDismissed) return null;

  // Hanya tampilkan jika sudah kedaluwarsa, status trial, ATAU sisa hari <= 3
  if (!effectiveExpired && !isTrial && daysRemaining > 3) return null;

  const bannerTone = effectiveExpired
    ? "bg-rose-700 text-white"
    : isUrgent
    ? "bg-amber-700 text-white"
    : "bg-blue-700 text-white";

  const ctaTone = effectiveExpired
    ? "text-rose-800"
    : isUrgent
    ? "text-amber-900"
    : "text-blue-800";

  return (
    <div
      role="region"
      aria-label="Peringatan masa aktif langganan"
      className={`w-full shadow-xs ${bannerTone}`}
    >
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-2 text-xs font-semibold sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {effectiveExpired || expiresToday ? (
            <AlertTriangle aria-hidden="true" className="w-4 h-4 shrink-0" />
          ) : isTrial ? (
            <Gift aria-hidden="true" className="w-4 h-4 shrink-0" />
          ) : (
            <Clock aria-hidden="true" className="w-4 h-4 shrink-0" />
          )}

          <span className="leading-snug">
            {effectiveExpired ? (
              <>
                <strong>Masa aktif telah berakhir.</strong> Segera perpanjang langganan agar operasional kasir tetap berjalan lancar.
              </>
            ) : expiresToday ? (
              <>
                <strong>Masa aktif berakhir hari ini.</strong> Perpanjang sekarang agar operasional kasir tidak terhenti.
              </>
            ) : isTrial ? (
              <>
                <strong>Masa Trial Gratis:</strong> Tersisa{" "}
                <span className="underline font-bold">{daysRemaining} hari lagi</span>
                {subscriptionUntil ? ` (hingga ${subscriptionUntil})` : ""}.
              </>
            ) : (
              <>
                <strong>Peringatan Masa Aktif:</strong> Langganan Anda berakhir dalam {daysRemaining} hari.
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("subscription")}
            className={`inline-flex min-h-8 items-center gap-1 rounded-lg bg-white hover:bg-white/90 px-3 text-xs font-semibold transition cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${ctaTone}`}
          >
            <span>Perpanjang Sekarang</span>
            <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            className="inline-flex size-8 items-center justify-center rounded-lg bg-black/15 hover:bg-black/30 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white transition cursor-pointer"
            title="Tutup pengingat selama 24 jam"
            aria-label="Tutup pengingat"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
