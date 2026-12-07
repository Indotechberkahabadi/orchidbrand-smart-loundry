import React from "react";

interface RegisterPriceSummaryProps {
  basePrice: number;
  promotionAmount?: number;
  discountType?: "percent" | "fixed";
  discountValue?: number;
  trialDays: number | null;
}

export const RegisterPriceSummary: React.FC<RegisterPriceSummaryProps> = ({
  basePrice,
  promotionAmount = 0,
  discountType,
  discountValue = 0,
  trialDays,
}) => {
  const promoDiscount = Math.min(basePrice, Math.max(0, Math.round(promotionAmount)));
  const subtotal = Math.max(0, basePrice - promoDiscount);
  let discountAmount = 0;
  if (discountType === "percent" && discountValue > 0) {
    discountAmount = Math.round((subtotal * discountValue) / 100);
  } else if (discountType === "fixed" && discountValue > 0) {
    discountAmount = Math.min(subtotal, discountValue);
  }

  const finalPriceAfterTrial = Math.max(0, subtotal - discountAmount);
  const hasAnyDiscount = promoDiscount > 0 || discountAmount > 0;

  return (
    <div className="rounded-2xl border border-blue-200/90 bg-gradient-to-br from-blue-50/80 via-sky-50/50 to-indigo-50/30 p-4 sm:p-5 shadow-xs">
      {/* Badge Trial Gratis */}
      <div className="inline-flex items-center px-3 py-1 bg-blue-700 text-white text-xs font-bold rounded-full shadow-xs mb-3">
        <span>{trialDays !== null ? `Gratis ${trialDays} hari` : "Uji coba gratis"}</span>
      </div>

      <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
        Paket Pro
      </h3>
      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
        Kasir, nota WhatsApp, buku kas, dan Asisten AI untuk satu Cabang.
      </p>

      {/* Rincian Harga */}
      <div className="mt-4 pt-3.5 border-t border-slate-200/80 space-y-2 text-xs">
        <div className="flex justify-between items-center text-slate-600">
          <span>Biaya uji coba</span>
          <span className="font-bold text-blue-700 text-sm">
            Rp 0 (Gratis)
          </span>
        </div>

        <div className="flex justify-between items-center text-slate-600">
          <span>Biaya langganan normal</span>
          <span className={hasAnyDiscount ? "line-through text-slate-400" : "font-semibold text-slate-800"}>
            Rp {basePrice.toLocaleString("id-ID")}/30 hari
          </span>
        </div>

        {promoDiscount > 0 && (
          <div className="flex justify-between items-center text-emerald-800 font-semibold bg-emerald-50 px-2 py-1 rounded-lg">
            <span>Diskon Promo Paket</span>
            <span>- Rp {promoDiscount.toLocaleString("id-ID")}</span>
          </div>
        )}

        {discountAmount > 0 && (
          <div className="flex justify-between items-center text-blue-800 font-semibold bg-blue-100/70 px-2 py-1 rounded-lg">
            <span>Diskon Promo Referral</span>
            <span>- Rp {discountAmount.toLocaleString("id-ID")}</span>
          </div>
        )}

        <div className="pt-2.5 border-t border-slate-200/90 flex justify-between items-baseline">
          <div>
            <span className="text-xs font-semibold text-slate-700 block">
              Biaya setelah uji coba
            </span>
            <span className="text-[10px] text-slate-400">
              Tanpa kartu kredit
            </span>
          </div>
          <div className="text-right">
            <span className="text-lg sm:text-xl font-extrabold text-blue-700">
              Rp {finalPriceAfterTrial.toLocaleString("id-ID")}
            </span>
            <span className="text-xs text-slate-500 font-medium">/30 hari</span>
          </div>
        </div>
      </div>

    </div>
  );
};
