# Tus Antojos

La empresa “Tus Antojos” necesita mejorar la administración de sus operaciones comerciales mediante la implementación de una plataforma digital que permita optimizar la gestión de sus productos y servicios.

Sistema de punto de venta y gestión: caja (con modo sin conexión), pantalla de cocina en tiempo real, inventario tipo kardex basado en recetas, pagos en efectivo y QR, tickets térmicos y reportes.

grupo conformado por 5 personas que nos ayudará a distribuir mejor la organización de responsabilidades, mantener una comunicación directa y reducir la complejidad de desarrollo por esta razón se considera el uso de un arquitectura monolito modular, que permitirá organizar la plataforma en módulos funcionales con responsabilidades definidas. Esta estructura facilitará el mantenimiento, las pruebas y la incorporación de nuevas funcionalidades, como promociones, pagos digitales y reportes administrativos.

> Estado: módulos **platform** (monorepo, autenticación por roles, usuarios, CI y despliegue), **catalog** (categorías, insumos, productos con receta y foto), **inventory** (stock, compras, mermas y kardex) y **promotions** (descuentos por porcentaje o monto fijo con vigencia y vista previa). Pedidos, caja y cocina en construcción.

## Stack

| Capa    | Tecnología                                                                                   |
| ------- | -------------------------------------------------------------------------------------------- |
| Web     | React 19, Vite, TypeScript, Tailwind CSS 4, shadcn/ui, TanStack Query, React Hook Form + Zod |
| API     | NestJS 12 (Express), pino, Sentry                                                            |
| Datos   | Supabase: PostgreSQL, Auth, Storage, Realtime (RLS de solo lectura para el cliente)          |
| Calidad | Vitest, Playwright, ESLint, Prettier, GitHub Actions                                         |

**Regla de arquitectura:** la API es la única que escribe. La web lee de Supabase (limitada por RLS) y escribe siempre a través de la API, que usa funciones SQL atómicas.

## Requisitos

- Node.js 22 (`.nvmrc`) y pnpm 10 (`corepack enable pnpm`)
- Docker (para Supabase local)

## Arranque local

```bash
pnpm install
pnpm db:start     # Supabase local en Docker: migraciones + usuarios de prueba (la 1.ª vez descarga varias imágenes)
pnpm env:local    # crea apps/api/.env y apps/web/.env con las claves locales (no sobrescribe)
pnpm dev          # web en http://localhost:5173 · API en http://localhost:3000
```

Usuarios de prueba (solo existen en local), contraseña `TusAntojos-local-2026`:

| Correo                   | Rol           | Pantalla                       |
| ------------------------ | ------------- | ------------------------------ |
| `cajero@tusantojos.test` | Cajero        | `/caja`                        |
| `cocina@tusantojos.test` | Cocina        | `/cocina`                      |
| `admin@tusantojos.test`  | Administrador | `/admin` (catálogo y usuarios) |

La base local trae un menú de ejemplo: 3 categorías, 8 insumos y 7 productos (6 activos con receta y 1 inactivo).

Supabase Studio queda en http://127.0.0.1:54323. Para apagar Supabase: `pnpm db:stop`.

### Problemas comunes

- **La API responde `db: error` o 401 con usuarios válidos tras regenerar claves.** Las claves de `pnpm supabase status` se firman con `supabase/signing_keys.json`. Si ese archivo cambió, reinicia Supabase y regenera los `.env`: `pnpm db:stop && pnpm db:start`, borra `apps/api/.env` y `apps/web/.env`, y ejecuta `pnpm env:local`.
- **Docker Desktop: `mounts denied`.** La carpeta del proyecto debe estar compartida con Docker (_Settings → Resources → File Sharing_).

## Catálogo (administrador)

| Pantalla                                          | Qué se hace                                                                                                           |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `/admin/categorias`                               | Alta, nombre, orden y activar/desactivar. No se desactiva una categoría con productos activos                         |
| `/admin/insumos`                                  | Alta con su medida (peso, volumen o unidades) y búsqueda. La medida se bloquea cuando el insumo ya está en una receta |
| `/admin/productos`                                | Lista con búsqueda, filtro por categoría y estado, y miniatura de la foto                                             |
| `/admin/productos/nuevo` y `/admin/productos/:id` | Datos, precio en Bs, receta (cantidades en g/kg, ml/L o unidades) y estado. En la edición, además, la foto            |

Reglas que conviene conocer:

