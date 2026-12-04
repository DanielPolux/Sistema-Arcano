# Validación de la entrega local 1.0.1

Fecha: 6 de septiembre de 2026.

## Archivo entregable

- SistemaArcano-Setup.exe, versión 1.0.1, Windows x64.
- Tamaño: 198796484 bytes (aproximadamente 190 MB).
- SHA-256: 149292450a5a402c9267c675d6eae264370208e410087db95ab36406173b91aa.
- Manual PDF y HTML actualizados a 1.0.1: 20 páginas y tres páginas ilustradas con datos de demostración. Se entregan como archivos separados.

## Comprobaciones de esta versión

- Compilación de producción de backend y frontend correcta.
- 25 pruebas de frontend aprobadas en la validación previa al empaquetado.
- Instalación real del EXE en una carpeta nueva de prueba: código de salida 0.
- Creación de un clúster PostgreSQL nuevo, migraciones con motores incluidos y asistente inicial.
- Creación de administrador y propietario sin alumnos ni planes de demostración.
- Verificación de autenticación, restricciones Host/Origin y recursos locales de Angular.
- Creación de instructor y vehículo relacionado, inscripción, clases 05:00–07:00 y 20:00–22:00.
- Generación y descarga del PDF de programación desde la instalación.
- Registro de pago y descarga de su comprobante PDF desde la instalación.
- Siete reportes descargados como PDF y Excel desde la instalación.
- Respaldo autenticado en formato PostgreSQL; acceso sin credenciales rechazado.
- Reinicio: conservación de datos.
- Respaldo inválido: rechazado sin alterar los datos.
- Restauración real: recupera el alumno respaldado y retira del estado recuperado el alumno posterior.
- Revisión visual del manual actualizado y sus imágenes.
- SHA-256 calculado y coincidente con SHA256.txt.

Las pruebas utilizaron una instalación y datos independientes bajo .build/windows.
No se modificó la instalación de uso habitual ni la base de desarrollo.
La primera prueba de PostgreSQL dentro del entorno restringido no pudo crear su token de Windows; la misma prueba pasó bajo la cuenta normal de Windows.

## Alcance y limitaciones

- No es una prueba en una máquina Windows limpia. Sigue pendiente comprobar allí la instalación gráfica, la ausencia de Visual C++ y el funcionamiento con la red desactivada.
- No se desactivó la red de este equipo; las pruebas de la aplicación instalada usaron servicios locales y motores incluidos.
- El instalador no tiene firma digital del editor.
- Se conserva la advertencia previa de Angular: alumnos.scss supera su presupuesto orientativo de 4 kB por 60 bytes, sin impedir compilar.
- El inicio automático ocurre al entrar a la cuenta de Windows.

Para actualizar una instalación existente, obtener primero un respaldo y ejecutar el nuevo instalador desde la misma cuenta de Windows. El mecanismo de actualización y conservación de datos no cambió respecto de la entrega anterior.
