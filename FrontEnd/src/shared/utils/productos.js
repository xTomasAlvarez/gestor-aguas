// Métodos de pago (estáticos, no dependen de la empresa por ahora)
export const METODOS_PAGO = [
    { value: "efectivo",      label: "Efectivo"      },
    { value: "fiado",         label: "Fiado"         },
    { value: "transferencia", label: "Transferencia" },
];

export const normalizarTextoProducto = (str = "") =>
    String(str)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/_/g, " ")
        .replace(/\s+/g, " ")
        .trim();

export const clasificarEnvase = (producto) => {
    const norm = normalizarTextoProducto(producto);
    if (!norm) return null;
    if (norm.includes("bidon") && norm.includes("20")) return "bidones_20L";
    if (norm.includes("bidon") && norm.includes("12")) return "bidones_12L";
    if (norm === "soda" || norm === "sodas" || norm.includes("sifon")) return "sodas";
    return null;
};

export const canonicalProductKey = (label, fallbackKey = "") => {
    const tipo = clasificarEnvase(label);
    if (tipo === "bidones_20L") return "Bidon 20L";
    if (tipo === "bidones_12L") return "Bidon 12L";
    if (tipo === "sodas") return "Soda";
    return fallbackKey;
};
