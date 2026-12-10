# Tus Antojos como PWA

Esta guía explica qué significa que Tus Antojos sea una **PWA (Progressive Web App)**, qué está implementado, qué todavía depende de internet y cómo probar, instalar y presentar la aplicación.

Está escrita para el equipo administrativo, pero incluye referencias a los archivos reales del proyecto para que pueda verificarse cada afirmación.

---

## 1. Resumen ejecutivo

Tus Antojos es una aplicación web construida con React y desplegada en Vercel que se puede instalar en escritorio y dispositivos móviles. Se comporta como una aplicación independiente: tiene su propio ícono, abre una ventana sin pestañas del navegador y puede mostrar la parte visual de la aplicación sin conexión.

La PWA tiene tres componentes principales:

| Componente              | Responsabilidad                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------- |
| **Manifest**            | Describe el nombre, ícono, idioma, colores y modo de apertura                                        |
| **Service worker**      | Guarda una copia de la aplicación en el navegador y decide cuándo usar archivos guardados            |
| **Capa de integración** | Conecta la actualización del service worker con avisos visibles y permite comprobar versiones nuevas |

Importante: **PWA no significa que todos los datos estén disponibles sin conexión**. La PWA guarda el código y las imágenes; además, la caja guarda en IndexedDB una copia del catálogo y una **cola de pedidos cobrados en efectivo** que se envían solos al volver la conexión (sección 7). Iniciar sesión por primera vez, la cocina en tiempo real, el pago QR y la administración necesitan internet.

---

## 2. ¿Qué requisitos tiene una PWA?

Una PWA necesita, como mínimo:

1. Servirse mediante **HTTPS**.
2. Tener un **manifest** válido.
3. Tener un **service worker** registrado.

Vercel entrega el sitio por HTTPS. El manifest se genera durante el build. El service worker se genera con Workbox y se registra desde `PwaUpdater.tsx`.

### Conceptos que conviene diferenciar

- **Instalación:** crea un acceso directo que abre Tus Antojos en su propia ventana.
- **Caché:** guarda recursos en el dispositivo para poder reutilizarlos.
- **Precache:** descarga con anticipación el JavaScript, el CSS y las imágenes del build.
- **Runtime cache:** guarda recursos encontrados durante el uso, por ejemplo fotos del catálogo.
- **Service worker:** proceso del navegador que controla las solicitudes de red de la aplicación.
- **IndexedDB:** almacenamiento local del navegador para datos que deben sobrevivir una recarga o la pérdida de conexión. Guarda la cola offline de pedidos y la última copia del catálogo de la caja (base `tus-antojos`).
- **Sincronización:** proceso posterior que envía pedidos offline al servidor al recuperar la conexión.

---

## 3. ¿Por qué se eligió una PWA para Tus Antojos?

### 3.1 Continuidad en la caja

El problema central es que una caída de internet no debería obligar a cerrar la caja. Con el módulo `offline-print`:

- La interfaz carga sin conexión desde el service worker.
- La caja usa la última copia guardada del catálogo y de las promociones.
- Cada venta en **efectivo** sin red queda en una cola en IndexedDB, sobrevive a recargas y se envía sola al volver la conexión, **sin duplicarse** (cada pedido lleva un `clientOrderId` único y la API es idempotente).
- Sin red **solo se cobra en efectivo**: el pago QR necesita conexión (`SPEC.md` S7).
- Está comprobado con una prueba E2E: 20 ventas sin red, recarga, y sincronización en menos de 10 s sin duplicados (CE-06).

### 3.2 Un solo código para varios dispositivos

React se usa una sola vez para escritorio, tablet y móvil:

| Rol            | Uso previsto     | Navegador recomendado                 |
| -------------- | ---------------- | ------------------------------------- |
| Caja           | PC o laptop      | Chrome o Edge                         |
| Cocina         | Tablet           | Chrome o Edge                         |
| Administración | Laptop o celular | Chrome, Edge o Safari para uso básico |

No hace falta publicar una aplicación separada en Google Play o en App Store, ni mantener binarios distintos para Windows, Android e iOS.

### 3.3 Instalación sin tiendas

La instalación se hace directamente desde el navegador:

- Chrome y Edge pueden mostrar un botón o ícono de instalación.
- Android permite desde el menú del navegador una opción como _Instalar aplicación_ o _Agregar a pantalla principal_.
- iPhone y iPad no ofrecen una instalación automática igual: se usa _Compartir → Añadir a pantalla de inicio_ en Safari.

### 3.4 Actualizaciones controladas

Si se publica una versión nueva, la aplicación:

1. Descarga el nuevo service worker.
2. Detecta que el build cambió.
3. Muestra una alerta sin recargar sola.
4. Permite actualizar ahora o posponer.

Esto se decidió así porque una actualización automática podría borrar un carrito o una venta que el cajero está atendiendo.

### 3.5 Menor carga de desarrollo

Mantener una PWA evita:

- Publicar en tiendas.
- Esperar revisiones de terceros.
- Crear proyectos nativos separados.
- Mantener instalaciones manuales en cada dispositivo.

La limitación es que una PWA no tiene acceso automático a todo el hardware o a todas las funciones de los sistemas operativos.

### 3.6 Hardware local

Chrome y Edge de escritorio permiten solicitar permisos para dispositivos USB o serial. Esto habilita la impresión directa en impresoras térmicas compatibles mediante WebUSB y Web Serial.

La política de Vercel permite:

- `usb=(self)` para WebUSB.
- `serial=(self)` para Web Serial.

Si el navegador o el hardware no admite WebUSB/Web Serial, el respaldo es imprimir con el navegador (`window.print()`) usando una plantilla de 80 o 58 mm; ya está implementado (sección 8, _Impresión_).

---

## 4. Comparación para presentar el proyecto

| Característica                | Página web normal | PWA Tus Antojos                  | App nativa                        |
| ----------------------------- | ----------------- | -------------------------------- | --------------------------------- |
| Se abre con una URL           | Sí                | Sí                               | No necesariamente                 |
| Se puede instalar             | No                | Sí                               | Sí                                |
| Tiene ícono propio            | Depende           | Sí                               | Sí                                |
| Abre sin conexión visualmente | No                | Sí, según caché                  | Sí                                |
| Requiere tienda               | No                | No                               | Generalmente sí                   |
| Usa un solo proyecto web      | Sí                | Sí                               | No                                |
| Actualización                 | Al recargar       | Con aviso y decisión del usuario | Depende de tienda o actualización |
| Acceso USB/serial             | Limitado          | Sí en Chrome/Edge compatibles    | Sí                                |
| Costo de mantenimiento        | Bajo              | Bajo                             | Mayor                             |

---

## 5. Arquitectura PWA de Tus Antojos

```text
Usuario
  |
  | abre la URL / instala el acceso
  v
Navegador
  |
  +--> Manifest: nombre, íconos, modo standalone
  |
  +--> Service worker
  |      +--> Precache: JS, CSS, HTML e íconos
  |      +--> Fotos: caché temporal del catálogo
  |      +--> Navegación: sirve index.html sin conexión
  |
  +--> React
         |
         +--> Supabase Auth / Base de datos / Realtime
         |    (requieren conexión)
         |
         +--> API NestJS
         |    (requieren conexión)
         |
         +--> IndexedDB (base "tus-antojos")
              +--> outbox: pedidos cobrados sin conexión
              +--> snapshots: última copia del catálogo de la caja
```

El navegador controla los archivos guardados. React controla la interfaz. Supabase y NestJS controlan datos y operaciones en servidor.

---

## 6. Cómo está configurado

| Archivo                                | Función                                                      |
| -------------------------------------- | ------------------------------------------------------------ |
| `apps/web/vite.config.ts`              | Configura el manifest, Workbox, caché y actualizaciones      |
| `apps/web/src/app/PwaUpdater.tsx`      | Registra el service worker y presenta toasts                 |
| `apps/web/src/app/PwaUpdater.test.tsx` | Prueba los avisos de actualización y modo offline            |
| `apps/web/src/main.tsx`                | Monta `PwaUpdater` dentro de la aplicación React             |
| `apps/web/public/logo.svg`             | Logo base para generar los íconos                            |
| `apps/web/pwa-assets.config.ts`        | Configura la generación de íconos                            |
| `apps/web/public/`                     | Contiene favicon e íconos finales                            |
| `apps/web/index.html`                  | Define título, tema, viewport y etiquetas específicas de iOS |
| `apps/web/vercel.json`                 | Configura caché HTTP, SPA, seguridad y permisos USB/serial   |

### 6.1 Manifest

El archivo final se genera como `manifest.webmanifest` al crear el build:

