import { body } from "express-validator";
import { manejarErroresValidacion } from "./manejarErrores.js";

export const validarActualizarInventario = [
    body("*").isObject().withMessage("Cada producto debe ser un objeto"),
    body("*.cantidadTotal").optional().isInt({ min: 0 }).withMessage("Debe ser entero >= 0"),
    body("*.costoReposicion").optional().isFloat({ min: 0 }).withMessage("Debe ser número mayor o igual a 0"),

    body().custom((value, { req }) => {
        if (Object.keys(req.body).length === 0) {
            throw new Error("Debe enviar al menos un producto para actualizar");
        }
        return true;
    }),

    manejarErroresValidacion
];
