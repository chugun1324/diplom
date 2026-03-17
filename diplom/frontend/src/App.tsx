import { useEffect, useState, type ReactNode } from "react";
import { api } from "./api/client";
import { LoginPage } from "./pages/LoginPage";
import { ChatPage } from "./pages/ChatPage";
import { AdminPage } from "./pages/AdminPage";
import { CalendarPage } from "./pages/CalendarPage";
import { useAuthStore } from "./store/authStore";
import type { User } from "./types";

export default function App() {
  const { token, user, setSession, clear } = useAuthStore();
  const [loading, setLoading] = useState(Boolean(token));
  const [mode, setMode] = useState<"chat" | "calendar" | "admin">("chat");
  const [pendingProposalsCount, setPendingProposalsCount] = useState(0);

  const loadMe = async () => {
    if (!token) {
      return;
    }

    try {
      const response = await api.get<{ user: User }>("/auth/me");
      setSession(token, response.data.user);
    } catch {
      clear();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token && !user) {
      void loadMe();
    } else {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token || !user || user.role !== "ADMIN") {
      return;
    }

    const pullSummary = async () => {
      try {
        const response = await api.get<{ pendingCount: number }>("/events/admin/summary");
        setPendingProposalsCount(response.data.pendingCount);
      } catch {
        // ignore transient network/API errors in badge refresh
      }
    };

    void pullSummary();
    const timer = setInterval(() => {
      void pullSummary();
    }, 5000);

    return () => clearInterval(timer);
  }, [token, user?.id, user?.role]);

  const login = async (loginValue: string, password: string) => {
    const response = await api.post<{ token: string; user: User }>("/auth/login", {
      login: loginValue,
      password
    });
    setSession(response.data.token, response.data.user);
    setMode("chat");
  };

  if (loading) {
    return <div className="loader">Загрузка...</div>;
  }

  if (!token || !user) {
    return <LoginPage onLogin={login} />;
  }

  const isAdmin = user.role === "ADMIN";

  let page: ReactNode;
  if (isAdmin && mode === "admin") {
    page = <AdminPage onBack={() => setMode("chat")} />;
  } else if (mode === "calendar") {
    page = <CalendarPage me={user} onLogout={clear} onPendingCountChange={setPendingProposalsCount} />;
  } else {
    page = <ChatPage token={token} me={user} onLogout={clear} />;
  }

  return (
    <div className="app-shell">
      <div className="topbar">
        <div>
          <strong>CollegeChat</strong>
          <small>
            {user.fullName} ({user.role})
          </small>
        </div>
        <div className="topbar-actions">
          <button className={mode === "chat" ? "active" : ""} onClick={() => setMode("chat")}>
            Чаты
          </button>
          <button className={mode === "calendar" ? "active" : ""} onClick={() => setMode("calendar")}>
            Календарь
          </button>
          {isAdmin ? (
            <button className={mode === "admin" ? "active" : ""} onClick={() => setMode("admin")}>
              Админка
              {pendingProposalsCount > 0 ? <span className="topbar-badge">{pendingProposalsCount > 99 ? "99+" : pendingProposalsCount}</span> : null}
            </button>
          ) : null}
        </div>
      </div>
      {page}
    </div>
  );
}
