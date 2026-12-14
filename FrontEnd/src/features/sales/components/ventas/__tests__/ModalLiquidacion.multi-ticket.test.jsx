import { describe, test, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MantineProvider } from "@mantine/core";

vi.mock("@/features/sales/services/ventasService", () => ({
    registrarCobranza: vi.fn(),
}));

vi.mock("react-hot-toast", () => ({
    default: {
        error: vi.fn(),
        success: vi.fn(),
    },
}));

vi.mock("@/shared/components/CounterInput", () => ({
    default: function MockCounterInput({ label, value, onChange, max }) {
        return (
            <div>
                <label>{label}</label>
                <input
                    aria-label={label}
                    type="number"
                    value={value}
                    onChange={(e) => onChange(Number(e.target.value))}
                    max={max}
                    min={0}
                />
            </div>
        );
    },
}));

vi.mock("@/shared/utils/format", () => ({
    formatPeso: (val) => `$${val}`,
    formatFecha: () => "01/01/2024",
}));

import { registrarCobranza } from "@/features/sales/services/ventasService";
import toast from "react-hot-toast";
import ModalLiquidacion from "../ModalLiquidacion";

const renderModal = (props) =>
    render(
        <MantineProvider>
            <ModalLiquidacion {...props} />
        </MantineProvider>
    );

const mockTickets = [
    {
        _id: "ticket1",
        fecha: "2024-01-01",
        total: 100,
        monto_pagado: 0,
        estado: "pendiente",
        items: [
            { producto: "Bidón 20L", cantidad: 2 },
            { producto: "Soda", cantidad: 1 },
        ],
        envases_devueltos: { bidones_20L: 0, bidones_12L: 0, sodas: 0 },
    },
    {
        _id: "ticket2",
        fecha: "2024-01-05",
        total: 150,
        monto_pagado: 50,
        estado: "pago_parcial",
        items: [{ producto: "Bidón 12L", cantidad: 3 }],
        envases_devueltos: { bidones_20L: 0, bidones_12L: 1, sodas: 0 },
    },
    {
        _id: "ticket3",
        fecha: "2024-01-10",
        total: 80,
        monto_pagado: 0,
        estado: "pendiente",
        items: [{ producto: "Soda", cantidad: 5 }],
        envases_devueltos: { bidones_20L: 0, bidones_12L: 0, sodas: 0 },
    },
];

describe("ModalLiquidacion - Multi-Ticket", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        registrarCobranza.mockResolvedValue({
            message: "Liquidación múltiple registrada",
            ventas: [],
        });
    });

    test("Permite seleccionar múltiples checkboxes", async () => {
        const user = userEvent.setup();
        renderModal({
            opened: true,
            onClose: vi.fn(),
            clienteId: "cliente1",
            tickets: mockTickets,
            onExito: vi.fn(),
        });

        const checkboxes = screen.getAllByRole("checkbox");
        await user.click(checkboxes[0]);
        await user.click(checkboxes[1]);

        expect(checkboxes[0]).toBeChecked();
        expect(checkboxes[1]).toBeChecked();
    });

    test("Muestra tabla de distribución de montos y detecta envases con tilde", async () => {
        const user = userEvent.setup();
        renderModal({
            opened: true,
            onClose: vi.fn(),
            clienteId: "cliente1",
            tickets: mockTickets,
            onExito: vi.fn(),
        });

        const checkboxes = screen.getAllByRole("checkbox");
        await user.click(checkboxes[0]);

        expect(screen.getByText(/Distribución de Pagos \(1 ticket\)/i)).toBeInTheDocument();
        expect(screen.getByText("Devolver Bidones 20L")).toBeInTheDocument();
        expect(screen.getByText("Devolver Sodas")).toBeInTheDocument();
    });

    test("Limpia la tabla al deseleccionar un ticket", async () => {
        const user = userEvent.setup();
        renderModal({
            opened: true,
            onClose: vi.fn(),
            clienteId: "cliente1",
            tickets: mockTickets,
            onExito: vi.fn(),
        });

        const checkboxes = screen.getAllByRole("checkbox");
        await user.click(checkboxes[0]);
        expect(screen.getByText(/Distribución de Pagos/i)).toBeInTheDocument();

        await user.click(checkboxes[0]);
        expect(screen.queryByText(/Distribución de Pagos/i)).not.toBeInTheDocument();
    });

    test("Permite editar montos en la tabla y valida exceso sobre deuda total", async () => {
        const user = userEvent.setup();
        renderModal({
            opened: true,
            onClose: vi.fn(),
            clienteId: "cliente1",
            tickets: mockTickets,
            onExito: vi.fn(),
        });

        const checkboxes = screen.getAllByRole("checkbox");
        await user.click(checkboxes[0]);

        const montoInput = screen.getByPlaceholderText("0");
        fireEvent.change(montoInput, { target: { value: "50" } });
        expect(montoInput.value).toBe("50");

        const confirmBtn = screen.getByRole("button", { name: /confirmar liquidación/i });
        expect(confirmBtn).not.toBeDisabled();

        // Exceder deuda (100) debe deshabilitar el botón de confirmar
        fireEvent.change(montoInput, { target: { value: "150" } });
        expect(confirmBtn).toBeDisabled();
    });

    test("Rechaza seleccionar más de 10 tickets en una transacción", async () => {
        const user = userEvent.setup();
        const manyTickets = Array.from({ length: 12 }, (_, i) => ({
            _id: `ticket${i}`,
            fecha: "2024-01-01",
            total: 100,
            monto_pagado: 0,
            estado: "pendiente",
            items: [{ producto: "Item", cantidad: 1 }],
            envases_devueltos: { bidones_20L: 0, bidones_12L: 0, sodas: 0 },
        }));

        renderModal({
            opened: true,
            onClose: vi.fn(),
            clienteId: "cliente1",
            tickets: manyTickets,
            onExito: vi.fn(),
        });

        const checkboxes = screen.getAllByRole("checkbox");
        for (let i = 0; i < 11; i++) {
            await user.click(checkboxes[i]);
        }

        expect(checkboxes[10]).not.toBeChecked();
        expect(toast.error).toHaveBeenCalledWith("Máximo 10 tickets por transacción.");
    });

    test("Envía el payload correcto con API multi-ticket", async () => {
        const user = userEvent.setup();
        const mockOnClose = vi.fn();
        const mockOnExito = vi.fn();

        renderModal({
            opened: true,
            onClose: mockOnClose,
            clienteId: "cliente1",
            tickets: mockTickets,
            onExito: mockOnExito,
        });

        const checkboxes = screen.getAllByRole("checkbox");
        await user.click(checkboxes[0]);
        await user.click(checkboxes[1]);

        const inputs = screen.getAllByPlaceholderText("0");
        fireEvent.change(inputs[0], { target: { value: "100" } });
        fireEvent.change(inputs[1], { target: { value: "50" } });

        await user.click(screen.getByRole("button", { name: /confirmar liquidación/i }));

        expect(registrarCobranza).toHaveBeenCalledWith({
            clienteId: "cliente1",
            ticketIds: ["ticket1", "ticket2"],
            pagos: [
                { ticketId: "ticket1", monto: 100 },
                { ticketId: "ticket2", monto: 50 },
            ],
            envasesDevueltos: { bidones_20L: 0, bidones_12L: 0, sodas: 0 },
            metodoPago: "efectivo",
        });
    });
});
