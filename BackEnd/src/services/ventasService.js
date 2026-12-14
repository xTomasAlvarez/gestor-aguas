import mongoose from "mongoose";
import Venta   from "../models/Venta.js";
import Cliente from "../models/Cliente.js";
import Cobranza from "../models/Cobranza.js";
import {
    construirIncDeuda,
    saldoPendiente,
    construirIncDevolucionEnvases,
    calcularEnvasesPrestados,
    aplicarDeltaDeudaCliente,
} from "../helpers/deuda.js";

const calcularEstadoVenta = (total, montoPagado, esCobranzaPura) => {
    if (esCobranzaPura || saldoPendiente(total, montoPagado) === 0) return "saldado";
    if (montoPagado > 0) return "pago_parcial";
    return "pendiente";
};

// ── crearVenta ─────────────────────────────────────────────────────────────
export const crearVenta = async (body, businessId) => {
    const {
        metodo_pago = "efectivo",
        items = [],
        cliente: clienteId,
        total = 0,
        monto_pagado = 0,
        descuento = 0,
        fecha,
    } = body;

    const clienteExiste = await Cliente.exists({ _id: clienteId, businessId });
    if (!clienteExiste) {
        const err = new Error("Cliente no encontrado.");
        err.status = 404;
        throw err;
    }

    const esCobranzaPura = items.length === 0;
    const incCliente = {};

    if (esCobranzaPura) {
        incCliente["deuda.saldo"] = -Math.abs(monto_pagado);
    } else {
        if (metodo_pago === "fiado") {
            Object.assign(incCliente, construirIncDeuda(items, 1));
        }
        const saldo = saldoPendiente(total, monto_pagado);
        if (saldo > 0) {
            incCliente["deuda.saldo"] = saldo;
        }
    }

    if (Object.keys(incCliente).length > 0) {
        await aplicarDeltaDeudaCliente(Cliente, clienteId, businessId, incCliente);
    }

    const payload = {
        cliente: clienteId,
        items,
        descuento,
        total,
        metodo_pago,
        monto_pagado,
        estado: calcularEstadoVenta(total, monto_pagado, esCobranzaPura),
        businessId,
    };
    if (fecha) payload.fecha = new Date(fecha);

    return await Venta.create(payload);
};

// ── obtenerVentas ──────────────────────────────────────────────────────────
export const obtenerVentas = async (businessId, fechaStr) => {
    let filtroVentas = { businessId };

    if (fechaStr) {
        // Filtrar por dia específico (inicio a fin del dia en UTC o ISO)
        // Se asume fechaStr = "YYYY-MM-DD"
        const inicio = new Date(`${fechaStr}T00:00:00.000Z`);
        const fin = new Date(`${fechaStr}T23:59:59.999Z`);
        filtroVentas.fecha = { $gte: inicio, $lte: fin };
    }

    const ventasDocs = await Venta.find(filtroVentas)
        .populate("cliente", "nombre direccion")
        .sort({ fecha: -1 });

    if (fechaStr) {
        const inicio = new Date(`${fechaStr}T00:00:00.000Z`);
        const fin = new Date(`${fechaStr}T23:59:59.999Z`);
        const ventaIds = ventasDocs.map(v => v._id);

        const [cobranzasExtra, cobrosPorVenta] = await Promise.all([
            Cobranza.find({
                businessId,
                fecha: { $gte: inicio, $lte: fin }
            })
            .populate("cliente", "nombre direccion")
            .populate("venta", "fecha")
            .sort({ fecha: -1 }),
            ventaIds.length > 0
                ? Cobranza.aggregate([
                    {
                        $match: {
                            businessId: businessId instanceof mongoose.Types.ObjectId
                                ? businessId
                                : new mongoose.Types.ObjectId(businessId),
                            venta: { $in: ventaIds },
                        },
                    },
                    { $group: { _id: "$venta", totalCobradoPosterior: { $sum: "$monto" } } },
                ])
                : Promise.resolve([]),
        ]);

        const cobMap = new Map(cobrosPorVenta.map(c => [String(c._id), c.totalCobradoPosterior || 0]));
        const ventas = ventasDocs.map(v => {
            const obj = v.toObject();
            obj.pago_inicial = Math.max(0, (obj.monto_pagado || 0) - (cobMap.get(String(obj._id)) || 0));
            return obj;
        });

        return { ventas, cobranzasExtra };
    }

    return ventasDocs;
};

