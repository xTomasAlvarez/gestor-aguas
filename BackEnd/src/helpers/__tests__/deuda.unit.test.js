import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Cliente from "../../models/Cliente.js";
import {
    normalizarTextoProducto,
    clasificarEnvase,
    saldoPendiente,
    calcularEnvasesPrestados,
    construirIncDeuda,
    construirIncDevolucionEnvases,
    aplicarDeltaDeudaCliente,
} from "../deuda.js";

describe("helpers/deuda - Unit Tests", () => {
    describe("normalizarTextoProducto", () => {
        it("elimina tildes, guiones bajos y espacios extra", () => {
            expect(normalizarTextoProducto("  Bidón_20L  ")).toBe("bidon 20l");
            expect(normalizarTextoProducto("BIDÓN  12L")).toBe("bidon 12l");
            expect(normalizarTextoProducto("Sifón Soda")).toBe("sifon soda");
        });
    });

    describe("clasificarEnvase", () => {
        it("clasifica variantes de bidones y sodas correctamente", () => {
            expect(clasificarEnvase("Bidon 20L")).toBe("bidones_20L");
            expect(clasificarEnvase("Bidón 20L")).toBe("bidones_20L");
            expect(clasificarEnvase("bidon_20l")).toBe("bidones_20L");
            expect(clasificarEnvase("Bidon 12L")).toBe("bidones_12L");
            expect(clasificarEnvase("Bidón 12L")).toBe("bidones_12L");
            expect(clasificarEnvase("Soda")).toBe("sodas");
            expect(clasificarEnvase("Sifón 1.5L")).toBe("sodas");
        });

        it("devuelve null para productos no retornables", () => {
            expect(clasificarEnvase("Dispenser Frío/Calor")).toBeNull();
            expect(clasificarEnvase("Hielo 5kg")).toBeNull();
            expect(clasificarEnvase("")).toBeNull();
        });
    });

    describe("saldoPendiente y calcularEnvasesPrestados", () => {
        it("calcula saldo pendiente con piso en 0", () => {
            expect(saldoPendiente(2500, 1000)).toBe(1500);
            expect(saldoPendiente(2500, 3000)).toBe(0);
            expect(saldoPendiente(undefined, undefined)).toBe(0);
        });

        it("agrupa envases prestados ignorando productos sin envase", () => {
            const res = calcularEnvasesPrestados([
                { producto: "Bidón 20L", cantidad: 2 },
                { producto: "Bidon 12L", cantidad: 3 },
                { producto: "Soda", cantidad: 4 },
                { producto: "Dispenser", cantidad: 1 },
            ]);
            expect(res).toEqual({ bidones_20L: 2, bidones_12L: 3, sodas: 4 });
        });
    });

    describe("construirIncDeuda y construirIncDevolucionEnvases", () => {
        it("construye incrementos positivos y negativos correctamente", () => {
            expect(
                construirIncDeuda([{ producto: "Bidón 20L", cantidad: 2 }, { producto: "Soda", cantidad: 3 }], 1)
            ).toEqual({ "deuda.bidones_20L": 2, "deuda.sodas": 3 });

            expect(
                construirIncDevolucionEnvases({ bidones_20L: 2, bidones_12L: 1, sodas: 0 })
            ).toEqual({ "deuda.bidones_20L": -2, "deuda.bidones_12L": -1 });
        });
    });

    describe("aplicarDeltaDeudaCliente", () => {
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

        it("aplica piso en 0 cuando un ticket histórico resta más de la deuda registrada", async () => {
            const cliente = await Cliente.create({
                nombre: "Cliente Histórico",
                businessId,
                deuda: { saldo: 500, bidones_20L: 0, bidones_12L: 1, sodas: 0 },
            });

            await aplicarDeltaDeudaCliente(Cliente, cliente._id, businessId, {
                "deuda.saldo": -1000,
                "deuda.bidones_20L": -2,
                "deuda.bidones_12L": -1,
            });

            const actualizado = await Cliente.findById(cliente._id);
            expect(actualizado.deuda.saldo).toBe(0);
            expect(actualizado.deuda.bidones_20L).toBe(0);
            expect(actualizado.deuda.bidones_12L).toBe(0);
        });
    });
});
