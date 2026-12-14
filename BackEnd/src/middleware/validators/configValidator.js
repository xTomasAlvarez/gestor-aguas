import { body } from "express-validator";
import { manejarErroresValidacion } from "./manejarErrores.js";

export const validarActualizarConfig = [
    body("nombre")
        .optional()
        .trim()
        .isString().withMessage("El nombre debe ser un texto")
        .isLength({ min: 2, max: 100 }).withMessage("El nombre debe tener entre 2 y 100 caracteres"),
    
    body("logo")
        .optional({ values: "null" })
        .isString().withMessage("El logo debe ser un texto")
        .isURL({ protocols: ["http", "https"], require_protocol: true }).withMessage("El logo debe ser una URL válida"),

    body("telefono")
        .optional({ values: "falsy" })
        .trim()
        .isString().withMessage("El teléfono debe ser un texto")
        .isLength({ min: 6, max: 20 }).withMessage("El teléfono debe tener entre 6 y 20 caracteres"),

    body("productos")
        .optional()
        .isArray().withMessage("Los productos deben ser un array"),

    body("productos.*.key")
        .if(body("productos").exists())
        .isString().trim().notEmpty().withMessage("Cada producto debe tener una key válida"),

    body("productos.*.label")
        .if(body("productos").exists())
        .isString().trim().notEmpty().withMessage("Cada producto debe tener un nombre válido"),

    body("productos.*.precioDefault")
        .if(body("productos").exists())
        .isFloat({ min: 0 }).withMessage("El precioDefault debe ser mayor o igual a 0"),

    body("onboardingCompletado")
        .optional()
        .isBoolean().withMessage("El onboardingCompletado debe ser booleano"),

    body().custom((value, { req }) => {
        const { nombre, logo, telefono, productos, onboardingCompletado } = req.body;
        if (nombre === undefined && logo === undefined && telefono === undefined && productos === undefined && onboardingCompletado === undefined) {
            throw new Error("Debe enviar al menos un campo para actualizar");
        }
        return true;
    }),

    manejarErroresValidacion
];
