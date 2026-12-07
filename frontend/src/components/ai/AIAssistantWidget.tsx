import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import {
  X,
  Send,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Info,
  Maximize2,
  Minimize2,
  HelpCircle,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Square,
} from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { api } from "../../utils/api";
import { TabType } from "../../types";
import {
  ActionItem,
  ActionNotice,
  AIAssistantWidgetProps,
  Message,
  PromptCategory,
  PromptCategoryDef,
  QuickPrompt,
  ROLE_QUICK_PROMPTS,
  RoleAccessResult,
  canRoleAccessAction,
  getActionLabel,
  getActionNoticeText,
  getActiveTabContextTip,
  getRoleQuickPrompts,
  getWelcomeConfig,
  parseActionTags,
} from "./aiAssistantData";
import {
  createDockPlacement,
  DockPosition,
  getDockInsets,
  getFloatingPanelRect,
  loadSavedDockPlacement,
  saveDockPlacement,
} from "./aiDocking";
import {
  CleaniqueMascotAvatar,
  CleaniqueMascotTrigger,
  MASCOT_SIZE,
} from "./CleaniqueMascot";
import { MessageBubble } from "./MessageBubble";

export {
  ROLE_QUICK_PROMPTS,
  getRoleQuickPrompts,
  getActionNoticeText,
  canRoleAccessAction,
  getActionLabel,
};
export type {
  ActionItem,
  Message,
  AIAssistantWidgetProps,
  PromptCategory,
  QuickPrompt,
  PromptCategoryDef,
  RoleAccessResult,
};

function getSessionStorageKey(role: string): string {
  return `cleanique_ai_session_${(role || "staff").toLowerCase()}`;
}

function createWelcomeMessage(role: string): Message {
  const { text, actions } = getWelcomeConfig(role);
  const parsed = parseActionTags(text);
  return {
    id: `welcome-${Date.now()}`,
    role: "assistant",
    content: text,
    cleanContent: parsed.cleanContent,
    actions,
    time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
  };
}

