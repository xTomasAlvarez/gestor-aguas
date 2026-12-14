import request from "supertest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import app from "../app.js";
import Usuario from "../src/models/Usuario.js";
import Empresa from "../src/models/Empresa.js";
import Cliente from "../src/models/Cliente.js";
import Venta from "../src/models/Venta.js";
import Cobranza from "../src/models/Cobranza.js";
import Gasto from "../src/models/Gastos.js";
import Llenado from "../src/models/Llenado.js";

let mongoServer;
const MASTER_CODE = "TEST_MASTER_CODE_2026";

beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || "integration-secret-key";
    process.env.MASTER_ADMIN_CODE = MASTER_CODE;
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
});

beforeEach(async () => {
    await Promise.all([
        Usuario.deleteMany({}),
        Empresa.deleteMany({}),
        Cliente.deleteMany({}),
        Venta.deleteMany({}),
        Cobranza.deleteMany({}),
        Gasto.deleteMany({}),
        Llenado.deleteMany({}),
    ]);
});

const crearAdminYAgent = async ({ nombre, email, nombreEmpresa }) => {
    const reg = await request(app).post("/api/auth/registrar").send({
        nombre,
        email,
        password: "password123",
        nombreEmpresa,
        masterCode: MASTER_CODE,
    });
    expect(reg.status).toBe(201);

    const agent = request.agent(app);
    const login = await agent.post("/api/auth/login").send({
        email,
        password: "password123",
    });
    expect(login.status).toBe(200);
    return {
        agent,
        usuario: login.body.usuario,
        codigoVinculacion: reg.body.codigoVinculacion,
    };
};