- **`name`:** Tus Antojos.
- **`short_name`:** Tus Antojos.
- **`description`:** Punto de venta, cocina y administración.
- **`lang`:** español.
- **`dir`:** izquierda a derecha.
- **`id`, `start_url`, `scope`:** `/`, por lo que toda la aplicación inicia en la raíz.
- **`display`:** `standalone`, para abrir en su propia ventana.
- **`orientation`:** `any`, compatible con distintas posiciones de tablet.
- **`theme_color`:** `#f28c28` (el naranja de la marca), usado por el navegador y la ventana instalada.
- **`background_color`:** `#ffffff`.
- **Categorías:** negocio, alimentación y productividad.

Los íconos disponibles son:

| Archivo                        |    Tamaño | Uso                                      |
| ------------------------------ | --------: | ---------------------------------------- |
| `pwa-64x64.png`                |   64 × 64 | Íconos pequeños                          |
| `pwa-192x192.png`              | 192 × 192 | Android y accesos                        |
| `pwa-512x512.png`              | 512 × 512 | Splash e instalación                     |
| `maskable-icon-512x512.png`    | 512 × 512 | Android puede recortarlo de forma segura |
| `apple-touch-icon-180x180.png` | 180 × 180 | Acceso en iOS                            |
| `favicon.ico`                  |   48 × 48 | Pestaña del navegador                    |

El ícono _maskable_ tiene contenido protegido alrededor del borde para que Android pueda mostrarlo dentro de círculos o cuadrados redondeados sin cortar el logo.

### 6.2 Service worker

El modo `generateSW` de Workbox crea el archivo `sw.js` durante el build. Su comportamiento es el siguiente:

#### Precache

`globPatterns` incluye JavaScript, CSS, HTML, imágenes, SVG, fuentes WOFF2 e iconos. El service worker guarda todo el app shell de un build estable.

Cuando una ruta ya es conocida, el navegador puede mostrar la interfaz aunque no haya internet.

#### Navegación SPA

`navigateFallback: 'index.html'` hace que rutas como `/caja`, `/cocina` o `/admin/...` sean atendidas por `index.html` cuando no hay red. Luego React Router decide qué vista mostrar.

Esto evita que una PWA con React Router trate una ruta interna como si fuera una página inexistente.

#### Caché de fotos

Las imágenes cuyo nombre de ruta comienza con `/storage/v1/object/public/` usan la estrategia **StaleWhileRevalidate**:

1. Se muestra inmediatamente la foto guardada, si existe.
2. En segundo plano se consulta una copia nueva.
3. Si la red responde, la caché se reemplaza para usos posteriores.

Los límites son:

- Máximo 300 fotos.
- Máximo 30 días por entrada.
- Solo se guarda una respuesta HTTP sin error o una respuesta opaca válida.

#### Contenido que no se guarda

Por diseño no se almacenan automáticamente en caché:

- Login y autenticación.
- Pedidos y datos de Supabase.
- Suscripciones Realtime.
- Respuestas de la API NestJS.

Esto evita mostrar usuarios, inventarios o precios antiguos como si fueran datos vigentes. La cola offline y la copia del catálogo van por separado, en IndexedDB, y la caja avisa cuando muestra datos guardados ("Catálogo del dd/mm hh:mm").

#### Limpieza y toma de control

- `cleanupOutdatedCaches` elimina versiones viejas.
- `clientsClaim` permite que un service worker nuevo controle las pestañas abiertas después de activarse.

### 6.3 Registro y avisos

`PwaUpdater` se monta en `main.tsx` y usa `useRegisterSW` de `vite-plugin-pwa`.

La configuración usa `registerType: 'prompt'`, por lo que:

- La aplicación no recarga sola.
- Aparece un toast fijo al detectar una versión nueva.
- El usuario puede pulsar **Actualizar** o **Más tarde**.
- Actualizar recarga con `updateServiceWorker(true)`.
- Posponer cambia el estado local y no descarga la actualización.

Además, el componente revisa si hay una versión nueva cada hora:

- Intervalo: 60 minutos.
- Si `navigator.onLine` es falso, no consulta.
- Si el service worker está instalándose, tampoco consulta.
- Los errores de consulta no muestran mensajes al usuario ni bloquean la caja.

Al terminar el precache se muestra: **“La app ya funciona sin conexión.”**

> Este mensaje confirma que los recursos de la aplicación quedaron guardados. No confirma que el servidor, Supabase, el login o los pagos estén operativos sin internet.

### 6.4 Caché HTTP en Vercel

`vercel.json` asigna reglas distintas según el recurso:

| Recurso                       | Caché                                                    |
| ----------------------------- | -------------------------------------------------------- |
| `/assets/*`                   | Un año con `immutable`                                   |
| `/sw.js` y scripts de Workbox | Sin caché persistente, siempre revalidar                 |
| `/index.html`                 | Sin caché persistente, siempre revalidar                 |
| `/manifest.webmanifest`       | Sin caché persistente y tipo `application/manifest+json` |

Esta separación permite conservar archivos con nombre versionado durante mucho tiempo y exigir a Vercel que entrega siempre el HTML, manifest y service worker más recientes.

Vercel también reescribe todas las rutas internas hacia `index.html`, protegiendo las rutas del SPA.

---

## 7. Funcionamiento con y sin conexión

### Con conexión

El flujo normal utiliza Supabase para autenticación y datos, API NestJS para operaciones protegidas y Realtime para sincronizar la cocina.

```text
Navegador → API autenticada → validación de sesión y rol
          → RPC o operación segura → pedido/stock/pago
          → Realtime → pantallas de cocina actualizadas
```

### Sin conexión visual

Con el service worker correctamente instalado:

- Se puede cargar la interfaz guardada.
- React puede mostrar rutas conocidas.
- Las fotos ya guardadas pueden verse.
- Una acción que necesite servidor puede fallar o quedar sin respuesta.

### Sin conexión de operación

El límite actual se resume así:

| Función                                                | Sin conexión                                                     |
| ------------------------------------------------------ | ---------------------------------------------------------------- |
| Abrir la aplicación y navegar por la interfaz cacheada | Sí, si el precache terminó                                       |
| Ver fotos guardadas                                    | Sí, según caché                                                  |
| Abrir la caja con la sesión ya iniciada                | Sí, con el último perfil conocido                                |
| Ver el catálogo y las promociones en la caja           | Sí, la última copia guardada (con su fecha)                      |
| Cobrar en efectivo                                     | Sí: el pedido queda en la cola con número provisional `OFF-XXXX` |
| Imprimir el ticket                                     | Sí, con la leyenda "PENDIENTE DE SINCRONIZAR"                    |
| Sincronizar pedidos sin duplicarlos                    | Sí, solo al volver la conexión                                   |
| Iniciar sesión por primera vez en el dispositivo       | No                                                               |
| Pagar por QR                                           | No (el botón se deshabilita)                                     |
| Cocina en tiempo real, administración, reportes        | No                                                               |

**Cómo funciona la cola** (`apps/web/src/lib/offline/`):

- Cada pedido guarda el cuerpo exacto de `POST /orders`. Al volver la red se envían de a uno y en orden; si el servidor ya lo tenía (se perdió la respuesta), contesta `200` y no se duplica.
- Sin red o con error del servidor se reintenta con espera creciente (1 s, 2 s, 4 s… hasta 60 s).
- Si el servidor rechaza un pedido (por ejemplo, un producto desactivado mientras no había red), pasa a **"por revisar"** en `/caja/pedidos`: se puede **Reintentar** o **Descartar** con un motivo.
- Solo se envían los pedidos del cajero con la sesión abierta. Cerrar sesión con pedidos pendientes pide confirmación; la cola se conserva.
- El indicador del encabezado muestra "En línea", "Modo sin conexión · N sin enviar" o "Sincronizando N".
- Si el total que calcula el servidor difiere de lo cobrado (cambió un precio o una promoción), se avisa al sincronizar.

---

## 8. Decisiones importantes y limitaciones

### Actualización con decisión humana

Si la actualización fuera automática, el navegador podría reemplazar archivos durante una venta. Por eso se usa modo `prompt`.

### Caché limitada de datos

Cachear API y autenticación podría mostrar pedidos, usuarios o stock de otro momento. Por eso el service worker no almacena Supabase ni respuestas NestJS.

### Cola offline separada

El service worker no reemplaza una cola de datos. Los pedidos offline se guardan en IndexedDB y se sincronizan con lógica propia (`lib/offline/sync.ts`) usando el `clientOrderId` único de cada pedido para evitar duplicados. Cambiar el formato de la cola exige subir su versión con una migración (`lib/offline/db.ts`), porque puede haber pedidos encolados en las cajas.

### Impresión

WebUSB y Web Serial tienen compatibilidad limitada. Safari no es compatible con este mecanismo. Para el escritorio de caja se recomienda Chrome o Edge.

Qué está implementado (`apps/web/src/lib/escpos/`):

