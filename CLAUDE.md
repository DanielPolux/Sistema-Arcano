# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Multi-tenant management system for **Arcano — Academia de Conductores** (a driving school in
Cusco, Perú), built to later be reused by other academias owned by the same client. NestJS +
Prisma + PostgreSQL API, Angular 22 (standalone, zoneless) + FullCalendar frontend. See
`README.md` for the full module list, roles table, and setup instructions — this file only
covers what's needed to work productively in the code.

## Commands

Postgres must be running before any Prisma command or backend start:
```bash
docker run --name arcano-db -e POSTGRES_PASSWORD=arcano -e POSTGRES_DB=arcano -p 5432:5432 -d postgres
# or, once created: docker start arcano-db
```

### Backend (`backend/`)
```bash
npm run start:dev        # dev server with watch, http://localhost:3000/api
npm run build             # nest build
npm run lint               # eslint --fix
npm run test               # jest unit tests
npm run test:e2e           # jest e2e (test/*.e2e-spec.ts)
npx jest path/to/file.spec.ts   # run a single test file
npm run prisma:migrate     # create + apply a migration (stop start:dev first, see below)
npm run prisma:seed        # re-seed base users (dueno@arcano.com / admin@arcano.com, pass admin123)
npm run prisma:studio      # visual DB browser
```

### Frontend (`frontend/`)
```bash
npm start                  # ng serve, http://localhost:4200
npm run build               # ng build
npm test                    # ng test (vitest)
```

### Windows gotcha: Prisma + running server
`prisma migrate dev` / `prisma generate` fail with `EPERM` if `start:dev` is still running,
because Nest holds a lock on the Prisma query engine DLL. Find and kill the process listening on
port 3000 before migrating, then restart `start:dev` afterward.

## Architecture

### Multi-tenancy
Every domain table hangs off `Academia` via `academiaId`. Backend service methods take
`academiaId: string | null` — `null` means "don't filter" and must only ever be passed for
`SUPER_ADMIN` (who can see across academias); every other role resolves a concrete `academiaId`
from the JWT before calling the service. There's no middleware doing this automatically — it's
explicit in every controller, by design, so it's easy to audit.