describe("API Integration Tests - Multi-Tenancy, RBAC y Seguridad", () => {
    it("responde 200 en /api/health y 404 JSON en rutas desconocidas", async () => {
        const health = await request(app).get("/api/health");
        expect(health.status).toBe(200);
        expect(health.body.status).toBe("ok");

        const notFound = await request(app).get("/api/ruta-inexistente");
        expect(notFound.status).toBe(404);
        expect(notFound.body.message).toBe("Ruta no encontrada.");
    });

    it("garantiza aislamiento Multi-Tenant (IDOR) y previene Mass Assignment", async () => {
        const tenantA = await crearAdminYAgent({
            nombre: "Admin A",
            email: "admina@test.com",
            nombreEmpresa: "Empresa A",
        });
        const tenantB = await crearAdminYAgent({
            nombre: "Admin B",
            email: "adminb@test.com",
            nombreEmpresa: "Empresa B",
        });

        const cliARes = await tenantA.agent.post("/api/clientes").send({
            nombre: "Cliente Exclusivo A",
            telefono: "",
        });
        expect(cliARes.status).toBe(201);
        const clienteAId = cliARes.body._id;

        const ventaARes = await tenantA.agent.post("/api/ventas").send({
            cliente: clienteAId,
            metodo_pago: "fiado",
            items: [{ producto: "Bidón 20L", cantidad: 2, precio_unitario: 2500, subtotal: 5000 }],
            total: 5000,
            monto_pagado: 0,
        });
        expect(ventaARes.status).toBe(201);

        // Tenant B no ve ni puede leer/modificar/eliminar recursos de Tenant A
        const listB = await tenantB.agent.get("/api/clientes");
        expect(listB.status).toBe(200);
        expect(listB.body).toHaveLength(0);

        const getCross = await tenantB.agent.get(`/api/clientes/${clienteAId}`);
        expect(getCross.status).toBe(404);

        const cliBRes = await tenantB.agent.post("/api/clientes").send({ nombre: "Cliente B" });
        const ventaBRes = await tenantB.agent.post("/api/ventas").send({
            cliente: cliBRes.body._id,
            metodo_pago: "efectivo",
            items: [{ producto: "Soda", cantidad: 1, precio_unitario: 900, subtotal: 900 }],
            total: 900,
            monto_pagado: 900,
        });

        // Intento de IDOR reasignando venta de B al cliente de A
        const idorUpdate = await tenantB.agent.put(`/api/ventas/${ventaBRes.body._id}`).send({
            cliente: clienteAId,
        });
        expect(idorUpdate.status).toBe(404);

        // Intento de Mass Assignment sobre Cliente A (no debe borrar deuda ni cambiar businessId)
        const massAssign = await tenantA.agent.put(`/api/clientes/${clienteAId}`).send({
            nombre: "Cliente A Renombrado",
            deuda: { saldo: 0, bidones_20L: 0 },
            businessId: tenantB.usuario.businessId,
        });
        expect(massAssign.status).toBe(200);
        expect(massAssign.body.nombre).toBe("Cliente A Renombrado");
        expect(massAssign.body.deuda.saldo).toBe(5000);
        expect(massAssign.body.deuda.bidones_20L).toBe(2);
        expect(String(massAssign.body.businessId)).toBe(String(tenantA.usuario.businessId));
    });

    it("aplica RBAC estricto para empleado, autoprotección admin y Kill Switch de SuperAdmin", async () => {
        const admin = await crearAdminYAgent({
            nombre: "Dueño",
            email: "dueno@test.com",
            nombreEmpresa: "Aguas Norte",
        });

        // Registrar empleado con inviteCode
        const regEmp = await request(app).post("/api/auth/registrar").send({
            nombre: "Chofer 1",
            email: "chofer@test.com",
            password: "password123",
            inviteCode: admin.codigoVinculacion,
        });
        expect(regEmp.status).toBe(201);
        const empId = regEmp.body.usuario._id;

        // Admin no puede desactivarse a sí mismo
        const selfDisable = await admin.agent.patch(`/api/admin/usuarios/${admin.usuario._id}/activo`);
        expect(selfDisable.status).toBe(400);

        // Activar empleado
        const activateEmp = await admin.agent.patch(`/api/admin/usuarios/${empId}/activo`);
        expect(activateEmp.status).toBe(200);
        expect(activateEmp.body.activo).toBe(true);

        const empAgent = request.agent(app);
        const empLogin = await empAgent.post("/api/auth/login").send({
            email: "chofer@test.com",
            password: "password123",
        });
        expect(empLogin.status).toBe(200);

        // Empleado opera rutas de ruta diaria normalmente
        expect((await empAgent.get("/api/clientes")).status).toBe(200);
        expect((await empAgent.get("/api/ventas")).status).toBe(200);
        expect((await empAgent.get("/api/config")).status).toBe(200);

        // Empleado bloqueado en Inventario, Stats, Admin, Config PUT y SuperAdmin
        expect((await empAgent.get("/api/inventario/dashboard")).status).toBe(403);
        expect((await empAgent.patch("/api/inventario").send({ Soda: { cantidadTotal: 10 } })).status).toBe(403);
        expect((await empAgent.get("/api/stats/dashboard")).status).toBe(403);
        expect((await empAgent.get("/api/admin/usuarios")).status).toBe(403);
        expect((await empAgent.put("/api/config").send({ nombre: "Hack" })).status).toBe(403);
        expect((await empAgent.get("/api/superadmin/empresas")).status).toBe(403);

        // SuperAdmin suspende empresa y bloquea inmediatamente (403 EMPRESA_SUSPENDIDA)
        await Usuario.create({
            nombre: "Root",
            email: "root@h2app.com",
            password: "password123",
            rol: "superadmin",
            activo: true,
        });
        const superAgent = request.agent(app);
        expect((await superAgent.post("/api/auth/login").send({ email: "root@h2app.com", password: "password123" })).status).toBe(200);

        const suspend = await superAgent.patch(`/api/superadmin/empresas/${admin.usuario.businessId}/suspend`);
        expect(suspend.status).toBe(200);
        expect(suspend.body.suspendida).toBe(true);

        const blockedEmp = await empAgent.get("/api/clientes");
        expect(blockedEmp.status).toBe(403);
        expect(blockedEmp.body.code).toBe("EMPRESA_SUSPENDIDA");
    });

    it("sanitiza operadores NoSQL, soporta puntos en productos de inventario y blinda datos históricos", async () => {
        const admin = await crearAdminYAgent({
            nombre: "Admin Sec",
            email: "sec@test.com",
            nombreEmpresa: "Aguas Sec",
        });

        // NoSQL injection en login es sanitizado y rechazado
        const nosql = await request(app).post("/api/auth/login").send({
            email: { $gt: "" },
            password: "password123",
        });
        expect(nosql.status).toBe(400);

        // Producto con punto decimal en Inventario se guarda intacto
        const invRes = await admin.agent.patch("/api/inventario").send({
            "Soda 1.5L": { cantidadTotal: 30, costoReposicion: 800 },
        });
        expect(invRes.status).toBe(200);
        expect(invRes.body.inventario["Soda 1.5L"].cantidadTotal).toBe(30);

        // Ticket histórico de Bidón 20L con deuda.bidones_20L en 0 no debe quedar negativo al cobrar
        const cli = await Cliente.create({
            nombre: "Historico",
            businessId: admin.usuario.businessId,
            deuda: { saldo: 2500, bidones_20L: 0, bidones_12L: 0, sodas: 0 },
        });
        const fechaPasada = "2026-03-10";
        const venta = await Venta.create({
            cliente: cli._id,
            businessId: admin.usuario.businessId,
            fecha: new Date(`${fechaPasada}T15:00:00.000Z`),
            metodo_pago: "fiado",
            items: [{ producto: "Bidón 20L", cantidad: 1, precio_unitario: 2500, subtotal: 2500 }],
            total: 2500,
            monto_pagado: 0,
            estado: "pendiente",
        });

        const cobro = await admin.agent.post("/api/ventas/cobrar").send({
            clienteId: cli._id,
            ticketIds: [venta._id],
            pagos: [{ ticketId: venta._id, monto: 2500 }],
            envasesDevueltos: { bidones_20L: 1, bidones_12L: 0, sodas: 0 },
            metodoPago: "efectivo",
        });
        expect(cobro.status).toBe(200);

        const cliPost = await Cliente.findById(cli._id);
        expect(cliPost.deuda.saldo).toBe(0);
        expect(cliPost.deuda.bidones_20L).toBe(0);

        // Planilla de la fecha pasada reporta pago_inicial: 0 para esa venta cobrada hoy
        const planillaRes = await admin.agent.get(`/api/ventas?fecha=${fechaPasada}`);
        expect(planillaRes.status).toBe(200);
        expect(planillaRes.body.ventas).toHaveLength(1);
        expect(planillaRes.body.ventas[0].pago_inicial).toBe(0);
    });
});