- **Ticket ESC/POS** de 80 mm (48 columnas) o 58 mm (32), con tildes y ñ en la página de códigos CP858, o solo ASCII si la impresora no la soporta.
- **Imprimir con el navegador**: plantilla de 80/58 mm y `window.print()`. Es la opción por defecto y el respaldo cuando algo falla.
- **Configuración por caja** en `/caja/impresora`: forma de imprimir, ancho del papel, impresión automática al cobrar, copias, encabezado (nombre, dirección, NIT) y pie, con vista previa y **Ticket de prueba**.
- **La impresión nunca bloquea la venta**: si falla, el aviso ofrece **Reintentar** o **Imprimir con el navegador**. Cada pedido se puede **Reimprimir** desde `/caja/pedidos`.

Pendiente: la conexión directa por **Web Serial / WebUSB** espera conocer el modelo de la impresora (`SPEC.md` P4).

---

## 9. Instalación en cada dispositivo

### PC con Chrome o Edge

1. Abrir el sitio publicado por HTTPS.
2. Esperar a que la PWA termine el primer precache.
3. Buscar el ícono de instalación en la barra de direcciones.
4. Seleccionar **Instalar** o **Instalar aplicación**.
5. Abrir desde el acceso directo o menú de aplicaciones.

No se requiere descargar una instalación `.exe`; el acceso lo crea el navegador.

### Android con Chrome

1. Abrir la aplicación en Chrome.
2. Pulsar el menú de tres puntos.
3. Elegir **Instalar aplicación** o **Agregar a pantalla principal**.
4. Confirmar el nombre.

### iPhone o iPad con Safari

1. Abrir la aplicación en Safari.
2. Pulsar **Compartir**.
3. Elegir **Añadir a pantalla de inicio**.
4. Confirmar.

iOS no muestra siempre el aviso automático de instalación y no admite el flujo USB/serial de escritorio para impresión.

---

## 10. Prueba paso a paso

### 10.1 Preparar el build

Desde la raíz del repositorio:

```bash
pnpm --filter @tus-antojos/web build
pnpm --filter @tus-antojos/web preview
```

También puede compilarse toda la aplicación desde Vercel con el comando usado por `vercel.json`:

```bash
pnpm --filter @tus-antojos/shared build
VITE_APP_VERSION=<versión> pnpm build
```

El service worker está desactivado con `pnpm dev`; no se debe usar ese modo para comprobar caché o instalación.

### 10.2 Comprobar el build

Abrir la URL que imprime `vite preview`.

En Chrome DevTools:

1. Abrir **Application**.
2. Revisar **Manifest**.
3. Confirmar que el nombre, íconos y modo standalone aparecen.
4. Revisar **Service Workers**.
5. Confirmar que `sw.js` está activo.
6. Revisar **Cache Storage** para ver los recursos precacheados y `catalog-images`.

### 10.3 Probar sin conexión

1. Abrir la aplicación con conexión.
2. Esperar el toast **“La app ya funciona sin conexión.”**
3. Abrir DevTools → **Application** → **Service Workers**.
4. Marcar **Offline**.
5. Recargar la página.

Resultado esperado:

- La interfaz inicial carga.
- Las rutas conocidas pueden resolverse.
- Las fotos en caché se muestran.
- Si ya habías iniciado sesión, `/caja` abre con el aviso "Modo sin conexión" y el catálogo guardado.
- Una venta en efectivo queda como `OFF-XXXX`; en `/caja/pedidos` aparece en **Sin sincronizar**.
- Al desmarcar **Offline**, el pedido se envía solo y desaparece de la cola.
- El pago QR, la cocina en tiempo real y la administración no quedan disponibles.

### 10.4 Probar una actualización

1. Desplegar una versión nueva.
2. Mantener abierta una pestaña con la versión anterior.
3. Esperar la consulta automática o esperar hasta una hora.
4. Verificar que aparece **“Hay una nueva versión de Tus Antojos.”**
5. Probar primero **Más tarde** y luego **Actualizar**.

El botón **Más tarde** no recarga. El botón **Actualizar** recarga con la versión nueva.

### 10.5 Probar instalación

1. Abrir desde HTTPS.
2. Buscar el botón o menú de instalación.
3. Instalar.
4. Cerrar el navegador.
5. Abrir desde el acceso directo.

Confirmar que abre sin pestañas del navegador y conserva el nombre e icono definido.

### 10.6 Pruebas automatizadas

`PwaUpdater.test.tsx` prueba:

- Que no aparece aviso sin una novedad.
- Que se anuncia cuando el precache termina.
- Que la actualización solo ocurre al pulsar **Actualizar**.
- Que **Más tarde** pospone sin actualizar.

Además:

- `src/lib/offline/*.test.ts` prueban la cola, la sincronización (reintentos, 401, "por revisar") y el candado entre pestañas.
- `src/lib/escpos/*.test.ts` prueban los bytes ESC/POS y el contenido del ticket.
- `e2e/offline.spec.ts` corre contra el **build de producción** con service worker (proyecto `offline` de Playwright): CE-13 (manifest e instalación) y CE-06 (20 ventas sin red → recarga → sincronización).
- `e2e/ticket.spec.ts` vende 3 productos e imprime el ticket con la impresora simulada (CE-01).

Ejecutar:

```bash
pnpm --filter @tus-antojos/web test -- PwaUpdater.test.tsx
pnpm --filter @tus-antojos/web exec playwright test --project=offline
```

---

## 11. Desplegar una nueva versión

Al desplegar a Vercel:

1. Se construye el paquete compartido.
2. Se aplica `VITE_APP_VERSION` con el SHA del commit.
3. Se ejecuta el build web.
4. Vite genera el manifest y `sw.js`.
5. Vercel sirve HTML, manifest y worker con caché mínimo.

Comandos y comportamiento definidos en `apps/web/vercel.json`.

Después del despliegue:

- Las pestañas abiertas buscan una actualización hasta una vez por hora.
- No actualizan automáticamente.
- El usuario recibe botones **Actualizar** y **Más tarde**.
- La actualización posterior debe probarse en una pestaña abierta antes de asumir que el despliegue llegó a todos los equipos.

---

## 12. Cambiar el logo o los íconos

1. Reemplazar `apps/web/public/logo.svg` por un logo cuadrado de calidad.
2. Mantener una zona segura alrededor del logo, ya que Android puede recortar los iconos.
3. Ejecutar:

   ```bash
   pnpm --filter @tus-antojos/web pwa:icons
   ```

4. Revisar los PNG generados en `apps/web/public/`.
5. Ejecutar el build y comprobar el manifest.
6. Confirmar los iconos en Chrome, Android e iOS.

No hace falta instalar Sharp por separado: el generador crea los PNG y luego se versionan en el repositorio.

---

## 13. Diagnóstico rápido

### El sitio no ofrece instalar

Comprobar:

- Que se usa HTTPS o localhost.
- Que el manifest fue generado.
- Que `sw.js` está registrado sin errores.
- Que el sitio cumple el modo instalable del navegador.
- Que no esté usando `pnpm dev`, pues el worker está desactivado.
- Que no haya una instalación anterior con caché vieja.

### Se abre una página antigua

Comprobar:

- En DevTools → **Application** → **Service Workers**, desregistrar solo la aplicación de desarrollo o prueba.
- Revisar que `/sw.js`, `/index.html` y `/manifest.webmanifest` no estén cacheados.
- Buscar una nueva versión con **Actualizar**.

No conviene borrar manualmente cachés en producción como solución normal; las reglas de actualización están diseñadas para reemplazarlas.

### Sin internet no carga

Comprobar:

- Que se visitó al menos una vez con conexión.
- Que apareció el toast de preparación offline.
- Que el precache terminó sin errores.
- Que se está usando HTTPS.
- Que no se abrió por una ruta privada o sin permisos.

### Aparece el sitio pero los datos no cargan

Es el comportamiento esperado. El shell puede estar disponible sin conexión, pero Supabase y NestJS sí necesitan internet.

### La impresora no aparece

Comprobar:

- Uso de Chrome o Edge de escritorio.
- Permisos USB/serial concedidos.
- Modelo de impresora compatible con ESC/POS.
- Política de permisos de Vercel.
- En `/caja/impresora`, elegir **Imprimir con el navegador** y usar **Ticket de prueba**.
- Si salen símbolos raros en lugar de tildes, activar **Solo caracteres básicos**.

### iPhone no ofrece instalación automática

Instalar manualmente desde Safari:

**Compartir → Añadir a pantalla de inicio**

---

## 14. Preguntas frecuentes

### ¿Funciona completamente sin internet?

No del todo. La caja sí: abre, muestra el catálogo guardado y cobra en efectivo. Iniciar sesión por primera vez, la cocina en tiempo real, el pago QR y la administración necesitan conexión.

### ¿Se puede vender con efectivo sin internet?

Sí. El pedido queda en la cola con un número provisional (`OFF-XXXX`), se imprime el ticket con la leyenda "PENDIENTE DE SINCRONIZAR" y se envía solo al volver la conexión.

