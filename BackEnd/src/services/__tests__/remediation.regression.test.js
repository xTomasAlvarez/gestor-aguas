import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import * as ClienteService from "../clienteService.js";
import * as VentasService from "../ventasService.js";
import Cliente from "../../models/Cliente.js";
import Venta from "../../models/Venta.js";
import Cobranza from "../../models/Cobranza.js";
import { getDashboardStats } from "../statsService.js";

let mongoServer;
let businessId;

beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    businessId = new mongoose.Types.ObjectId();
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
});

beforeEach(async () => {
    await Promise.all([
        Cliente.deleteMany({}),
        Venta.deleteMany({}),
        Cobranza.deleteMany({}),
    ]);
});

describe("Regresiones auditadas - Clientes, Envases y Caja Real", () => {
    it("permite crear múltiples clientes sin teléfono en la misma empresa", async () => {
        const c1 = await ClienteService.crearCliente({ nombre: "Cliente Uno", telefono: "" }, businessId);
        const c2 = await ClienteService.crearCliente({ nombre: "Cliente Dos", telefono: null }, businessId);

        expect(c1.telefono).toBeNull();
        expect(c2.telefono).toBeNull();
        expect(String(c1._id)).not.toBe(String(c2._id));
    });

    it("suma deuda de envases al vender 'Bidón 20L' con tilde al fiado", async () => {
        const cliente = await ClienteService.crearCliente({ nombre: "Con Tilde" }, businessId);
        await VentasService.crearVenta({
            cliente: cliente._id,
            metodo_pago: "fiado",
            items: [
                { producto: "Bidón 20L", cantidad: 2, precio_unitario: 2500, subtotal: 5000 },
                { producto: "Bidón 12L", cantidad: 1, precio_unitario: 1800, subtotal: 1800 },
            ],
            total: 6800,
            monto_pagado: 0,
        }, businessId);

        const actualizado = await Cliente.findById(cliente._id);
        expect(actualizado.deuda.bidones_20L).toBe(2);
        expect(actualizado.deuda.bidones_12L).toBe(1);
        expect(actualizado.deuda.saldo).toBe(6800);
    });

    it("incluye en Caja Real del día las cobranzas de fiados de meses anteriores", async () => {
        const cliente = await ClienteService.crearCliente({ nombre: "Cobro Diferido" }, businessId);
        const mesPasado = new Date();
        mesPasado.setMonth(mesPasado.getMonth() - 2);

        const ventaVieja = await VentasService.crearVenta({
            cliente: cliente._id,
            metodo_pago: "fiado",
            items: [{ producto: "Bidón 20L", cantidad: 1, precio_unitario: 2500, subtotal: 2500 }],
            total: 2500,
            monto_pagado: 0,
            fecha: mesPasado.toISOString(),
        }, businessId);

        await VentasService.registrarCobranza({
            clienteId: cliente._id,
            ticketIds: [ventaVieja._id],
            pagos: [{ ticketId: ventaVieja._id, monto: 2500 }],
            envasesDevueltos: { bidones_20L: 1, bidones_12L: 0, sodas: 0 },
            metodoPago: "efectivo",
        }, businessId);

        const statsHoy = await getDashboardStats(businessId, "hoy");
        expect(statsHoy.resumenPeriodo.totalCobrado).toBe(2500);
        expect(statsHoy.resumenPeriodo.deudaGlobal).toBe(0);
    });
});