// ── obtenerVentaPorId ──────────────────────────────────────────────────────
export const obtenerVentaPorId = async (ventaId, businessId) => {
    const venta = await Venta.findOne({ _id: ventaId, businessId })
        .populate("cliente", "nombre direccion");
        
    if (!venta) {
        const err = new Error("Venta no encontrada.");
        err.status = 404;
        throw err;
    }
    
    return venta;
};

// ── actualizarVenta ────────────────────────────────────────────────────────
export const actualizarVenta = async (ventaId, body, businessId) => {
    const ventaOriginal = await Venta.findOne({ _id: ventaId, businessId });
    if (!ventaOriginal) {
        const err = new Error("Venta no encontrada.");
        err.status = 404;
        throw err;
    }

    const nuevoMetodo   = body.metodo_pago !== undefined ? body.metodo_pago : ventaOriginal.metodo_pago;
    const nuevosItems   = body.items       !== undefined ? body.items       : ventaOriginal.items;
    const nuevoClienteId = body.cliente    !== undefined ? body.cliente     : ventaOriginal.cliente;
    const nuevoTotal    = body.total       !== undefined ? body.total       : ventaOriginal.total;
    const nuevoPagado   = body.monto_pagado !== undefined ? body.monto_pagado : ventaOriginal.monto_pagado;
    const nuevoDescuento = body.descuento  !== undefined ? body.descuento   : ventaOriginal.descuento;
    const nuevaFecha    = body.fecha       !== undefined ? new Date(body.fecha) : ventaOriginal.fecha;

    if (String(nuevoClienteId) !== String(ventaOriginal.cliente)) {
        const clienteValido = await Cliente.exists({ _id: nuevoClienteId, businessId });
        if (!clienteValido) {
            const err = new Error("Cliente no encontrado.");
            err.status = 404;
            throw err;
        }
    }

    const esCobranzaOriginal = ventaOriginal.items.length === 0;

    // Paso 1: Revertir deuda ORIGINAL (solo lo pendiente sin devolver)
    const incOrig = {};
    if (esCobranzaOriginal) {
        incOrig["deuda.saldo"] = Math.abs(ventaOriginal.monto_pagado || 0);
    } else {
        if (ventaOriginal.metodo_pago === "fiado") {
            const prestadosOrig = calcularEnvasesPrestados(ventaOriginal.items);
            const devOrig = ventaOriginal.envases_devueltos || {};
            const pend20 = Math.max(0, prestadosOrig.bidones_20L - (devOrig.bidones_20L || 0));
            const pend12 = Math.max(0, prestadosOrig.bidones_12L - (devOrig.bidones_12L || 0));
            const pendSo = Math.max(0, prestadosOrig.sodas - (devOrig.sodas || 0));
            if (pend20) incOrig["deuda.bidones_20L"] = -pend20;
            if (pend12) incOrig["deuda.bidones_12L"] = -pend12;
            if (pendSo) incOrig["deuda.sodas"] = -pendSo;
        }
        const saldoOrig = saldoPendiente(ventaOriginal.total, ventaOriginal.monto_pagado);
        if (saldoOrig > 0) {
            incOrig["deuda.saldo"] = -saldoOrig;
        }
    }
    if (Object.keys(incOrig).length > 0) {
        await aplicarDeltaDeudaCliente(Cliente, ventaOriginal.cliente, businessId, incOrig);
    }

    // Paso 2: Aplicar deuda NUEVA
    const esCobranzaNueva = nuevosItems.length === 0;
    const incNuevo = {};

    if (esCobranzaNueva) {
        incNuevo["deuda.saldo"] = -Math.abs(nuevoPagado);
    } else {
        if (nuevoMetodo === "fiado") {
            const devOrig = ventaOriginal.envases_devueltos || {};
            const prestadosNuevo = calcularEnvasesPrestados(nuevosItems);
            const pend20 = Math.max(0, prestadosNuevo.bidones_20L - (devOrig.bidones_20L || 0));
            const pend12 = Math.max(0, prestadosNuevo.bidones_12L - (devOrig.bidones_12L || 0));
            const pendSo = Math.max(0, prestadosNuevo.sodas - (devOrig.sodas || 0));
            if (pend20) incNuevo["deuda.bidones_20L"] = pend20;
            if (pend12) incNuevo["deuda.bidones_12L"] = pend12;
            if (pendSo) incNuevo["deuda.sodas"] = pendSo;
        }
        const nuevoSaldo = saldoPendiente(nuevoTotal, nuevoPagado);
        if (nuevoSaldo > 0) {
            incNuevo["deuda.saldo"] = nuevoSaldo;
        }
    }
    if (Object.keys(incNuevo).length > 0) {
        await aplicarDeltaDeudaCliente(Cliente, nuevoClienteId, businessId, incNuevo);
    }

    // Paso 3: Guardar venta actualizada con whitelist explícita
    const camposPermitidos = {
        cliente:      nuevoClienteId,
        metodo_pago:  nuevoMetodo,
        items:        nuevosItems,
        descuento:    nuevoDescuento,
        total:        nuevoTotal,
        monto_pagado: nuevoPagado,
        fecha:        nuevaFecha,
        estado:       calcularEstadoVenta(nuevoTotal, nuevoPagado, esCobranzaNueva),
    };

    const ventaActualizada = await Venta.findOneAndUpdate(
        { _id: ventaId, businessId },
        { $set: camposPermitidos },
        { new: true, runValidators: true }
    );

    return ventaActualizada;
};