- **Un producto solo se activa con receta**, con todos sus insumos y su categoría activos. El interruptor _Activo_ explica qué falta.
- **Nada se borra**: categorías, insumos y productos se desactivan, porque las ventas y el kardex los referencian.
- **Precios en centavos y cantidades en unidad base** (`12,50` → `1250`; `1,5 kg` → `1500 g`).
- **Fotos**: JPG, PNG o WebP de hasta 2 MB. El navegador las reduce a WebP de máx. 800 px y las sube directo a Supabase Storage con una URL firmada que emite la API; al reemplazarlas se borra la anterior.

## Promociones (administrador)

| Pantalla                                              | Qué se hace                                                                                                       |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `/admin/promociones`                                  | Lista con estado (vigente, programada, vencida, desactivada), descuento, vigencia y botón para activar/desactivar |
| `/admin/promociones/nueva` y `/admin/promociones/:id` | Alta y edición con selector de productos por categoría y vista previa en tiempo real de los precios calculados    |

Reglas de promociones:

- **Descuento por porcentaje o monto fijo**: se calcula por unidad sobre el precio del producto y se redondea al centavo. Un monto fijo mayor al precio se recorta a 0.
- **Sin acumulación**: si varias promociones vigentes aplican a un mismo producto, se otorga automáticamente la de mayor beneficio por unidad.
- **Vigencia en hora de Bolivia**: inicio obligatorio y fin opcional con zona horaria `America/La_Paz` (`-04:00`).

## Caja (cajero)

| Pantalla          | Qué se hace                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `/caja`           | Carrito con promociones aplicadas, cobro en efectivo (con cambio) o QR, e impresión del ticket                            |
| `/caja/turno`     | Abrir el turno con el efectivo inicial, ver sus totales en vivo y cerrarlo contando la caja (arqueo)                      |
| `/caja/pedidos`   | Pedidos del día: entregar, anular los propios, **Reimprimir** el ticket y la sección **Sin sincronizar** (cola offline)   |
| `/caja/impresora` | Cómo imprimir en esta caja: navegador o impresora, papel de 80/58 mm, impresión automática, encabezado y ticket de prueba |

**Turno de caja**: con conexión solo se vende dentro de un turno abierto, y cada cajero tiene el suyo (el admin también necesita uno para vender).

1. En `/caja/turno`, **Abrir turno** con el efectivo que hay en la caja (atajos de Bs 0, 50, 100 y 200). Sin turno, `/caja` lleva a esta pantalla.
2. Mientras está abierto se ven las ventas en efectivo y QR, los anulados y el **efectivo esperado** (inicial + ventas en efectivo no anuladas).
3. Para cerrar, escribir el **efectivo contado**: se muestran el esperado y la **diferencia**. Si no cuadra, la nota es obligatoria. Al cerrar se imprime el resumen (con impresión automática) y se puede reimprimir.

**Cobro QR**: el cliente escanea el QR impreso del banco que está en el mostrador. El cajero verifica el comprobante en el celular del cliente y escribe la **Referencia** (4 a 40 caracteres) antes de confirmar; el ticket la imprime. Sin conexión no se cobra con QR.

**Turnos (administrador)**: `/admin/turnos` muestra los turnos abiertos y los cerrados del día elegido, con esperado, contado y diferencia, y aparte las **ventas sin turno** (ventas offline hechas sin un turno abierto). En el detalle de un turno abierto, el admin puede **cerrarlo** (p. ej. si el cajero lo olvidó) con un motivo, y queda registrado como quien lo cerró.

**Sin conexión** (detalle en [READMEPWA.md](READMEPWA.md), sección 7):

- Si ya se inició sesión, la caja abre sin red con el catálogo guardado ("Catálogo del dd/mm hh:mm") y el aviso **Modo sin conexión**.
- Se cobra **solo en efectivo**, aunque no haya un turno abierto. El pedido queda en la cola con número provisional `OFF-XXXX` y se imprime con "PENDIENTE DE SINCRONIZAR". Al sincronizarse entra en el turno que estaba abierto cuando se vendió (o en "ventas sin turno").
- Al volver la red los pedidos se envían solos, sin duplicarse. Los que el servidor rechace quedan **por revisar** en `/caja/pedidos` para reintentarlos o descartarlos con un motivo.
- Para probarlo en local hace falta el build de producción (en `pnpm dev` el service worker está apagado): `pnpm --filter @tus-antojos/web build && pnpm --filter @tus-antojos/web preview`, y en DevTools → Network marcar **Offline**.

