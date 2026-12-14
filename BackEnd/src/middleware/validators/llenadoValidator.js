import { body } from "express-validator";
import { manejarErroresValidacion } from "./manejarErrores.js";

export const validarCrearLlenado = [
    body("fecha")
        .notEmpty().withMessage("La fecha es obligatoria")
        .isISO8601().withMessage("La fecha debe ser un formato ISO válido"),

    body("productos")
        .optional()
        .isArray({ min: 1 }).withMessage("Debe registrar al menos un producto"),
    body("productos.*.producto")
        .if(body("productos").exists())
        .isString().trim().notEmpty().withMessage("El tipo de producto es obligatorio"),
    body("productos.*.cantidad")
        .if(body("productos").exists())
        .isInt({ min: 1 }).withMessage("La cantidad debe ser entero >= 1"),
    
    body("bidones_20L")
        .optional()
        .isInt({ min: 0 }).withMessage("Debe ser un número entero mayor o igual a 0"),
        
    body("bidones_12L")
        .optional()
        .isInt({ min: 0 }).withMessage("Debe ser un número entero mayor o igual a 0"),

    body("sodas")
        .optional()
        .isInt({ min: 0 }).withMessage("Debe ser un número entero mayor o igual a 0"),

    body("costo_total")
        .optional()
        .isFloat({ min: 0 }).withMessage("El costo total debe ser un número igual o mayor a 0"),

    manejarErroresValidacion
];

export const validarActualizarLlenado = [
    body("fecha")
        .optional()
        .isISO8601().withMessage("La fecha debe ser un formato ISO válido"),

    body("productos")
        .optional()
        .isArray({ min: 1 }).withMessage("Debe registrar al menos un producto"),
    body("productos.*.producto")
        .if(body("productos").exists())
        .isString().trim().notEmpty().withMessage("El tipo de producto es obligatorio"),
    body("productos.*.cantidad")
        .if(body("productos").exists())
        .isInt({ min: 1 }).withMessage("La cantidad debe ser entero >= 1"),
    
    body("bidones_20L")
        .optional()
        .isInt({ min: 0 }).withMessage("Debe ser un número entero mayor o igual a 0"),
        
    body("bidones_12L")
        .optional()
        .isInt({ min: 0 }).withMessage("Debe ser un número entero mayor o igual a 0"),

    body("sodas")
        .optional()
        .isInt({ min: 0 }).withMessage("Debe ser un número entero mayor o igual a 0"),

    body("costo_total")
        .optional()
        .isFloat({ min: 0 }).withMessage("El costo total debe ser un número igual o mayor a 0"),

    body().custom((value, { req }) => {
        const { fecha, productos, bidones_20L, bidones_12L, sodas, costo_total } = req.body;
        if (
            fecha === undefined &&
            productos === undefined &&
            bidones_20L === undefined &&
            bidones_12L === undefined &&
            sodas === undefined &&
            costo_total === undefined
        ) {
            throw new Error("Debe enviar al menos un campo para actualizar");
        }
        return true;
    }),

    manejarErroresValidacion
];
