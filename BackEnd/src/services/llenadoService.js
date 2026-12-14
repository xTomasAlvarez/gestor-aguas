import Llenado from "../models/Llenado.js";
import Gasto   from "../models/Gastos.js";

// ── crearLlenado ───────────────────────────────────────────────────────────
export const crearLlenado = async (body, businessId) => {
    const payload = {
        productos:   body.productos,
        costo_total: body.costo_total,
        businessId,
    };
    if (body.fecha) payload.fecha = new Date(body.fecha);

    const nuevoLlenado = await Llenado.create(payload);

    // Auto-gasto: si tiene costo, crear un gasto paralelo con la misma fecha
    if (nuevoLlenado.costo_total > 0) {
        const gasto = await Gasto.create({
            concepto:   "Llenado",
            monto:      nuevoLlenado.costo_total,
            fecha:      nuevoLlenado.fecha,
            businessId,
        });
        nuevoLlenado.gasto_ref = gasto._id;
        await nuevoLlenado.save();
    }

    return nuevoLlenado;
};

// ── obtenerLlenados ────────────────────────────────────────────────────────
export const obtenerLlenados = async (businessId) => {
    return await Llenado.find({ businessId }).sort({ fecha: -1 });
};

// ── obtenerLlenadoPorId ────────────────────────────────────────────────────
export const obtenerLlenadoPorId = async (llenadoId, businessId) => {
    const llenado = await Llenado.findOne({ _id: llenadoId, businessId });
    if (!llenado) {
        const err = new Error("Llenado no encontrado.");
        err.status = 404;
        throw err;
    }
    return llenado;
};

// ── actualizarLlenado ──────────────────────────────────────────────────────
export const actualizarLlenado = async (llenadoId, body, businessId) => {
    const llenadoOriginal = await Llenado.findOne({ _id: llenadoId, businessId });
    if (!llenadoOriginal) {
        const err = new Error("Llenado no encontrado.");
        err.status = 404;
        throw err;
    }

    const nuevoCosto = body.costo_total !== undefined ? body.costo_total : llenadoOriginal.costo_total;
    const nuevaFecha = body.fecha !== undefined ? new Date(body.fecha) : llenadoOriginal.fecha;
    let   gastoRef   = llenadoOriginal.gasto_ref;

    if (gastoRef) {
        if (nuevoCosto > 0) {
            await Gasto.findOneAndUpdate(
                { _id: gastoRef, businessId },
                { monto: nuevoCosto, fecha: nuevaFecha }
            );
        } else {
            await Gasto.findOneAndDelete({ _id: gastoRef, businessId });
            gastoRef = null;
        }
    } else if (nuevoCosto > 0) {
        const nuevoGasto = await Gasto.create({
            concepto:   "Llenado",
            monto:      nuevoCosto,
            fecha:      nuevaFecha,
            businessId,
        });
        gastoRef = nuevoGasto._id;
    }

    const update = { gasto_ref: gastoRef };
    if (body.productos   !== undefined) update.productos   = body.productos;
    if (body.costo_total !== undefined) update.costo_total = body.costo_total;
    if (body.fecha       !== undefined) update.fecha       = nuevaFecha;

    const llenadoActualizado = await Llenado.findOneAndUpdate(
        { _id: llenadoId, businessId },
        { $set: update },
        { new: true, runValidators: true }
    );

    return llenadoActualizado;
};

// ── eliminarLlenado ────────────────────────────────────────────────────────
export const eliminarLlenado = async (llenadoId, businessId) => {
    const llenado = await Llenado.findOne({ _id: llenadoId, businessId });
    if (!llenado) {
        const err = new Error("Llenado no encontrado.");
        err.status = 404;
        throw err;
    }

    if (llenado.gasto_ref) {
        await Gasto.findOneAndDelete({ _id: llenado.gasto_ref, businessId });
    }

    await Llenado.findOneAndDelete({ _id: llenadoId, businessId });
    return { message: "Llenado y gasto asociado eliminados correctamente." };
};
