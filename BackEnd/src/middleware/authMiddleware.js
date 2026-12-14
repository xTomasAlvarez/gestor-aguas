import jwt     from "jsonwebtoken";
import Usuario from "../models/Usuario.js";

const getClearCookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "strict",
    expires: new Date(0),
    path: "/",
});

/**
 * Middleware de autenticación por JWT.
 * Agrega req.usuario con los datos del usuario autenticado (fresh desde BD).
 */
export const proteger = async (req, res, next) => {
    if (req.usuario) return next();

    try {
        const token = req.cookies.token;
        if (!token) {
            return res.status(401).json({ message: "No autorizado. Token requerido." });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        req.usuario = await Usuario.findById(decoded.id).select("-password");
        if (!req.usuario || !req.usuario.activo) {
            if (req.cookies.token) {
                res.cookie("token", "", getClearCookieOptions());
            }
            return res.status(401).json({
                message: !req.usuario ? "Usuario no encontrado." : "Usuario inválido o desactivado.",
            });
        }

        next();
    } catch {
        // Si hay un error (token inválido, expirado, etc.), limpiamos la cookie
        if (req.cookies.token) {
            res.cookie("token", "", getClearCookieOptions());
        }
        res.status(401).json({ message: "Token inválido o expirado." });
    }
};

/**
 * Middleware de autorización: solo usuarios con rol 'admin' o 'superadmin'.
 * Debe usarse DESPUÉS de proteger.
 */
export const soloAdmin = (req, res, next) => {
    if (req.usuario?.rol !== "admin" && req.usuario?.rol !== "superadmin") {
        return res.status(403).json({ message: "Acceso restringido a administradores." });
    }
    next();
};

