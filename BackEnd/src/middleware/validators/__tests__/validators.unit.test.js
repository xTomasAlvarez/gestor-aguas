import { validarRegistrar, validarLogin } from "../authValidator.js";
import { validarCrearCliente, validarActualizarCliente } from "../clientesValidator.js";
import { validarActualizarConfig } from "../configValidator.js";
import { validarCrearLlenado, validarActualizarLlenado } from "../llenadoValidator.js";

const runChain = async (middlewares, body = {}) => {
    const req = { body };
    const res = {
        statusCode: 200,
        jsonData: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(data) {
            this.jsonData = data;
            return this;
        },
    };
    let nextCalled = false;
    for (const mw of middlewares) {
        nextCalled = false;
        await mw(req, res, () => {
            nextCalled = true;
        });
        if (!nextCalled && res.statusCode !== 200) break;
    }
    return { req, res, nextCalled };
};

describe("Validators - Unit Tests", () => {
    it("clientesValidator permite telefono/direccion vacíos y rechaza teléfonos cortos no vacíos", async () => {
        const ok = await runChain(validarCrearCliente, {
            nombre: "Juan Perez",
            direccion: "",
            localidad: "",
            telefono: "",
        });
        expect(ok.nextCalled).toBe(true);
        expect(ok.res.statusCode).toBe(200);

        const bad = await runChain(validarCrearCliente, {
            nombre: "Juan Perez",
            telefono: "123",
        });
        expect(bad.res.statusCode).toBe(400);

        const emptyUpdate = await runChain(validarActualizarCliente, {});
        expect(emptyUpdate.res.statusCode).toBe(400);
    });

    it("authValidator preserva puntos en direcciones Gmail y valida longitud mínima", async () => {
        const ok = await runChain(validarRegistrar, {
            nombre: "Juan",
            email: "juan.perez@gmail.com",
            password: "password123",
        });
        expect(ok.nextCalled).toBe(true);
        expect(ok.req.body.email).toBe("juan.perez@gmail.com");

        const loginBad = await runChain(validarLogin, { email: "no-email", password: "" });
        expect(loginBad.res.statusCode).toBe(400);
    });

    it("configValidator valida productos y rechaza URLs peligrosas en logo", async () => {
        const xssLogo = await runChain(validarActualizarConfig, {
            logo: "javascript:alert(1)",
        });
        expect(xssLogo.res.statusCode).toBe(400);

        const validConfig = await runChain(validarActualizarConfig, {
            nombre: "Aguas Sur",
            productos: [{ key: "Bidon 20L", label: "Bidón 20L", precioDefault: 2500 }],
        });
        expect(validConfig.nextCalled).toBe(true);
    });

    it("llenadoValidator soporta array productos[] y rechaza actualizaciones vacías", async () => {
        const ok = await runChain(validarCrearLlenado, {
            fecha: new Date().toISOString(),
            productos: [{ producto: "Bidón 20L", cantidad: 10 }],
            costo_total: 15000,
        });
        expect(ok.nextCalled).toBe(true);

        const zeroQty = await runChain(validarCrearLlenado, {
            fecha: new Date().toISOString(),
            productos: [{ producto: "Bidón 20L", cantidad: 0 }],
        });
        expect(zeroQty.res.statusCode).toBe(400);

        const emptyPatch = await runChain(validarActualizarLlenado, {});
        expect(emptyPatch.res.statusCode).toBe(400);
    });
});