### ¿Es una aplicación nativa?

No. Es una aplicación web instalada mediante el navegador. Puede parecer una app nativa al abrirse en su propia ventana, pero sigue ejecutándose dentro del motor web.

### ¿Se actualizará sola?

No. Revisa cada hora y solicita confirmación antes de recargar.

### ¿Qué datos conserva sin conexión?

Conserva el build de la aplicación, hasta 300 fotos del catálogo durante 30 días, la última copia del catálogo y las promociones de la caja, el último perfil del cajero y la cola de pedidos sin enviar. No conserva inventario, usuarios ni respuestas de la API.

### ¿Se puede enviar una venta sin duplicarla al volver internet?

Sí. Cada pedido lleva un `clientOrderId` único y la API devuelve el pedido existente si llega dos veces. Está probado en la base de datos (5 reenvíos en paralelo → 1 pedido) y en la E2E offline (20 pedidos → 20 en la base).

### ¿Se puede usar Safari en caja?

Sí para navegar e instalar en iOS, pero el flujo de impresión USB/serial está orientado a Chrome/Edge de escritorio. Para caja se recomienda Chrome o Edge.

---

## 15. Glosario corto

| Término              | Explicación                                                             |
| -------------------- | ----------------------------------------------------------------------- |
| PWA                  | Aplicación web instalable y preparada para funcionar con caché          |
| Manifest             | Archivo JSON que describe nombre, icono y modo de apertura              |
| Service worker       | Script del navegador que controla recursos y caché                      |
| Precache             | Descarga inicial de recursos antes de perder conexión                   |
| Runtime cache        | Caché creada al usar recursos posteriores                               |
| App shell            | Marco visual básico de la aplicación                                    |
| SPA                  | Aplicación de una sola página manejada por React Router                 |
| IndexedDB            | Base de datos local del navegador                                       |
| StaleWhileRevalidate | Mostrar caché y actualizarla en segundo plano                           |
| WebUSB               | API para comunicarse con dispositivos USB compatibles                   |
| Web Serial           | API para comunicarse con dispositivos serie compatibles                 |
| ESC/POS              | Lenguaje común de impresión térmica                                     |
| Web Worker           | Script que corre en paralelo a la página, sin congelarla (sección 18)   |
| SSL/TLS              | Cifrado de la conexión: lo que hace `https://` (sección 19)             |
| HSTS                 | Cabecera que obliga al navegador a usar siempre HTTPS                   |
| CSP                  | Lista blanca de lo que la página puede cargar o contactar               |
| WebSocket            | Conexión abierta en ambos sentidos; `wss://` es la cifrada (sección 20) |
| Broadcast            | Mensaje de Supabase Realtime enviado a todos los de un canal            |
| Presence             | Lista de quién está conectado a un canal en Realtime                    |

---

## 16. Referencias dentro del proyecto

- Reglas generales: `SPEC.md`, secciones 1, 3, 9 y criterios CE-06/CE-13.
- Configuración PWA: `apps/web/vite.config.ts`.
- Avisos de actualización: `apps/web/src/app/PwaUpdater.tsx`.
- Prueba de avisos: `apps/web/src/app/PwaUpdater.test.tsx`.
- Montaje React: `apps/web/src/main.tsx`.
- Generación de iconos: `apps/web/pwa-assets.config.ts`.
- Despliegue: `apps/web/vercel.json`.
- Cola offline y sincronización: `apps/web/src/lib/offline/` y `apps/web/src/app/OutboxProvider.tsx`.
- Tickets e impresión: `apps/web/src/lib/escpos/` y `apps/web/src/features/pos/PrinterSettingsPage.tsx`.
- Spec del módulo: `specs/SPEC-offline-print.md`.
- Web Worker de reportes: `apps/web/src/features/reports/worker/` (sección 18).
- HTTPS y cabeceras de seguridad: `apps/web/vite/csp-plugin.ts`, `apps/web/vercel.json`, `apps/api/src/security/` (sección 19).
- WebSocket (Realtime) entre caja y cocina: `supabase/migrations/20261207120000_orders_realtime.sql` y `apps/web/src/features/realtime/` (sección 20).

---

## 17. La PWA en el código, línea por línea

Esta sección muestra **dónde** está cada pieza de la PWA y **qué hace cada línea importante**. Los números de línea corresponden al código actual de la rama `develop`; si el archivo cambia, busca el texto citado.

### 17.1 Idea en una frase

Al compilar, un plugin de Vite (`vite-plugin-pwa`) genera dos archivos: el **manifest** (la "ficha" de la app para instalarla) y el **service worker** `sw.js` (un script que el navegador guarda y que sirve la app desde la caché). Luego un componente de React, `PwaUpdater`, registra ese service worker y avisa cuando hay una versión nueva.

### 17.2 Dónde se usa

| Archivo                           | Líneas | Para qué                                                 |
| --------------------------------- | -----: | -------------------------------------------------------- |
| `apps/web/vite.config.ts`         |  25–84 | Configuración de la PWA: manifest, caché y actualización |
| `apps/web/src/app/PwaUpdater.tsx` |   1–47 | Registra el service worker y muestra los avisos          |
| `apps/web/src/main.tsx`           |  71–78 | Monta `PwaUpdater` junto con la app                      |
| `apps/web/index.html`             |      8 | `<meta name="theme-color">`: color de la barra           |

### 17.3 `vite.config.ts`: la configuración

```ts
25      VitePWA({
27        registerType: 'prompt',
29        injectRegister: false,
31        includeManifestIcons: false,
32        manifest: { ... },
58        workbox: {
61          globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2}'],
63          navigateFallback: 'index.html',
64          cleanupOutdatedCaches: true,
65          clientsClaim: true,
68          runtimeCaching: [
71              urlPattern: ({ url }) => url.pathname.startsWith('/storage/v1/object/public/'),
72              handler: 'StaleWhileRevalidate',
74                cacheName: 'catalog-images',
75                expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 30 },
76                cacheableResponse: { statuses: [0, 200] },
83        devOptions: { enabled: false },
```

| Línea | Qué hace y por qué                                                                                                                                                                 |
| ----: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|    25 | Activa el plugin PWA dentro del build de Vite.                                                                                                                                     |
|    27 | `'prompt'`: cuando hay versión nueva **no recarga sola**; pregunta. Así nunca se pierde un carrito a mitad de una venta.                                                           |
|    29 | El plugin no inserta su propio script de registro: lo hace `PwaUpdater` (17.4), que además muestra avisos.                                                                         |
|    31 | Los íconos ya entran por `globPatterns`; esto evita guardarlos dos veces.                                                                                                          |
| 32–57 | El **manifest**: nombre, idioma, `display: 'standalone'` (ventana propia, sin barra del navegador), colores (`theme_color` en la línea 43) e íconos. Se detalla en la sección 6.1. |
|    61 | **Precache**: todos los JS, CSS, HTML, imágenes y fuentes del build se guardan al instalar. Por eso la interfaz abre sin internet.                                                 |
|    63 | Si no hay red y se abre `/caja` o `/cocina`, se entrega `index.html`; React Router decide qué pantalla mostrar.                                                                    |
|    64 | Borra las cachés de versiones anteriores para no ocupar espacio.                                                                                                                   |
|    65 | El service worker nuevo toma el control de las pestañas abiertas en cuanto se activa.                                                                                              |
|    71 | Regla para las **fotos del catálogo** (Supabase Storage): solo las URLs públicas de imágenes.                                                                                      |
|    72 | Estrategia _StaleWhileRevalidate_: muestra la foto guardada al instante y, por detrás, descarga la nueva.                                                                          |
| 74–76 | Las guarda en la caché `catalog-images`, hasta 300 fotos y 30 días, y solo respuestas correctas (`200`) u opacas (`0`).                                                            |
|    83 | En `pnpm dev` el service worker está apagado, para no trabajar con archivos viejos. Para probar la PWA se usa el build (`pnpm build && pnpm preview`).                             |

Lo que **no** aparece aquí es igual de importante: la API, los datos de Supabase y el WebSocket de Realtime no se cachean (comentario de las líneas 66–67). Así nunca se muestran precios o pedidos viejos como si fueran actuales.

### 17.4 `PwaUpdater.tsx`: registro y avisos

```tsx
 3  import { useRegisterSW } from 'virtual:pwa-register/react';
 6  export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
14    const {
15      needRefresh: [needRefresh, setNeedRefresh],
16      offlineReady: [offlineReady, setOfflineReady],
17      updateServiceWorker,
18    } = useRegisterSW({
19      onRegisteredSW(swUrl, registration) {
21        setInterval(() => {
23          if (!navigator.onLine || registration.installing) return;
24          void registration.update().catch(() => undefined);
25        }, UPDATE_CHECK_INTERVAL_MS);
29    useEffect(() => {
30      if (!offlineReady) return;
31      toast.success('La app ya funciona sin conexión.');
35    useEffect(() => {
36      if (!needRefresh) return;
37      toast.info('Hay una nueva versión de Tus Antojos.', {
40        duration: Infinity,
41        action: { label: 'Actualizar', onClick: () => void updateServiceWorker(true) },
42        cancel: { label: 'Más tarde', onClick: () => setNeedRefresh(false) },
```

