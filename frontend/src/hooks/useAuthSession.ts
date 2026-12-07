import { useState, useEffect } from "react";
import { User, Role, Tenant } from "../types";
import { useToast } from "../components/common/ToastContext";
import { useConfirm } from "../components/common/ConfirmContext";
import { authHeaders } from "../utils/api";

const LEGACY_AUTH_KEY = "cleanique_auth_user";
const API_BASE = "/api";

export function useAuthSession() {
  const toast = useToast();
  const confirm = useConfirm();

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authInitializing, setAuthInitializing] = useState<boolean>(true);
  const [currentUserRole, setCurrentUserRole] = useState<Role>("tenant_owner");
  const [tenantId, setTenantId] = useState<string>("tenant-01");

  useEffect(() => {
    localStorage.removeItem("cleanique_token");
    localStorage.removeItem(LEGACY_AUTH_KEY);
    const controller = new AbortController();
    fetch("/api/auth/me", { headers: authHeaders(), signal: controller.signal })
      .then(async (response) => {
        if (controller.signal.aborted) return;
        if (response.status === 401 || !response.ok) {
          setCurrentUser(null);
          return;
        }
        const result = await response.json();
        if (result.success && result.user && !controller.signal.aborted) {
          const u: User = result.user;
          setCurrentUser(u);
          setCurrentUserRole(u.role);
          if ((u.role === "tenant_owner" || u.role === "staff") && u.tenantId) {
            setTenantId(
              u.role === "tenant_owner"
                ? localStorage.getItem("cleanique_active_branch") || u.tenantId
                : u.tenantId
            );
          } else if (u.role === "superadmin") {
            setTenantId("all");
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setAuthInitializing(false);
      });
    return () => controller.abort();
  }, []);

  const handleLoginSuccess = (user: User) => {
    localStorage.removeItem(LEGACY_AUTH_KEY);
    toast.success("Login Berhasil", `Selamat datang kembali, ${user.name}!`);
    localStorage.removeItem("cleanique_active_branch");
    setCurrentUser(user);
    setCurrentUserRole(user.role);
    setAuthInitializing(false);
    if ((user.role === "tenant_owner" || user.role === "staff") && user.tenantId) {
      setTenantId(user.tenantId);
    } else if (user.role === "superadmin") {
      setTenantId("all");
    }
  };

  const handleLogout = async () => {
    const confirmed = await confirm({
      title: "Keluar dari Sistem?",
      description:
        "Apakah Anda yakin ingin keluar dari akun Laundry Cleanique? Anda perlu login kembali untuk mengakses data operasional.",
      confirmText: "Ya, Keluar",
      cancelText: "Tetap Masuk",
      variant: "warning",
    });

    if (!confirmed) return;

    toast.info("Mengeluarkan Akun...", "Mencabut sesi server.");
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: "POST",
        headers: authHeaders(),
        credentials: "include",
      });
    } catch (e) {
      console.warn("Gagal mencabut sesi di server, melanjutkan pembersihan sesi lokal:", e);
    }
    // Clear localStorage
    try {
      localStorage.removeItem(LEGACY_AUTH_KEY);
      localStorage.removeItem("cleanique_auth_tenant");
      Object.keys(localStorage).forEach((key) => {
        if (key.startsWith("cleanique_")) localStorage.removeItem(key);
      });
      setCurrentUser(null);
    } catch (e) {
      console.error(e);
    }
    setTimeout(() => {
      window.location.replace("/");
    }, 400);
  };

  const handleSelectTenant = (id: string, _tenants: Tenant[]) => {
    if (currentUserRole === "superadmin") {
      setTenantId("all");
      return;
    }
    if (currentUserRole === "staff") {
      // Staff locked to assigned branch
      return;
    }
    localStorage.setItem("cleanique_active_branch", id);
    setTenantId(id);
  };

  const refreshUserSession = async (): Promise<boolean> => {
    if (!currentUser) return false;
    try {
      const res = await fetch(`${API_BASE}/auth/me`, {
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok && data.success && data.user) {
        setCurrentUser(data.user);
        setCurrentUserRole(data.user.role);
        return !data.statusInfo?.isInactive;
      }
      return false;
    } catch (err) {
      console.error("Failed to refresh session:", err);
      return false;
    }
  };

  const markTutorialComplete = async () => {
    if (!currentUser) return;
    try {
      localStorage.setItem(`user_tutorial_done_${currentUser.id}`, "true");
      const updatedUser: User = { ...currentUser, tutorialCompleted: true };
      setCurrentUser(updatedUser);
      await fetch(`${API_BASE}/users/tutorial-complete`, {
        method: "POST",
        headers: authHeaders(),
      });
    } catch (e) {
      console.error("Gagal menyimpan status tutorial:", e);
    }
  };

  return {
    currentUser,
    authInitializing,
    setCurrentUser,
    currentUserRole,
    setCurrentUserRole,
    tenantId,
    setTenantId,
    handleLoginSuccess,
    handleLogout,
    handleSelectTenant,
    refreshUserSession,
    markTutorialComplete,
  };
}
