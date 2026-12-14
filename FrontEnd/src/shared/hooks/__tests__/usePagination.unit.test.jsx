import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import usePagination from "../usePagination";

describe("usePagination - Unit Tests", () => {
    const sampleData = Array.from({ length: 25 }, (_, i) => ({ id: i + 1 }));

    it("pagina datos correctamente y permite cambiar de página", () => {
        const { result } = renderHook(() => usePagination({ data: sampleData, initialItemsPerPage: 10 }));

        expect(result.current.totalPaginas).toBe(3);
        expect(result.current.items).toHaveLength(10);
        expect(result.current.items[0].id).toBe(1);

        act(() => {
            result.current.setPaginaActual(2);
        });
        expect(result.current.items[0].id).toBe(11);

        act(() => {
            result.current.resetPagination();
        });
        expect(result.current.paginaActual).toBe(1);
    });

    it("soporta modo 'Todos' mostrando todos los elementos en una sola página", () => {
        const { result } = renderHook(() => usePagination({ data: sampleData, initialItemsPerPage: 10 }));

        act(() => {
            result.current.setItemsPorPagina("Todos");
        });

        expect(result.current.totalPaginas).toBe(1);
        expect(result.current.items).toHaveLength(25);
    });
});
