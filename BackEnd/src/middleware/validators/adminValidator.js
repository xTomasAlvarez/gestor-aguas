import { body } from "express-validator";
import { manejarErroresValidacion } from "./manejarErrores.js";

export const validarCrearEmpresa = [
    body("nombre")
        .trim()
        .notEmpty().withMessage("El nombre es obligatorio")
        .isString().withMessage("El nombre debe ser un texto")
        .isLength({ min: 2, max: 100 }).withMessage("El nombre debe tener entre 2 y 100 caracteres"),

    manejarErroresValidacion
];
