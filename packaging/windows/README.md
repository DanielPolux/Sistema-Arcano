# Entrega local para Windows

La edición local conserva Angular + NestJS + PostgreSQL. El navegador se conecta a
`http://127.0.0.1:4310`; un proceso Node sirve Angular y reenvía `/api` al backend
en `127.0.0.1:4311`. PostgreSQL escucha exclusivamente en `127.0.0.1:54329`.
No se utilizan la base Docker, los puertos ni el archivo `.env` de desarrollo.

## Entrega al cliente

Entregar `entrega/SistemaArcano-Setup.exe`, `GUIA-CLIENTE.html` y `SHA256.txt`.
Instalar desde la cuenta de Windows que usará el cliente. El instalador es por
usuario; solo el requisito Microsoft Visual C++ puede pedir elevación si falta.
No se requieren descargas durante la instalación o el uso. Windows 10/11 x64,
navegador actual instalado y espacio libre recomendado de 3 GB más los datos.

La carpeta de programas es `%LOCALAPPDATA%\Programs\SistemaArcano` y los datos
están en `%LOCALAPPDATA%\SistemaArcano\datos`. El acceso de Inicio automático
arranca al **iniciar sesión**, no antes del inicio de sesión de Windows. El cliente
debe utilizar la misma cuenta de Windows. No es una instalación compartida en LAN.

El primer inicio crea una base vacía, aplica `prisma migrate deploy` con motores
incluidos y abre un asistente. Este crea academia, administrador, Super Admin y
catálogos iniciales en una transacción. No se incluyen alumnos ni cuentas demo.
Las claves de PostgreSQL/JWT se generan aleatoriamente por instalación.
El lanzador restringe los permisos NTFS de los datos al usuario y SYSTEM.

## Construir el instalador

En Windows x64 con Node.js/npm instalados y dependencias del proyecto disponibles:

```powershell
cd C:\Sistema-Arcano
cd backend
npm ci
npx prisma generate
cd ..\frontend
npm ci
cd ..
powershell -NoProfile -ExecutionPolicy Bypass -File packaging\windows\build.ps1
```

Solo **la construcción** requiere internet si no están las dependencias en caché.
`dependencies.json` fija URLs y SHA-256 de PostgreSQL, Node, NSIS y Visual C++.
El script rechaza un archivo diferente. Node se contrastó con SHASUMS256 oficial;
se verifica además la firma Microsoft del redistribuible. Las otras huellas fijan
los binarios descargados por HTTPS y no sustituyen una firma del proveedor.

Antes de la primera construcción, extraer `nsis.7z` con 7-Zip en
`.build/windows/tools/nsis`, dejando `Bin/makensis.exe` en esa ruta. El script
descarga el archivo si falta y explica esta preparación cuando el compilador no
está extraído. El extractor 7-Zip no se entrega ni se necesita en la PC cliente.
Se usa la distribución NSIS de Electron Builder; sus licencias están incluidas.