| Línea | Qué hace                                                                                                                                                                     |
| ----: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|     3 | Importa el gancho (_hook_) que trae el plugin para registrar `sw.js` desde React.                                                                                            |
|     6 | Cada cuánto se busca una versión nueva: una hora. La caja y la cocina pasan el día abiertas y si no, nunca verían la actualización.                                          |
| 14–18 | `useRegisterSW` registra el service worker y devuelve dos estados: `needRefresh` (hay versión nueva esperando) y `offlineReady` (ya está todo guardado para usarse sin red). |
| 21–25 | Una vez por hora pide al navegador que revise si hay un `sw.js` nuevo, salvo que no haya red o ya se esté instalando uno.                                                    |
| 29–31 | La primera vez que todo queda guardado, avisa "La app ya funciona sin conexión."                                                                                             |
| 35–37 | Si hay versión nueva, muestra un aviso fijo.                                                                                                                                 |
|    40 | `Infinity`: el aviso no se cierra solo; espera a que la persona decida.                                                                                                      |
|    41 | **Actualizar** activa el service worker nuevo y recarga la página.                                                                                                           |
|    42 | **Más tarde** cierra el aviso sin recargar (por ejemplo, con una venta en curso).                                                                                            |

### 17.5 `main.tsx`: dónde se monta

```tsx
71  createRoot(root).render(
73      <AppProviders services={services}>
74        <RouterProvider router={router} />
75        <PwaUpdater />
```

La línea 75 pone `PwaUpdater` al lado del enrutador: funciona en cualquier pantalla y no dibuja nada propio (devuelve `null`); solo muestra los avisos.

### 17.6 Cómo comprobarlo

- `apps/web/src/app/PwaUpdater.test.tsx`: prueba los avisos de "sin conexión" y de versión nueva.
- `apps/web/e2e/offline.spec.ts`: comprueba sobre el build de producción que la app es instalable (manifest y service worker) y que las ventas hechas sin red sobreviven a una recarga y se sincronizan sin duplicarse.
- A mano: sección 10.

---

## 18. Web Worker: reportes sin congelar la pantalla

### 18.1 Idea en una frase

Un **Web Worker** es un segundo "trabajador" que el navegador ejecuta **en paralelo** a la página. La página (el hilo principal) dibuja la pantalla y atiende los clics; si se pone a calcular algo pesado, la pantalla se congela. En Tus Antojos, el armado de los archivos CSV de reportes —sobre todo el **detalle de pedidos**, que en un año puede tener unas 150 000 líneas— se hace en el worker, y la página sigue respondiendo mientras tanto.

### 18.2 Cómo funciona, paso a paso

1. En `/admin/reportes` el admin pulsa **Exportar detalle (CSV)**.
2. La página crea un worker y le manda un mensaje: "exporta este rango de fechas", con el token de la sesión.
3. El worker pide a Supabase las líneas **de 1000 en 1000** y por cada página le avisa a la página cuántas lleva ("Exportando… 12.000 de 48.300 líneas").
4. Si la sesión venció a mitad de camino, el worker pide un token nuevo a la página y sigue.
5. Al terminar, el worker devuelve el archivo listo (un `Blob`) y la página lo descarga. Luego el worker se cierra.
6. **Cancelar**, cambiar el rango o salir de la página cierra el worker al instante.
7. Si el navegador no puede crear el worker, se hace lo mismo en la página (más lento, pero funciona).

### 18.3 Dónde se usa

| Archivo (`apps/web/src/features/reports/`) | Qué contiene                                                                           |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| `worker/reports.worker.ts`                 | El archivo que corre **dentro** del worker (11 líneas)                                 |
| `worker/worker-handler.ts`                 | Qué hace el worker con cada mensaje                                                    |
| `worker/protocol.ts`                       | Los tipos de mensajes que van y vienen                                                 |
| `worker/client.ts`                         | Lado de la página: crea el worker, le habla, lo cierra y tiene el respaldo sin worker  |
| `worker/order-lines.ts`                    | Lectura por páginas y armado del CSV del detalle                                       |
| `worker/postgrest.ts`                      | Llamadas a la base (PostgREST) con el token, y renovación si vence                     |
| `worker/tasks.ts`                          | Arma un CSV a partir de una tabla ya calculada                                         |
| `OrderDetailExport.tsx`                    | El botón, la barra de avance y **Cancelar**                                            |
| `apps/web/vite.config.ts`, línea 91        | `worker: { format: 'es' }`: el worker se compila como módulo moderno, igual que la app |

### 18.4 La página crea el worker (`client.ts`)

```ts
20  const defaultFactory: WorkerFactory = () =>
21    new Worker(new URL('./reports.worker.ts', import.meta.url), {
22      type: 'module',
23      name: 'reportes',
24    });
```

| Línea | Qué hace                                                                                                                                           |
| ----: | -------------------------------------------------------------------------------------------------------------------------------------------------- |
|    21 | `new Worker(...)` arranca el trabajador con el archivo `reports.worker.ts`. `new URL(..., import.meta.url)` le dice a Vite dónde está al compilar. |
|    22 | `type: 'module'`: el worker puede usar `import`, como el resto del código.                                                                         |
|    23 | Un nombre visible en las herramientas del navegador (DevTools → Sources/Threads).                                                                  |

```ts
66      worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
69          case 'progress':
71            onProgress?.(response.done, response.total);
73          case 'need-token':
74            void (refreshToken?.() ?? Promise.resolve(null)).then(
75              (accessToken) => worker.postMessage({ type: 'token', accessToken }),
79          case 'done':
80            finish();
81            resolve(response.blob);
83          case 'error':
85            reject(new Error(response.message));
...
98      signal?.addEventListener('abort', onAbort, { once: true });
99      worker.postMessage(request);
```

| Línea | Qué hace                                                                                             |
| ----: | ---------------------------------------------------------------------------------------------------- |
|    66 | La página **escucha** lo que el worker le manda.                                                     |
| 69–71 | `progress`: actualiza la barra "Exportando… X de Y líneas".                                          |
| 73–75 | `need-token`: la sesión venció; la página consigue un token nuevo y se lo devuelve al worker.        |
| 79–81 | `done`: llegó el archivo; se cierra el worker (`finish`, que llama a `worker.terminate()` en la 62). |
| 83–85 | `error`: se cierra el worker y se muestra el mensaje de error.                                       |
|    98 | Si el usuario pulsa **Cancelar**, se dispara `onAbort` (líneas 57–60), que cierra el worker.         |
|    99 | `postMessage` **envía la orden** al worker: aquí empieza el trabajo.                                 |

```ts
109   const createWorker = workerFactory(options);
110   if (createWorker) {
112       return await runInWorker(createWorker, request, handlers);
114       if (!(error instanceof WorkerUnavailable)) throw error;
117   return inMainThread();
```

Líneas 109–117: **el respaldo**. Si se pudo crear el worker, se usa (112). Si el worker ni siquiera arrancó (`WorkerUnavailable`, línea 114), se hace el mismo trabajo en la página (117). Si falló después de empezar, no se repite: se muestra el error.

### 18.5 Dentro del worker (`reports.worker.ts` y `worker-handler.ts`)

```ts
// reports.worker.ts
10  const handle = createWorkerHandler((message) => scope.postMessage(message));
11  scope.onmessage = (event) => handle(event.data);
```

- **Línea 11**: cada mensaje que llega de la página se pasa a `handle`.
- **Línea 10**: lo que el worker quiera responder sale por `postMessage` hacia la página.

```ts
// worker-handler.ts
16    const requestToken = () =>
17      new Promise<string | null>((resolve) => {
18        pendingToken = resolve;
19        post({ type: 'need-token' });
34        case 'token':
35          pendingToken?.(request.accessToken);
38        case 'csv':
39          void reply(Promise.resolve().then(() => buildCsv(request.matrix)));
41        case 'order-lines': {
42          const source = postgrestOrderLines(
49            exportOrderLines(request.range, source, {
50              onProgress: (done, total) => post({ type: 'progress', done, total }),
```

| Línea | Qué hace                                                                                  |
| ----: | ----------------------------------------------------------------------------------------- |
| 16–19 | Cuando necesita un token nuevo, lo pide a la página y se queda esperando la respuesta.    |
| 34–35 | Llegó el token: continúa donde se había quedado.                                          |
| 38–39 | Exportar una tabla ya calculada (ventas, caja, consumo, inventario): solo arma el CSV.    |
| 41–49 | Exportar el detalle: prepara la conexión a la base (42) y recorre todas las páginas (49). |
|    50 | Por cada página leída, informa el avance a la página.                                     |

