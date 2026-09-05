# Validación de la entrega local 1.0.0

Fecha: 5 de septiembre de 2026. Plataforma de prueba: Windows x64 del entorno
de desarrollo, instalación y datos de prueba aislados bajo `.build/windows/`.

## Comprobaciones realizadas

- Compilación backend y Angular de producción: correctas.
- Pruebas existentes: 90 backend + 16 frontend aprobadas.
- Instalación del EXE en una carpeta nueva: código de salida 0.
- PostgreSQL incluido: creación de cluster, contraseña por instalación,
  migraciones y creación de las dos cuentas iniciales sin datos demo.
- Acceso directo: ejecución real con Windows PowerShell 5.1, inicio oculto,
  permisos NTFS de datos y servidor disponible.
- Acceso HTTP: rechazo de Host/Origin ajenos, autenticación y rechazo de una
  segunda configuración inicial.
- Angular servido localmente y recursos JS/CSS desde la misma instalación.
- Siete reportes generados, PDF y XLSX descargados mediante el servidor incluido.
- Descarga de respaldo autenticada; rechazo de una petición sin credenciales.
- Reinicio del proceso: los datos se conservan.
- Restauración de un dump real: recupera el alumno respaldado y elimina del
  estado activo el alumno creado después del respaldo.
- Dump corrupto: rechazado y datos actuales conservados.
- Motores Prisma incluidos y rutas explícitas; descarga automática deshabilitada
  mediante un espejo local no disponible. Sin dependencia de Docker, Node global
  o PostgreSQL global para la aplicación instalada.
- Actualización ejecutando nuevamente el EXE: código 0; el alumno y las dos
  cuentas se conservan, comprobados consultando la base instalada.
- Desinstalación: código 0; retira los componentes del programa y conserva el
  cluster PostgreSQL y la carpeta de respaldos.
- SHA-256 final:
  `9bb28579003e7b51b641ae499d1603ec68eaea0d40de9f2637f5e1acfc21c859`

Las pruebas no modificaron la base de desarrollo ni instalaron accesos directos
en la cuenta del desarrollador. Se utilizó `/TEST=1` para la prueba del instalador.

## Límites y pasos antes de la entrega definitiva

- No se dispone de Windows Sandbox en este equipo. Falta probar en un Windows
  limpio con red desactivada: instalación gráfica, Visual C++ ausente, accesos
  directos reales, reinicio completo del equipo y uso en el navegador del cliente.
- No se desactivó la red del equipo de desarrollo. Las pruebas de la aplicación
  instalada usaron únicamente URLs de loopback y motores Prisma incluidos; esto
  no sustituye la prueba del sistema operativo sin red.
- El instalador está sin firma digital (editor desconocido). La firma requiere
  el certificado del responsable de distribuir el software.
- Angular conserva una advertencia previa: `alumnos.scss` supera su presupuesto
  orientativo de 4 kB por 60 bytes; no impide la compilación.
- Esta edición inicia al entrar a la cuenta de Windows. No es un servicio del
  sistema operativo disponible antes del inicio de sesión.
