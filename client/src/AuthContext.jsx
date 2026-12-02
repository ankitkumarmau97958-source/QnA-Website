import { createContext, useContext, useEffect, useState } from "react";
import { api } from "./api";
const Ctx = createContext();
export const useAuth = () => useContext(Ctx);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { api.me().then(setUser).catch(() => {}).finally(() => setLoading(false)); }, []);
  const logout = async () => { await api.logout(); setUser(null); };
  return <Ctx.Provider value={{ user, setUser, loading, logout }}>{children}</Ctx.Provider>;
}
