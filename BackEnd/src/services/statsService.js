import mongoose from "mongoose";
import Venta    from "../models/Venta.js";
import Cobranza from "../models/Cobranza.js";
import Gasto    from "../models/Gastos.js";
import Cliente  from "../models/Cliente.js";
import Empresa  from "../models/Empresa.js";
import { normalizarTextoProducto } from "../helpers/deuda.js";

// ── Helpers privados (NO exportar) ─────────────────────────────────────────

const MESES = ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];

const toObjectId = (id) =>
    id instanceof mongoose.Types.ObjectId ? id : new mongoose.Types.ObjectId(id);

const ultimosMeses = (n = 6) => {
    const ahora = new Date();
    return Array.from({ length: n }, (_, i) => {
        const d = new Date(ahora.getFullYear(), ahora.getMonth() - (n - 1 - i), 1);
        return { anio: d.getFullYear(), mes: d.getMonth() + 1 };
    });
};

const getRangoFechas = (filtro) => {
    const ahora = new Date();
    const inicio = new Date(ahora);
    inicio.setHours(0, 0, 0, 0);

    if (filtro === "hoy") {
        // inicio ya es HOY a las 00:00
    } else if (filtro === "semana") {
        const diaSemana = inicio.getDay(); // 0 (Dom) a 6 (Sab)
        const diff = inicio.getDate() - diaSemana + (diaSemana === 0 ? -6 : 1); // Ajustar al Lunes
        inicio.setDate(diff);
    } else {
        // "mes" por defecto
        inicio.setDate(1);
    }
    return { inicio, fin: ahora };
};

// Pipeline reutilizable para obtener el pago inicial neto de cada Venta (descontando Cobranzas posteriores)
const stagePagoInicialNeto = () => [
    {
        $lookup: {
            from: Cobranza.collection.name,
            localField: "_id",
            foreignField: "venta",
            as: "_cobranzas",
        },
    },
    {
        $addFields: {
            _pagoInicial: {
                $max: [
                    0,
                    { $subtract: [{ $ifNull: ["$monto_pagado", 0] }, { $sum: "$_cobranzas.monto" }] },
                ],
            },
        },
    },
];

// ── Función Pública Exportada ──────────────────────────────────────────────