**Impresora**: por defecto se imprime con el diálogo del navegador. Si una impresora térmica muestra símbolos raros en lugar de tildes, activar **Solo caracteres básicos**. La conexión directa por USB/serie (Web Serial / WebUSB) está pendiente de conocer el modelo de impresora.

## Caja y cocina en tiempo real

Caja y cocina están conectadas por el canal privado `pedidos` de Supabase Realtime (WebSocket): los pedidos nuevos y sus cambios de estado aparecen en < 2 s sin recargar, y las pantallas se avisan entre sí. Solo pueden unirse usuarios activos con rol; un pedido nunca viaja con montos ni pagos.

| Dónde                                        | Qué se ve                                                                                                                                                                                                                            |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Franja superior (caja y cocina)              | **Tiempo real: conectado**, **Reconectando…** o **sin conexión**; quién hay del otro lado (en la caja **Cocina conectada** o, en ámbar, **Sin pantalla de cocina**; en la cocina **N cajas conectadas**) y el interruptor **Sonido** |
| `/caja/pedidos`                              | **Apurar** en pedidos pendientes o en preparación: la tarjeta de la cocina se resalta con **¡Apurar!** durante 2 minutos o hasta que cambie de estado. Una vez por pedido cada 60 s                                                  |
| Tarjeta de cocina                            | **Llamar a caja** con un motivo fijo: "Falta un producto", "Consulta sobre el pedido" o "Pedido listo para recoger"                                                                                                                  |
| Cualquier pantalla de caja (también `/caja`) | Avisos que quedan hasta cerrarlos: **Cocina: Pedido #N — motivo** y **Pedido #N listo para entregar**, con **Ver pedidos**                                                                                                           |
| `/admin`                                     | Tarjeta **Pantallas conectadas**: nombre, pantalla y desde qué hora. El admin cuenta como pantalla solo si abre `/caja` o `/cocina`                                                                                                  |

- Cada pestaña cuenta aparte: dos cajas abiertas son "2 cajas conectadas". Al cerrar una pantalla, las demás lo notan en unos segundos.
- **Apurar** y **Llamar a caja** se desactivan, con el motivo, si no hay nadie del otro lado o si se cortó la conexión.
- **Sonido**: un tono corto en la cocina con cada pedido nuevo y con "Apurar", y en la caja con cada aviso. Está activado por defecto y cada dispositivo recuerda el interruptor. Si el navegador bloquea el audio aparece **Activar sonido**: un toque lo arregla.
- **Sin red**: el indicador lo dice y, al volver, la lista se recarga sola. Como respaldo, la lista también se consulta cada 15 s.
- Detalle técnico: los cambios de pedidos los envía la base (disparador en `orders` con `realtime.send`), los permisos del canal son políticas RLS sobre `realtime.messages` y los mensajes se validan con los esquemas de `packages/shared/src/orders/realtime.ts`.

## Reportes (administrador)

`/admin/reportes` muestra, para un rango de fechas de Bolivia (por defecto **hoy**; atajos Ayer, Últimos 7 días y Este mes, o desde/hasta a mano, hasta 366 días):

| Pestaña        | Qué muestra                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Ventas**     | Ventas por día (pedidos, subtotal, descuento, total, ticket promedio y anulados), por producto y por método de pago |
| **Caja**       | Cierres de turno del rango (esperado, contado, diferencia, ventas después del cierre) y las ventas sin turno        |
| **Insumos**    | Consumo por insumo (ventas menos anulaciones) y mermas aparte, con su costo al promedio ponderado                   |
| **Inventario** | Foto de ahora: stock, costo promedio y valor por insumo, valor total y los insumos bajo su mínimo                   |

- Cuentan los pedidos **no anulados**; los anulados aparecen aparte. Un pedido vendido sin conexión cuenta en el día en que se vendió, aunque se sincronice después.
- Los reportes se calculan al consultarlos: si se anula o sincroniza un pedido de un día pasado, ese día cambia. Lo único fijo es la foto de cada cierre de caja.
- El rango y la pestaña quedan en la URL (`?desde=…&hasta=…&vista=…`), así que se pueden guardar o compartir.
- **Exportar CSV** en cada tabla: separador `;`, montos con coma decimal y UTF-8 con BOM, para que Excel en español lo abra con tildes y montos correctos.
- **Exportar detalle (CSV)**, arriba de las pestañas: una fila por producto vendido en el rango, con fecha, n.º de pedido, hora, estado (los anulados con su motivo), método de pago, cajero, si fue offline, producto, cantidad, precios, descuento, promoción y totales. Sirve para revisar o cuadrar en una hoja de cálculo; un año completo son unas 150 000 filas.
  - Se arma en segundo plano (un Web Worker que lee la base por páginas de 1000), así la página no se congela: muestra el avance ("Exportando… 12.000 de 48.300 líneas") y se puede seguir usando, incluso cambiar de pestaña.
  - **Cancelar** la detiene sin descargar nada; cambiar el rango o salir de la página también la cancela.
  - Las exportaciones de cada tabla también se arman en el worker. Si el navegador no puede usarlo, todo funciona igual en la página.