### Auth / roles
JWT payload (`JwtPayload`, in `backend/src/common/jwt-payload.interface.ts`) carries
`{ sub, email, nombre, rol, academiaId }`. Roles: `SUPER_ADMIN`, `ADMIN_ACADEMIA`, `INSTRUCTOR`,
`ALUMNO`. `JwtAuthGuard` + `RolesGuard` + `@Roles(...)` gate controllers; `RolesGuard` always lets
`SUPER_ADMIN` through regardless of the roles listed. `INSTRUCTOR` and `ALUMNO` are further
scoped to their *own* records where relevant (e.g. an instructor can only evaluate/mark
attendance on their own `Clase`s, resolved by looking up `Instructor.usuarioId === user.sub`; an
alumno's own horario is resolved the same way via `Alumno.usuarioId`). Linking a `Usuario` to an
`Instructor` is done from the Instructores screen ("Crear acceso" button); there's still no
equivalent UI for `Alumno.usuarioId`, done directly via Prisma when needed.

### Backend module shape
Each domain entity is its own Nest module under `backend/src/<entity>/`: `dto/create-*.dto.ts`,
`dto/update-*.dto.ts` (usually `PartialType(OmitType(CreateDto, ['academiaId']))`), `*.service.ts`,
`*.controller.ts`, `*.module.ts`. Controllers own the role gating and academiaId resolution;
services take an already-resolved `academiaId` and do the Prisma calls. Follow this shape for any
new entity rather than nesting logic inside an existing module.

### Core data model
`Academia` → `Usuario`, `Alumno`, `Instructor`, `Vehiculo`, `Plan`, `Inscripcion`, `Clase`,
`Pago`, `CategoriaLicencia`, `FormaPago`. `Clase` → `Evaluacion` (1:1, filled in by the instructor
when marking a class `COMPLETADA`). `Inscripcion` links `Alumno` + `Plan` + `CategoriaLicencia` +
`FormaPago` (monto pactado, categoría, forma de pago inicial) but **not** instructor — instructor
assignment lives on `Clase.instructorId` because it varies per class by availability, not per
enrollment. Hours-available logic is derived live from active `Inscripcion.plan` hours minus
`COMPLETADA`/`PROGRAMADA` `Clase` durations (see `HorariosService.calcularHorasDisponibles` and
mirrored in `alumno-detalle.ts`) — there's no hours field stored directly on `Alumno`. Full schema
in `backend/prisma/schema.prisma`.

**Alumno creation lives only in Inscripciones.** The Alumnos screen is informational (list,
filters, ficha, edit personal data) and has no "new" button on purpose. "+ Nueva inscripción"
opens a modal with an "Alumno nuevo" / "Alumno ya registrado" toggle: "nuevo" (the default)
posts to `POST /alumnos/con-inscripcion` (`AlumnosService.crearConInscripcion`, creates both in
one `$transaction`), "ya registrado" posts a plain `Inscripcion`. Arriving with `?alumnoId=` or
via "Contratar otro plan" opens it in "ya registrado" mode with that alumno preselected.

**Class numbering** ("Clase N de M", and the (01)(02) hour labels in Programación) is derived in
`horarios/numerar-clases.ts` from date order of PROGRAMADA/COMPLETADA classes per inscripción /
solicitud libre — `ProgramacionService` reuses it. `Clase.numeroManual`/`totalManual` (set via `PATCH /horarios/:id`
from the ✎ button in Programación or the "Etiqueta en el calendario" text box in `ClaseFormModal`;
`null` = automatic) override one class's N/M and the following classes of the same plan continue
from it. `Clase.etiquetaManual` is free text that replaces the label for that one class only — the
text box parses "Clase N de M" / "N de M" / "N/M" into the numeric overrides (`leerEtiqueta` in
`clase.model.ts`) and stores anything else as `etiquetaManual`; `etiquetaClase()` renders it.

**Pagos are a derived-field pattern:** `Inscripcion` → `Pago` (1:N, a ledger — monto, fecha, forma
de pago, notas, `anulado`). `Inscripcion.estadoPago`/`fechaPago` are **not** settable through
`CreateInscripcionDto`/`UpdateInscripcionDto` — they're written only by
`PagosService.recalcularEstadoPago` (`backend/src/pagos/pagos.service.ts`), called inside the same
`$transaction` as every `Pago` create/anular, by summing non-anulado `Pago.monto` against
`Inscripcion.monto`. Anular sets `Pago.anulado = true` and recalculates; it never deletes the row
(the ledger is an audit trail). `saldoPendiente`/`totalPagado` on the frontend `Inscripcion` model
are computed the same way, via `Prisma.pago.groupBy` in `InscripcionesService.conSaldos` — if you
add a new read path for `Inscripcion`, route it through that helper rather than trusting a stored
balance. The `RegistrarPagoModal` component (`frontend/src/app/features/pagos/`) is shared across
Inscripciones, Pagos, and the alumno's ficha — same pattern as `ClaseFormModal` in Horarios/Alumnos.

**Alumnos libres (`Alumno.tipo = LIBRE`):** people who ask for 1-2 loose classes with no
`Inscripcion` and no payment. Created only from `ClaseFormModal`'s "Alumno libre" checkbox
(nombre + celular + clases que pide → `CreateClaseDto.alumnoLibre`, mutually exclusive with
`alumnoId`). Their `Clase` rows hang off a `SolicitudLibre` (`solicitudLibreId`, never together
with `inscripcionId`), which caps how many PROGRAMADA/COMPLETADA classes it can hold — the
lightweight analogue of an inscripción's hours. Logic lives in `horarios/solicitud-libre.ts`: the
celular (normalized to digits, `+51` stripped) is the identity key, so a returning libre reuses
the same `Alumno` and its open solicitud; a fully used solicitud means the next class opens a new
one. One class is scheduled at a time (user's choice), never a batch. Creating an `Inscripcion`
for a libre flips them to `REGULAR`. `AlumnosService.conEstado` derives their ACTIVO/INACTIVO from
pending/programmed libre classes, and the Dashboard's `alumnosActivos` counts only `REGULAR`.

**Enum vs. editable catalog:** `Rol`, `EstadoClase`, `EstadoPago`, `TipoPractica`,
`NivelEvaluacion`, `TipoAlumno` are plain Prisma enums, fixed on purpose — business logic branches directly on
their values throughout `HorariosService`, `EvaluacionesService`, `ReportesService`, etc., so
making them admin-editable would risk breaking scheduling/reporting. `CategoriaLicencia` and
`FormaPago` are the opposite: real per-academia models (`backend/src/catalogos/`), because they're
just descriptive labels on `Inscripcion` with no branching logic anywhere — genuinely safe to let
each academia customize. Both get seeded with sensible defaults
(`catalogos/catalogos-defecto.ts`) whenever an academia is created (`AcademiasService.create`) and
in `prisma/seed.ts` — skipping that seeding breaks Inscripciones (the FKs are required), so if you
add a similar "is this enum or a real catalog" call for a new field, replicate that seeding, not
just the schema change. The frontend's read-only reference for the fixed enums lives in
`features/catalogos/catalogos.ts` (`REFERENCIA_SISTEMA`), hand-maintained, not derived from the
Prisma schema.

### Horarios (scheduling) — the core domain logic
`HorariosService` (`backend/src/horarios/horarios.service.ts`) is the most important file. It orchestrates
transactions and delegates to plain-function modules in the same folder: `horario-laboral.ts` (hour rules:
`HORAS_INICIO_VALIDAS`, `validarHorarioLaboral`, `rechazarSiEsPasado`), `disponibilidad.ts` (overlap checks,
remaining hours, free slots, auto-picking an instructor), `numerar-clases.ts` ("Clase N de M"),
`clase-relaciones.ts` (`INCLUDE_RELACIONES`), `inscripcion-clase.ts` and `solicitud-libre.ts` (hour/plan reservation).
**Classes always last exactly 2 hours and start on the hour, any hour from 05:00 to 23:00** — there
is no lunch break anymore (removed at the client's request) and no fixed handful of blocks;
`HORAS_INICIO_VALIDAS` is *generated* by `generarHorasInicioValidas()` from `HORA_APERTURA`/
`HORA_CIERRE` (currently `[5, 6, …, 21]`; the UI uses 24h format), all 7 days of the week
(Sunday included) — enforced by `validarHorarioLaboral`, which also checks `horaInicio < horaFin`.
**Past dates are allowed for admins ("regularizar")**: `create`/`update` don't reject past horarios,
`bloquesLibres` offers past hours too, and `create` accepts `estado` (`COMPLETADA` with a required
`evaluacion`, or `NO_ASISTIO`) only when the class already started — `ClaseFormModal` shows that
estado/evaluación block in 'crear' mode when the chosen slot is in the past (`esRegularizacion`).
`rechazarSiEsPasado` is now only used by `agendarRapido` (self-service). The mirror rule: `update()` refuses
to set `COMPLETADA`/`NO_ASISTIO` before the class's `horaInicio` (completing consumes plan hours),
checked only when the estado changes or the horario moves; `ClaseFormModal.estadoBloqueado`
disables those options in the UI with the same criterion. Both are skipped in `update()`
when the resubmitted horario doesn't actually change (`seMueveElHorario`) — the edit form always
resends `horaInicio`/`horaFin` even when only touching unrelated fields like `notas`, and a class
with a "legacy" time (from before the current opening-hours/lunch rules, or genuinely in the past)
must stay editable as long as it isn't being rescheduled. `ClaseFormModal` mirrors this: a date
`<input>` + a `<select>` of the valid hours (plus the class's own legacy time as an extra option if
it doesn't match one, labeled "(horario anterior)") instead of a free time picker, with the same
"did the horario move" check before calling the API. That `<select>` is itself filtered live by
`HorariosService.bloquesLibres` (`GET /horarios/bloques-libres`) — given whichever of
alumno/instructor/vehículo are picked so far plus the date, it returns which of the valid hours
have no overlapping non-cancelled `Clase` for any of them (since hours are now only 1 apart instead
of 2, a single existing class can knock out up to 3 candidate hours, not just the one that matches
it exactly), and `ClaseFormModal` refetches it on every `(ngModelChange)` of those four fields
(excluding the class's own id when editing, so it doesn't collide with itself). Unlike
`huecosDisponibles` below, it does **not** gate on contracted plan hours — same "admin can book
outside the plan on purpose" intent as `create`/`update`. If the request fails, the modal falls
back to showing all valid hours rather than blocking the form; the backend still validates overlaps
at submit time regardless. Overlap checks for instructor/alumno/vehículo, `huecosDisponibles`
(free-slot search, filters `HORAS_INICIO_VALIDAS` the same way `bloquesLibres` does) and
`agendarRapido` (auto-assigns the least-loaded free instructor for a given slot, without the caller
picking one) round out the service. Both `huecosDisponibles`/
`agendarRapido` refuse to act if the alumno has no active plan or no remaining contracted hours
(`calcularHorasDisponibles`), unlike the general `create`/`update` endpoints (used by the admin
calendar UI and `ClaseFormModal`), which do **not** enforce the hours-available check — that's
intentional, so admins can still book outside the plan on purpose. The frontend currently only
uses `create`/`update`/`findSemana` (both "+ Nueva clase" in Horarios and "+ Agendar clase" in the
alumno's ficha go through the same `ClaseFormModal`, see below); `huecosDisponibles`/
`agendarRapido` are fully implemented, tested (`horarios.service.spec.ts`) and reachable via
`/horarios/huecos` and `/horarios/agendar-rapido`, but no UI calls them today — kept for a
possible future self-service booking flow.

### Frontend conventions
- **Zoneless — no `zone.js`.** Any component state that must update the view after an async
  callback (HTTP response, etc.) has to be a `signal()`, never a plain class field — a plain field
  mutation won't trigger change detection. This bit us once with the FullCalendar options object;
  it's now `calendarOptions = signal<CalendarOptions>(...)`, updated via `.update()`.
- Feature folders under `frontend/src/app/features/<name>/` follow `*.ts` + `*.html` + `*.scss`,
  standalone components, constructor-injected services, `FormsModule` + `[(ngModel)]` (not
  reactive forms). `core/services/*.service.ts` wrap `HttpClient` per entity; `core/models/*.model.ts`
  hold the matching TS interfaces/enums (kept in sync with the Prisma enums by hand — there's no
  codegen). Cross-feature reusable components live in `shared/components/<name>/` (e.g.
  `ClaseFormModal` at `features/horarios/clase-form-modal/`, used by both Horarios and the alumno's
  ficha — its hour helpers live in `horario-clase.ts` and the "Alumno libre" lookup in
  `buscador-alumno-libre.ts`; `BarChart` at `shared/components/bar-chart/`, an inline-SVG horizontal bar chart used by
  Dashboard's analysis panel — hand-rolled rather than a charting library, following the project's
  dataviz conventions: one hue per chart, direct value labels, hover tooltip, table-view fallback).
- Role-based route access: `roleGuard([...roles])` in `core/guards/role.guard.ts`, applied per
  route in `app.routes.ts`; `SUPER_ADMIN` always passes. Sidebar links in
  `shared/layout/shell.html` are separately conditioned on `auth.usuario()?.rol` — keep both in
  sync when adding a role-gated page. The sidebar is grouped into four `.nav-grupo` blocks —
  Principal (Dashboard), Gestión (Horarios/Alumnos/Evaluaciones/Inscripciones), Análisis (reserved,
  currently empty — nothing renders there until something is added), Configuración
  (Vehículos/Instructores/Planes/Catálogos) — each link with a small inline-SVG icon
  (`.nav-icon`, 24×24 viewBox, stroke-only). A group's `@if` wraps its own visibility; if every
  link inside a group is role-gated out, hide the whole group rather than showing an empty header.
- **Dates:** `toISOString().slice(0,10)` / `new Date("yyyy-mm-dd")` parse as UTC and land on the
  wrong calendar day in the evening in Perú (UTC-5). Build local dates manually
  (`new Date(año, mes-1, día)`) and read them back with Angular's `DatePipe` using the `'UTC'`
  timezone argument when displaying a date-only value that was stored as UTC midnight. See
  `hoyLocal()` in `inscripciones.ts` / `alumno-detalle.ts` for the pattern.

### Prisma version pin
Deliberately on **Prisma 6.19** (`prisma-client-js` generator, classic CommonJS client in
`node_modules/@prisma/client`) — not Prisma 7. The scaffolding tool defaults to Prisma 7, whose
new client is ESM-only (`import.meta.url`) and needs a driver adapter, which fights Nest's default
CommonJS build. Don't run `npx prisma generate`/upgrade past major version 6 without addressing
that first.

## Branding

Arcano's navy/gold/red palette and logo are hardcoded in `frontend/src/styles.scss` (CSS custom
properties) and `frontend/public/assets/logo-arcano.jpg` — not yet driven by `Academia` fields.
When a second academia is onboarded, this needs to move to per-tenant config (see README's
pending-work list).