export const getDashboardStats = async (rawBusinessId, tiempo = "mes") => {
    const businessId = toObjectId(rawBusinessId);
    const { inicio } = getRangoFechas(tiempo);
    const ahora = new Date();
    const haceSeismeses = new Date(ahora.getFullYear(), ahora.getMonth() - 5, 1);
    const hace30dias = new Date(ahora);
    hace30dias.setDate(ahora.getDate() - 30);
    const hace20dias = new Date(ahora);
    hace20dias.setDate(ahora.getDate() - 20);

    const [
        ventasResArr,
        cobrosInicialesPeriodoArr,
        cobranzasPeriodoArr,
        gastosResArr,
        deudaGenArr,
        deudaGlobalArr,
        ingresosInicialesMes,
        cobranzasPorMes,
        gastosPorMes,
        productosRaw,
        pagosRaw,
        tendenciaInicialPlana,
        cobranzas30Dias,
        ultimasVentas,
        clientesConEquipos,
    ] = await Promise.all([
        // 1. KPIs del Periodo Solicitado
        Venta.aggregate([
            { $match: { businessId, fecha: { $gte: inicio }, $expr: { $gt: [{ $size: "$items" }, 0] } } },
            { $group: { _id: null, total: { $sum: "$total" }, cantidad: { $sum: 1 } } },
        ]),
        Venta.aggregate([
            { $match: { businessId, fecha: { $gte: inicio } } },
            ...stagePagoInicialNeto(),
            { $group: { _id: null, cobrado: { $sum: "$_pagoInicial" } } },
        ]),
        Cobranza.aggregate([
            { $match: { businessId, fecha: { $gte: inicio } } },
            { $group: { _id: null, cobrado: { $sum: "$monto" } } },
        ]),
        Gasto.aggregate([
            { $match: { businessId, fecha: { $gte: inicio } } },
            { $group: { _id: null, total: { $sum: "$monto" } } },
        ]),
        Venta.aggregate([
            { $match: { businessId, fecha: { $gte: inicio }, $expr: { $gt: [{ $size: "$items" }, 0] } } },
            { $group: {
                _id:   null,
                total: { $sum: { $max: [0, { $subtract: ["$total", "$monto_pagado"] }] } },
            }},
        ]),
        // 2. Deuda Global Histórica
        Venta.aggregate([
            { $match: { businessId, $expr: { $gt: [{ $size: "$items" }, 0] } } },
            { $group: {
                _id:   null,
                total: { $sum: { $max: [0, { $subtract: ["$total", "$monto_pagado"] }] } },
            }},
        ]),
        // 3. Evolución a largo plazo (6 meses)
        Venta.aggregate([
            { $match: { businessId, fecha: { $gte: haceSeismeses } } },
            ...stagePagoInicialNeto(),
            { $group: { _id: { anio: { $year: "$fecha" }, mes: { $month: "$fecha" } }, ingresos: { $sum: "$_pagoInicial" } } },
        ]),
        Cobranza.aggregate([
            { $match: { businessId, fecha: { $gte: haceSeismeses } } },
            { $group: { _id: { anio: { $year: "$fecha" }, mes: { $month: "$fecha" } }, ingresos: { $sum: "$monto" } } },
        ]),
        Gasto.aggregate([
            { $match: { businessId, fecha: { $gte: haceSeismeses } } },
            { $group: { _id: { anio: { $year: "$fecha" }, mes: { $month: "$fecha" } }, gastos: { $sum: "$monto" } } },
        ]),
        // 4. Productos y Pagos del Periodo Solicitado
        Venta.aggregate([
            { $match: { businessId, fecha: { $gte: inicio } } },
            { $unwind: "$items" },
            { $group: { _id: "$items.producto", cantidad: { $sum: "$items.cantidad" } } },
            { $sort: { cantidad: -1 } },
        ]),
        Venta.aggregate([
            { $match: { businessId, fecha: { $gte: inicio } } },
            { $group: { _id: "$metodo_pago", total: { $sum: "$total" }, cantidad: { $sum: 1 } } },
        ]),
        // 5. Tendencia 30 Días (Pagadas vs Fiados)
        Venta.aggregate([
            { $match: { businessId, fecha: { $gte: hace30dias } } },
            ...stagePagoInicialNeto(),
            { $group: {
                _id: { $dateToString: { format: "%Y-%m-%d", date: "$fecha" } },
                pagado: { $sum: "$_pagoInicial" },
                fiado:  { $sum: { $max: [0, { $subtract: ["$total", "$monto_pagado"] }] } },
            }},
            { $sort: { _id: 1 } },
        ]),
        Cobranza.aggregate([
            { $match: { businessId, fecha: { $gte: hace30dias } } },
            { $group: {
                _id: { $dateToString: { format: "%Y-%m-%d", date: "$fecha" } },
                pagado: { $sum: "$monto" },
            }},
        ]),
        // 6. Lista de Recupero (Clientes Inactivos con Dispensers)
        Venta.aggregate([
            { $match: { businessId } },
            { $sort: { fecha: -1 } },
            { $group: { _id: "$cliente", ultimaFecha: { $first: "$fecha" } } },
        ]),
        Cliente.find({ businessId, dispensersAsignados: { $gt: 0 }, activo: true }).lean(),
    ]);

    const resVentas         = ventasResArr[0] || {};
    const cobradoInicial    = cobrosInicialesPeriodoArr[0]?.cobrado || 0;
    const cobradoDiferido   = cobranzasPeriodoArr[0]?.cobrado || 0;
    const totalCobrado      = cobradoInicial + cobradoDiferido;
    const resGastos         = gastosResArr[0] || {};
    const resDeudaGenerada  = deudaGenArr[0] || {};
    const resDeudaGlobal    = deudaGlobalArr[0] || {};

    const ingMap = {};
    for (const { _id, ingresos } of ingresosInicialesMes) {
        const k = `${_id.anio}-${_id.mes}`;
        ingMap[k] = (ingMap[k] || 0) + ingresos;
    }
    for (const { _id, ingresos } of cobranzasPorMes) {
        const k = `${_id.anio}-${_id.mes}`;
        ingMap[k] = (ingMap[k] || 0) + ingresos;
    }
    const gastMap = Object.fromEntries(gastosPorMes.map(({ _id, gastos }) => [`${_id.anio}-${_id.mes}`, gastos]));
    const evolucion = ultimosMeses(6).map(({ anio, mes }) => ({
        nombre:   MESES[mes - 1],
        ingresos: ingMap[`${anio}-${mes}`] || 0,
        gastos:   gastMap[`${anio}-${mes}`] || 0,
    }));

    const productosMasVendidos = productosRaw.map(({ _id, cantidad }) => ({ producto: _id, cantidad }));
    const distribucionPagos = pagosRaw.map(({ _id, total, cantidad }) => ({
        metodo: _id, total, cantidad,
    }));

    // Combinar tendencia de 30 días (pagos iniciales en Venta.fecha + cobranzas en Cobranza.fecha)
    const tendenciaMap = new Map();
    for (const t of tendenciaInicialPlana) {
        tendenciaMap.set(t._id, { pagado: t.pagado, fiado: t.fiado });
    }
    for (const c of cobranzas30Dias) {
        const prev = tendenciaMap.get(c._id) || { pagado: 0, fiado: 0 };
        tendenciaMap.set(c._id, { pagado: prev.pagado + c.pagado, fiado: prev.fiado });
    }
    const tendencia30Dias = Array.from(tendenciaMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([isoDay, vals]) => ({
            fecha: isoDay.split("-").slice(1).join("/"), // MM/DD
            pagado: vals.pagado,
            fiado: vals.fiado,
        }));

    const fechasMap = Object.fromEntries(ultimasVentas.map(u => [String(u._id), u.ultimaFecha]));
    const listaRecupero = clientesConEquipos
        .map(c => {
            const uf = fechasMap[String(c._id)];
            let inactivoF = false;
            let dias = "N/A";
            if (!uf) {
                inactivoF = true; // Nunca compró pero tiene equipo
            } else if (new Date(uf) < hace20dias) {
                inactivoF = true;
                dias = Math.floor((ahora - new Date(uf)) / (1000 * 60 * 60 * 24));
            }
            return { ...c, ultimaVenta: uf, diasInactivo: dias, inactivo: inactivoF };
        })
        .filter(c => c.inactivo)
        .sort((a, b) => b.dispensersAsignados - a.dispensersAsignados)
        .slice(0, 10); // Solo los peores 10

    return {
        resumenPeriodo: {
            totalVentas:    resVentas.total   || 0,
            cantidadVentas: resVentas.cantidad || 0,
            totalCobrado,
            totalGastos:    resGastos.total    || 0,
            balance:        totalCobrado - (resGastos.total || 0),
            deudaGenerada:  resDeudaGenerada.total || 0, // Fiado generado este periodo
            deudaGlobal:    resDeudaGlobal.total || 0,   // Saldo vivo total histórico
        },
        evolucion,
        productosMasVendidos,
        distribucionPagos,
        tendencia30Dias,
        listaRecupero,
    };
};

