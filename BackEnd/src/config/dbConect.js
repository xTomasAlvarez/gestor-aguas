import mongoose from "mongoose";
import logger from "./logger.js";

const migrarIndiceTelefonoLegacy = async () => {
    try {
        const col = mongoose.connection.collection("clientes");
        const indexes = await col.indexes();
        const legacyIdx = indexes.find(
            (idx) => idx.name === "businessId_1_telefono_1" && idx.sparse === true
        );
        if (legacyIdx) {
            await col.dropIndex("businessId_1_telefono_1");
            logger.info("✅ Índice legacy sparse 'businessId_1_telefono_1' eliminado para migración a índice parcial.");
        }
    } catch (err) {
        // Code 26 = NamespaceNotFound (colección aún no creada en base vacía)
        if (err?.code !== 26 && err?.codeName !== "NamespaceNotFound") {
            logger.warn("Aviso al verificar índice legacy de clientes:", err.message);
        }
    }
};

export const dbConect = async (DB_URI) => {
    try {
        await mongoose.connect(DB_URI);
        logger.info("✅ Conexión a MongoDB establecida correctamente.");
        await migrarIndiceTelefonoLegacy();
    } catch (error) {
        logger.error("❌ Error al conectar con MongoDB:", error.message);
        process.exit(1); // Termina el proceso si no se puede conectar
    }
};