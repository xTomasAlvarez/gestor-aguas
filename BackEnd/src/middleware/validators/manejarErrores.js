import { validationResult } from "express-validator";

export const manejarErroresValidacion = (req, res, next) => {
    const errores = validationResult(req);
    if (!errores.isEmpty()) {
        return res.status(400).json({
            message: "Datos de entrada inválidos.",
            errores: errores.array().map((e) => ({
                campo: e.path,
                mensaje: e.msg,
            })),
        });
    }
    next();
};
