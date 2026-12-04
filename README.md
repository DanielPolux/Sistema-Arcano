# Sistema Arcano — Gestión de academia de manejo

Sistema web multi-tenant para **Arcano — Academia de Conductores** (Cusco, Perú), pensado para
escalar a otras academias del mismo dueño. Login por roles, registro de alumnos, planes e
inscripciones, programación de horarios (calendario semanal lunes-sábado 7am-6pm) con agendado
rápido y auto-asignación de instructor, evaluaciones por clase, y reportes/dashboard con datos
reales.

## Stack

- **Backend:** NestJS + Prisma + PostgreSQL + JWT (Passport)
- **Frontend:** Angular 22 standalone (zoneless) + FullCalendar
- **Branding:** paleta azul marino / dorado / rojo de Arcano, logo real integrado

## Estructura

```
Sistema-Arcano/
├── Archivos/    Mockups y logo originales que mandó el cliente (referencia)
├── backend/     API NestJS (puerto 3000, prefijo /api)
└── frontend/    App Angular (puerto 4200)
```

## Roles

| Rol | Alcance |
|---|---|
| `SUPER_ADMIN` | Dueño. Ve y administra todas las academias (pasa cualquier guard de rol). |
| `ADMIN_ACADEMIA` | Administra su propia academia: alumnos, instructores, planes, inscripciones, horarios, evaluaciones, reportes. |
| `INSTRUCTOR` | Ve alumnos/instructores/evaluaciones de su academia, su propio horario; marca asistencia y evalúa **solo sus propias clases**. |
| `ALUMNO` | Ve únicamente su propio horario (solo lectura). |

## Puesta en marcha

### Entrega a una computadora Windows sin internet

El instalador local y su guía se generan en `entrega/`. Incluyen servidor,
interfaz y PostgreSQL independientes del entorno de desarrollo, asistente de
primera configuración y respaldos. Ver [empaquetado Windows](packaging/windows/README.md)
para construir, probar y actualizar la entrega. Los pasos siguientes son para desarrollo.

### 1. Base de datos

```bash
docker run --name arcano-db -e POSTGRES_PASSWORD=arcano -e POSTGRES_DB=arcano -p 5432:5432 -d postgres
```

(O `npx prisma dev` desde `backend/` si no quieres usar Docker.)

### 2. Backend

```bash
cd backend
npm install
npm run prisma:migrate      # aplica todas las migraciones
npm run prisma:seed         # crea un SUPER_ADMIN y una academia demo
npm run start:dev           # http://localhost:3000/api
```

Usuarios de prueba creados por el seed (contraseña `admin123`):

- `dueno@arcano.com` — SUPER_ADMIN
- `admin@arcano.com` — ADMIN_ACADEMIA de "Autoescuela Demo"

Para probar el flujo de instructor (marcar asistencia + evaluar), desde **Instructores** usa el
botón "Crear acceso" en la fila del instructor: crea el `Usuario` con `rol: INSTRUCTOR` y lo
vincula automáticamente vía `usuarioId`.

### 3. Frontend

```bash
cd frontend
npm install
npm start                   # http://localhost:4200
```

Apunta a `http://localhost:3000/api` en desarrollo (`src/environments/environment.development.ts`).

## Módulos

