import { create } from "zustand";
import type { User } from "../types/index";

type AuthState = {
  token: string | null;
  user: User | null;
  setSession: (token: string, user: User) => void;
  clear: () => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  token: localStorage.getItem("collegechat_token"),
  user: null,
  setSession: (token, user) => {
    localStorage.setItem("collegechat_token", token);
    set({ token, user });
  },
  clear: () => {
    localStorage.removeItem("collegechat_token");
    set({ token: null, user: null });
  }
}));
