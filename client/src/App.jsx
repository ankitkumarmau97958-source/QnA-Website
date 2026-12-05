import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./AuthContext";
import Auth from "./pages/Auth";
import Chat from "./pages/Chat";
import Shared from "./pages/Shared";
import Settings from "./pages/Settings";
import Admin from "./pages/Admin";
import { Forgot, Reset, Verify } from "./pages/Account";

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="center"><span className="dots"><i /><i /><i /></span></div>;
  return user ? children : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Auth mode="login" />} />
          <Route path="/signup" element={<Auth mode="signup" />} />
          <Route path="/forgot" element={<Forgot />} />
          <Route path="/reset/:token" element={<Reset />} />
          <Route path="/verify/:token" element={<Verify />} />
          <Route path="/s/:shareId" element={<Shared />} />
          <Route path="/settings" element={<Protected><Settings /></Protected>} />
          <Route path="/admin" element={<Protected><Admin /></Protected>} />
          <Route path="/c/:id" element={<Protected><Chat /></Protected>} />
          <Route path="/*" element={<Protected><Chat /></Protected>} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