Para iterar con builds y dependencias ya actualizados:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File packaging\windows\build.ps1 -SkipBuild -SkipDependencies
```

No usar esos flags para una versión nueva sin recompilar primero. `entrega/` y
`.build/` están ignorados por Git. No se empaquetan `.env`, dumps ni datos locales.
El paquete incluye explícitamente los motores nativos de Prisma; no confía en
descargarlos al iniciar. Su espejo de descargas apunta a un puerto local cerrado.

## Validación

```powershell
node packaging/windows/smoke.cjs .build/windows/payload
```

La prueba crea una carpeta nueva en `.build/windows/qa-*` y usa puertos
4340/4341/54339. Comprueba migraciones, asistente, cuentas sin demo, Host/Origin,
acceso, frontend, los siete reportes y sus dos exportaciones, respaldos,
reinicio, rechazo de respaldo corrupto y restauración con datos diferentes.
No ejecutarla a la vez que otra prueba en esos puertos. PostgreSQL necesita
un proceso Windows normal, no un token de sandbox restringido.

Para probar **el ejecutable**, instalarlo silenciosamente en un directorio de QA:

```powershell
$process = Start-Process .\entrega\SistemaArcano-Setup.exe -ArgumentList '/S /TEST=1 /D=C:\Sistema-Arcano\.build\windows\installed-qa' -WindowStyle Hidden -Wait -PassThru
if ($process.ExitCode -ne 0) { throw 'Instalación fallida' }
node packaging/windows/smoke.cjs .build/windows/installed-qa
```

`/TEST=1` omite accesos directos y registro de desinstalación en la cuenta de
desarrollo. Para probar actualización/desinstalación, establecer `ARCANO_DATA` a
la carpeta QA creada; nunca usar la carpeta del cliente como fixture.

Antes de distribuir una versión firmada, probar en una VM Windows limpia con la
red desactivada: requisito Visual C++ ausente, instalación gráfica, primer inicio,
reinicio de Windows, restauración y desinstalación. La prueba automatizada en el
equipo de desarrollo no certifica ese entorno. `WindowsSandbox.exe` no está
disponible en este equipo. Puede usarse una VM de pruebas externa.

## Respaldos, restauración y actualización

- Copia automática al primer inicio del día (hora local de la computadora) y
  comprobación cada hora; retención de las últimas 30 copias automáticas (`-auto`).
  Cada descarga desde «Respaldos y ayuda» genera una copia `-descarga`; se conservan
  las últimas 5. Las previas a operaciones (`-antes-*`) se conservan siempre.
  Exportar periódicamente a un dispositivo externo.
- `pg_dump -Fc` y lectura completa del archivo con `pg_restore -f -` antes de
  publicarlo (`--list` solo lee el índice y acepta archivos truncados). Restaurar
  hace la misma lectura completa antes de detener el sistema. Volcado, verificación,
  restauración y migración tienen un plazo de 30 minutos. La prueba smoke verifica
  además una restauración real.
- La descarga requiere Super Admin; también admite al administrador cuando hay
  exactamente una academia. Si se agregan academias, el respaldo integral queda
  reservado al Super Admin para evitar exposición entre academias.
- Restaurar requiere acceso a la cuenta de Windows. Cierra la aplicación,
  respalda el estado actual, restaura en una base temporal, valida un propietario
  activo y migra el esquema antes de intercambiar las bases. Si falla antes del
  intercambio, se elimina la base temporal y los datos originales quedan intactos. Se conserva además
  la base anterior como `arcano_previous_*` para recuperación por soporte.
- Solo restaurar archivos confiables; un dump PostgreSQL puede contener SQL.
- Las actualizaciones respaldan y detienen la versión anterior antes de copiar
  archivos. Nunca se ejecuta seed. El arranque aplica las migraciones pendientes.
  Antes de publicar futuras actualizaciones, incrementar versión y validar la
  actualización desde la versión del cliente. No admitir downgrades sin un plan
  de recuperación. Una migración de versión mayor PostgreSQL exige `pg_dump` y
  restauración: no reemplazar los binarios sobre un cluster de otra versión.
- La desinstalación conserva íntegramente datos, claves y respaldos. La limpieza
  definitiva de datos es una operación separada que debe autorizar el cliente.

## Firma y futura migración a servidor

El instalador generado no está firmado digitalmente. No se incluye certificado
ni se inventa un editor verificado. Para la distribución comercial, el propietario
puede firmar el EXE con su certificado de firma de código y volver a calcular
`SHA256.txt`. Windows puede mostrar una advertencia de editor desconocido.

Para moverlo a un servidor: exportar el respaldo, restaurarlo en PostgreSQL
compatible, desplegar NestJS con nuevas claves, publicar Angular y `/api` bajo
HTTPS, y validar permisos, fechas y reportes. El supervisor local es solo un
empaquetado de escritorio y no debe publicarse directamente en internet.
