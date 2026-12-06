import { z } from 'zod';

/**
 * Zod 4 prueba `Function("")` la primera vez que valida un objeto para compilar validadores más
 * rápidos. La CSP de la web prohíbe `eval` (`script-src 'self'`, SPEC-tls TL-D4): la prueba falla,
 * Zod sigue igual, pero cada carga de página registra una violación. En modo `jitless` no lo
 * intenta. La web valida formularios y respuestas pequeñas, así que no se nota la diferencia.
 * Se importa primero en `main.tsx`.
 */
z.config({ jitless: true });
