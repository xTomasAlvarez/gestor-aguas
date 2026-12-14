import { describe, it, expect } from "vitest";
import {
    normalizarTextoProducto,
    clasificarEnvase,
    canonicalProductKey,
} from "../productos";
import { prepararFechaBackend } from "../format";

describe("productos & format - Unit Tests", () => {
    it("normalizarTextoProducto y clasificarEnvase reconocen variantes con y sin tilde", () => {
        expect(normalizarTextoProducto("Bidón 20L")).toBe("bidon 20l");
        expect(clasificarEnvase("Bidón 20L")).toBe("bidones_20L");
        expect(clasificarEnvase("Bidon 12L")).toBe("bidones_12L");
        expect(clasificarEnvase("Soda")).toBe("sodas");
        expect(clasificarEnvase("Dispenser")).toBeNull();
    });

    it("canonicalProductKey preserva claves canónicas de envases", () => {
        expect(canonicalProductKey("Bidón 20L", "fallback")).toBe("Bidon 20L");
        expect(canonicalProductKey("Bidón 12L", "fallback")).toBe("Bidon 12L");
        expect(canonicalProductKey("Soda", "fallback")).toBe("Soda");
        expect(canonicalProductKey("Hielo 5kg", "hielo_5kg")).toBe("hielo_5kg");
    });

    it("prepararFechaBackend mantiene el mismo día calendario en UTC y ART para fechas YYYY-MM-DD", () => {
        const iso = prepararFechaBackend("2026-03-15");
        expect(iso.slice(0, 10)).toBe("2026-03-15");
    });
});
