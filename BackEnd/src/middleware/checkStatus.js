import Empresa from "../models/Empresa.js";
import logger from "../config/logger.js";

/**
 * Middleware: verifica que la empresa del usuario no esté suspendida.
 * Debe aplicarse DESPUÉS de `proteger` (necesita req.usuario.businessId).
 * Si la empresa está suspendida devuelve 403 con un mensaje identificable.
 */
export const checkStatus = async (req, res, next) => {
    try {
        if (req.usuario?.rol === "superadmin") return next();

        if (!req.usuario?.businessId) {
            // Permitir únicamente flujo de creación/consulta de configuración inicial para admins sin empresa
            if (req.baseUrl.startsWith("/api/admin") || req.baseUrl.startsWith("/api/config")) {
                return next();
            }
            return res.status(403).json({ message: "No tienes una empresa asignada." });
        }

        const empresa = await Empresa.findById(req.usuario.businessId).select("suspendida").lean();

        if (empresa?.suspendida) {
            return res.status(403).json({
                code:    "EMPRESA_SUSPENDIDA",
                message: "Esta instancia ha sido suspendida. Contacte al administrador del sistema.",
            });
        }

        next();
    } catch (err) {
        logger.error("[checkStatus]", { error: err?.message });
        return res.status(503).json({ message: "No se pudo verificar el estado de la empresa." });
    }
};
