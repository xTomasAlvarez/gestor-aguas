import { test, expect } from "@playwright/test";

const BASE_URL = process.env.BASE_URL || "http://localhost:5173";
const MASTER_CODE = process.env.MASTER_ADMIN_CODE || "E2E_MASTER_2026";

test.describe("Flujo Crítico Full-Stack E2E (Registro → Onboarding → Clientes → Fiados → Liquidación → Planilla)", () => {
    test("completa el ciclo comercial y financiero completo sin errores ni inconsistencias", async ({ page }) => {
        test.setTimeout(60000);
        const unique = Date.now();
        const email = `e2e.admin.${unique}@h2app.test`;
        const password = "Password123!";
        const empresaNombre = `Distribuidora E2E ${unique}`;

        // 1. Registro de nueva empresa como Admin
        await page.goto(`${BASE_URL}/register`);
        await page.getByRole("button", { name: /Crear empresa nueva/i }).click();
        await page.getByPlaceholder("Juan Perez").fill("Admin E2E");
        await page.getByPlaceholder("tu@email.com").fill(email);
        await page.getByPlaceholder("Mín. 6 caracteres").fill(password);
        await page.getByPlaceholder("Repetí la contraseña").fill(password);
        await page.getByPlaceholder("Ej: Aguas Trancas").fill(empresaNombre);
        await page.getByPlaceholder("Código de autorización").fill(MASTER_CODE);
        await page.getByRole("button", { name: "Crear empresa" }).click();

        await expect(page.getByText("¡Empresa creada!")).toBeVisible({ timeout: 15000 });
        await page.getByRole("button", { name: /Ir al inicio de sesión/i }).click();

        // 2. Login real (cookie HttpOnly) y redirección a Onboarding
        await page.getByPlaceholder("tu@email.com").fill(email);
        await page.getByPlaceholder("••••••••").fill(password);
        await page.getByRole("button", { name: "Ingresar" }).click();

        await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 });
        await expect(page.getByText("Configuremos tu Distribuidora")).toBeVisible();

        // 3. Completar Wizard de Onboarding (Paso 1 y Paso 2)
        await page.getByPlaceholder("Ej: Aguas Cristalinas").fill(empresaNombre);
        await page.getByRole("button", { name: /Siguiente/i }).click();
        await expect(page.getByText("Tu Catálogo Inical")).toBeVisible();
        await page.getByRole("button", { name: /Finalizar y Entrar/i }).click();

        await expect(page).toHaveURL(/\/clientes/, { timeout: 15000 });

        // 4. Crear dos clientes SIN teléfono (valida el fix de sparse index + validator)
        await page.getByPlaceholder("Nombre y apellido *").fill("Cliente Sin Tel 1");
        await page.getByRole("button", { name: "Guardar cliente" }).click();
        await expect(page.getByText("Cliente Sin Tel 1")).toBeVisible({ timeout: 10000 });

        await page.getByPlaceholder("Nombre y apellido *").fill("Cliente Sin Tel 2");
        await page.getByRole("button", { name: "Guardar cliente" }).click();
        await expect(page.getByText("Cliente Sin Tel 2")).toBeVisible({ timeout: 10000 });

        // 5. Ir a Ventas y registrar 2 ventas fiado de "Bidón 20L"
        await page.getByRole("link", { name: "Ventas" }).first().click();
        await expect(page).toHaveURL(/\/ventas/);

        for (let i = 0; i < 2; i++) {
            await page.getByRole("button", { name: /\+ Nueva venta/i }).click();
            const ventaDialog = page.getByRole("dialog", { name: "Nueva venta" });
            await ventaDialog.getByPlaceholder("Buscar cliente...").fill("Cliente Sin Tel 1");
            await ventaDialog.getByRole("button", { name: /Cliente Sin Tel 1/i }).click();

            // Método de pago = Fiado
            const selectMetodo = ventaDialog.locator("select").first();
            await selectMetodo.selectOption("fiado");

            // Incrementar primer producto (Bidón 20L) en 1 unidad
            await ventaDialog.getByRole("button", { name: "+", exact: true }).first().click();
            await ventaDialog.getByRole("button", { name: "Registrar venta" }).click();
            await expect(ventaDialog).toHaveCount(0, { timeout: 10000 });
        }

        // Verificar en Clientes que muestra deuda de envases Bidón 20L (2) y deuda monetaria
        await page.getByRole("link", { name: "Clientes" }).first().click();
        await expect(page).toHaveURL(/\/clientes/);
        await expect(page.getByText("Con deuda", { exact: true }).first()).toBeVisible({ timeout: 10000 });

        // 6. Liquidar ambos tickets en Modo Pago de deuda (Multi-Ticket + FIFO)
        await page.getByRole("link", { name: "Ventas" }).first().click();
        await page.getByRole("button", { name: /\+ Nueva venta/i }).click();
        const cobroDialog = page.getByRole("dialog", { name: "Nueva venta" });
        await cobroDialog.getByRole("button", { name: /Modo: Venta/i }).click();
        await cobroDialog.getByPlaceholder("Buscar cliente...").fill("Cliente Sin Tel 1");
        await cobroDialog.getByRole("button", { name: /Cliente Sin Tel 1/i }).click();

        await cobroDialog.getByText(/Toca para liquidar deuda/i).click();
        const liqModal = page.getByRole("dialog", { name: "Liquidación de Deuda" });
        await expect(liqModal).toBeVisible();

        const modalChecks = liqModal.getByRole("checkbox");
        await expect(modalChecks).toHaveCount(2);
        await modalChecks.nth(0).click();
        await modalChecks.nth(1).click();

        // Validar que el botón "Devolver Bidones 20L" aparece gracias a la normalización de tilde
        await expect(liqModal.getByText("Devolver Bidones 20L")).toBeVisible();
        const montoInputs = liqModal.getByPlaceholder("0");
        await montoInputs.nth(0).fill("2500");
        await montoInputs.nth(1).fill("2500");

        // Devolver 2 bidones 20L (botón + dentro de CounterInput del modal)
        const plusButtons = liqModal.getByRole("button", { name: "+", exact: true });
        await plusButtons.first().click();
        await plusButtons.first().click();

        await liqModal.getByRole("button", { name: "Confirmar Liquidación" }).click();
        await expect(liqModal).toHaveCount(0, { timeout: 10000 });
        await expect(cobroDialog).toHaveCount(0, { timeout: 10000 });

        // 7. Navegar a Planilla Diaria y cambiar a un día sin ventas (verifica ausencia de crash de hooks)
        await page.getByRole("link", { name: "Planilla" }).first().click();
        await expect(page).toHaveURL(/\/planilla/);
        await expect(page.getByText("Arqueo de caja")).toBeVisible();

        const dateInput = page.locator('input[type="date"]');
        await dateInput.fill("2025-01-01");
        await expect(page.getByText("Sin ventas para este dia.")).toBeVisible({ timeout: 10000 });

        // 8. Logout estable desde Navbar sin rebote
        await page.getByRole("button", { name: new RegExp(empresaNombre, "i") }).click();
        await page.getByRole("button", { name: "Cerrar sesión" }).click();
        await page.getByRole("button", { name: "Salir" }).click();
        await expect(page).toHaveURL(/\/login/, { timeout: 10000 });
    });
});