| Módulo | Qué hace |
|---|---|
| **Dashboard** | Landing de `ADMIN_ACADEMIA`/`SUPER_ADMIN`. KPIs generales (alumnos/instructores activos, clases hoy/semana), ingresos por estado de pago y horas dictadas este mes vs. contratadas — sin filtrar. Debajo, un panel de análisis filtrable por rango de fechas (semana/mes/personalizado), instructor y vehículo, con gráficos de barras interactivos (horas por instructor, uso por vehículo, ocupación por día) y vista de tabla alternable por gráfico. Reemplaza al antiguo módulo Reportes, ahora fusionado acá. |
| **Horarios** | Calendario semanal o por día (toggle nativo del calendario), los 7 días de la semana, con filtro por instructor. Crear clase clickeando un hueco o con "+ Nueva clase" (fecha + un select de horario, ya no hora libre), editar, marcar asistencia + evaluar (instructor), cancelar. Las clases duran 2 horas fijas y empiezan en punto entre las 6am y las 8pm, en cualquier hora que no se cruce con el refrigerio de 1 a 2pm (6, 7, 8, 9, 10, 11am, 2, 3, 4, 5 y 6pm) — no hay horario libre. El select de horario se filtra en vivo: al elegir alumno, instructor o vehículo, solo quedan seleccionables las horas donde los tres están libres ese día (`GET /horarios/bloques-libres`) — no hace falta intentar guardar para descubrir un choque. Valida traslapes de instructor/alumno/vehículo, esas horas válidas, y que no se agende/reprograme en una fecha u hora ya pasada (una clase pasada, incluida una con horario "legado" de antes de las reglas actuales, se puede seguir editando en otros campos mientras no se le mueva el horario). **Alumno libre:** al crear una clase, el check "Alumno libre" cambia el alumno a texto (nombre + celular + cuántas clases pide) para quien pide 1-2 clases sueltas sin inscribirse ni pagar. Se agenda una clase a la vez: al escribir el mismo celular, el sistema lo reconoce y descuenta la clase de su pedido abierto ("le quedan 1 de 2"); agotado el pedido, uno nuevo abre otra solicitud. |
| **Alumnos** | Pantalla informativa: lista con filtros (nombre, DNI, estado, tipo) y edición de datos personales. **No da de alta alumnos** — eso se hace desde Inscripciones ("+ Nueva inscripción" → "Alumno nuevo"), o desde Horarios para los alumnos libres (etiqueta "Libre" en la lista; activos mientras tengan clases programadas o por agendar; no cuentan en "alumnos activos" del Dashboard). Cada nombre lleva a su **ficha**: datos (incluida fecha de nacimiento y dirección), plan activo con horas restantes, próximas clases, historial de evaluaciones, y botón **"+ Agendar clase (2h)"** que abre el mismo formulario de Horarios con el alumno ya fijo. Deshabilitado si no hay plan vigente con horas disponibles. |
| **Instructores** | Catálogo editable: alta, editar, desactivar/reactivar. Botón "Crear acceso" para darle login (`Usuario` rol INSTRUCTOR) a un instructor existente, o "Quitar acceso" para desvincularlo. |
| **Vehículos** | Catálogo editable: placa, marca/modelo, transmisión, instructor asignado (opcional), desactivar/reactivar. |
| **Planes** | Catálogo editable: nombre, horas (vía pública/circuito), precio, servicios incluidos, desactivar/reactivar. |
| **Inscripciones** | Único punto de alta de alumnos. **"+ Nueva inscripción"** abre un modal en 3 bloques (datos del alumno / datos del curso / datos administrativos — ver `Archivos/2.jpeg`) con un selector **Alumno nuevo** (por defecto: registra al `Alumno` y su primera `Inscripcion` en una sola transacción, vía `POST /alumnos/con-inscripcion`) / **Alumno ya registrado** (elige uno existente; es el modo con el que abre "Contratar otro plan" o al llegar con `?alumnoId=`). Alumno + plan + categoría de licencia + monto pactado + forma de pago inicial. Categoría y forma de pago salen del catálogo editable de la academia (ver Catálogos). El instructor **no** se fija aquí (se asigna por clase, según disponibilidad). El estado de pago y el saldo pendiente ya no se editan a mano — se calculan en vivo a partir de los abonos registrados en Pagos; cada fila con saldo tiene un atajo "Registrar pago". |
| **Pagos** | Ledger de abonos por inscripción: registrar (monto, forma de pago, fecha, notas), historial con filtros (alumno, forma de pago, rango de fechas), anular (no borra — queda tachado en el historial, es un libro de auditoría). `Inscripcion.estadoPago`/`fechaPago` se recalculan automáticamente en la misma transacción cada vez que se registra o anula un pago — es el único lugar que los escribe. Accesible también desde Inscripciones y desde la ficha del alumno (historial + atajo "Registrar pago"). |
| **Evaluaciones** | El instructor califica cada clase al marcarla "Completada": nivel (Inicio / En progreso / Dominado, 3 estrellas) + observaciones. Se ve en la pestaña Evaluaciones y en la ficha del alumno. |
| **Catálogos** | Solo `ADMIN_ACADEMIA`/`SUPER_ADMIN`. CRUD de **Categoría de licencia** y **Forma de pago** (los únicos catálogos editables — los usan Inscripciones y Pagos), más una sección de referencia de solo lectura con los demás estados fijos del sistema (estado de clase, estado de pago, tipo de práctica, nivel de evaluación, roles) y por qué no son editables. Cada academia nueva arranca con un catálogo por defecto (ver `catalogos-defecto.ts`). |

## Modelo de datos (resumen)

