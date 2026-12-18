import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { ROUTES } from './lib/config';
import Landing from './pages/Landing';
import Login from './pages/Login';
import AppShell from './components/layout/AppShell';
import Dashboard from './pages/Dashboard';
import Order from './pages/Order';
import Picker from './pages/Picker';
import Laporan from './pages/Laporan';
import Profil from './pages/Profil';
import Notifikasi from './pages/Notifikasi';
import SettingsPage from './pages/Settings';
import GantiPassword from './pages/GantiPassword';
import ItemManagement from './pages/ItemManagement';
import KatalogIpos from './pages/KatalogIpos';
import UserManagement from './pages/UserManagement';
import Pengiriman from './pages/Pengiriman';
import PengirimanDetail from './pages/PengirimanDetail';
import Terima from './pages/Terima';
import Label from './pages/Label';
import Rekap from './pages/Rekap';

function Protected({ children, roles }: { children: React.ReactNode; roles?: string[] }) {
  const { valid, session, homeRoute } = useAuth();
  if (!valid || !session) {
    return <Navigate to={ROUTES.login} replace />;
  }
  if (roles && !roles.includes(session.role)) {
    return <Navigate to={homeRoute} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  const { session } = useAuth();
  return (
    <Routes>
      <Route path={ROUTES.landing} element={<Landing />} />
      <Route path={ROUTES.login} element={<Login />} />
      <Route
        path={ROUTES.dashboard}
        element={
          <Protected roles={['admin']}>
            <AppShell>
              <Dashboard />
            </AppShell>
          </Protected>
        }
      />
      <Route
        path={ROUTES.order}
        element={
          <Protected roles={['admin', 'cabang']}>
            <AppShell>
              <Order key={JSON.stringify([session?.username, session?.idCabang, session?.role, session?.loginAt])} />
            </AppShell>
          </Protected>
        }
      />
      <Route
        path={ROUTES.picker}
        element={
          <Protected roles={['picker']}>
            <AppShell>
              <Picker />
            </AppShell>
          </Protected>
        }
      />
      <Route
        path={ROUTES.laporan}
        element={
          <Protected roles={['admin', 'cabang', 'picker']}>
            <AppShell>
              <Laporan />
            </AppShell>
          </Protected>
        }
      />
      <Route
        path={ROUTES.profil}
        element={
          <Protected roles={['admin', 'cabang', 'picker', 'checker']}>
            <AppShell>
              <Profil />
            </AppShell>
          </Protected>
        }
      />
      <Route
        path={ROUTES.notifikasi}
        element={
          <Protected roles={['admin', 'cabang', 'picker', 'checker']}>
            <AppShell>
              <Notifikasi />
            </AppShell>
          </Protected>
        }
      />
      <Route
        path={ROUTES.settings}
        element={
          <Protected roles={['admin', 'cabang', 'picker', 'checker']}>
            <AppShell>
              <SettingsPage />
            </AppShell>
          </Protected>
        }
      />
      <Route
        path={ROUTES.gantiPassword}
        element={
          <Protected roles={['admin', 'cabang', 'picker', 'checker']}>
            <AppShell>
              <GantiPassword />
            </AppShell>
          </Protected>
        }
      />
      <Route
        path={ROUTES.katalogIpos}
        element={
          <Protected roles={['admin', 'cabang']}>
            {session?.role === 'cabang'
              ? <Navigate to={ROUTES.order} replace />
              : <AppShell><KatalogIpos /></AppShell>}
          </Protected>
        }
      />
      <Route
        path={ROUTES.itemManagement}
        element={
          <Protected roles={['admin']}>
            <AppShell>
              <ItemManagement />
            </AppShell>
          </Protected>
        }
      />
      <Route
        path={ROUTES.users}
        element={
          <Protected roles={['admin']}>
            <AppShell>
              <UserManagement />
            </AppShell>
          </Protected>
        }
      />
      <Route
        path={ROUTES.pengiriman}
        element={
          <Protected roles={['admin', 'cabang', 'picker', 'checker']}>
            <AppShell>
              <Pengiriman />
            </AppShell>
          </Protected>
        }
      />
      <Route
        path={ROUTES.pengirimanDetail}
        element={
          <Protected roles={['admin', 'cabang', 'picker', 'checker']}>
            <AppShell>
              <PengirimanDetail />
            </AppShell>
          </Protected>
        }
      />
      <Route
        path={ROUTES.terima}
        element={
          // SENGAJA tanpa AppShell: halaman ini dibuka PIC cabang dari ponsel
          // di depan truk. Sidebar dan menu hanya memakan ruang layar.
          <Protected roles={['cabang']}>
            <Terima />
          </Protected>
        }
      />
      <Route
        path={ROUTES.label}
        element={
          <Protected roles={['admin', 'picker']}>
            <AppShell>
              <Label />
            </AppShell>
          </Protected>
        }
      />
      <Route
        path={ROUTES.rekap}
        element={
          <Protected roles={['admin']}>
            <AppShell>
              <Rekap />
            </AppShell>
          </Protected>
        }
      />
      <Route path="*" element={<Navigate to={ROUTES.landing} replace />} />
    </Routes>
  );
}
