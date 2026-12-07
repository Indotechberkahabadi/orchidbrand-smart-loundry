import React from "react";
import {
  ArrowRight,
  User,
  Copy,
  Check,
  Sparkles,
  RotateCcw,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { ActionItem, Message, getActionLabel } from "./aiAssistantData";
import { CleaniqueMascotAvatar } from "./CleaniqueMascot";

interface MessageBubbleProps {
  msg: Message;
  currentUserRole: string;
  copiedActionKey: string | null;
  pendingPromoKey: string | null;
  creatingPromoKey: string | null;
  onExecuteAction: (action: ActionItem, msgId: string, actIdx: number) => void;
  onConfirmPromoService: (action: ActionItem, msgId: string, actIdx: number) => void;
  onCancelPromoConfirm: () => void;
  onRetry?: (prompt: string) => void;
  disabled?: boolean;
  isExpanded?: boolean;
}

function renderInlineStyles(text: string, isUser: boolean, isExpanded = false): React.ReactNode[] {
  const parts = text.split(/(\*\*.*?\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong
          key={i}
          className={`font-semibold ${isUser ? "text-white" : "text-slate-900"}`}
        >
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={i}
          className={`px-1 py-0.5 rounded font-mono ${
            isExpanded ? "text-xs" : "text-[11px]"
          } ${
            isUser
              ? "bg-white/20 text-white"
              : "bg-slate-200/80 text-slate-900"
          }`}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    // Single-asterisk *italic*
    const italicParts = part.split(/(\*[^*]+\*)/g);
    if (italicParts.length > 1) {
      return italicParts.map((sub, j) => {
        if (sub.startsWith("*") && sub.endsWith("*") && sub.length > 2) {
          return (
            <em key={`${i}-${j}`} className={`italic ${isUser ? "text-blue-50" : "text-slate-700"}`}>
              {sub.slice(1, -1)}
            </em>
          );
        }
        return sub;
      });
    }
    return part;
  });
}

function renderFormattedText(content: string, isUser: boolean, isExpanded = false): React.ReactNode {
  const lines = content.split("\n");
  return lines.map((line, idx) => {
    const trimmed = line.trim();

    if (trimmed.startsWith("# ")) {
      return (
        <h4
          key={idx}
          className={`font-bold mt-2.5 mb-1 ${isExpanded ? "text-base" : "text-[13px]"} ${
            isUser ? "text-white" : "text-slate-900"
          }`}
        >
          {renderInlineStyles(trimmed.substring(2), isUser, isExpanded)}
        </h4>
      );
    }
    if (trimmed.startsWith("## ")) {
      return (
        <h5
          key={idx}
          className={`font-bold mt-2 mb-1 ${isExpanded ? "text-sm" : "text-xs"} ${
            isUser ? "text-white" : "text-slate-900"
          }`}
        >
          {renderInlineStyles(trimmed.substring(3), isUser, isExpanded)}
        </h5>
      );
    }
    if (trimmed.startsWith("### ")) {
      return (
        <h6
          key={idx}
          className={`font-semibold mt-1.5 mb-0.5 ${isExpanded ? "text-sm" : "text-xs"} ${
            isUser ? "text-white" : "text-slate-900"
          }`}
        >
          {renderInlineStyles(trimmed.substring(4), isUser, isExpanded)}
        </h6>
      );
    }
    if (trimmed.startsWith("• ") || trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      return (
        <div key={idx} className="flex items-start gap-1.5 my-0.5 ml-1.5">
          <span className={`${isUser ? "text-blue-100" : "text-blue-600"} font-bold shrink-0`}>•</span>
          <span>{renderInlineStyles(trimmed.substring(2), isUser, isExpanded)}</span>
        </div>
      );
    }
    if (/^\d+\.\s/.test(trimmed)) {
      const match = trimmed.match(/^(\d+\.)\s(.*)/);
      if (match) {
        return (
          <div key={idx} className="flex items-start gap-1.5 my-0.5 ml-1.5">
            <span className={`${isUser ? "text-blue-100" : "text-blue-700"} font-semibold shrink-0 tabular-nums`}>
              {match[1]}
            </span>
            <span>{renderInlineStyles(match[2], isUser, isExpanded)}</span>
          </div>
        );
      }
    }
    if (!trimmed) {
      return <div key={idx} className="h-1.5" />;
    }
    return (
      <p key={idx} className="my-0.5 leading-relaxed">
        {renderInlineStyles(line, isUser, isExpanded)}
      </p>
    );
  });
}

export const MessageBubble = React.memo<MessageBubbleProps>(({
  msg,
  currentUserRole,
  copiedActionKey,
  pendingPromoKey,
  creatingPromoKey,
  onExecuteAction,
  onConfirmPromoService,
  onCancelPromoConfirm,
  onRetry,
  disabled = false,
  isExpanded = false,
}) => {
  const isUser = msg.role === "user";

  return (
    <div className={`flex items-start ${isExpanded ? "gap-3" : "gap-2"} ${isUser ? "flex-row-reverse" : "flex-row"}`}>
      {isUser ? (
        <div
          className={`${
            isExpanded ? "w-8 h-8" : "w-7 h-7"
          } rounded-full flex items-center justify-center shrink-0 bg-slate-700 text-white shadow-sm mt-0.5`}
        >
          <User className={isExpanded ? "w-4 h-4" : "w-3.5 h-3.5"} />
        </div>
      ) : (
        <div
          className={`${
            isExpanded ? "w-8 h-8" : "w-7 h-7"
          } rounded-full flex items-center justify-center shrink-0 bg-blue-50 border border-blue-200 shadow-sm mt-0.5`}
        >
          <CleaniqueMascotAvatar size={isExpanded ? 24 : 22} mood={msg.isError ? "error" : "idle"} />
        </div>
      )}

      <div
        className={`flex flex-col ${isUser ? "items-end" : "items-start"} ${
          isExpanded ? (isUser ? "max-w-[75%]" : "max-w-[85%]") : "max-w-[85%]"
        } min-w-0`}
      >
        <div
          className={`rounded-2xl shadow-sm break-words w-full ${
            isExpanded ? "px-4 py-3 text-sm" : "px-3.5 py-2.5 text-xs"
          } ${
            isUser
              ? "bg-blue-600 text-white rounded-tr-sm"
              : msg.isError
              ? "bg-rose-50 text-rose-900 rounded-tl-sm border border-rose-200"
              : "bg-slate-100 text-slate-800 rounded-tl-sm border border-slate-200/80"
          }`}
        >
          {msg.isError && (
            <div className="flex items-center gap-1.5 text-rose-700 font-semibold mb-1 text-[11px]">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Gagal Memuat Jawaban</span>
            </div>
          )}

          {renderFormattedText(msg.cleanContent, isUser, isExpanded)}

          {msg.isError && msg.retryPrompt && onRetry && (
            <div className="mt-2 pt-2 border-t border-rose-200">
              <button
                type="button"
                onClick={() => onRetry(msg.retryPrompt!)}
                disabled={disabled}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white hover:bg-rose-100 text-rose-700 border border-rose-300 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Coba Lagi</span>
              </button>
            </div>
          )}

          {/* Interactive Action Buttons */}
          {msg.actions && msg.actions.length > 0 && (
            <div className="mt-2.5 pt-2 border-t border-slate-200/80 flex flex-col gap-1.5">
              <div className="flex flex-wrap gap-1.5">
                {msg.actions.map((act, actIdx) => {
                  const actionKey = `${msg.id}-${actIdx}`;
                  const label = getActionLabel(act, currentUserRole);
                  const isCopy = act.type === "COPY_PROMO_WA";
                  const isCreatePromo = act.type === "CREATE_PROMO_SERVICE";
                  const isCopied = isCopy && copiedActionKey === act.payload?.text?.slice(0, 20);
                  const isCreating = isCreatePromo && creatingPromoKey === actionKey;

                  return (
                    <button
                      key={actIdx}
                      type="button"
                      onClick={() => onExecuteAction(act, msg.id, actIdx)}
                      disabled={isCreating}
                      className={`inline-flex items-center gap-1.5 rounded-lg font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                        isExpanded ? "px-3.5 py-2 text-xs" : "px-3 py-1.5 text-[11px]"
                      } ${
                        isCopy
                          ? isCopied
                            ? "bg-emerald-600 text-white border border-emerald-700 shadow-sm"
                            : "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200"
                          : isCreatePromo
                          ? "bg-orchid-50 hover:bg-orchid-100 text-orchid-800 border border-orchid-200 shadow-sm"
                          : "bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200"
                      }`}
                    >
                      {isCreating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isCopy ? (
                        isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />
                      ) : isCreatePromo ? (
                        <Sparkles className="w-3.5 h-3.5 text-orchid-700" />
                      ) : (
                        <ArrowRight className="w-3 h-3 text-blue-600" />
                      )}
                      <span>
                        {isCreating
                          ? "Menyimpan..."
                          : isCopied
                          ? "Tersalin ke Clipboard!"
                          : label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Inline Confirmation Preview for CREATE_PROMO_SERVICE */}
              {msg.actions.map((act, actIdx) => {
                const actionKey = `${msg.id}-${actIdx}`;
                if (act.type !== "CREATE_PROMO_SERVICE" || pendingPromoKey !== actionKey) {
                  return null;
                }
                const payload = act.payload || {};
                const minOrder = payload.unit === "kg" ? 3 : 1;
                return (
                  <div
                    key={`confirm-${actIdx}`}
                    className="mt-1 p-2.5 rounded-xl bg-white border border-orchid-200 shadow-sm text-[11px] text-slate-700 space-y-1.5"
                  >
                    <p className="font-semibold text-slate-900">
                      Konfirmasi Tambah ke Master Layanan:
                    </p>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px]">
                      <span className="text-slate-500">Nama:</span>
                      <span className="font-medium text-slate-900 truncate">{payload.name}</span>
                      <span className="text-slate-500">Tarif:</span>
                      <span className="font-medium text-slate-900 tabular-nums">
                        Rp {Number(payload.price || 0).toLocaleString("id-ID")} / {payload.unit || "kg"}
                      </span>
                      <span className="text-slate-500">Min. Order & SLA:</span>
                      <span className="font-medium text-slate-900 tabular-nums">
                        {minOrder} {payload.unit || "kg"} · {payload.durationHours || 48} jam
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onConfirmPromoService(act, msg.id, actIdx)}
                        disabled={creatingPromoKey === actionKey}
                        className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Simpan Layanan
                      </button>
                      <button
                        type="button"
                        onClick={onCancelPromoConfirm}
                        className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <span className="text-[11px] text-slate-500 mt-1 px-1 tabular-nums">
          {msg.time}
        </span>
      </div>
    </div>
  );
});

MessageBubble.displayName = "MessageBubble";