## HTTPS y seguridad

En producción todo va cifrado. El certificado TLS lo emiten y renuevan Vercel (web), Railway (API) y Supabase Cloud: no hay certificados propios que mantener. Además:

| Dónde         | Qué se aplica                                                                                                                                                                                                                                                                                         |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configuración | Con `NODE_ENV=production`, la API **no arranca** si una URL de su configuración es `http://` con un host remoto. `vite build` **falla** igual con `VITE_SUPABASE_URL`, `VITE_API_URL` o `VITE_SENTRY_DSN`. `localhost`, `127.0.0.1`, `[::1]` y `host.docker.internal` sí valen en http (E2E y Docker) |
| API           | Cabeceras de `helmet` (CSP `default-src 'none'`, `nosniff`, `no-referrer`), sin `X-Powered-By`, HSTS de un año en producción y `308` de http a https detrás del proxy de Railway (`/health` exento)                                                                                                   |
| Web           | HSTS en `vercel.json` y una **CSP** que el build inserta en `index.html` con los orígenes reales de la API, Supabase (`https` y `wss`) y Sentry. Las fotos del catálogo solo se cargan desde ese Supabase                                                                                             |

**Si la CSP bloquea algo** (un servicio externo nuevo, una fuente, un script): la política está en `apps/web/vite/csp-plugin.ts` (`buildCsp`) y su prueba al lado. Agrega el origen ahí, nunca `'unsafe-eval'` ni `'unsafe-inline'` en `script-src`, y corre `pnpm test:e2e`: `e2e/csp.spec.ts` recorre la app sobre el build de producción y falla con cualquier violación. La web configura Zod en modo `jitless` (`src/lib/zod-config.ts`) para que no intente usar `eval`: no lo quites.

### Probar desde una tablet o un celular

Por IP y sin HTTPS, el navegador del dispositivo no registra el service worker (no hay modo sin conexión) ni permite imprimir directo. `pnpm dev:https` sirve la web por `https://<IP de esta PC>:5173` y hace de proxy de la API (`/api`) y de Supabase (`/supabase`, con Realtime), así el dispositivo solo habla con esa dirección.

1. Con Supabase local arriba, ejecuta `pnpm dev:https` desde la raíz: arranca la API y la web (cierra antes `pnpm dev` si usa el puerto 5173, o elige otro con `DEV_HTTPS_PORT=5190 pnpm dev:https`). La primera vez descarga **mkcert** y crea en `certs/` una autoridad certificadora (CA) local y un certificado para `localhost` y las IP de la PC. La consola muestra la dirección.
2. Instala la CA (`certs/rootCA.pem`) en el dispositivo, una sola vez:
   - **Android:** copia el archivo al teléfono → _Ajustes → Seguridad → Más ajustes de seguridad → Cifrado y credenciales → Instalar un certificado → Certificado de CA_ (el nombre exacto cambia según la marca). Chrome lo acepta.
   - **iPhone/iPad:** envía el archivo por AirDrop o correo y ábrelo → _Ajustes → Perfil descargado → Instalar_ → luego _Ajustes → General → Información → Ajustes de confianza de certificados_ y activa la confianza total para "mkcert".
3. Abre la dirección en el dispositivo (misma red Wi-Fi; si no carga, revisa el firewall de la PC para ese puerto).
4. Para probar el modo sin conexión con el service worker: `pnpm --filter @tus-antojos/web preview:https` (compila y sirve el build de producción con la CSP, en `dist-https/`). Arranca la API aparte con `pnpm --filter @tus-antojos/api dev`.

