// ── Helpers de deuda ──────────────────────────────────────────────────────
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

// Devuelve el saldo monetario pendiente de una venta (nunca negativo)
export const saldoPendiente = (total, pagado) =>
    Math.max(0, (total ?? 0) - (pagado ?? 0));

export const calcularEnvasesPrestados = (items = []) => {
    const prestados = { bidones_20L: 0, bidones_12L: 0, sodas: 0 };
    for (const item of items) {
        const tipo = clasificarEnvase(item?.producto);
        if (tipo) prestados[tipo] += Number(item?.cantidad || 0);
    }
    return prestados;
};

// Construye el objeto $inc de Mongoose para actualizar envases adeudados.
// multiplicador = 1 para sumar, -1 para revertir.
export const construirIncDeuda = (items = [], multiplicador = 1) => {
    const inc = {};
    for (const item of items) {
        const tipo = clasificarEnvase(item?.producto);
        if (tipo) {
            inc[`deuda.${tipo}`] = (inc[`deuda.${tipo}`] || 0) + item.cantidad * multiplicador;
        }
    }
    return inc;
};

// Construye el objeto $inc de Mongoose para la devolución física de envases.
// Recibe objeto { bidones_20L, bidones_12L, sodas } y opcionalmente un multiplicador
export const construirIncDevolucionEnvases = (envasesDevueltos = {}, multiplicador = 1) => {
    const inc = {};
    if (envasesDevueltos.bidones_20L) inc["deuda.bidones_20L"] = -(envasesDevueltos.bidones_20L * multiplicador);
    if (envasesDevueltos.bidones_12L) inc["deuda.bidones_12L"] = -(envasesDevueltos.bidones_12L * multiplicador);
    if (envasesDevueltos.sodas)       inc["deuda.sodas"]       = -(envasesDevueltos.sodas * multiplicador);
    return inc;
};

// Aplica un delta atómico sobre Cliente.deuda.* garantizando piso en 0 para compatibilidad con datos históricos
export const aplicarDeltaDeudaCliente = async (ClienteModel, clienteId, businessId, delta = {}, options = {}) => {
    const campos = ["saldo", "bidones_20L", "bidones_12L", "sodas"];
    const setStage = {};
    for (const campo of campos) {
        const d = delta[`deuda.${campo}`];
        if (typeof d === "number" && d !== 0) {
            setStage[`deuda.${campo}`] = {
                $max: [0, { $add: [{ $ifNull: [`$deuda.${campo}`, 0] }, d] }],
            };
        }
    }
    if (Object.keys(setStage).length === 0) return;
    await ClienteModel.findOneAndUpdate(
        { _id: clienteId, businessId },
        [{ $set: setStage }],
        { ...options, updatePipeline: true }
    );
};
