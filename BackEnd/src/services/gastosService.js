import Gasto from "../models/Gastos.js";

// ── crearGasto ─────────────────────────────────────────────────────────────
export const crearGasto = async (body, businessId) => {
    const payload = {
        concepto: body.concepto,
        monto:    body.monto,
        businessId,
    };
    if (body.fecha) payload.fecha = new Date(body.fecha);

    return await Gasto.create(payload);
};

// ── obtenerGastos ──────────────────────────────────────────────────────────
export const obtenerGastos = async (businessId) => {
    return await Gasto.find({ businessId }).sort({ fecha: -1 });
};

// ── obtenerGastoPorId ──────────────────────────────────────────────────────
export const obtenerGastoPorId = async (gastoId, businessId) => {
    const gasto = await Gasto.findOne({ _id: gastoId, businessId });
    if (!gasto) {
        const err = new Error("Gasto no encontrado.");
        err.status = 404;
        throw err;
    }
    return gasto;
};

// ── actualizarGasto ────────────────────────────────────────────────────────
export const actualizarGasto = async (gastoId, body, businessId) => {
    const update = {};
    if (body.concepto !== undefined) update.concepto = body.concepto;
    if (body.monto    !== undefined) update.monto    = body.monto;
    if (body.fecha    !== undefined) update.fecha    = new Date(body.fecha);

    const gastoActualizado = await Gasto.findOneAndUpdate(
        { _id: gastoId, businessId },
        { $set: update },
        { new: true, runValidators: true }
    );
    
    if (!gastoActualizado) {
        const err = new Error("Gasto no encontrado.");
        err.status = 404;
        throw err;
    }
    
    return gastoActualizado;
};

// ── eliminarGasto ──────────────────────────────────────────────────────────
export const eliminarGasto = async (gastoId, businessId) => {
    const gastoEliminado = await Gasto.findOneAndDelete({ _id: gastoId, businessId });
    
    if (!gastoEliminado) {
        const err = new Error("Gasto no encontrado.");
        err.status = 404;
        throw err;
    }
    
    return { message: "Gasto eliminado correctamente." };
};
