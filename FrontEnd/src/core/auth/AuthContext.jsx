import { createContext, useContext, useState, useCallback, useEffect } from "react";
import api, { setLogoutFn } from "@/core/http/api";
import { logoutService } from "@/core/auth/services/authService";
import useSessionStore from "@/lib/stores/sessionStore";

const AuthContext = createContext(null);

const limpiarCachesYSesion = () => {
    useSessionStore.setState({ token: null, user: null, isAuthenticated: false });
    if (typeof caches !== "undefined") {
        caches.delete("api-cache").catch(() => {});
    }
};

export const AuthProvider = ({ children }) => {
    const [usuario, setUsuario] = useState(null);
    const [cargandoAuth, setCargandoAuth] = useState(true); // Bloquea la app hasta validar la sesión

    const login = useCallback((u) => {
        setUsuario(u);
        useSessionStore.getState().login(null, u);
    }, []);

    const logout = useCallback(async () => {
        try {
            await logoutService();
        } catch (error) {
            console.error("Fallo al intentar cerrar sesión en el backend:", error);
        } finally {
            setUsuario(null);
            limpiarCachesYSesion();
        }
    }, []);

    // Inyecta una versión estable del `logout` en el interceptor de Axios
    useEffect(() => {
        const stableLogout = async () => {
            try {
                await logoutService();
            } catch (error) {
                console.error("Fallo al intentar cerrar sesión en el backend (interceptor):", error);
            } finally {
                setUsuario(null);
                limpiarCachesYSesion();
            }
        };
        setLogoutFn(() => stableLogout);
        return () => setLogoutFn(null);
    }, []);

    // Verifica si hay una sesión activa en el Backend al cargar la app
    useEffect(() => {
        const { isAuthenticated } = useSessionStore.getState();
        if (!isAuthenticated) {
            setCargandoAuth(false);
            return;
        }

        let mounted = true;
        const verificarSesionBackend = async () => {
            try {
                const { data } = await api.get("/auth/me");
                if (mounted) {
                    setUsuario(data.usuario);
                    useSessionStore.getState().login(null, data.usuario);
                }
            } catch {
                if (mounted) {
                    setUsuario(null);
                    limpiarCachesYSesion();
                }
            } finally {
                if (mounted) {
                    setCargandoAuth(false);
                }
            }
        };

        verificarSesionBackend();
        return () => { mounted = false; };
    }, []);

    return (
        <AuthContext.Provider value={{ usuario, cargandoAuth, login, logout }}>
            {children}
        </AuthContext.Provider>
    );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);