### 18.6 La lectura por páginas (`order-lines.ts`)

```ts
76    const total = await source.fetchCount(range);
80    const parts: string[] = [csvHeader(ORDER_LINE_COLUMNS.map((c) => c.header))];
83    for (;;) {
84      signal?.throwIfAborted();
85      const page = await source.fetchPage(range, after, ORDER_LINES_PAGE_SIZE);
88        parts.push(csvRows(toCells(page), formats));
90        onProgress?.(done, Math.max(total, done));
92      if (page.length < ORDER_LINES_PAGE_SIZE) break;
94      after = { orderId: last.order_id, lineNo: Number(last.line_no) };
96    return new Blob(parts, { type: CSV_MIME });
```

| Línea | Qué hace                                                                                                                |
| ----: | ----------------------------------------------------------------------------------------------------------------------- |
|    76 | Primero cuenta cuántas líneas hay, para mostrar "X de Y".                                                               |
|    80 | La primera parte del archivo es la fila de títulos (Fecha, Pedido, Hora…).                                              |
| 83–85 | Pide una página de 1000 líneas (el máximo que entrega Supabase por consulta). Si se canceló, se detiene (84).           |
|    88 | Convierte la página a texto CSV y la agrega.                                                                            |
|    92 | Si llegaron menos de 1000, era la última página.                                                                        |
|    94 | Recuerda la última línea leída para pedir "las siguientes a esta" (paginación por cursor: no se salta ni repite filas). |
|    96 | Une todas las partes en un solo archivo (`Blob`) listo para descargar.                                                  |

### 18.7 La pantalla (`OrderDetailExport.tsx`)

```tsx
27    useEffect(() => {
28      return () => {
29        controller.current?.abort();
32    }, [range.from, range.to]);
35      const current = new AbortController();
39        const blob = await reader.exportOrderDetail(range, {
40          signal: current.signal,
41          onProgress: (done, total) => {
46        saveBlob(blob, csvFileName('detalle-de-pedidos', range));
```

- **27–32**: si cambia el rango o se sale de la página, la exportación en curso se cancela.
- **35 y 40**: el `AbortController` es el "botón de apagado"; su señal llega hasta el worker.
- **41**: cada aviso de avance actualiza la barra.
- **46**: al terminar, descarga el archivo `detalle-de-pedidos-…csv`.

### 18.8 Cómo comprobarlo

- `worker/client.test.ts`, `worker/order-lines.test.ts`, `worker/postgrest.test.ts`, `worker/tasks.test.ts`: pruebas unitarias.
- `apps/web/e2e/reports-worker.spec.ts`: con 150 000 líneas y la CPU ralentizada, con el worker la página no tiene ninguna tarea de más de 100 ms; una prueba de control sin worker demuestra que, sin él, la página sí se traba.
- A mano: DevTools → **Sources** → hilo `reportes` aparece mientras exporta y desaparece al terminar.

---

## 19. SSL/TLS (HTTPS): todo viaja cifrado

### 19.1 Idea en una frase

**SSL/TLS** es el cifrado que convierte `http://` en `https://` (el candado del navegador): nadie en la red Wi-Fi del local puede leer contraseñas, ventas ni tokens. Además, el service worker de la PWA, la impresión directa (WebUSB/Web Serial) y la instalación **solo funcionan en HTTPS**.

### 19.2 Quién pone el certificado

En producción **no hay certificados propios**: Vercel (web), Railway (API) y Supabase Cloud los emiten y renuevan solos. Lo que hace el proyecto es **asegurarse de que siempre se use HTTPS** y endurecer las cabeceras:

| Capa                                  | Qué hace                                                   | Archivo                                                                             |
| ------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Regla común                           | Decide si una URL es segura                                | `packages/shared/src/security/secure-url.ts`                                        |
| Build de la web                       | Falla si una URL es `http://` remota; inserta la **CSP**   | `apps/web/vite/csp-plugin.ts`, `apps/web/src/lib/secure-env.ts`                     |
| Hosting de la web                     | HSTS y otras cabeceras                                     | `apps/web/vercel.json`                                                              |
| API al arrancar                       | No arranca en producción con URLs `http://` remotas        | `apps/api/src/config/env.schema.ts`                                                 |
| API en cada petición                  | Cabeceras con `helmet`, HSTS y redirección de http a https | `apps/api/src/security/configure-app.ts`, `apps/api/src/security/https-redirect.ts` |
| Pruebas desde una tablet (desarrollo) | HTTPS en la red local con un certificado de `mkcert`       | `apps/web/vite/lan-https.ts`                                                        |

### 19.3 La regla común (`secure-url.ts`)

```ts
 6  export const LOCAL_HOSTS: ReadonlySet<string> = new Set([
 7    'localhost',
 8    '127.0.0.1',
 9    '[::1]',
10    'host.docker.internal',
18  export function isSecureUrl(value: string): boolean {
21      url = new URL(value);
25    if (url.protocol === 'https:') return true;
26    return url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
```

- **6–10**: direcciones que no salen de la computadora; con ellas se permite `http` (pruebas y Docker).
- **25**: `https://` siempre es válido.
- **26**: `http://` solo si es uno de esos hosts locales. Cualquier otra cosa es insegura.

La usan la API y la web, así ambas aplican exactamente la misma regla.

### 19.4 El build de la web (`csp-plugin.ts`)

```ts
 88      apply: 'build',
 92        const insecure = insecureUrlVariables(env);
 93        if (insecure.length > 0) {
 94          throw new Error(`Build sin cifrar: ${insecure.join(', ')} debe usar https`);
106        origins = cspOrigins(env);
108      transformIndexHtml(html) {
109        return origins ? injectCsp(html, origins) : html;
```

| Línea | Qué hace                                                                                                                                    |
| ----: | ------------------------------------------------------------------------------------------------------------------------------------------- |
|    88 | El plugin solo actúa al compilar (`pnpm build`), no en `pnpm dev`.                                                                          |
| 92–94 | Revisa `VITE_SUPABASE_URL`, `VITE_API_URL` y `VITE_SENTRY_DSN`; si alguna es `http://` remota, **el despliegue falla** antes de publicarse. |
|   106 | Calcula los orígenes permitidos (API, Supabase, el WebSocket `wss://` de Supabase y Sentry).                                                |
|   109 | Inserta la política **CSP** dentro de `index.html`.                                                                                         |

```ts
32    const realtimeScheme = supabase.protocol === 'https:' ? 'wss:' : 'ws:';
47    const connect = ["'self'", origins.api, origins.supabase, origins.realtime, origins.sentry];
50      "script-src 'self'",
53      `connect-src ${[...new Set(connect.filter(Boolean))].join(' ')}`,
54      "worker-src 'self' blob:",
58      "object-src 'none'",
```

La **CSP** (_Content Security Policy_) es una lista blanca: el navegador solo permite lo que está en ella.

- **32**: si Supabase va por `https`, su WebSocket va por `wss` (WebSocket cifrado). Ver sección 20.
- **47 y 53**: `connect-src`, a qué servidores puede conectarse la app. Solo a sí misma, la API, Supabase, su WebSocket y Sentry.
- **50**: solo ejecuta scripts del propio sitio; un script inyectado por un atacante no corre.
- **54**: permite el service worker (sección 17) y el Web Worker (sección 18), ambos del propio sitio.
- **58**: bloquea plugins antiguos (`<object>`, Flash).

### 19.5 Las cabeceras de la web (`vercel.json`)

```json
46      "source": "/(.*)",
49          "key": "Strict-Transport-Security",
50          "value": "max-age=31536000"
53          "key": "X-Content-Type-Options",
54          "value": "nosniff"
61          "key": "X-Frame-Options",
62          "value": "DENY"
65          "key": "Permissions-Policy",
66          "value": "camera=(), microphone=(), geolocation=(), usb=(self), serial=(self)"
```

| Línea | Qué hace                                                                                                                                   |
| ----: | ------------------------------------------------------------------------------------------------------------------------------------------ |
|    46 | Las cabeceras se aplican a todas las rutas.                                                                                                |
| 49–50 | **HSTS**: el navegador recuerda durante un año que este sitio va **solo por HTTPS**; si alguien escribe `http://`, ni siquiera lo intenta. |
| 53–54 | El navegador no "adivina" tipos de archivo (evita que un archivo se ejecute como script).                                                  |
| 61–62 | La app no puede mostrarse dentro de otra página (`iframe`): evita engaños de "clic secuestrado".                                           |
| 65–66 | Sin cámara, micrófono ni ubicación; USB y puerto serie solo para el propio sitio (impresora térmica).                                      |

### 19.6 La API (`configure-app.ts`, `https-redirect.ts` y `env.schema.ts`)

