// ── Dependencias externas ──────────────────────────────────────────────────
import "dotenv/config";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";

// ── Importaciones internas ─────────────────────────────────────────────────
import authRoutes    from "./src/routes/authRoutes.js";
import clientesRoutes from "./src/routes/clientesRoutes.js";
import ventasRoutes   from "./src/routes/ventasRoutes.js";
import gastosRoutes   from "./src/routes/gastosRoutes.js";
import llenadoRoutes  from "./src/routes/llenadoRoutes.js";
import statsRoutes    from "./src/routes/statsRoutes.js";
import adminRoutes    from "./src/routes/adminRoutes.js";
import superAdminRoutes from "./src/routes/superAdminRoutes.js";
import configRoutes   from "./src/routes/configRoutes.js";
import inventarioRoutes from "./src/routes/inventarioRoutes.js";
import { proteger }   from "./src/middleware/authMiddleware.js";
import { checkStatus } from "./src/middleware/checkStatus.js";
import { soloSuperAdmin } from "./src/middleware/superAdminMiddleware.js";
import logger from "./src/config/logger.js";

// ── Inicialización de Express ──────────────────────────────────────────────
const app = express();
app.set("trust proxy", 1);

// ── 1. Configuración Dinámica y Crítica de CORS ───────────────────────────
const corsOptions = {
    origin: function (origin, callback) {
        const allowedOrigins = [
            process.env.FRONTEND_URL, // La URL principal (producción o el localhost de tu .env)
            "https://h2app-one.vercel.app",
            "http://localhost:5173",  // Vite por defecto
            "http://127.0.0.1:5173"   // Alternativa local
        ];

        if (!origin || allowedOrigins.indexOf(origin) !== -1 || process.env.NODE_ENV !== "production") {
            callback(null, true);
        } else {
            logger.warn(`CORS bloqueado para origen: ${origin}`); // Log estricto para debugging
            callback(new Error("Acceso bloqueado por políticas de CORS"));
        }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
};

app.use(cors(corsOptions));

if (process.env.NODE_ENV === "production") {
    app.use((req, res, next) => {
        if (req.headers["x-forwarded-proto"] !== "https") {
            const rawHost = String(req.headers.host || "");
            const validHost = /^[a-zA-Z0-9.-]+(:\d+)?$/.test(rawHost) ? rawHost : null;
            if (!validHost) {
                return res.status(400).json({ message: "Host inválido." });
            }
            const safeUrl = req.originalUrl.startsWith("//") ? "/" : req.originalUrl;
            return res.redirect(301, `https://${validHost}${safeUrl}`);
        }
        next();
    });
}

// ── Middlewares globales de Ciberseguridad ──────────────────────────────────
app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);
app.use((req, res, next) => {
    const sanitize = (obj) => {
        if (Array.isArray(obj)) {
            obj.forEach(sanitize);
            return;
        }
        if (obj && typeof obj === "object") {
            for (const key of Object.keys(obj)) {
                if (key.startsWith("$") || BLOCKED_KEYS.has(key)) {
                    delete obj[key];
                } else {
                    sanitize(obj[key]);
                }
            }
        }
    };
    if (req.body)   sanitize(req.body);
    if (req.params) sanitize(req.params);
    next();
});

const limiterGlobal = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 600,
    message: { message: "Demasiadas peticiones desde esta IP. Inténtalo más tarde." },
    standardHeaders: true,
    legacyHeaders: false,
});
app.use(limiterGlobal);

// ── 3. Otros Middlewares Globales ──────────────────────────────────────────
const morganFormat = process.env.NODE_ENV === "production" ? "combined" : "dev";
app.use(morgan(morganFormat, {
    stream: { write: (message) => logger.http(message.trim()) }
}));

// ── Rutas de la API ──────────────────────────────────────────────
app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use("/api/auth",     authRoutes);
app.use("/api/clientes",  proteger, checkStatus, clientesRoutes);
app.use("/api/ventas",    proteger, checkStatus, ventasRoutes);
app.use("/api/gastos",    proteger, checkStatus, gastosRoutes);
app.use("/api/llenados",  proteger, checkStatus, llenadoRoutes);
app.use("/api/stats",     proteger, checkStatus, statsRoutes);
app.use("/api/admin",     proteger, checkStatus, adminRoutes);
app.use("/api/config",    proteger, checkStatus, configRoutes);
app.use("/api/inventario", proteger, checkStatus, inventarioRoutes);
app.use("/api/superadmin", proteger, soloSuperAdmin, superAdminRoutes);

// ── Manejo global de 404 y errores ─────────────────────────────────────────
app.use((req, res) => {
    res.status(404).json({ message: "Ruta no encontrada." });
});

app.use((err, req, res, _next) => {
    if (err?.message === "Acceso bloqueado por políticas de CORS") {
        return res.status(403).json({ message: err.message });
    }
    const status = err?.status || err?.statusCode || 500;
    if (status >= 500) {
        logger.error("Unhandled error", {
            message: err?.message,
            stack: err?.stack,
            path: req.originalUrl,
        });
    }
    const message = status >= 500 && process.env.NODE_ENV === "production"
        ? "Error interno del servidor."
        : (err?.message || "Error interno del servidor.");
    res.status(status).json({ message });
});

export default app;