// ── eliminarVenta ──────────────────────────────────────────────────────────
export const eliminarVenta = async (ventaId, businessId) => {
    const venta = await Venta.findOne({ _id: ventaId, businessId });
    if (!venta) {
        const err = new Error("Venta no encontrada.");
        err.status = 404;
        throw err;
    }

    const esCobranza = venta.items.length === 0;
    const incReversion = {};

    if (esCobranza) {
        incReversion["deuda.saldo"] = Math.abs(venta.monto_pagado || 0);
    } else {
        if (venta.metodo_pago === "fiado") {
            const prestados = calcularEnvasesPrestados(venta.items);
            const devueltos = venta.envases_devueltos || {};
            const pend20 = Math.max(0, prestados.bidones_20L - (devueltos.bidones_20L || 0));
            const pend12 = Math.max(0, prestados.bidones_12L - (devueltos.bidones_12L || 0));
            const pendSo = Math.max(0, prestados.sodas - (devueltos.sodas || 0));
            if (pend20) incReversion["deuda.bidones_20L"] = -pend20;
            if (pend12) incReversion["deuda.bidones_12L"] = -pend12;
            if (pendSo) incReversion["deuda.sodas"] = -pendSo;
        }
        const saldo = saldoPendiente(venta.total, venta.monto_pagado);
        if (saldo > 0) {
            incReversion["deuda.saldo"] = -saldo;
        }
    }

    if (Object.keys(incReversion).length > 0) {
        await aplicarDeltaDeudaCliente(Cliente, venta.cliente, businessId, incReversion);
    }

    await Cobranza.deleteMany({ venta: ventaId, businessId });
    await Venta.findOneAndDelete({ _id: ventaId, businessId });
    return { message: "Registro eliminado y deuda revertida correctamente." };
};

