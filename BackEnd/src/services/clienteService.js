import mongoose from "mongoose";
import Cliente from "../models/Cliente.js";
import Venta   from "../models/Venta.js";

const escaparRegex = (str = "") => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ── obtenerInactivos ───────────────────────────────────────────────────────
export const obtenerInactivos = async (businessId, query) => {
    const { nombre } = query;
    const filtro = { activo: false, businessId };
    if (nombre) filtro.nombre = { $regex: escaparRegex(nombre), $options: "i" };
    return await Cliente.find(filtro).sort({ nombre: 1 }).lean();
};

// ── toggleEstado ───────────────────────────────────────────────────────────
export const toggleEstado = async (clienteId, businessId) => {
    const cliente = await Cliente.findOne({ _id: clienteId, businessId });
    if (!cliente) {
        const err = new Error("Cliente no encontrado.");
        err.status = 404;
        throw err;
    }
    cliente.activo = !cliente.activo;
    await cliente.save();
    return {
        message: `Cliente ${cliente.activo ? "activado" : "desactivado"} correctamente.`,
        cliente,
    };
};

// ── crearCliente ───────────────────────────────────────────────────────────
export const crearCliente = async (body, businessId) => {
    const nombre              = body.nombre?.trim();
    const direccion           = body.direccion?.trim() || null;
    const telefono            = body.telefono?.trim() || null;
    const localidad           = body.localidad !== undefined ? String(body.localidad).trim() : "";
    const dispensersAsignados = body.dispensersAsignados !== undefined ? Number(body.dispensersAsignados) : 0;

    // Anti-duplicados DENTRO de la misma empresa
    const condicionesDuplicado = [];
    if (direccion) condicionesDuplicado.push({ nombre, direccion, businessId });
    if (telefono)  condicionesDuplicado.push({ telefono, businessId });

    if (condicionesDuplicado.length > 0) {
        const clienteExistente = await Cliente.findOne({ $or: condicionesDuplicado });
        if (clienteExistente) {
            const err = new Error("Ya existe un cliente con ese teléfono o con el mismo nombre y dirección.");
            err.status = 400;
            throw err;
        }
    }

    try {
        const data = { nombre, direccion, localidad, telefono, dispensersAsignados, businessId };
        return await Cliente.create(data);
    } catch (error) {
        if (error.code === 11000) {
            const err = new Error("Teléfono o dirección duplicados en la base de datos.");
            err.status = 400;
            throw err;
        }
        throw error;
    }
};

// ── obtenerClientes ────────────────────────────────────────────────────────
export const obtenerClientes = async (businessId, query) => {
    const { nombre } = query;

    // Saldo pendiente — solo ventas de esta empresa
    const saldosPorCliente = await Venta.aggregate([
        { $match: { businessId, $expr: { $gt: [{ $size: "$items" }, 0] } } },
        { $group: {
            _id:             "$cliente",
            saldo_pendiente: { $sum: { $max: [0, { $subtract: ["$total", "$monto_pagado"] }] } },
        }},
    ]);
    const saldoMap = Object.fromEntries(
        saldosPorCliente.map(({ _id, saldo_pendiente }) => [String(_id), saldo_pendiente])
    );

    const filtro = { activo: true, businessId };
    if (nombre) filtro.nombre = { $regex: escaparRegex(nombre), $options: "i" };

    const clientes = await Cliente.find(filtro).sort({ nombre: 1 }).lean();
    return clientes.map((c) => ({
        ...c,
        saldo_pendiente: saldoMap[String(c._id)] || 0,
    }));
};

// ── obtenerClientePorId ────────────────────────────────────────────────────
export const obtenerClientePorId = async (clienteId, businessId) => {
    const cliente = await Cliente.findOne({ _id: clienteId, businessId });
    if (!cliente) {
        const err = new Error("Cliente no encontrado.");
        err.status = 404;
        throw err;
    }
    return cliente;
};

// ── actualizarCliente ──────────────────────────────────────────────────────
export const actualizarCliente = async (clienteId, body, businessId) => {
    const data = {};
    if (body.nombre !== undefined)              data.nombre = body.nombre?.trim();
    if (body.direccion !== undefined)           data.direccion = body.direccion?.trim() || null;
    if (body.telefono !== undefined)            data.telefono = body.telefono?.trim() || null;
    if (body.localidad !== undefined)           data.localidad = String(body.localidad).trim();
    if (body.dispensersAsignados !== undefined) data.dispensersAsignados = Number(body.dispensersAsignados);

    try {
        const clienteActualizado = await Cliente.findOneAndUpdate(
            { _id: clienteId, businessId },
            { $set: data },
            { new: true, runValidators: true }
        ).lean();
        if (!clienteActualizado) {
            const err = new Error("Cliente no encontrado.");
            err.status = 404;
            throw err;
        }

        const [saldoAgg] = await Venta.aggregate([
            {
                $match: {
                    businessId,
                    cliente: new mongoose.Types.ObjectId(clienteId),
                    $expr: { $gt: [{ $size: "$items" }, 0] },
                },
            },
            {
                $group: {
                    _id: null,
                    saldo_pendiente: { $sum: { $max: [0, { $subtract: ["$total", "$monto_pagado"] }] } },
                },
            },
        ]);

        return {
            ...clienteActualizado,
            saldo_pendiente: saldoAgg?.saldo_pendiente || 0,
        };
    } catch (error) {
        if (error.code === 11000) {
            const err = new Error("Teléfono o dirección duplicados en la base de datos.");
            err.status = 400;
            throw err;
        }
        throw error;
    }
};

// ── eliminarCliente ────────────────────────────────────────────────────────
// Soft-delete: cambia 'activo' a false
export const eliminarCliente = async (clienteId, businessId) => {
    const clienteDesactivado = await Cliente.findOneAndUpdate(
        { _id: clienteId, businessId },
        { activo: false },
        { new: true }
    );
    if (!clienteDesactivado) {
        const err = new Error("Cliente no encontrado.");
        err.status = 404;
        throw err;
    }
    return { message: "Cliente desactivado correctamente.", cliente: clienteDesactivado };
};
