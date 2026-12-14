import { createContext, useContext } from "react";
import type { AppRole, Profile } from "@/lib/types";

export interface AuthCtx {
  userId: string;
  profile: Profile;
  role: AppRole;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthCtx | null>(null);

export function useAuth() {
  const c = useContext(AuthContext);
  if (!c) throw new Error("useAuth outside provider");
  return c;
}

export const isStaffRole = (r: AppRole | null) => r === "librarian" || r === "co_librarian";
