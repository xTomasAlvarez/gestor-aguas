# Política de Seguridad — H2APP

## Reporte de Vulnerabilidades
Si descubrís una vulnerabilidad de seguridad en H2APP, por favor **no abras un issue público**. Reportala de forma privada al equipo mantenedor indicando pasos de reproducción, impacto estimado y endpoint o componente afectado.

## Controles DevSecOps Implementados
- **Autenticación y Sesiones:** Cookies `HttpOnly` con firma JWT, expiración de 12 h, limpieza automática al desloguear o desactivar usuarios, y verificación inmediata de estado `activo` (Kill Switch) en cada request.
- **Aislamiento Multi-Tenant y RBAC:** `businessId` derivado exclusivamente del usuario autenticado en el servidor, validación estricta por rol (`superadmin` > `admin` > `empleado`), y whitelist explícita de campos editables para prevenir *Mass Assignment* e *IDOR*.
- **Protección Perimetral y Entrada:** `helmet`, CORS restringido por origen, `express-rate-limit` con `trust proxy`, validación con `express-validator`, sanitización recursiva contra operadores NoSQL (`$`) y *prototype pollution*, y cabeceras HTTP de seguridad en Vercel.
- **Controles en Pipeline CI/CD:**
  - Escaneo de secretos en historial y PRs con **Gitleaks**.
  - Auditoría SCA bloqueante en dependencias de producción (`npm audit --omit=dev --audit-level=high`) y revisión de dependencias en PRs.
  - Análisis SAST semanal y por PR con **GitHub CodeQL** (`security-extended`).
  - Pruebas automatizadas unitarias, basadas en propiedades, de integración RBAC/Multi-Tenant y E2E Full-Stack antes de habilitar el *Quality Gate*.
