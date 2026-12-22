import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth";
import Layout from "./Layout";
import { Loading } from "./ui";
import Login from "./pages/Login";
import AgentHome from "./pages/AgentHome";
import Dashboard from "./pages/Dashboard";
import Breaks from "./pages/Breaks";
import Agents from "./pages/Agents";
import History from "./pages/History";
import Stats from "./pages/Stats";
import Reports from "./pages/Reports";
import CalendarPage from "./pages/CalendarPage";
import Logs from "./pages/Logs";
import SettingsPage from "./pages/SettingsPage";

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Login />;
  const staff = user.role !== "agent";
  return (
    <Layout>
      <Routes>
        <Route path="/" element={staff ? <Dashboard /> : <AgentHome />} />
        {staff && <Route path="/breaks" element={<Breaks />} />}
        {staff && <Route path="/agents" element={<Agents />} />}
        {staff && <Route path="/stats" element={<Stats />} />}
        {user.role === "admin" && <Route path="/reports" element={<Reports />} />}
        {user.role === "admin" && <Route path="/logs" element={<Logs />} />}
        <Route path="/history" element={<History />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </Layout>
  );
}
