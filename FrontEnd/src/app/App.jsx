import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { AuthProvider, useAuth } from "@/core/auth/AuthContext";
import { ConfigProvider, useConfig } from "@/core/config/ConfigContext";
import ProtectedRoute   from "@/core/auth/components/ProtectedRoute";
import Navbar           from "@/shared/components/Navbar";
import OfflineIndicator from "@/shared/components/OfflineIndicator";
import LoginPage        from "@/core/auth/pages/LoginPage";
import RegisterPage     from "@/core/auth/pages/RegisterPage";
import SuspendedPage    from "@/core/auth/pages/SuspendedPage";

const ClientesPage   = lazy(() => import("@/features/customers/pages/ClientesPage"));
const VentasPage     = lazy(() => import("@/features/sales/pages/VentasPage"));
const PlanillaPage   = lazy(() => import("@/features/daily-route/pages/PlanillaPage"));
const LlenadosPage   = lazy(() => import("@/features/refills/pages/LlenadosPage"));
const GastosPage     = lazy(() => import("@/features/expenses/pages/GastosPage"));
const DashboardPage  = lazy(() => import("@/features/dashboard/pages/DashboardPage"));
const ConfigPage     = lazy(() => import("@/features/admin/pages/ConfigPage"));
const BroadcastPage  = lazy(() => import("@/features/admin/pages/BroadcastPage"));
const SuperAdminPage = lazy(() => import("@/features/admin/pages/SuperAdminPage"));
const OnboardingPage = lazy(() => import("@/core/auth/pages/OnboardingPage"));
const InventarioPage = lazy(() => import("@/features/inventory/pages/InventarioPage"));

const PageFallback = () => (
    <div className="min-h-[50vh] flex items-center justify-center p-6">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-blue-600 rounded-full animate-spin" />
    </div>
);

// Protege rutas públicas (login/register) repeliendo usuarios ya logueados hacia la app
const PublicRoute = ({ children }) => {
    const { usuario, cargandoAuth } = useAuth();
    if (cargandoAuth) return null; // Esperar a saber el estado real
    return usuario ? <Navigate to="/" replace /> : children;
};

// Evalúa si la empresa necesita el Onboarding o puede seguir normal
const OnboardingGuard = ({ children }) => {
    const { config } = useConfig();
    const { usuario, cargandoAuth } = useAuth();

    if (cargandoAuth || config?.cargando) return null; // Bloquea evaluación hasta estar seguros

    // Si es superadmin o empleado, u onboarding ya está completo -> Pasa
    if (usuario?.rol === "admin" && config && !config.onboardingCompletado) {
        return <Navigate to="/onboarding" replace />;
    }

    return children;
};

// Restringe acceso por rol en Frontend (espejo de RBAC en Backend)
const RoleRoute = ({ roles, children }) => {
    const { usuario } = useAuth();
    if (!usuario || !roles.includes(usuario.rol)) {
        return <Navigate to="/clientes" replace />;
    }
    return children;
};

// Layout persistente para rutas privadas (evita desmontar Navbar y ConfigProvider entre navegaciones)
const PrivadaLayout = () => (
    <ProtectedRoute>
        <ConfigProvider>
            <OnboardingGuard>
                <Navbar />
                <div className="pb-20 sm:pb-0">
                    <Suspense fallback={<PageFallback />}>
                        <Outlet />
                    </Suspense>
                </div>
            </OnboardingGuard>
        </ConfigProvider>
    </ProtectedRoute>
);

// Wrapper especial sin layout para el Wizard
const OnboardingRoute = () => (
    <ProtectedRoute>
        <ConfigProvider>
            <Suspense fallback={<PageFallback />}>
                <OnboardingPage />
            </Suspense>
        </ConfigProvider>
    </ProtectedRoute>
);

const App = () => (
    <AuthProvider>
        <BrowserRouter>
            <OfflineIndicator />
            <Routes>
                {/* Rutas públicas protegidas contra re-ingreso */}
                <Route path="/login"     element={<PublicRoute><LoginPage /></PublicRoute>} />
                <Route path="/register"  element={<PublicRoute><RegisterPage /></PublicRoute>} />
                <Route path="/suspended" element={<SuspendedPage />} />

                {/* Rutas Privadas / Onboarding */}
                <Route path="/onboarding" element={<OnboardingRoute />} />

                {/* Rutas Aplicación Principal con Layout Persistente */}
                <Route element={<PrivadaLayout />}>
                    <Route path="/"             element={<Navigate to="/clientes" replace />} />
                    <Route path="/clientes"     element={<ClientesPage />} />
                    <Route path="/ventas"       element={<VentasPage />} />
                    <Route path="/planilla"     element={<PlanillaPage />} />
                    <Route path="/llenados"     element={<LlenadosPage />} />
                    <Route path="/gastos"       element={<GastosPage />} />
                    <Route path="/estadisticas"  element={<RoleRoute roles={["admin", "superadmin"]}><DashboardPage /></RoleRoute>} />
                    <Route path="/inventario"    element={<RoleRoute roles={["admin", "superadmin"]}><InventarioPage /></RoleRoute>} />
                    <Route path="/configuracion" element={<RoleRoute roles={["admin", "superadmin"]}><ConfigPage /></RoleRoute>} />
                    <Route path="/broadcast"     element={<RoleRoute roles={["admin", "superadmin"]}><BroadcastPage /></RoleRoute>} />
                    <Route path="/superadmin"    element={<RoleRoute roles={["superadmin"]}><SuperAdminPage /></RoleRoute>} />
                </Route>
            </Routes>
        </BrowserRouter>
    </AuthProvider>
);

export default App;