- Por defecto la CA solo se instala en el almacén de tu usuario para Chrome y Firefox (`TRUST_STORES=nss`, sin `sudo`), lo que necesita `certutil` (`sudo apt install libnss3-tools` en Debian/Ubuntu). Sin él, el navegador de la PC muestra una advertencia, pero el dispositivo funciona igual con su CA instalada.
- **`certs/` contiene la clave privada de la CA.** Está en `.gitignore`: no la compartas ni la subas. Quien la tenga puede crear certificados que tus dispositivos aceptarían. Para revocarla, desinstala la CA de los dispositivos y borra `certs/`.

## Comandos

```bash
pnpm lint             # ESLint en todo el monorepo
pnpm format:check     # Prettier (pnpm format para corregir)
pnpm typecheck        # TypeScript estricto en todos los paquetes
pnpm test             # pruebas unitarias (no necesitan Docker)
pnpm test:db          # pruebas contra Supabase local: permisos, RLS, RPC e integración de la API
pnpm test:e2e         # Playwright: levanta la API y la web contra Supabase local (incluye el proyecto
                      # `offline`, que corre sobre el build de producción con service worker)
pnpm build            # compila shared, api y web
pnpm dev:https        # API + web por https en la red local para probar desde una tablet (ver "HTTPS y seguridad")

pnpm db:reset         # reinicia la base local (migraciones + seed)
pnpm db:types         # regenera los tipos de la base en packages/shared
pnpm supabase migration new <nombre>   # nueva migración en supabase/migrations
```

## Estructura

```
apps/web/          React PWA (caja, cocina, administración)
apps/api/          API NestJS (módulos por dominio en src/modules)
packages/shared/   Esquemas Zod, tipos y contratos compartidos por web y API
supabase/          Migraciones, seed local y pruebas de base de datos
scripts/           Utilidades del entorno local
docs/              Documentación (despliegue)
.github/workflows/ CI
```

## Empaquetado y ejecución con Docker

El proyecto está completamente preparado para ejecutarse con Docker y Docker Compose:

| Componente           | Dockerfile            | Base                     | Puerto por defecto   | Descripción                                                      |
| :------------------- | :-------------------- | :----------------------- | :------------------- | :--------------------------------------------------------------- |
| **API** (`apps/api`) | `apps/api/Dockerfile` | `node:22-bookworm-slim`  | `3000`               | NestJS 12 compilado, healthcheck en `/health`                    |
| **Web** (`apps/web`) | `apps/web/Dockerfile` | `nginx:1.27-alpine-slim` | `8080` (host) → `80` | Build Vite SPA con Nginx, compresión gzip, caché PWA y seguridad |

### Levantar el proyecto con Docker Compose

1. Inicia la base de datos local y asegúrate de tener las claves de entorno:
   ```bash
   pnpm db:start
   pnpm env:local
   ```
2. Construye y levanta los servicios:
   ```bash
   pnpm docker:build   # construye las imágenes (docker compose build)
   pnpm docker:up      # levanta los contenedores (docker compose up -d)
   ```
3. Acceso a los servicios:
   - **Web:** [http://localhost:8080](http://localhost:8080)
   - **API:** [http://localhost:3000](http://localhost:3000) (Estado: [http://localhost:3000/health](http://localhost:3000/health))
   - **Supabase Studio:** [http://localhost:54323](http://localhost:54323)

4. Otros comandos útiles:
   ```bash
   pnpm docker:logs    # ver logs de los contenedores
   pnpm docker:down    # detener y remover los contenedores
   ```

Para personalizar variables o apuntar a Supabase Cloud, copia [.env.example](.env.example) al `.env` de la raíz:

```bash
cp .env.example .env
```

Docker Compose lee ese `.env` para rellenar las variables de `docker-compose.yml`, incluidas las `VITE_*`, que se usan al **construir** la imagen web: si cambias alguna, vuelve a ejecutar `pnpm docker:build`. La API recibe además `apps/api/.env` y el `.env` de la raíz.

| Archivo         | Uso                                                   |
| :-------------- | :---------------------------------------------------- |
| `.env` (raíz)   | Docker Compose (`pnpm docker:*`)                      |
| `apps/api/.env` | API en desarrollo (`pnpm dev`) y contenedor de la API |
| `apps/web/.env` | Web en desarrollo (`pnpm dev`)                        |

Todos se generan o copian desde su `.env.example` y están en `.gitignore`.

## Despliegue

Supabase Cloud + Railway (API) + Vercel (web) + Sentry. Paso a paso, variables por plataforma y manejo de secretos: [docs/deployment.md](docs/deployment.md).