// ── Resumen anual: desglose mensual por producto + ingresos ────────────────
export const getAnnualStats = async (rawBusinessId, anioParam) => {
    const businessId = toObjectId(rawBusinessId);
    const anioActual = new Date().getFullYear();
    const anio = Number.isInteger(Number(anioParam)) ? Number(anioParam) : anioActual;

    const inicioAnio = new Date(anio,     0, 1, 0, 0, 0, 0);
    const finAnio    = new Date(anio + 1, 0, 1, 0, 0, 0, 0);

    const [empresa, cantidadesRaw, ingresosRaw, egresosRaw, primeraArr] = await Promise.all([
        Empresa.findById(businessId).select("productos").lean(),
        Venta.aggregate([
            { $match: { businessId, fecha: { $gte: inicioAnio, $lt: finAnio } } },
            { $unwind: "$items" },
            { $group: {
                _id: { mes: { $month: "$fecha" }, producto: "$items.producto" },
                cantidad: { $sum: "$items.cantidad" },
            }},
        ]),
        Venta.aggregate([
            { $match: { businessId, fecha: { $gte: inicioAnio, $lt: finAnio } } },
            { $group: {
                _id: { mes: { $month: "$fecha" } },
                ingresos: { $sum: "$total" },
                cantidadVentas: { $sum: 1 },
            }},
        ]),
        Gasto.aggregate([
            { $match: { businessId, fecha: { $gte: inicioAnio, $lt: finAnio } } },
            { $group: {
                _id: { mes: { $month: "$fecha" } },
                egresos: { $sum: "$monto" },
            }},
        ]),
        Venta.aggregate([
            { $match: { businessId } },
            { $group: { _id: null, primeraFecha: { $min: "$fecha" } } },
        ]),
    ]);

    const productosCatalogo = (empresa?.productos || []).map(p => ({
        key:   p.key,
        label: p.label,
    }));

    // Mapear nombres normalizados (key y label) al key canónico del catálogo para evitar columnas duplicadas
    const normToCatalogKey = new Map();
    for (const p of productosCatalogo) {
        normToCatalogKey.set(normalizarTextoProducto(p.key), p.key);
        normToCatalogKey.set(normalizarTextoProducto(p.label), p.key);
    }

    const [primera] = primeraArr;
    const anioInicial = primera?.primeraFecha
        ? new Date(primera.primeraFecha).getFullYear()
        : anioActual;
    const aniosDisponibles = [];
    for (let a = anioActual; a >= Math.min(anioInicial, anioActual); a--) {
        aniosDisponibles.push(a);
    }

    const productoKeys = productosCatalogo.map(p => p.key);

    // Mapa mes -> {productoKey -> cantidad}
    const cantMap = {};
    for (const row of cantidadesRaw) {
        const { mes, producto } = row._id;
        const resolvedKey = normToCatalogKey.get(normalizarTextoProducto(producto)) || producto;
        if (!cantMap[mes]) cantMap[mes] = {};
        cantMap[mes][resolvedKey] = (cantMap[mes][resolvedKey] || 0) + row.cantidad;
    }
    const ingMap = Object.fromEntries(
        ingresosRaw.map(r => [r._id.mes, { ingresos: r.ingresos, cantidadVentas: r.cantidadVentas }])
    );
    const egrMap = Object.fromEntries(
        egresosRaw.map(r => [r._id.mes, r.egresos])
    );

    const meses = Array.from({ length: 12 }, (_, i) => {
        const mesNum = i + 1;
        const productos = Object.fromEntries(productoKeys.map(k => [k, 0]));
        for (const k of productoKeys) {
            productos[k] = cantMap[mesNum]?.[k] || 0;
        }
        for (const [prodKey, cant] of Object.entries(cantMap[mesNum] || {})) {
            if (!(prodKey in productos)) productos[prodKey] = cant;
        }
        const ingresos = ingMap[mesNum]?.ingresos || 0;
        const egresos  = egrMap[mesNum]           || 0;
        return {
            mes: mesNum,
            nombre: MESES[i],
            productos,
            ingresos,
            egresos,
            neto:           ingresos - egresos,
            cantidadVentas: ingMap[mesNum]?.cantidadVentas || 0,
        };
    });

    const totalesProductos = {};
    for (const m of meses) {
        for (const [k, v] of Object.entries(m.productos)) {
            totalesProductos[k] = (totalesProductos[k] || 0) + v;
        }
    }
    const totalIngresos = meses.reduce((acc, m) => acc + m.ingresos, 0);
    const totalEgresos  = meses.reduce((acc, m) => acc + m.egresos,  0);
    const totales = {
        ingresos:       totalIngresos,
        egresos:        totalEgresos,
        neto:           totalIngresos - totalEgresos,
        cantidadVentas: meses.reduce((acc, m) => acc + m.cantidadVentas, 0),
        productos:      totalesProductos,
    };

    const catalogoFinal = [...productosCatalogo];
    for (const k of Object.keys(totalesProductos)) {
        if (!catalogoFinal.some(p => p.key === k)) {
            catalogoFinal.push({ key: k, label: k });
        }
    }

    return {
        anio,
        aniosDisponibles,
        productos: catalogoFinal,
        meses,
        totales,
    };
};