```ts
// configure-app.ts
18    express.disable('x-powered-by');
20    express.set('trust proxy', 1);
23      helmet({
26          directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
29        referrerPolicy: { policy: 'no-referrer' },
30        strictTransportSecurity:
31          config.nodeEnv === 'production'
32            ? { maxAge: HSTS_MAX_AGE_SECONDS, includeSubDomains: false, preload: false }
33            : false,
37    app.use(httpsRedirect(config));
```

| Línea | Qué hace                                                                                                             |
| ----: | -------------------------------------------------------------------------------------------------------------------- |
|    18 | No anuncia "Express" en las respuestas (menos pistas para un atacante).                                              |
|    20 | Confía en el proxy de Railway, que es quien recibe el HTTPS y le pasa la petición a la API.                          |
| 23–26 | `helmet` agrega cabeceras de seguridad. La API solo responde JSON, por eso su CSP no permite cargar nada (`'none'`). |
|    29 | No envía de qué página vino el usuario.                                                                              |
| 30–33 | HSTS de un año **solo en producción** (en local se usa `http://localhost`).                                          |
|    37 | Activa la redirección de http a https (abajo).                                                                       |

```ts
// https-redirect.ts
14      const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
16        config.nodeEnv !== 'production' ||
17        forwardedProto !== 'http' ||
18        EXEMPT_PATH.test(req.path)
23      res.redirect(308, `https://${req.get('host')}${req.originalUrl}`);
```

- **14**: el proxy indica en `X-Forwarded-Proto` si el cliente llegó por `http` o `https`.
- **16–18**: no se redirige en local, si ya vino por https, ni para `/health` (el chequeo interno de Railway).
- **23**: lo que llegó por `http` recibe un `308` a la misma dirección con `https`. El `308` conserva el método y el cuerpo, así un `POST` no se pierde.

```ts
// env.schema.ts
 99  function assertSecureUrls(env: z.infer<typeof envSchema>, corsOrigins: string[]): void {
101      ['SUPABASE_URL', [env.SUPABASE_URL]],
105      ['CORS_ORIGINS', corsOrigins],
108      .filter(([, values]) => !values.every(isSecureUrl))
110    if (issues.length > 0) throw new EnvValidationError(issues);
```

- **99–105**: revisa todas las URLs de la configuración de la API.
- **108–110**: si alguna no es segura, **la API no arranca** en producción y dice qué variable corregir, sin mostrar su valor.

### 19.7 HTTPS en la red local para probar desde una tablet (`lan-https.ts`)

```ts
28      [`${API_PREFIX}/`]: {
29        target: targets.apiTarget,
33      [`${SUPABASE_PREFIX}/`]: {
34        target: targets.supabaseTarget,
36        ws: true,
40    const plugins = [mkcert({ savePath: CERTS_DIR }) as PluginOption & { name: string }];
43      server: { host: true, proxy },
```

- **40**: `mkcert` crea un certificado de confianza para la IP de la PC.
- **43**: con `pnpm dev:https` la web se publica en `https://<IP>:5173` para toda la red local.
- **28–36**: la misma dirección hace de puente (_proxy_) hacia la API (`/api`) y Supabase (`/supabase`). La línea 36 deja pasar también el **WebSocket** de Realtime.

Así la tablet solo habla con una dirección HTTPS, sin mezclar contenido inseguro.

### 19.8 Cómo comprobarlo

- `packages/shared/src/security/secure-url.test.ts`, `apps/web/vite/csp-plugin.test.ts`, `apps/api/src/config/env.schema.test.ts`, `apps/api/test/security-headers.e2e-spec.ts` y `apps/api/test/https-redirect.e2e-spec.ts`: pruebas de las reglas, las cabeceras y la redirección.
- `apps/web/e2e/csp.spec.ts`: recorre la app sobre el build de producción y falla si la CSP bloquea algo.
- En producción: el candado del navegador, y `curl -I https://<api>/health` muestra `strict-transport-security`.

---

## 20. WebSocket: caja y cocina conectadas en tiempo real

### 20.1 Idea en una frase

Una página normal **pregunta** al servidor ("¿hay pedidos nuevos?") cada cierto tiempo. Un **WebSocket** es una conexión que **queda abierta** en los dos sentidos: el servidor avisa en cuanto pasa algo, y la pantalla también puede enviar mensajes. Tus Antojos usa el WebSocket de **Supabase Realtime** (`wss://`, cifrado, sección 19) con un canal privado llamado `pedidos`.

### 20.2 Qué viaja por el canal

| Mensaje              | Quién lo envía                    | Para qué                                                             |
| -------------------- | --------------------------------- | -------------------------------------------------------------------- |
| `pedido` (Broadcast) | La **base de datos**, sola        | Pedido nuevo o cambio de estado → caja y cocina recargan su lista    |
| `senal` (Broadcast)  | Una **pantalla**                  | "Apurar" (caja → cocina) y "Llamar a caja" (cocina → caja)           |
| Presencia (Presence) | Cada **pestaña** de caja o cocina | Saber quién está conectado: "Cocina conectada", "2 cajas conectadas" |

Por el canal **no viajan montos ni pagos**: solo número, fecha y estado del pedido.

### 20.3 Cómo funciona, paso a paso

1. Al iniciar sesión, la pestaña abre **un** WebSocket y se une al canal `pedidos` con su token.
2. Supabase revisa las políticas de seguridad: solo usuarios activos con rol (cajero, cocina o admin) entran.
3. La caja crea un pedido → la API lo guarda → un **disparador** de la base envía `pedido` por el canal → la cocina lo ve en < 2 s, con sonido.
4. La cocina toca "Llamar a caja" → su pestaña envía una `senal` → la caja muestra el aviso.
5. Si se corta la red, el indicador pasa a "Reconectando…" o "sin conexión". Al volver, la lista se recarga entera, por si algo cambió durante el corte. Como respaldo, la lista también se consulta cada 15 s.

### 20.4 Dónde se usa

| Archivo                                                                                              | Qué contiene                                                           |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `supabase/migrations/20261207120000_orders_realtime.sql`                                             | El disparador que avisa y las políticas de quién puede entrar          |
| `supabase/migrations/20261207130000_orders_realtime_publication.sql`                                 | Saca `orders` del mecanismo anterior (`postgres_changes`)              |
| `packages/shared/src/orders/realtime.ts`                                                             | Los formatos válidos de cada mensaje (esquemas Zod)                    |
| `apps/web/src/features/realtime/supabase-orders-realtime.ts`                                         | Abre el WebSocket, se une al canal, escucha y envía                    |
| `apps/web/src/features/realtime/OrdersRealtimeProvider.tsx`                                          | Un canal por pestaña; valida mensajes, recarga listas y reparte avisos |
| `apps/web/src/features/realtime/use-signals.ts`                                                      | Apurar (con espera de 60 s) y los pedidos resaltados en cocina         |
| `apps/web/src/features/realtime/CashierAlerts.tsx`                                                   | Avisos de la caja ("Pedido #N listo para entregar"…)                   |
| `apps/web/src/features/pos/RushOrderButton.tsx`, `apps/web/src/features/kitchen/CallCashierMenu.tsx` | Botones **Apurar** y **Llamar a caja**                                 |
| `apps/web/src/features/realtime/RealtimeBadge.tsx`, `PresenceBadge.tsx`, `ConnectedScreensCard.tsx`  | Indicadores de conexión y de presencia                                 |
| `apps/web/vite/csp-plugin.ts`, líneas 32 y 47                                                        | Permite el `wss://` de Supabase en la CSP                              |

### 20.5 La base avisa sola (`20261207120000_orders_realtime.sql`)

```sql
14  create function private.broadcast_order_change()
17  security definer
22    if tg_op = 'UPDATE' and old.status is not distinct from new.status then
23      return null;
26    perform realtime.send(
27      jsonb_build_object(
28        'id', new.id,
29        'orderNumber', new.order_number,
30        'businessDate', to_char(new.business_date, 'YYYY-MM-DD'),
31        'status', new.status,
32        'previousStatus', case when tg_op = 'UPDATE' then old.status end
34      'pedido',
35      'pedidos',
36      true
44  create trigger orders_broadcast_change
45    after insert or update of status on public.orders
46    for each row
47    execute function private.broadcast_order_change();
```

| Línea | Qué hace                                                                                                                                  |
| ----: | ----------------------------------------------------------------------------------------------------------------------------------------- |
|    14 | Crea la función que arma y envía el aviso.                                                                                                |
|    17 | Se ejecuta con permisos del dueño, porque enviar al canal requiere permisos que el usuario normal no tiene.                               |
| 22–23 | Si se "actualizó" el estado al mismo valor, no avisa (no es un cambio real).                                                              |
| 26–32 | `realtime.send` envía el mensaje. El contenido es **mínimo**: id, número, fecha, estado y estado anterior (`null` si el pedido es nuevo). |
|    34 | Nombre del evento: `pedido`.                                                                                                              |
|    35 | Canal (tema): `pedidos`.                                                                                                                  |
|    36 | `true` = canal **privado**: solo lo reciben quienes pasen las políticas de abajo.                                                         |
| 44–47 | El **disparador**: cada vez que se inserta un pedido o cambia su estado, se ejecuta la función.                                           |

El aviso sale cuando la venta queda **confirmada** en la base; si la venta falla, no se avisa nada.

```sql
50  create policy pedidos_receive
51    on realtime.messages for select to authenticated
53      realtime.topic() = 'pedidos'
54      and realtime.messages.extension in ('broadcast', 'presence')
55      and (select private.current_app_role()) is not null
59  create policy pedidos_send
60    on realtime.messages for insert to authenticated
```

- **50–55**: quién puede **recibir**. Usuarios con sesión (51), solo en el canal `pedidos` (53), mensajes y presencia (54), y solo si tienen un rol activo en la app (55). Un visitante sin sesión o un usuario desactivado no puede unirse.
- **59–60**: la misma regla para **enviar** señales y registrar presencia.

La otra migración (`…130000_orders_realtime_publication.sql`, líneas 8–12) quita la tabla `orders` del mecanismo anterior (`postgres_changes`), que enviaba la fila completa con montos.

### 20.6 La pestaña abre el WebSocket (`supabase-orders-realtime.ts`)

```ts
16        const key = crypto.randomUUID();
18        const { data: auth } = db.auth.onAuthStateChange((event, session) => {
19          if (event === 'TOKEN_REFRESHED' && session) void db.realtime.setAuth(session.access_token);
22        void db.realtime.setAuth().then(() => {
25            .channel(REALTIME_TOPIC, { config: { private: true, presence: { key } } })
26            .on('broadcast', { event: REALTIME_EVENTS.orderChange }, ({ payload }) =>
27              handlers.onOrderChange(payload),
29            .on('broadcast', { event: REALTIME_EVENTS.signal }, ({ payload }) =>
30              handlers.onSignal(payload),
33            .on('presence', { event: 'sync' }, () => {
34              const state = channel!.presenceState();
41            .subscribe((status) => handlers.onStatus(status as ChannelStatus));
47            if (state) await channel.track(state);
52            const result = await channel.send({
53              type: 'broadcast',
54              event: REALTIME_EVENTS.signal,
62            if (channel) void db.removeChannel(channel);
```

| Línea | Qué hace                                                                                                   |
| ----: | ---------------------------------------------------------------------------------------------------------- |
|    16 | Una clave al azar por pestaña: dos pestañas de caja cuentan como dos cajas.                                |
| 18–19 | Cuando la sesión se renueva (cada hora), le pasa el token nuevo al WebSocket para no perder el permiso.    |
|    22 | Antes de unirse, entrega el token de la sesión: con él se aplican las políticas de 20.5.                   |
|    25 | Se une al canal `pedidos`, **privado** y con presencia.                                                    |
| 26–27 | Escucha los avisos `pedido` de la base.                                                                    |
| 29–30 | Escucha las señales `senal` (Apurar y Llamar a caja).                                                      |
| 33–34 | Escucha la presencia: cada vez que alguien entra o sale, recibe la lista completa de pantallas conectadas. |
|    41 | `subscribe` abre la suscripción y avisa el estado: conectado, error, tiempo agotado o cerrado.             |
|    47 | `track`: anuncia "esta pestaña es la caja de Fulano, desde las 9:05".                                      |
| 52–54 | `send`: envía una señal a las demás pantallas por el mismo WebSocket.                                      |
|    62 | Al cerrar sesión, sale del canal y cierra la conexión.                                                     |

### 20.7 Un canal por pestaña (`OrdersRealtimeProvider.tsx`)

```tsx
59      const conn = service.connect({
60        onStatus(status) {
62          if (status === 'SUBSCRIBED') {
64            if (lost) refresh();
66            setChannel('connected');
68            lost = true;
69            setChannel('reconnecting');
72        onOrderChange(payload) {
74          const parsed = orderChangeSchema.safeParse(payload);
75          if (!parsed.success) return;
76          refresh();
79        onSignal(payload) {
81          const parsed = orderSignalSchema.safeParse(payload);
82          if (parsed.success) for (const listener of listeners.current) listener(parsed.data);
84        onPresence(entries) {
88              const parsed = presenceSchema.safeParse(state);
109      if (channel !== 'connected' || !conn) return;
116      void conn.track({ screen, name, role, since: since.current.at });
133        return conn.send({ ...draft, from: { name, screen } });
147    const status: RealtimeStatus = online ? channel : 'offline';
```

|   Línea | Qué hace                                                                                                                          |
| ------: | --------------------------------------------------------------------------------------------------------------------------------- |
|      59 | Abre **una sola** conexión para toda la pestaña, la compartan caja, cocina, avisos y botones.                                     |
|   62–66 | Conectado: muestra "Tiempo real: conectado". Si veníamos de un corte (`lost`), **recarga la lista** (64).                         |
|   68–69 | Cualquier otro estado: "Reconectando…" y marca que hubo un corte.                                                                 |
|   74–76 | Valida el aviso de pedido con su esquema; si es correcto, recarga la lista de pedidos. Un mensaje con otro formato se **ignora**. |
|   81–82 | Valida la señal y se la pasa a quien la escuche (la cocina para "Apurar", la caja para "Llamar a caja").                          |
|      88 | Valida cada pantalla de la presencia; las que no tienen el formato correcto se descartan.                                         |
| 109–116 | Cada vez que se conecta, vuelve a anunciar su presencia (un canal nuevo no recuerda la anterior).                                 |
|     133 | Al enviar una señal, agrega quién la envía (nombre y pantalla).                                                                   |
|     147 | Si el navegador no tiene red, el indicador dice "sin conexión" aunque el canal todavía no lo haya notado.                         |

### 20.8 Un ejemplo completo: "Apurar"

```tsx
// RushOrderButton.tsx (caja)
23    const reason =
24      status !== 'connected'
25        ? 'Sin conexión en tiempo real'
26        : !screens.some((s) => s.screen === 'cocina')
27          ? 'Sin pantalla de cocina'
28          : rush.isCooling(order.id)
33      if (await rush.send(order)) toast.success(`Se avisó a la cocina: pedido #${order.orderNumber}`);

// use-signals.ts
75        const ok = await sendSignal({
76          kind: 'apurar',
80        if (ok) cool(order.id, true);
```

1. **23–28**: el botón se desactiva, con el motivo, si no hay conexión, si no hay ninguna cocina conectada (gracias a la presencia) o si ya se apuró en los últimos 60 s.
2. **33 → 75–76**: al tocarlo se envía la señal `apurar` por el WebSocket (pasa por la línea 133 del proveedor y la 52 del canal).
3. **80**: si salió bien, empieza la espera de 60 s para ese pedido.
4. En la cocina, el proveedor la valida (líneas 81–82) y `useRushedOrders` resalta la tarjeta con **¡Apurar!** durante 2 minutos o hasta que el pedido cambie de estado, con sonido y aviso para lectores de pantalla.

### 20.9 Los avisos de la caja (`CashierAlerts.tsx`)

```tsx
17    const alert = (id: string, message: string) => {
18      notify();
19      toast.info(message, {
21        duration: Infinity,
22        closeButton: true,
23        action: { label: 'Ver pedidos', onClick: () => void navigate('/caja/pedidos') },
27    useSignalListener((signal) => {
28      if (signal.kind !== 'llamar') return;
35    useOrderChangeListener((change) => {
36      if (change.status !== 'listo' || announcedReady.current.has(change.id)) return;
38      alert(`listo-${change.id}`, `Pedido #${change.orderNumber} listo para entregar`);
```

- **18**: suena el tono, si el interruptor **Sonido** está encendido.
- **21–22**: el aviso queda hasta que alguien lo cierra.
- **23**: **Ver pedidos** lleva a la lista.
- **27–28**: avisa las llamadas de la cocina.
- **35–38**: avisa cuando un pedido pasa a "listo", una sola vez por pedido.

### 20.10 Cómo comprobarlo

- `supabase/tests/orders-realtime.test.ts`: con clientes WebSocket reales, comprueba el contenido de los avisos y que `anon`, un usuario desactivado u otro canal **no** pueden entrar.
- `packages/shared/src/orders/realtime.test.ts`: formatos válidos e inválidos de cada mensaje.
- `apps/web/e2e/orders-realtime.spec.ts`: caja y cocina en **dos navegadores**: presencia, Apurar, Llamar a caja, pedido listo y corte de red.
- `apps/web/e2e/kitchen-latency.spec.ts`: un pedido nuevo llega a la cocina en < 2 s (p95).
- A mano: DevTools → **Network** → filtro **WS** → la conexión `realtime/v1/websocket` muestra los mensajes `pedido`, `senal` y `presence` en la pestaña **Messages**.