`Academia` (tenant) → `Usuario`, `Alumno`, `Instructor`, `Vehiculo`, `Plan`, `Inscripcion`, `Clase`,
`Pago`, `CategoriaLicencia`, `FormaPago`. `Clase` → `Evaluacion` (1 a 1, la llena el instructor).
`Inscripcion` referencia `Alumno` + `Plan` + `CategoriaLicencia` + `FormaPago` (no instructor: eso
vive en `Clase.instructorId`, que varía por disponibilidad). `Inscripcion` → `Pago` (1 a N, el
ledger de abonos): `estadoPago`/`fechaPago` de la inscripción ya no se escriben a mano, los
recalcula `PagosService` a partir de la suma de `Pago` no anulados cada vez que se registra o
anula uno. `CategoriaLicencia` y `FormaPago` son catálogos editables por academia (no enums fijos
como `EstadoClase`/`EstadoPago`/`Rol`/etc. — ver Catálogos arriba y la nota junto a esos modelos en
el schema).

Ver `backend/prisma/schema.prisma` para el detalle completo.

## Decisiones y "gotchas" importantes

- **Zoneless Angular:** este scaffold de Angular 22 se generó **sin `zone.js`**. Cualquier estado
  que deba reflejarse en la UI después de una respuesta HTTP async **debe** ser un `signal()`, no
  un campo de clase plano — si no, la vista no se entera del cambio (nos mordió una vez con el
  calendario).
- **Fechas y zona horaria:** varias veces nos topamos con que `toISOString().slice(0,10)` o
  `new Date("yyyy-mm-dd")` interpretan la fecha en UTC y se corren un día en la noche hora Perú
  (UTC-5). La convención en este proyecto es: construir `Date` locales a mano
  (`new Date(año, mes-1, día)`) para "hoy" y para parsear `<input type="date">`, y usar
  `DatePipe` con el argumento `'UTC'` cuando se muestra una fecha-sin-hora que ya se guardó como
  medianoche UTC. Ver `hoyLocal()` en `inscripciones.ts` y `alumno-detalle.ts`.
- **Prisma en Windows:** con el backend corriendo, `prisma migrate dev` / `prisma generate` fallan
  con `EPERM` porque el proceso tiene el motor de Prisma bloqueado. Hay que parar
  `npm run start:dev` antes de migrar (buscar el proceso que escucha el puerto 3000 y matarlo).
- **Prisma 7 vs 6:** el scaffold inicial trajo Prisma 7 (cliente ESM con `import.meta.url`,
  incompatible con el CommonJS de Nest sin fricción). Se bajó a Prisma 6.19 (`prisma-client-js`
  clásico) a propósito — no actualizar a Prisma 7 sin revisar esa incompatibilidad primero.
- **Multi-tenant:** casi todo servicio del backend recibe `academiaId: string | null` — `null`
  significa "sin filtrar" y solo debería llegar así para `SUPER_ADMIN`.

## Pendiente / próximos pasos sugeridos

1. **Branding por academia** — hoy el logo/colores están fijos para Arcano en el CSS. Antes de
   sumar la segunda academia, mover esto a campos configurables en `Academia`
   (`logoUrl`, `colorPrimario`, etc.) y cargarlos dinámicamente.
2. **Selector de academia para `SUPER_ADMIN`** — el backend ya soporta `?academiaId=` en varios
   endpoints; falta el selector en el frontend para que el dueño navegue entre sus academias.
3. **Tests automatizados y CI** — por ahora solo hay cobertura unitaria de `HorariosService`
   (el módulo con más lógica de negocio); falta extenderla al resto de servicios (incluido
   `PagosService`) y armar CI.
4. **Despliegue** — sigue pendiente (frontend en Vercel/Netlify, backend en Railway/Render/Fly.io,
   DB en Supabase/Railway).

Ya resueltos: pantalla de Vehículos, UI para vincular `Usuario` ↔ `Instructor`, limpieza de
`Alumno.horasContratadas` / `horasTomadas` (obsoletos, reemplazados por `Inscripcion` + `Plan`), y
el módulo **Pagos** (ledger de abonos, `estadoPago`/`fechaPago` calculados en vivo en vez de
puestos a mano — ver tabla de módulos arriba).

## Comandos útiles

```bash
# Backend
npm run start:dev        # servidor con recarga en caliente
npm run prisma:migrate   # nueva migración (para el server antes de correr esto)
npm run prisma:studio    # explorador visual de la base de datos
npm run prisma:seed      # re-seedear usuarios base

# Docker
docker start arcano-db   # levantar Postgres si ya existe el contenedor
docker stop arcano-db    # apagarlo
```
