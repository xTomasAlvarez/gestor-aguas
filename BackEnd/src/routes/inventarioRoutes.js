import { Router } from "express";
import { obtenerDashboard, actualizarInventario } from "../controllers/inventarioController.js";
import { validarActualizarInventario } from "../middleware/validators/inventarioValidator.js";
import { proteger, soloAdmin } from "../middleware/authMiddleware.js";

const router = Router();
router.use(proteger, soloAdmin);

router.get("/dashboard", obtenerDashboard);
router.patch("/", validarActualizarInventario, actualizarInventario);

export default router;
