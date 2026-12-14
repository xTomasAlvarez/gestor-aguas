import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";

process.env.PORT = process.env.PORT || "3005";
process.env.NODE_ENV = process.env.NODE_ENV || "development";
process.env.TESTING = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "e2e-super-secret-jwt-key-h2app-2026";
process.env.MASTER_ADMIN_CODE = process.env.MASTER_ADMIN_CODE || "E2E_MASTER_2026";
process.env.FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";

const [{ default: app }, { dbConect }, { default: logger }] = await Promise.all([
    import("../app.js"),
    import("../src/config/dbConect.js"),
    import("../src/config/logger.js"),
]);

const mongoServer = await MongoMemoryServer.create();
const uri = mongoServer.getUri();
await dbConect(uri);

const PORT = Number(process.env.PORT);
const server = app.listen(PORT, () => {
    logger.info(`E2E Backend server listo en puerto ${PORT} (MongoMemoryServer)`);
});

const shutdown = async () => {
    logger.info("Cerrando servidor E2E...");
    server.close(async () => {
        await mongoose.disconnect().catch(() => {});
        await mongoServer.stop().catch(() => {});
        process.exit(0);
    });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
