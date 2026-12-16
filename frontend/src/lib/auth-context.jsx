import { createContext, useContext } from "react";
export const AuthContext = createContext(null);
export function useAuth() {
  const c = useContext(AuthContext);
  if (!c) throw new Error("useAuth outside provider");
  return c;
}
export const isStaffRole = (r) => r === "librarian" || r === "co_librarian";