function loadSessionMessages(role: string): Message[] {
  try {
    const raw = sessionStorage.getItem(getSessionStorageKey(role));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return [createWelcomeMessage(role)];
}

export const AIAssistantWidget: React.FC<AIAssistantWidgetProps> = ({
  activeTab,
  setActiveTab,
  currentUserRole = "staff",
  desktopSidebarWidth = 0,
  onOpenWhatsAppModal,
  onOpenOpenShiftModal,
  onOpenCloseShiftModal,
  onOpenExpenseModal,
  onOpenTutorialModal,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [dock, setDock] = useState(loadSavedDockPlacement);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? (window.visualViewport?.height ?? window.innerHeight) : 800,
  }));
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  const [inputMessage, setInputMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<PromptCategory>("all");
  const [showAllTopics, setShowAllTopics] = useState(false);
  const [topicsExpanded, setTopicsExpanded] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);

  const [actionNotice, setActionNotice] = useState<ActionNotice | null>(null);
  const [copiedActionKey, setCopiedActionKey] = useState<string | null>(null);
  const [pendingPromoConfirm, setPendingPromoConfirm] = useState<{
    key: string;
  } | null>(null);
  const [creatingPromoKey, setCreatingPromoKey] = useState<string | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const wasOpenRef = useRef(false);

  const normRole = (currentUserRole || "staff").toLowerCase();
  const isStaff = normRole === "staff" || normRole === "kasir" || normRole === "cashier";
  const isMarketing = normRole === "marketing";
  const isSuperAdmin = normRole === "superadmin";

  const [messages, setMessages] = useState<Message[]>(() => loadSessionMessages(normRole));

  const showNotice = useCallback((type: ActionNotice["type"], text: string, durationMs = 3200) => {
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
    }
    setActionNotice({ type, text });
    noticeTimerRef.current = window.setTimeout(() => {
      setActionNotice(null);
      noticeTimerRef.current = null;
    }, durationMs);
  }, []);

  // Cleanup active timers & in-flight requests on unmount
  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      abortControllerRef.current?.abort();
    };
  }, []);

  // Viewport resize & online/offline listeners
  useEffect(() => {
    const handleResize = () => {
      const visibleViewport = window.visualViewport;
      const height = visibleViewport?.scale === 1 ? visibleViewport.height : window.innerHeight;
      setViewport({ width: window.innerWidth, height });
    };
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("resize", handleResize);
    window.visualViewport?.addEventListener("resize", handleResize);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.visualViewport?.removeEventListener("resize", handleResize);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Global keyboard shortcuts: Ctrl/Cmd+K to toggle, Esc to close
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === "Escape" && isOpen) {
        e.preventDefault();
        setIsOpen(false);
        setIsExpanded(false);
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isExpanded) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, isExpanded]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    const maxHeight = isExpanded ? 144 : 96;
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
  }, [inputMessage, isExpanded, isOpen]);

  // Keep the destination visible when the user moves to another page.
  useEffect(() => {
    setIsExpanded(false);
  }, [activeTab]);

  // Reload role-scoped messages when role changes
  useEffect(() => {
    setMessages(loadSessionMessages(normRole));
    setConfirmClear(false);
    setPendingPromoConfirm(null);
  }, [normRole]);

  // Persist session messages
  useEffect(() => {
    try {
      sessionStorage.setItem(getSessionStorageKey(normRole), JSON.stringify(messages.slice(-30)));
    } catch {
      // ignore storage errors
    }
  }, [messages, normRole]);

  // Auto-collapse topic bar after user sends their first message (progressive disclosure)
  useEffect(() => {
    const hasUserMessage = messages.some((m) => m.role === "user");
    setTopicsExpanded(!hasUserMessage);
  }, [messages]);

  // Focus composer only on open transition, and restore focus to mascot trigger on close
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 60);
      wasOpenRef.current = true;
      return () => window.clearTimeout(t);
    }
    if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      triggerRef.current?.focus();
    }
  }, [isOpen]);

  // Start the welcome message at the top and follow the latest reply during a conversation.
  useEffect(() => {
    const thread = messagesScrollRef.current;
    if (!isOpen || !thread) return;
    const hasConversation = messages.length > 1 || loading;
    thread.scrollTo({
      top: hasConversation ? thread.scrollHeight : 0,
      behavior: hasConversation && !prefersReducedMotion ? "smooth" : "instant",
    });
  }, [isOpen, messages.length, loading, prefersReducedMotion]);

  const handleDockChange = useCallback((next: DockPosition) => {
    setDock(createDockPlacement(next));
  }, []);

  useEffect(() => {
    saveDockPlacement(dock);
  }, [dock]);

  const handleExecuteAction = useCallback(
    async (action: ActionItem, msgId: string, actIdx: number) => {
      const access = canRoleAccessAction(normRole, action);
      if (!access.allowed) {
        showNotice("error", access.reason || "Akses ditolak: Menu ini tidak tersedia untuk peran Anda.");
        return;
      }

      if (action.type === "COPY_PROMO_WA") {
        const waText = action.payload?.text;
        if (waText) {
          try {
            await navigator.clipboard.writeText(waText);
            setCopiedActionKey(waText.slice(0, 20));
            showNotice("success", "Draf pesan WhatsApp promosi berhasil disalin ke clipboard.");
            window.setTimeout(() => setCopiedActionKey(null), 3000);
          } catch {
            showNotice("error", "Gagal menyalin ke clipboard. Periksa izin browser Anda.");
          }
        }
        return;
      }

      if (action.type === "CREATE_PROMO_SERVICE") {
        if (!action.payload?.name) return;
        setPendingPromoConfirm({ key: `${msgId}-${actIdx}` });
        return;
      }

      if (action.type === "NAVIGATE") {
        const destination = access.mappedTarget || (action.target as TabType);
        if (setActiveTab) {
          setActiveTab(destination);
          setIsExpanded(false);
          showNotice("success", access.noticeText || `Membuka menu ${destination}...`, 2400);
        }
      } else if (action.type === "OPEN_MODAL") {
        if (action.target === "whatsapp") onOpenWhatsAppModal?.();
        else if (action.target === "open_shift") onOpenOpenShiftModal?.();
        else if (action.target === "close_shift") onOpenCloseShiftModal?.();
        else if (action.target === "expense") onOpenExpenseModal?.("expense");
        else if (action.target === "tutorial") onOpenTutorialModal?.();
        showNotice("success", access.noticeText || `Membuka ${action.target}...`, 2400);
      }
    },
    [
      normRole,
      showNotice,
      setActiveTab,
      onOpenWhatsAppModal,
      onOpenOpenShiftModal,
      onOpenCloseShiftModal,
      onOpenExpenseModal,
      onOpenTutorialModal,
    ]
  );

  const handleConfirmPromoService = useCallback(
    async (action: ActionItem, msgId: string, actIdx: number) => {
      const payload = action.payload;
      if (!payload?.name) return;
      const key = `${msgId}-${actIdx}`;
      setCreatingPromoKey(key);

      try {
        const json = await api.post<{ success: boolean; message?: string }>("/api/services", {
          name: payload.name,
          unit: payload.unit || "kg",
          pricePerUnit: payload.price || 0,
          minOrder: payload.unit === "kg" ? 3 : 1,
          durationHours: payload.durationHours || 48,
          status: "active",
        });

        if (json.success) {
          setPendingPromoConfirm(null);
          showNotice("success", `Paket promo "${payload.name}" berhasil ditambahkan ke Master Layanan.`, 3800);
          setActiveTab?.("services");
        } else {
          showNotice("error", `Gagal menambahkan layanan promo: ${json.message || "Terjadi kesalahan"}`, 4200);
        }
      } catch (err: any) {
        showNotice("error", `Gagal menambahkan layanan promo: ${err.message || "Masalah jaringan"}`, 4200);
      } finally {
        setCreatingPromoKey(null);
      }
    },
    [showNotice, setActiveTab]
  );

  const handleCancelPromoConfirm = useCallback(() => {
    setPendingPromoConfirm(null);
  }, []);

  const handleSendMessage = useCallback(
    async (textToSend?: string) => {
      const text = (textToSend ?? inputMessage).trim();
      if (!text || loading) return;

      const userMsg: Message = {
        id: `msg-${Date.now()}`,
        role: "user",
        content: text,
        cleanContent: text,
        time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      };

      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        content: m.content,
      }));

      setMessages((prev) => [...prev, userMsg]);
      if (!textToSend) setInputMessage("");
      setLoading(true);
      setConfirmClear(false);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const res = await api.post<{
          success: boolean;
          message?: string;
          data?: {
            reply: string;
            model: string;
          };
        }>(
          "/api/ai/chat",
          {
            message: text,
            history: historyPayload,
          },
          { signal: controller.signal }
        );

        if (res.success && res.data) {
          const parsed = parseActionTags(res.data.reply);
          const aiMsg: Message = {
            id: `msg-${Date.now() + 1}`,
            role: "assistant",
            content: res.data.reply,
            cleanContent: parsed.cleanContent,
            actions: parsed.actions,
            time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
            model: res.data.model,
          };
          setMessages((prev) => [...prev, aiMsg]);
        } else {
          const errorContent = res.message || "Gagal mendapatkan respon AI.";
          setMessages((prev) => [
            ...prev,
            {
              id: `msg-${Date.now() + 1}`,
              role: "assistant",
              content: errorContent,
              cleanContent: errorContent,
              time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
              isError: true,
              retryPrompt: text,
            },
          ]);
        }
      } catch (err: any) {
        if (err?.name === "AbortError") {
          setMessages((prev) => [
            ...prev,
            {
              id: `msg-${Date.now() + 1}`,
              role: "assistant",
              content: "Permintaan dihentikan oleh pengguna.",
              cleanContent: "Permintaan dihentikan. Anda dapat mengirim ulang atau menulis pertanyaan baru.",
              time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
              isError: true,
              retryPrompt: text,
            },
          ]);
        } else {
          const errorContent = `Koneksi gagal: ${err?.message || "Terjadi kesalahan jaringan."}`;
          setMessages((prev) => [
            ...prev,
            {
              id: `msg-${Date.now() + 1}`,
              role: "assistant",
              content: errorContent,
              cleanContent: errorContent,
              time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
              isError: true,
              retryPrompt: text,
            },
          ]);
        }
      } finally {
        abortControllerRef.current = null;
        setLoading(false);
      }
    },
    [inputMessage, loading, messages]
  );

  const handleStopRequest = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const clearChat = () => {
    const fresh = [createWelcomeMessage(normRole)];
    setMessages(fresh);
    setConfirmClear(false);
    setPendingPromoConfirm(null);
    showNotice("info", "Percakapan dibersihkan.", 2000);
  };

  const { categories: availableCategories, prompts: allRolePrompts } = useMemo(() => {
    return getRoleQuickPrompts(normRole);
  }, [normRole]);

  useEffect(() => {
    if (!availableCategories.some((c) => c.id === selectedCategory)) {
      setSelectedCategory("all");
      setShowAllTopics(false);
    }
  }, [availableCategories, selectedCategory]);

  const roleFilteredPrompts = useMemo(() => {
    if (selectedCategory === "all") return allRolePrompts;
    return allRolePrompts.filter((p) => p.category === selectedCategory);
  }, [allRolePrompts, selectedCategory]);

  const visiblePrompts = showAllTopics ? roleFilteredPrompts : roleFilteredPrompts.slice(0, 4);
  const hasMorePrompts = roleFilteredPrompts.length > 4;

  const currentTabTip = useMemo(() => getActiveTabContextTip(normRole, activeTab), [normRole, activeTab]);

  const roleDisplayName = isSuperAdmin
    ? "Super Admin"
    : normRole === "owner" || normRole === "tenant_owner"
    ? "Owner"
    : isMarketing
    ? "Tim Marketing"
    : "Staf Kasir";

  const dockInsets = useMemo(() => getDockInsets(desktopSidebarWidth), [desktopSidebarWidth]);
  const panelRect = useMemo(
    () => getFloatingPanelRect(dock, viewport.width, viewport.height, isExpanded, MASCOT_SIZE, dockInsets),
    [dock, viewport.width, viewport.height, isExpanded, dockInsets]
  );

  const chatColumnWidth = isExpanded ? "mx-auto w-full max-w-4xl" : "w-full";

  return (
    <>
      <CleaniqueMascotTrigger
        dock={dock}
        onDockChange={handleDockChange}
        isOpen={isOpen}
        onToggleOpen={() => setIsOpen((prev) => !prev)}
        viewportWidth={viewport.width}
        viewportHeight={viewport.height}
        insets={dockInsets}
        panelRect={isOpen ? panelRect : undefined}
        isThinking={loading}
        tipLabel={currentTabTip?.label}
        triggerRef={triggerRef}
      />

      {/* Non-Blocking Floating AI Panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.section
            role="dialog"
            aria-modal={isExpanded}
            aria-labelledby="cleanique-ai-title"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 8 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            style={{
              left: `${panelRect.left}px`,
              top: `${panelRect.top}px`,
              width: `${panelRect.width}px`,
              height: `${panelRect.height}px`,
              transformOrigin: panelRect.transformOrigin,
            }}
            className={
              isExpanded
                ? "fixed z-[60] bg-white flex flex-col overflow-hidden"
                : "fixed z-50 bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
            }
          >
            {/* Header */}
            <header
              className={`${
                isExpanded ? "px-4 sm:px-6 lg:px-8 py-3" : "px-3.5 py-2.5"
              } bg-blue-700 text-white border-b border-blue-800 shrink-0`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`${
                      isExpanded ? "flex" : "hidden min-[380px]:flex"
                    } size-8 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/15`}
                  >
                    <CleaniqueMascotAvatar size={26} mood={loading ? "thinking" : "open"} />
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="cleanique-ai-title"
                      className={`${isExpanded ? "text-sm" : "text-xs"} font-bold tracking-wide truncate`}
                    >
                      Asisten AI<span className={isExpanded ? "" : "sr-only min-[380px]:not-sr-only"}> Cleanique</span>
                    </h3>
                    <p className="truncate text-[11px] text-blue-100">
                      <span className="hidden sm:inline">Panduan {isStaff ? "Kasir & Shift" : "Operasional"} · </span>
                      <span className="font-semibold text-white">{roleDisplayName}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {isExpanded && (
                    <span className="hidden lg:inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white mr-1">
                      <span
                        className={`inline-block w-1.5 h-1.5 rounded-full ${
                          isOnline ? "bg-emerald-300" : "bg-rose-300"
                        }`}
                      />
                      {isOnline ? "Online" : "Offline"}
                    </span>
                  )}

                  {onOpenTutorialModal && (
                    <button
                      type="button"
                      onClick={onOpenTutorialModal}
                      className="inline-flex size-9 items-center justify-center rounded-lg text-blue-100 hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white transition-colors cursor-pointer"
                      title="Buka Panduan & Tutorial"
                      aria-label="Buka Panduan & Tutorial"
                    >
                      <HelpCircle className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsExpanded((prev) => !prev)}
                    className={`inline-flex items-center justify-center rounded-lg text-blue-100 hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white transition-colors cursor-pointer ${
                      isExpanded ? "h-9 px-2 md:px-2.5 gap-1.5" : "size-9"
                    }`}
                    title={isExpanded ? "Perkecil ke Panel Mengambang" : "Perluas ke Layar Penuh"}
                    aria-label={isExpanded ? "Perkecil ke Panel Mengambang" : "Perluas ke Layar Penuh"}
                  >
                    {isExpanded ? (
                      <>
                        <Minimize2 className="w-4 h-4 shrink-0" />
                        <span className="hidden md:inline text-xs font-medium">Perkecil</span>
                      </>
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </button>

                  {confirmClear ? (
                    <div className="flex items-center gap-1 bg-white/15 rounded-lg px-1.5 py-0.5">
                      <button
                        type="button"
                        onClick={clearChat}
                        className="px-1.5 py-0.5 text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded cursor-pointer"
                      >
                        Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="px-1.5 py-0.5 text-[11px] text-blue-100 hover:text-white cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="px-2 py-1 text-[11px] font-medium text-blue-100 hover:text-white hover:bg-white/15 rounded-lg transition-colors cursor-pointer"
                      title="Bersihkan Percakapan"
                    >
                      Hapus
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      setIsExpanded(false);
                    }}
                    className="inline-flex size-9 items-center justify-center rounded-lg text-blue-100 hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white transition-colors cursor-pointer"
                    title="Tutup Panel (Esc)"
                    aria-label="Tutup Panel"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </header>

            {/* Responsive Workspace Body */}
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
              {/* Desktop Left Rail in Full-Page Mode */}
              {isExpanded && (
                <aside
                  aria-label="Konteks dan topik cepat"
                  className="hidden lg:flex lg:w-80 xl:w-96 shrink-0 flex-col border-r border-slate-200 bg-slate-50/80 min-h-0"
                >
                  {currentTabTip && (
                    <div className="p-4 border-b border-slate-200/80 shrink-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                        Konteks Halaman
                      </p>
                      <button
                        type="button"
                        onClick={() => handleSendMessage(currentTabTip.query)}
                        disabled={loading}
                        className="w-full text-left px-3 py-2.5 rounded-xl bg-white border border-blue-200 text-xs text-blue-800 flex items-center justify-between gap-2 hover:bg-blue-50 transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
                      >
                        <span className="font-medium leading-snug">
                          Tanya panduan {currentTabTip.label.toLocaleLowerCase("id-ID")}
                        </span>
                        <ArrowRight className="w-4 h-4 shrink-0 text-blue-600" />
                      </button>
                    </div>
                  )}

                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        <Sparkles className="w-4 h-4 text-blue-600" />
                        <span>Topik Cepat</span>
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                        {roleFilteredPrompts.length}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {availableCategories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          aria-pressed={selectedCategory === cat.id}
                          onClick={() => {
                            setSelectedCategory(cat.id);
                            setShowAllTopics(false);
                          }}
                          className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                            selectedCategory === cat.id
                              ? "bg-blue-600 text-white shadow-sm"
                              : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-1.5">
                      {roleFilteredPrompts.map((chip) => (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => handleSendMessage(chip.text)}
                          disabled={loading}
                          className="w-full text-left px-3 py-2.5 rounded-xl bg-white border border-slate-200/90 hover:border-blue-300 hover:bg-blue-50/60 text-xs font-medium text-slate-700 hover:text-blue-800 flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <span className="leading-snug">{chip.label}</span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="px-4 py-3 border-t border-slate-200/80 bg-white/70 text-[11px] text-slate-500 flex items-center justify-between shrink-0">
                    <span>Ctrl+K buka/tutup · Esc keluar</span>
                    <span
                      className={`font-medium flex items-center gap-1 ${
                        isOnline ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      <span
                        className={`inline-block w-1.5 h-1.5 rounded-full ${
                          isOnline ? "bg-emerald-600" : "bg-rose-600"
                        }`}
                      />
                      {isOnline ? "Online" : "Offline"}
                    </span>
                  </div>
                </aside>
              )}

              {/* Main Chat Column */}
              <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-white">
                {/* Compact Contextual Active Tab Chip */}
                {currentTabTip && (
                  <div
                    className={
                      isExpanded
                        ? "px-4 py-2 bg-blue-50/70 border-b border-blue-100 shrink-0 lg:hidden"
                        : "px-3 py-1.5 bg-blue-50/70 border-b border-blue-100 shrink-0"
                    }
                  >
                    <div className={chatColumnWidth}>
                      <button
                        type="button"
                        onClick={() => handleSendMessage(currentTabTip.query)}
                        disabled={loading}
                        className="w-full text-left px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-[11px] text-blue-800 flex items-center justify-between hover:bg-blue-50 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <span className="font-medium truncate">
                          Tanya panduan {currentTabTip.label.toLocaleLowerCase("id-ID")}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0 ml-1.5 text-blue-600" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Action Trigger Notice Banner (Strict Typed Status) */}
                {actionNotice && (
                  <div
                    role="status"
                    aria-live="polite"
                    className={`${
                      actionNotice.type === "error"
                        ? "bg-rose-600"
                        : actionNotice.type === "info"
                        ? "bg-slate-800"
                        : "bg-emerald-600"
                    } text-white text-[11px] font-medium py-1.5 px-3 shrink-0`}
                  >
                    <div className={`${chatColumnWidth} flex items-center gap-1.5`}>
                      {actionNotice.type === "error" ? (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      ) : actionNotice.type === "info" ? (
                        <Info className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{actionNotice.text}</span>
                    </div>
                  </div>
                )}

                {/* Messages Body */}
                <div
                  ref={messagesScrollRef}
                  className={`min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white ${
                    isExpanded ? "px-4 py-5 sm:px-6 lg:px-10 lg:py-6" : "p-3.5 sm:p-4"
                  }`}
                  aria-live="polite"
                  aria-relevant="additions"
                >
                  <div className={`${chatColumnWidth} ${isExpanded ? "space-y-4" : "space-y-3.5"}`}>
                    {messages.map((msg) => (
                      <MessageBubble
                        key={msg.id}
                        msg={msg}
                        currentUserRole={normRole}
                        copiedActionKey={copiedActionKey}
                        pendingPromoKey={pendingPromoConfirm?.key || null}
                        creatingPromoKey={creatingPromoKey}
                        onExecuteAction={handleExecuteAction}
                        onConfirmPromoService={handleConfirmPromoService}
                        onCancelPromoConfirm={handleCancelPromoConfirm}
                        onRetry={(prompt) => handleSendMessage(prompt)}
                        disabled={loading}
                        isExpanded={isExpanded}
                      />
                    ))}

                    {loading && (
                      <div className={`flex items-start ${isExpanded ? "gap-3" : "gap-2"}`}>
                        <div
                          className={`${
                            isExpanded ? "w-8 h-8" : "w-7 h-7"
                          } rounded-full bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 shadow-sm mt-0.5`}
                        >
                          <CleaniqueMascotAvatar size={isExpanded ? 24 : 22} mood="thinking" />
                        </div>
                        <div className="bg-slate-100 rounded-2xl rounded-tl-sm px-3.5 py-2.5 border border-slate-200/80 flex items-center gap-2 text-slate-600">
                          <div className="flex items-center gap-1" aria-hidden="true">
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse" />
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse [animation-delay:150ms]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse [animation-delay:300ms]" />
                          </div>
                          <span className={`${isExpanded ? "text-xs" : "text-[11px]"} font-medium`}>
                            Menyusun jawaban...
                          </span>
                          <button
                            type="button"
                            onClick={handleStopRequest}
                            className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 text-[10px] font-semibold cursor-pointer"
                            title="Hentikan respons"
                          >
                            <Square className="w-2.5 h-2.5 fill-current" />
                            <span>Hentikan</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Progressive Disclosure: Quick Topics Drawer (Expanded at welcome, collapsible mid-chat) */}
                <div
                  className={`${
                    isExpanded ? "lg:hidden " : ""
                  }border-t border-slate-200/80 bg-slate-50/90 shrink-0`}
                >
                  <div className={`${chatColumnWidth} flex items-center justify-between px-3 py-1.5`}>
                    <button
                      type="button"
                      onClick={() => setTopicsExpanded((prev) => !prev)}
                      aria-expanded={topicsExpanded}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 hover:text-blue-700 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                      <span>Topik Cepat</span>
                      {topicsExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                      ) : (
                        <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
                      )}
                    </button>

                    {topicsExpanded && hasMorePrompts && (
                      <button
                        type="button"
                        onClick={() => setShowAllTopics((prev) => !prev)}
                        className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                      >
                        {showAllTopics ? "Tampilkan ringkas" : `Lihat semua (${roleFilteredPrompts.length})`}
                      </button>
                    )}
                  </div>

                  {topicsExpanded && (
                    <div
                      className={`${chatColumnWidth} max-h-[min(13rem,25dvh)] space-y-2 overflow-y-auto overscroll-contain px-3 pb-2.5`}
                    >
                      {/* Category Filter Pills */}
                      <div className="flex flex-wrap gap-1 text-[11px]">
                        {availableCategories.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            aria-pressed={selectedCategory === cat.id}
                            onClick={() => {
                              setSelectedCategory(cat.id);
                              setShowAllTopics(false);
                            }}
                            className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                              selectedCategory === cat.id
                                ? "bg-blue-600 text-white shadow-sm"
                                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>

                      {/* Quick Prompt Chips (wrapped cleanly without mid-word clipping) */}
                      <div className="flex flex-wrap gap-1.5">
                        {visiblePrompts.map((chip) => (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => handleSendMessage(chip.text)}
                            disabled={loading}
                            className="px-2.5 py-1 text-[11px] font-medium bg-white text-slate-700 hover:bg-blue-50 hover:text-blue-800 border border-slate-200 rounded-full transition-colors disabled:opacity-50 cursor-pointer text-left"
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Input Composer */}
                <div
                  className={`${
                    isExpanded ? "px-4 py-3 sm:px-6 lg:px-10 lg:py-4" : "p-3"
                  } bg-white border-t border-slate-200/80 shrink-0`}
                >
                  <div className={chatColumnWidth}>
                    <div className="flex items-end gap-2 bg-slate-100 rounded-xl border border-slate-200 p-1.5 pl-3.5 focus-within:ring-2 focus-within:ring-blue-600 focus-within:border-transparent transition-all">
                      <textarea
                        ref={inputRef}
                        rows={1}
                        value={inputMessage}
                        onChange={(e) => setInputMessage(e.target.value)}
                        onKeyDown={handleKeyDown}
                        aria-label="Tulis pertanyaan untuk Asisten AI Cleanique"
                        placeholder="Tanyakan operasional cabang, kasir, atau noda..."
                        className={`flex-1 py-1.5 bg-transparent resize-none outline-none leading-relaxed ${
                          isExpanded ? "text-sm max-h-36" : "text-xs max-h-24"
                        } text-slate-900 placeholder:text-slate-500 overflow-y-auto`}
                      />
                      <button
                        type="button"
                        onClick={() => handleSendMessage()}
                        disabled={!inputMessage.trim() || loading}
                        className={`shrink-0 inline-flex items-center justify-center rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:hover:bg-blue-600 transition-colors cursor-pointer ${
                          isExpanded ? "size-9" : "p-2"
                        }`}
                        title="Kirim Pesan"
                        aria-label="Kirim Pesan"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="mt-1.5 flex items-center justify-end px-1 text-[11px] text-slate-500 sm:justify-between">
                      <span className="hidden sm:inline">Enter kirim · Shift+Enter baris baru · Esc tutup</span>
                      <span
                        className={`font-medium flex items-center gap-1 ${
                          isOnline ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        <span
                          className={`inline-block w-1.5 h-1.5 rounded-full ${
                            isOnline ? "bg-emerald-600" : "bg-rose-600"
                          }`}
                        />
                        {isOnline ? "Online" : "Offline"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
};
