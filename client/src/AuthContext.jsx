import { createContext, useContext, useEffect, useState } from "react";
import { api } from "./api";
const Ctx = createContext();
export const useAuth = () => useContext(Ctx);
export function AuthProvider({ children }) {
  const [user, setRaw] = useState(null);
  // Only accept a real QnA user object; anything else (e.g. a reply from the wrong server) counts as logged out.
  const setUser = (u) => setRaw((prev) => {
    const next = typeof u === "function" ? u(prev) : u;
    return next && next.id && next.email ? next : null;
  });
  const [loading, setLoading] = useState(true);
  useEffect(() => { api.me().then(setUser).catch(() => {}).finally(() => setLoading(false)); }, []);
  const logout = async () => { await api.logout().catch(() => {}); setUser(null); };
  const reload = () => api.me().then(setUser).catch(() => {});
  return <Ctx.Provider value={{ user, setUser, loading, logout, reload }}>{children}</Ctx.Provider>;
}