// ── registrarCobranza ──────────────────────────────────────────────────────
// Soporta tanto pagos de un único ticket (backward compatibility) como múltiples tickets
// body.ticketIds: array de IDs (nuevo)
// body.pagos: array de { ticketId, monto } (nuevo)
// body.ticketId: string (legacy, para backward compatibility)
// body.montoAbonado: number (legacy, para backward compatibility)
export const registrarCobranza = async (body, businessId) => {
    // Detectar si estamos en testing (MongoDB in-memory sin soporte para transacciones)
    const isTestEnv = process.env.NODE_ENV === "test" || process.env.TESTING === "true";
    const session = isTestEnv ? null : await mongoose.startSession();
    
    let transactionStarted = false;
    if (session) {
        try {
            session.startTransaction();
            transactionStarted = true;
        } catch (err) {
            // En algunos MongoDB in-memory, startTransaction falla
        }
    }
    
    try {
        const {
            clienteId,
            ticketIds = [],
            ticketId,           // Legacy
            pagos = [],         // Nuevo: array de { ticketId, monto }
            montoAbonado = 0,   // Legacy
            envasesDevueltos = {},
            metodoPago = "efectivo"
        } = body;

        // Backward compatibility: si viene ticketId (legacy), convertir a ticketIds
        const idsAVerificar = ticketIds.length > 0 ? ticketIds : (ticketId ? [ticketId] : []);
        
        if (idsAVerificar.length === 0) {
            throw new Error("Debes proporcionar al menos un ticket (ticketIds o ticketId).");
        }

        // Paso 1: Obtener todas las ventas
        const query = Venta.find({
            _id: { $in: idsAVerificar },
            businessId,
            cliente: clienteId
        });
        const ventas = session ? await query.session(session).sort({ fecha: 1 }) : await query.sort({ fecha: 1 });

        if (ventas.length !== idsAVerificar.length) {
            throw new Error("Uno o más tickets no existen o no pertenecen a este cliente.");
        }

        // Paso 2: Validar que ninguno esté ya saldado
        const ventasSaldadas = ventas.filter(v => v.estado === "saldado");
        if (ventasSaldadas.length > 0) {
            throw new Error("Uno o más tickets ya se encuentran totalmente saldados.");
        }

        let pagoMap = new Map();
        
        if (pagos.length > 0) {
            // Nueva API: usar array de pagos explícitos
            pagos.forEach(p => {
                pagoMap.set(String(p.ticketId), p.monto || 0);
            });
        } else if (montoAbonado > 0 && ticketId) {
            // Legacy API: usar montoAbonado estrictamente para el ticketId único enviado
            pagoMap.set(String(ticketId), montoAbonado);
        }

        // Paso 4: Validar totales
        const deudaTotal = ventas.reduce((sum, venta) => {
            const deuda = Math.max(0, venta.total - (venta.monto_pagado || 0));
            return sum + deuda;
        }, 0);

        const totalPagado = Array.from(pagoMap.values()).reduce((a, b) => a + b, 0);
        
        if (totalPagado > deudaTotal) {
            throw new Error(`Suma de pagos ($${totalPagado}) excede deuda total ($${deudaTotal}).`);
        }

        // Paso 5: Validar envases devueltos globales ANTES de mutar ventas
        const totalEnvasesDevueltos = {
            bidones_20L: envasesDevueltos.bidones_20L || 0,
            bidones_12L: envasesDevueltos.bidones_12L || 0,
            sodas: envasesDevueltos.sodas || 0
        };

        const totalEnvasesPendientes = ventas.reduce((acc, venta) => {
            const prestados = calcularEnvasesPrestados(venta.items);
            const dev = venta.envases_devueltos || {};
            return {
                bidones_20L: acc.bidones_20L + Math.max(0, prestados.bidones_20L - (dev.bidones_20L || 0)),
                bidones_12L: acc.bidones_12L + Math.max(0, prestados.bidones_12L - (dev.bidones_12L || 0)),
                sodas: acc.sodas + Math.max(0, prestados.sodas - (dev.sodas || 0))
            };
        }, { bidones_20L: 0, bidones_12L: 0, sodas: 0 });

        if (totalEnvasesDevueltos.bidones_20L > totalEnvasesPendientes.bidones_20L) {
            throw new Error(`Se intentan devolver más bidones de 20L de los prestados en total.`);
        }
        if (totalEnvasesDevueltos.bidones_12L > totalEnvasesPendientes.bidones_12L) {
            throw new Error(`Se intentan devolver más bidones de 12L de los prestados en total.`);
        }
        if (totalEnvasesDevueltos.sodas > totalEnvasesPendientes.sodas) {
            throw new Error(`Se intentan devolver más sodas de las prestadas en total.`);
        }

        // Paso 6: Procesar cada venta con su pago y envases FIFO
        const ventasActualizadas = [];
        const cobranzasParaCrear = [];
        const fechaCobranza = body.fecha ? new Date(body.fecha) : undefined;
        let envasesRestantes = { ...totalEnvasesDevueltos };

        for (const venta of ventas) {
            const montoPago = pagoMap.get(String(venta._id)) || 0;

            // Calcular prestados en este ticket (normalizando Bidón/Bidon/Soda)
            const prestados = calcularEnvasesPrestados(venta.items);

            // Validar monto pago para este ticket
            const deudaRestante = Math.max(0, venta.total - (venta.monto_pagado || 0));
            if (montoPago > deudaRestante) {
                throw new Error(`Monto de pago para ticket ${venta._id} ($${montoPago}) excede su deuda ($${deudaRestante}).`);
            }

            // Actualizar monto_pagado
            venta.monto_pagado += montoPago;

            // Procesar devolución de envases (FIFO: este ticket primero)
            if (!venta.envases_devueltos) {
                venta.envases_devueltos = { bidones_20L: 0, bidones_12L: 0, sodas: 0 };
            }

            // Calcular pendientes en este ticket
            const pendientes = {
                bidones_20L: Math.max(0, prestados.bidones_20L - (venta.envases_devueltos.bidones_20L || 0)),
                bidones_12L: Math.max(0, prestados.bidones_12L - (venta.envases_devueltos.bidones_12L || 0)),
                sodas: Math.max(0, prestados.sodas - (venta.envases_devueltos.sodas || 0))
            };

            // Deducir envases de este ticket (FIFO)
            const aDeducir = {
                bidones_20L: Math.min(envasesRestantes.bidones_20L, pendientes.bidones_20L),
                bidones_12L: Math.min(envasesRestantes.bidones_12L, pendientes.bidones_12L),
                sodas: Math.min(envasesRestantes.sodas, pendientes.sodas)
            };

            venta.envases_devueltos.bidones_20L += aDeducir.bidones_20L;
            venta.envases_devueltos.bidones_12L += aDeducir.bidones_12L;
            venta.envases_devueltos.sodas += aDeducir.sodas;

            // Restar de envases globales
            envasesRestantes.bidones_20L -= aDeducir.bidones_20L;
            envasesRestantes.bidones_12L -= aDeducir.bidones_12L;
            envasesRestantes.sodas -= aDeducir.sodas;

            // Determinar estado estrictamente por pago monetario
            const pagoCompleto = (venta.monto_pagado === venta.total);

            if (pagoCompleto) {
                venta.estado = "saldado";
            } else if (venta.monto_pagado > 0) {
                venta.estado = "pago_parcial";
            } else {
                venta.estado = "pendiente";
            }

            const saveOpts = session ? { session } : {};
            await venta.save(saveOpts);
            ventasActualizadas.push(venta);

            // Encolar Cobranza si hay pago
            if (montoPago > 0) {
                const cobObj = {
                    venta: venta._id,
                    cliente: clienteId,
                    monto: montoPago,
                    metodoPago: metodoPago,
                    businessId: businessId
                };
                if (fechaCobranza) cobObj.fecha = fechaCobranza;
                cobranzasParaCrear.push(cobObj);
            }
        }

        // Paso 7: Crear todas las Cobranzas
        if (cobranzasParaCrear.length > 0) {
            const insertOpts = session ? { session } : {};
            await Cobranza.insertMany(cobranzasParaCrear, insertOpts);
        }

        // Paso 9: Actualizar cliente ONCE (solo con lo efectivamente deducido)
        const incCliente = construirIncDevolucionEnvases(totalEnvasesDevueltos);
        if (totalPagado > 0) {
            incCliente["deuda.saldo"] = -Math.abs(totalPagado);
        }

        if (Object.keys(incCliente).length > 0) {
            const updateOpts = session ? { session } : {};
            await aplicarDeltaDeudaCliente(Cliente, clienteId, businessId, incCliente, updateOpts);
        }

        // Paso 10: Commit (solo si la transacción fue iniciada)
        if (transactionStarted) {
            await session.commitTransaction();
        }
        return { message: "Liquidación registrada exitosamente.", ventas: ventasActualizadas };

    } catch (error) {
        if (transactionStarted) {
            await session.abortTransaction();
        }
        const err = new Error(error.message || "Error al procesar la cobranza múltiple.");
        err.status = 400;
        throw err;
     } finally {
         if (session) {
             session.endSession();
         }
     }
};
