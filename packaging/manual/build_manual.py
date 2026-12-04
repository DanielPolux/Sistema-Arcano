"""Build the user manual from a shared content model with bundled ReportLab."""
from pathlib import Path
import html
import json
import base64
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, Image
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'output' / 'pdf'
OUT.mkdir(parents=True, exist_ok=True)
PAGES = []
def page(title, intro, *blocks): PAGES.append((title, intro, blocks))
def h(text): return ('h', text)
def p(text): return ('p', text)
def steps(*items): return ('steps', items)
def bullets(*items): return ('bullets', items)
def table(headers, rows, widths): return ('table', (headers, rows, widths))

page('Instalación y primer inicio',
     'Esta edición funciona en una sola computadora con Windows de 64 bits. No necesitas internet para registrar información, consultar clases o generar reportes.',
     h('Instalar el programa'),
     steps('Entra a la cuenta de Windows que usarás habitualmente. Copia <b>SistemaArcano-Setup.exe</b> a la computadora y ejecútalo.',
           'Completa el asistente. Si aparece una solicitud de Microsoft Visual C++, autoriza la instalación del componente incluido. No necesitas instalar programas de desarrollo.',
           'Al terminar, abre <b>Sistema Arcano</b> desde el escritorio. El navegador mostrará el sistema. El primer inicio puede tardar unos minutos.'),
     h('Configurar la academia'),
     steps('Escribe el <b>Nombre de la academia</b>.',
           'Completa nombre, correo y contraseña del <b>Administrador de la academia</b>. Será la cuenta de trabajo diario.',
           'Completa los datos del <b>Propietario · Super Admin</b>. Usa un correo distinto. Esta cuenta tiene acceso total.',
           'Utiliza contraseñas de al menos 12 caracteres para ambas cuentas iniciales. Guárdalas en un lugar seguro. Los correos identifican las cuentas; no se envían mensajes.',
           'Pulsa <b>Crear academia y comenzar</b>. Espera a que aparezca el inicio de sesión e ingresa con el administrador.'),
     h('Qué encontrarás al comenzar'),
     p('La academia se crea sin alumnos, planes, pagos ni clases de prueba. Incluye categorías de licencia y formas de pago iniciales que puedes revisar en <b>Catálogos</b>.'),
     p('Utiliza siempre la misma cuenta de Windows. Los datos quedan asociados a esa cuenta. Cerrar la pestaña del navegador no detiene el sistema; el acceso directo permite abrirlo nuevamente.'))

page('Acceso y navegación',
     'Los menús disponibles dependen del rol de la cuenta. Si una opción no aparece, comprueba primero con qué usuario has iniciado sesión.',
     table(['Rol', 'Uso y alcance'], [
         ['Super Admin', 'Acceso general. Crea academias y administradores. Puede consultar reportes de una academia o de todas.'],
         ['Administrador de academia', 'Gestiona alumnos, inscripciones, pagos, horarios, evaluaciones, planes, instructores, vehículos y catálogos de su academia.'],
         ['Instructor', 'Consulta su horario y listas permitidas. Marca asistencia y evalúa sus propias clases. No administra pagos ni inscripciones.'],
         ['Alumno', 'Cuando tiene una cuenta habilitada, consulta únicamente su propio horario. No modifica registros.']
     ], [0.30, 0.70]),
     h('Ubicar las opciones'),
     bullets('<b>Principal:</b> Resumen general.', '<b>Gestión:</b> Horarios, Alumnos, Evaluaciones, Inscripciones y Pagos, según el rol.',
             '<b>Análisis:</b> Reportes.', '<b>Configuración:</b> Vehículos, Instructores, Planes y Catálogos. Academias aparece solo para Super Admin.'),
     h('Entrar y salir'),
     steps('Abre el acceso directo e ingresa tu correo de acceso y contraseña.',
           'Selecciona el módulo en el menú lateral. En una ventana pequeña, pulsa <b>Menú</b> para desplegarlo.',
           'Al terminar o cambiar de usuario, pulsa <b>Cerrar sesión</b> en el menú lateral o en el menú de tu nombre.'),
     p('Registrar un alumno o instructor no equivale a crear una cuenta de acceso. Para instructores existe la acción <b>Crear acceso</b>. No compartas las credenciales del propietario para el trabajo diario.'),
     p('Si olvidas una contraseña y no puedes ingresar, contacta al responsable del sistema. Esta edición no ofrece recuperación automática por correo.'))

page('Preparar catálogos y planes',
     'Antes de matricular alumnos, configura las opciones que se utilizarán en las inscripciones. Realiza estas tareas con el administrador de la academia.',
     h('Revisar los catálogos'),
     steps('Abre <b>Configuración → Catálogos</b>.',
           'Revisa las <b>Categorías de licencia</b> y las <b>Formas de pago</b>. Agrega o edita las opciones necesarias mediante el formulario de cada catálogo.',
           'Comprueba que las opciones que usarás estén activas. Desactiva las que ya no deban utilizarse en nuevos registros.'),
     p('Las opciones iniciales incluyen categorías como A-I, A-IIb y Recategorización, y formas de pago como Efectivo, Transferencia, Tarjeta, Yape y Plin. Ajusta el catálogo a la operación de tu academia.'),
     p('Los estados de clase, estados de pago, tipos de práctica, niveles de evaluación y roles son referencias del sistema. No se crean ni renombran desde los catálogos.'),
     h('Crear un plan'),
     steps('Abre <b>Configuración → Planes</b> y pulsa <b>+ Nuevo plan</b>.',
           'Escribe nombre y descripción. Indica las <b>Horas vía pública</b> y las <b>Horas circuito</b>.',
           'Completa el <b>Precio (S/)</b> y, si corresponde, los servicios incluidos, uno por línea.',
           'Pulsa <b>Guardar</b> y comprueba las horas totales y el precio en la tarjeta del plan.'),
     h('Cambiar un plan existente'),
     p('Usa <b>Editar</b> para modificar la oferta y <b>Desactivar</b> para retirarla de nuevas contrataciones. <b>Reactivar</b> vuelve a habilitarla.'),
     p('Cada inscripción conserva el nombre y las horas contratadas al registrarse. Cambiar la oferta del catálogo no debe utilizarse para sustituir el plan de un alumno: para una nueva contratación, crea otra inscripción.'),
     p('<b>Ejemplo:</b> una oferta con 4 horas de vía pública y 2 de circuito equivale a tres clases de 2 horas. Al agendar, elige la práctica que corresponda a las horas contratadas.'))

page('Instructores y vehículos',
     'Registra los recursos de la academia antes de organizar el horario. Las opciones inactivas conservan su historial, pero no se ofrecen normalmente para nuevas asignaciones.',
     h('Registrar un instructor'),
     steps('Abre <b>Configuración → Instructores</b> y utiliza la opción de nuevo instructor.',
           'Completa nombre y los datos disponibles: teléfono, correo y licencia.',
           'Pulsa <b>Guardar</b>. Revisa su estado y sus datos en la lista.'),
     h('Permitir que el instructor ingrese'),
     steps('En la fila del instructor activo, pulsa <b>Crear acceso</b>.',
           'Indica el <b>Correo de acceso</b> y una contraseña. El formulario exige al menos 6 caracteres; usa una contraseña más larga y exclusiva.',
           'Pulsa <b>Crear acceso</b> y entrega las credenciales directamente a la persona autorizada.',
           'Comprueba el ingreso con esa cuenta. Su horario y las acciones de asistencia estarán limitados a las clases que le correspondan.'),
     p('<b>Quitar acceso</b> retira el vínculo de ingreso del instructor. <b>Desactivar</b> evita su uso habitual en nuevas asignaciones. Ninguna de estas acciones debe usarse para borrar el historial académico.'),
     h('Registrar un vehículo'),
     steps('Abre <b>Configuración → Vehículos</b> y utiliza la opción de nuevo vehículo.',
           'Completa la placa, marca, modelo y transmisión según el formulario. Asigna un instructor si corresponde.',
           'Guarda y comprueba que el vehículo esté activo. Revisa la placa para evitar confundir unidades.'),
     p('Puedes editar, desactivar y reactivar vehículos desde su listado. La asignación de instructor en el vehículo no sustituye la selección del instructor en cada clase.'),
     p('El historial de clases y los reportes pueden seguir mostrando instructores o vehículos desactivados. Esto permite consultar la actividad realizada anteriormente.'))

page('Registrar y consultar alumnos',
     'Un alumno debe tener una sola ficha personal. Sus diferentes planes se registran como inscripciones separadas dentro de ese historial.',
     h('Crear la ficha'),
     p('La ficha de un alumno se crea al registrar su inscripción. La pantalla Alumnos sirve para consultar y editar fichas; no tiene un botón para crearlas.'),
     steps('Abre <b>Gestión → Alumnos</b> y busca por nombre o DNI para comprobar si la persona ya está registrada.',
           'Abre <b>Gestión → Inscripciones</b> y pulsa <b>+ Nueva inscripción</b>. Deja seleccionado <b>Alumno nuevo</b>.',
           'Completa <b>Nombres y apellidos</b> y los demás datos disponibles: DNI, fecha de nacimiento, celular, correo, dirección y observaciones.',
           'Completa la categoría, el plan, la fecha de inicio, el monto y la forma de pago. Pulsa <b>Guardar inscripción</b>: se crean la ficha y la inscripción juntas.'),
     p('Elegir una forma de pago al registrar el curso <b>no registra un abono</b>. El dinero recibido debe ingresarse mediante <b>Registrar pago</b>.'),
     p('Las personas que solo piden una o dos clases sueltas se registran como <b>alumno libre</b> desde Horarios, sin inscripción. Consulta la sección Alumnos libres.'),
     h('Encontrar y editar información'),
     p('Usa <b>Buscar alumno</b>, <b>Buscar por DNI</b> y los filtros <b>Estado</b> y <b>Tipo</b>. Los alumnos libres llevan la etiqueta <b>Libre</b> y, si corresponde, cuántas clases les quedan por agendar. Si no encuentras a la persona, limpia los filtros y comprueba la academia de tu cuenta. Utiliza <b>Editar</b> para corregir sus datos.'),
     h('Abrir la ficha detallada'),
     p('Con permisos de administración, selecciona el nombre del alumno. Encontrarás sus datos, <b>Historial de planes</b>, horas, saldos, <b>Próximas clases</b>, <b>Historial de pagos</b> y evaluaciones.'),
     bullets('<b>Ver pagos y evaluaciones de este plan:</b> limita ambos historiales a una inscripción.',
             '<b>Ver todos los planes:</b> elimina ese filtro y recupera la vista completa.',
             '<b>+ Agendar clase (2h):</b> abre el registro de clase con el alumno seleccionado.',
             '<b>Contratar otro plan:</b> permite una nueva inscripción sin duplicar la ficha.'),
     p('Si existen <b>Clases anteriores sin inscripción asignada</b>, se muestran por separado. Se conserva ese historial y no se descuentan esas horas de los planes nuevos.'))

page('Inscripciones y nuevos planes',
     'La inscripción identifica el contrato de un alumno con un plan. Sus pagos, horas y clases se consultan por separado de las demás contrataciones.',
     h('Registrar una inscripción'),
     steps('Abre <b>Gestión → Inscripciones</b> y pulsa <b>+ Nueva inscripción</b>.',
           'Elige <b>Alumno nuevo</b> para registrar a la persona en ese momento, o <b>Alumno ya registrado</b> para seleccionar una ficha existente. Si llegas desde la ficha con <b>Contratar otro plan</b>, el alumno ya viene seleccionado.',
           'Selecciona la categoría y el <b>Plan contratado</b>. Revisa que el plan y las opciones estén activos.',
           'Completa la fecha de inicio, el <b>Monto (S/)</b> pactado, la forma de pago y las notas necesarias.',
           'Pulsa <b>Guardar inscripción</b>. Verifica alumno, plan, monto, inicio y saldo en la lista.',
           'Si ya recibiste dinero, utiliza <b>Registrar pago</b>. El saldo se calcula a partir de los abonos registrados.'),
     table(['Estado de inscripción', 'Qué significa'], [
         ['ACTIVA', 'Permite programar clases cuando hay horas disponibles y se cumplen las validaciones.'],
         ['FINALIZADA', 'La contratación se dio por terminada. Conserva clases, evaluaciones, pagos y cualquier deuda pendiente.'],
         ['CANCELADA', 'La contratación se canceló. El historial permanece y los saldos pendientes no desaparecen.']
     ], [0.32,0.68]),
     h('Cuando el alumno contrata otro plan'),
     steps('Revisa las clases de la inscripción anterior. Antes de cerrarla, resuelve las clases que siguen <b>PROGRAMADAS</b>: completa las realizadas o cancela las que no se dictarán.',
           'Usa <b>Finalizar</b> en Inscripciones o <b>Finalizar plan</b> en la ficha, según corresponda. No asumas que pagar todo o agotar horas cambia por sí solo este estado.',
           'Pulsa <b>Contratar otro plan</b> y registra una nueva inscripción para el mismo alumno.',
           'En las clases y pagos posteriores, selecciona la nueva inscripción. Consulta la anterior mediante el historial de planes.'),
     p('<b>No dupliques al alumno ni reemplaces su plan anterior.</b> Un saldo antiguo debe cobrarse en la inscripción a la que pertenece. Cerrar el plan no equivale a anular sus pagos.'))

page('Pagos y correcciones',
     'Registra cada abono en la inscripción correcta. El sistema calcula el total pagado, el saldo y el estado de pago; estos valores no se marcan manualmente.',
     h('Registrar un abono'),
     steps('Abre <b>Gestión → Pagos</b> y pulsa <b>+ Registrar pago</b>. También puedes hacerlo desde Inscripciones o la ficha del alumno.',
           'Selecciona la inscripción con deuda. Comprueba el nombre del alumno y el plan; pueden aparecer inscripciones finalizadas o canceladas con saldo.',
           'Ingresa el monto recibido, la fecha, la forma de pago y las notas. El monto debe ser mayor que cero, tener como máximo dos decimales y no superar el saldo.',
           'Guarda el pago. Comprueba que aparezca en el historial y que el saldo de la inscripción haya disminuido.'),
     table(['Estado de pago', 'Interpretación'], [
         ['Pendiente', 'La inscripción todavía tiene el importe por cobrar y no registra abonos válidos.'],
         ['Parcial', 'Existen abonos válidos, pero todavía queda saldo.'],
         ['Pagado', 'El monto de la inscripción está cubierto. Una inscripción de monto cero no requiere abonos.']
     ], [0.28,0.72]),
     h('Corregir un pago equivocado'),
     steps('Localiza el pago en el historial. Revisa alumno, plan, fecha, monto y forma de pago.',
           'Pulsa <b>Anular</b> y confirma únicamente si corresponde. El registro permanece identificado como anulado y deja de sumar al total pagado.',
           'Registra el abono correcto y vuelve a comprobar el saldo. No registres un pago negativo para compensar el error.'),
     h('Consultar movimientos'),
     p('Filtra por alumno, forma de pago y fechas. Para consultar una contratación específica, abre la ficha del alumno y pulsa <b>Ver pagos y evaluaciones de este plan</b>.'),
     p('<b>Ejemplo:</b> para un contrato de S/ 600, un abono de S/ 200 deja S/ 400 pendientes. Si anulas ese abono, el saldo vuelve a S/ 600. Registrar nuevamente el importe correcto lo recalcula.'))

page('Programar y modificar clases',
     'La programación se realiza desde Horarios o desde la ficha del alumno. Necesitas una inscripción activa con horas disponibles y un instructor habilitado.',
     h('Crear una clase'),
     steps('Abre <b>Gestión → Horarios</b> y utiliza la opción de nueva clase o selecciona un espacio del calendario. Desde la ficha puedes usar <b>+ Agendar clase (2h)</b>.',
           'Selecciona el alumno y el <b>Plan contratado</b>. Identifica la inscripción por nombre, fecha de inicio y horas disponibles.',
           'Selecciona instructor, vehículo si corresponde y <b>Tipo de práctica</b>: Vía pública o Circuito.',
           'Elige la fecha y espera la comprobación de disponibilidad. Selecciona un horario de la lista.',
           'Completa notas si son necesarias y pulsa <b>Guardar</b>. Verifica la clase en el calendario.'),
     h('Reglas de disponibilidad'),
     bullets('Las clases duran <b>2 horas</b>. Solo se muestran los horarios permitidos y libres; el refrigerio es de 1 a 2 p. m.',
             'No se pueden crear clases en el pasado ni superponer alumno, instructor o vehículo con otra reserva vigente.',
             'Las clases programadas reservan horas y las completadas consumen horas de su inscripción. Las canceladas y las ausencias no cuentan como horas realizadas.',
             'El tipo de práctica debe ser compatible con las horas disponibles de la contratación. El vehículo es opcional en el formulario.',
             'Solo se ofrecen los instructores y vehículos libres en la fecha y hora elegidas. Al elegir instructor se propone su vehículo asignado.'),
     h('Leer el calendario'),
     p('La leyenda sobre el calendario indica qué significa cada color. Cada clase muestra también <b>Clase N de M</b>: su número dentro del plan o del pedido del alumno libre.'),
     table(['Color', 'Qué significa'], [
         ['Azul marino', 'Programada: la clase está reservada y todavía no se registró su resultado.'],
         ['Verde', 'Completada: la clase se realizó y tiene su evaluación. Consume horas del plan.'],
         ['Rojo claro', 'No asistió: el alumno faltó. No consume horas.'],
         ['Rojo oscuro', 'Última clase del plan o del pedido libre. Avisa que con ella el alumno termina lo contratado.']
     ], [0.26,0.74]),
     p('Las clases canceladas no aparecen en el calendario, pero se conservan en el historial y en los reportes.'),
     ('image', ('calendario.png', 330)),
     h('Reprogramar o cancelar'),
     steps('Con el administrador, pulsa la clase en el calendario para abrir <b>Editar clase</b>.',
           'Ajusta instructor, vehículo, fecha u horario según corresponda. La disponibilidad se comprueba nuevamente al guardar.',
           'Para una clase que no se dictará, utiliza <b>Cancelar clase</b>. El registro permanece en el historial.'),
     p('Si no aparecen horarios, revisa la fecha, los recursos seleccionados y las reservas existentes. Si no puedes agendar desde la ficha, revisa primero el estado del plan y sus horas disponibles.'))

page('Asistencia y evaluación de la clase',
     'Al terminar una clase, registra su resultado. La evaluación debe describir el desempeño observado en esa sesión y orientar la siguiente práctica.',
     h('Cerrar una clase realizada'),
     steps('Ingresa a <b>Horarios</b> y pulsa la clase. El instructor verá <b>Marcar asistencia</b>; el administrador verá <b>Editar clase</b>.',
           'Comprueba alumno, plan, práctica y horario. El instructor solo puede actuar sobre sus propias clases.',
           'Selecciona <b>Completada</b> en Estado si la clase se realizó. Las opciones <b>Completada</b> y <b>No asistió</b> se habilitan recién cuando llega la hora de inicio de la clase.',
           'Selecciona el <b>Nivel del alumno en esta clase</b>. Completa Logros, Por mejorar y Próxima clase; agrega observaciones adicionales si corresponde.',
           'Pulsa <b>Guardar</b>. Comprueba el estado en Horarios y el registro en Evaluaciones.'),
     table(['Nivel', 'Criterio de uso sugerido'], [
         ['Inicio', 'Necesita guía frecuente para realizar la práctica evaluada.'],
         ['En progreso', 'Resuelve parte de la práctica, pero aún necesita corregir aspectos concretos.'],
         ['Dominado', 'Realiza la práctica evaluada con el control esperado para esa sesión.']
     ], [0.26,0.74]),
     p('Estos criterios orientan una evaluación consistente. El nivel corresponde a esa clase; no certifica por sí solo que el alumno haya aprobado un examen externo.'),
     h('Ejemplo de una evaluación útil'),
     bullets('<b>Logros:</b> realizó arranques suaves y mantuvo distancia durante el recorrido.',
             '<b>Por mejorar:</b> anticipar la señalización antes de girar y revisar espejos.',
             '<b>Próxima clase:</b> practicar giros e incorporación a la vía con menor ayuda.'),
     h('Si no se realizó la clase'),
     p('Usa <b>No asistió</b> cuando corresponda a una ausencia, o cancela la clase si dejó de realizarse. No marques Completada para liberar un horario: alteraría las horas y el historial académico.'),
     p('Guardar <b>Próxima clase</b> dentro de una evaluación es una recomendación escrita. <b>No crea una reserva en el calendario</b>; debes programarla en Horarios.'))

page('Alumnos libres (clases sueltas)',
     'Un alumno libre pide una o pocas clases sin contratar un plan. No tiene inscripción ni cobro registrado en el sistema; sus clases se descuentan de un pedido.',
     h('Agendar la primera clase'),
     steps('Abre <b>Gestión → Horarios</b> y pulsa <b>+ Nueva clase</b> o selecciona un espacio del calendario.',
           'Marca <b>Alumno libre</b>. Escribe el nombre en <b>Alumno (solo texto)</b> y su <b>Celular</b>.',
           'Indica en <b>Clases que pide</b> cuántas clases quiere. Cada clase dura 2 horas.',
           'Elige fecha, horario, instructor y vehículo como en cualquier clase, y pulsa <b>Guardar</b>.'),
     p('Se agenda una clase a la vez. Las demás clases del pedido se agendan después, cuando el alumno las confirme.'),
     h('Agendar las siguientes clases'),
     steps('Marca otra vez <b>Alumno libre</b> y escribe el mismo celular.',
           'El sistema reconoce a la persona y muestra cuántas clases le quedan por agendar de su pedido. La nueva clase se descuenta de ahí.',
           'Si ya agendó todas las clases que pidió, la siguiente clase abre un pedido nuevo.'),
     ('image', ('alumno-libre.png', 420)),
     p('El ejemplo usa datos de demostración: Carlos ya había pedido 2 clases y le queda 1 por agendar.'),
     p('El celular identifica al alumno libre: escríbelo siempre igual para no crear otra ficha. El prefijo +51 y los espacios no importan.'),
     h('Si después contrata un plan'),
     p('Registra una inscripción con <b>Alumno ya registrado</b> y selecciona su ficha. Desde ese momento deja de ser alumno libre y sus clases se programan con el plan, como las de cualquier alumno.'),
     p('Los alumnos libres no cuentan como alumnos activos en el Resumen general.'))

page('Consultar y corregir evaluaciones',
     'El módulo Evaluaciones reúne el desempeño registrado al completar clases. Permite revisar una inscripción o comparar el historial de varios planes del mismo alumno.',
     h('Buscar el historial'),
     steps('Abre <b>Gestión → Evaluaciones</b>. Escribe el nombre o DNI en el buscador de Alumno.',
           'Selecciona la sugerencia del alumno para ver su evolución individual. Para ampliar la búsqueda, usa <b>Quitar filtro</b>.',
           'Ajusta Inscripción, Instructor, Desde, Hasta o Nivel según lo que necesites revisar.',
           'En el registro, abre <b>Ver evaluación</b> para leer Logros, Por mejorar, Próxima clase y las observaciones anteriores o adicionales.'),
     h('Comparar distintos planes'),
     p('Selecciona al alumno y deja <b>Todos los planes</b> en Inscripción. La sección <b>Evolución del alumno</b> muestra la secuencia de evaluaciones según los filtros. Para analizar un solo contrato, selecciona su inscripción.'),
     p('Las estrellas representan los niveles Inicio, En progreso y Dominado. No son una calificación numérica promedio. Revisa también la práctica evaluada y los comentarios.'),
     h('Corregir un registro'),
     steps('Abre <b>Ver evaluación</b> en el registro que necesitas corregir.',
           'Si tu cuenta tiene permiso, pulsa <b>Corregir evaluación</b>. Ajusta el nivel y el detalle correspondiente.',
           'Pulsa <b>Guardar corrección</b>. Revisa el resultado y abre <b>Registro de cambios</b> para consultar autor, fecha y valores anteriores y posteriores.'),
     p('El instructor está limitado a sus propias clases; los administradores actúan dentro de su alcance. No todas las cuentas verán la opción de corrección.'),
     h('Si falta una evaluación'),
     bullets('Comprueba que la clase figure como Completada y que se haya guardado su evaluación.',
             'Limpia los filtros de fecha, nivel e inscripción. Verifica que estés en la academia correcta.',
             'Revisa si se trata de una clase histórica sin inscripción asignada. No vuelvas a registrar al alumno para recuperar información.'))

page('Resumen general y lectura de reportes',
     'Resumen general permite revisar la operación. Reportes permite consultar conjuntos de registros y descargarlos. Cada indicador debe interpretarse con su período y criterio.',
     h('Leer el resumen'),
     p('Los indicadores generales incluyen alumnos con horas disponibles, instructores activos y clases del día y de la semana. Los cobros acumulados y el saldo actual no equivalen necesariamente al resultado del mes seleccionado en los gráficos.'),
     p('Las horas contratadas de planes activos y las horas realizadas durante el mes describen conjuntos distintos. No las interpretes como un porcentaje único de avance. Los filtros del análisis por fechas no cambian todos los indicadores generales.'),
     h('Elegir el reporte correcto'),
     table(['Reporte', 'Fecha utilizada y contenido'], [
         ['Cobros', 'Fecha del pago. Presenta abonos del período e identifica los anulados por separado.'],
         ['Saldos pendientes', 'Fecha de inicio de la inscripción. Muestra la deuda actual de esos contratos, incluso finalizados o cancelados.'],
         ['Planes contratados', 'Fecha de inicio de la inscripción. Presenta montos, abonos, saldos y horas del contrato a la fecha de generación.'],
         ['Clases y asistencia', 'Fecha de la clase. Incluye programadas, completadas, canceladas y ausencias según los filtros.'],
         ['Progreso del alumno', 'Fecha de la clase. Evaluaciones de clases completadas, con sus niveles y comentarios en orden cronológico.'],
         ['Actividad por instructor', 'Fecha de la clase. Cantidad y horas de clases completadas; conserva instructores inactivos en el historial.'],
         ['Uso de vehículos', 'Fecha de la clase. Horas de clases completadas con vehículo asignado; conserva unidades inactivas.']
     ], [0.32,0.68]),
     p('<b>Una deuda actual no es un cierre histórico.</b> Por ejemplo, un reporte de saldos para inscripciones iniciadas en enero puede incluir abonos registrados después de enero. Lee siempre la explicación que aparece sobre el resultado.'))

page('Generar y descargar reportes',
     'El administrador genera reportes de su academia. El Super Admin puede seleccionar una academia o consultar todas.',
     h('Obtener la vista previa'),
     steps('Abre <b>Análisis → Reportes</b> y selecciona el <b>Tipo de reporte</b>.',
           'Indica <b>Desde</b> y <b>Hasta</b>. Revisa la explicación de qué fecha utiliza el reporte.',
           'Aplica los filtros necesarios: Alumno / DNI, Inscripción y, según el tipo de reporte, Forma de pago, Instructor, Vehículo, Estado o Nivel.',
           'Pulsa <b>Generar vista previa</b>. Revisa academia, período, filtros, totales y cantidad de registros.',
           'Recorre las páginas de la tabla si hay más resultados. Abre el detalle de los textos extensos cuando corresponda.'),
     h('Exportar'),
     steps('Pulsa <b>Descargar Excel</b> para trabajar con los datos, o <b>Descargar PDF</b> para compartir o imprimir el reporte.',
           'Busca el archivo en las descargas del navegador. Ábrelo y verifica que corresponda a la academia y período seleccionados.',
           'Guárdalo con un nombre reconocible si lo enviarás o archivarás.'),
     p('La descarga incluye <b>todos los registros de la vista previa</b>, no solo la página visible. Está disponible durante <b>15 minutos</b>. Si vence o reinicias el sistema, genera la vista previa nuevamente.'),
     p('Cambiar un filtro invalida el resultado anterior. Debes volver a generar la vista previa antes de descargar. Si el período produce demasiados registros, reduce las fechas o añade filtros; el límite es de 5 000 registros de origen.'),
     h('Consultas habituales'),
     bullets('<b>Dinero recibido hoy:</b> Cobros, con Desde y Hasta en la fecha de hoy. Diferencia los pagos válidos de los anulados.',
             '<b>Deuda de un alumno:</b> Saldos pendientes, búsqueda por nombre o DNI y un período que incluya el inicio de sus contratos.',
             '<b>Avance de un curso:</b> Progreso del alumno, seleccionando alumno e inscripción y las fechas de sus clases.'),
     p('Las fechas de clases de los reportes se interpretan en horario de Perú. Mantén correctas la fecha, hora y zona horaria de Windows.'))

page('Respaldar y recuperar la información',
     'Un reporte PDF o Excel no reemplaza un respaldo. El respaldo .dump contiene la base de datos de la instalación y permite recuperar los registros y las cuentas.',
     h('Guardar una copia fuera de la computadora'),
     steps('Abre <b>Inicio de Windows → Sistema Arcano → Respaldos y ayuda</b>.',
           'Ingresa correo y contraseña del propietario. En una instalación con una sola academia, también puede descargar el administrador.',
           'Pulsa <b>Descargar respaldo</b> y espera la descarga del archivo <b>.dump</b>.',
           'Copia el archivo a un USB o dispositivo externo. Conserva varias fechas y guarda el dispositivo en un lugar seguro.'),
     p('El sistema crea una copia automática diaria mientras está abierto y conserva las últimas 30 copias automáticas. Las copias manuales y previas a operaciones se conservan. Comprueba periódicamente el espacio libre.'),
     p('<b>Un respaldo en el mismo disco no protege ante una avería de ese disco.</b> Realiza copias externas con una frecuencia acorde al trabajo de la academia. Con varias academias, la descarga integral queda reservada al Super Admin.'),
     h('Restaurar una copia'),
     steps('Termina las operaciones pendientes. Comprueba la fecha del respaldo y utiliza únicamente archivos de confianza.',
           'Abre <b>Inicio de Windows → Sistema Arcano → Restaurar respaldo</b>.',
           'Selecciona el archivo .dump y lee la confirmación. La aplicación se cerrará durante la recuperación.',
           'Confirma y espera el mensaje de resultado. El sistema conserva una copia del estado actual antes de restaurar.',
           'Al abrir nuevamente, ingresa con las credenciales que existían en el respaldo. Revisa alumnos, pagos y próximas clases.'),
     p('Los registros posteriores a la fecha del respaldo no estarán en el estado recuperado. Si la operación falla, no borres carpetas ni repitas cambios a ciegas: conserva el archivo y contacta a soporte.'),
     p('Los datos y respaldos se guardan en la carpeta <b>datos</b> de SistemaArcano dentro del perfil local de Windows. Puedes ubicarla desde <b>Datos y registros</b> en el menú Inicio.'))

page('Academias y mantenimiento del programa',
     'Usa la cuenta del propietario para administrar academias. Las actualizaciones y cambios de computadora deben hacerse conservando un respaldo reciente.',
     h('Crear otra academia'),
     steps('Ingresa como <b>Super Admin</b> y abre <b>Configuración → Academias</b>.',
           'Completa nombre, dirección y teléfono de la academia según corresponda.',
           'En <b>Administrador de la academia</b>, escribe nombre, correo de acceso y contraseña inicial. Confirma la contraseña; este formulario exige un mínimo de 8 caracteres.',
           'Pulsa <b>Crear academia y administrador</b>. Comprueba el mensaje y la nueva fila en Academias registradas.'),
     p('La nueva academia tiene sus propios catálogos iniciales y administrador. No copia alumnos, inscripciones, planes, pagos ni clases de otras academias.'),
     p('Crear una academia agrega información separada dentro de esta instalación. <b>No instala otro programa ni habilita acceso desde otra computadora.</b> El administrador nuevo trabaja únicamente en su academia.'),
     h('Actualizar'),
     steps('Descarga un respaldo y cópialo a un dispositivo externo.',
           'Termina las operaciones pendientes y ejecuta el nuevo instalador desde la misma cuenta de Windows.',
           'Espera a que termine. Abre el sistema y revisa el ingreso, los alumnos y los registros recientes.'),
     p('El instalador intenta respaldar y cerrar la versión anterior antes de reemplazarla. Si no puede hacerlo, atiende el mensaje y contacta a soporte. No instales versiones anteriores para resolver un error.'),
     h('Cambiar de computadora o desinstalar'),
     p('Para cambiar de equipo, exporta un respaldo, instala el programa en el nuevo Windows y utiliza <b>Restaurar respaldo</b>. Ingresa con las cuentas incluidas en esa copia.'),
     p('Desinstalar retira el programa y sus accesos directos, pero conserva los datos y respaldos. Reinstalar desde la misma cuenta permite reutilizarlos. La eliminación definitiva de información debe coordinarse por separado.'))

page('Rutina de trabajo y ejemplo completo',
     'Una secuencia ordenada evita duplicar alumnos, registrar abonos en otro plan o perder la relación entre una clase y su evaluación.',
     h('Al comenzar el día'),
     bullets('Abre Sistema Arcano e ingresa con tu cuenta.',
             'Revisa Horarios y las clases del día. Comprueba instructor y vehículo.',
             'Consulta saldos antes de registrar cobros y verifica que no existan operaciones pendientes del día anterior.'),
     h('Ejemplo de una contratación'),
     steps('María ya tiene ficha. La encuentras por DNI y no la registras otra vez.',
           'Creas una inscripción por S/ 600 para un plan de 4 horas en vía pública y 2 en circuito.',
           'Recibes S/ 200 y registras el abono en esa inscripción. Compruebas un saldo de S/ 400.',
           'Programas una clase de 2 horas en vía pública, eligiendo esa inscripción, instructor y horario disponible.',
           'Cuando se realiza, marcas Completada y guardas su evaluación. Las 2 horas realizadas quedan en el historial de ese contrato.',
           'Programas y registras las demás clases. Cada abono posterior se registra en la inscripción correspondiente.',
           'Al terminar, resuelves las clases pendientes y finalizas el plan. Si María contrata otro curso, pulsas Contratar otro plan y creas una nueva inscripción.',
           'Para comparar su avance, consultas Evaluaciones con Todos los planes. Para revisar un pago antiguo, seleccionas la inscripción anterior.'),
     h('Al terminar el día'),
     bullets('Verifica que las clases realizadas tengan su estado correcto y su evaluación.',
             'Contrasta los pagos registrados con el dinero recibido. Corrige errores anulando el pago equivocado y registrando el correcto.',
             'Revisa las próximas clases. Una recomendación escrita en Evaluaciones no es una reserva.',
             'Descarga una copia externa según la rutina de respaldos de tu academia y cierra sesión.'),
     p('El ejemplo es ilustrativo. Los nombres, horas y montos deben reemplazarse por la información real de cada contratación.'))

page('Resolver problemas frecuentes',
     'Antes de volver a registrar información, revisa filtros, academia, inscripción y permisos. Una vista vacía no significa necesariamente que los datos se hayan perdido.',
     h('No puedo ingresar'),
     p('Abre el acceso directo de la instalación, no un marcador de desarrollo como localhost:4200. Verifica el correo con el que se creó tu cuenta, la contraseña, Bloq Mayús y el teclado. Si eres instructor, solicita al administrador que compruebe que tu acceso siga activo. Si olvidaste la contraseña, contacta a soporte.'),
     h('El sistema no abre'),
     p('Espera el primer inicio y vuelve a abrir el acceso directo. Usa la misma cuenta de Windows de siempre. Si sigue fallando, abre <b>Datos y registros</b> y entrega a soporte sistema.log, backend.log y postgres.log. No compartas config.json: contiene claves privadas.'),
     h('No veo un plan o no puedo agendar'),
     p('Comprueba que exista una inscripción activa y que tenga horas para la práctica elegida. Las reservas ya programadas reducen la disponibilidad. Si no hay horarios, revisa conflictos del alumno, instructor y vehículo o elige otra fecha futura.'),
     h('No puedo finalizar la inscripción'),
     p('Abre sus clases y resuelve las que continúan Programadas. Completa las que se realizaron o cancela las que no se dictarán. Después vuelve a finalizar la inscripción.'),
     h('No aparecen pagos o evaluaciones'),
     p('En la ficha, pulsa <b>Ver todos los planes</b>. En los módulos, limpia los filtros de fecha, alumno, inscripción y nivel. Comprueba si el pago está anulado o si la clase todavía no está completada. No crees otra ficha para recuperar el historial.'),
     h('El reporte está vacío o no descarga'),
     p('Revisa qué fecha usa el reporte: pago, inicio de inscripción o clase. Amplía el período o limpia filtros. Si la vista previa venció, genera otra. Si hay demasiados registros, reduce el período. Busca el archivo en Descargas y comprueba los permisos del navegador.'),
     h('Falló un respaldo o una restauración'),
     p('Comprueba espacio libre y conserva los archivos originales. Revisa el mensaje de Respaldos y ayuda. No borres la carpeta de datos ni intentes corregir archivos de la base. Contacta a soporte indicando la operación, el momento y el mensaje exacto.'))

page('Nueva clase: selección automática',
     'Ejemplo con datos de demostración. El formulario propone el plan contratado y los recursos disponibles.',
     p('Selecciona el alumno: se completa una inscripción activa con horas disponibles. Si hay varias, se propone la más antigua y puedes cambiarla. Elige fecha y horario; después selecciona uno de los instructores libres.'),
     p('El vehículo asignado al instructor se completa si está activo y libre. La relación se configura en Vehículos, campo Instructor asignado. Puedes elegir otro vehículo disponible para esa clase.'),
     ('image', ('formulario.png', 455)),
     p('Horario de trabajo: 05:00–22:00. Cada clase dura dos horas; el refrigerio es de 13:00 a 14:00. Revisa la selección antes de pulsar Guardar.'))

page('Enviar la programación del día siguiente',
     'Abre Horarios → Programación diaria o el acceso de Reportes. La fecha viene seleccionada para mañana.',
     p('Pulsa Generar / actualizar, revisa las clases y selecciona un instructor. Descarga PDF o imagen PNG y envía el archivo manualmente. El ejemplo usa datos de demostración.'),
     ('image', ('programacion.png', 455)),
     p('El número indica la hora de práctica del plan: (01) y (02) para la primera clase; (09) y (10) para la quinta. Un plan nuevo reinicia en (01). Si cambia la agenda, genera y envía nuevamente el cuadro.'))

page('Comprobante de pago en PDF',
     'El abono se guarda antes de descargar el archivo. Esta es una constancia interna con datos de demostración.',
     p('Pulsa Registrar pago y descargar PDF. Para recuperar el archivo después, utiliza PDF en Pagos o en el historial del alumno.'),
     ('image', ('comprobante.png', 440)),
     p('Si la descarga falla, utiliza Reintentar PDF: no registres el abono otra vez. Si el pago fue anulado, una nueva descarga lo indica. Los archivos descargados anteriormente no se modifican.'))

# Arial en Windows; fuera de Windows, Liberation Sans (mismas métricas que Arial).
FUENTES = [('Body','arial.ttf','LiberationSans-Regular.ttf'),('BodyBold','arialbd.ttf','LiberationSans-Bold.ttf')]
for name, windows, liberation in FUENTES:
    ruta = Path('C:/Windows/Fonts')/windows
    if not ruta.exists():
        ruta = Path('/usr/share/fonts/truetype/liberation')/liberation
    pdfmetrics.registerFont(TTFont(name,str(ruta)))
pdfmetrics.registerFontFamily('Body',normal='Body',bold='BodyBold',italic='Body',boldItalic='BodyBold')
W,H=A4
ST={
 'body':ParagraphStyle('Body',fontName='Body',fontSize=10.5,leading=15,spaceAfter=8,textColor=colors.HexColor('#243449')),
 'intro':ParagraphStyle('Intro',fontName='Body',fontSize=11,leading=16,spaceAfter=15,textColor=colors.HexColor('#415369')),
 'title':ParagraphStyle('Title',fontName='BodyBold',fontSize=23,leading=28,spaceAfter=15,textColor=colors.black),
 'section':ParagraphStyle('Section',fontName='BodyBold',fontSize=18,leading=23,spaceAfter=12,textColor=colors.black),
 'h':ParagraphStyle('Heading',fontName='BodyBold',fontSize=12,leading=16,spaceBefore=10,spaceAfter=7,keepWithNext=True,textColor=colors.black),
 'cell':ParagraphStyle('Cell',fontName='Body',fontSize=9.7,leading=13,spaceAfter=0),
 'head':ParagraphStyle('Head',fontName='BodyBold',fontSize=9.7,leading=13,textColor=colors.white),
 'step':ParagraphStyle('Step',fontName='Body',fontSize=10.5,leading=15,leftIndent=16,firstLineIndent=-16,spaceAfter=7,textColor=colors.HexColor('#243449')),
 'toc':ParagraphStyle('TOC',fontName='Body',fontSize=10,leading=17),
}
story=[]
def para(text,key='body'):return Paragraph(text,ST[key])
def render_block(block):
    typ,data=block
    if typ == 'image':
        filename,maxheight=data
        imagen=Image(str(ROOT/'packaging'/'manual'/'imagenes'/filename))
        escala=min((W-100)/imagen.imageWidth,maxheight/imagen.imageHeight)
        imagen.drawWidth=imagen.imageWidth*escala;imagen.drawHeight=imagen.imageHeight*escala
        return [imagen,Spacer(1,10)]
    if typ in ('h','p'):return [para(data,'h' if typ=='h' else 'body')]
    if typ in ('steps','bullets'):
        return [para((f'<b>{i+1}.</b> ' if typ=='steps' else '• ')+item,'step') for i,item in enumerate(data)]
    headers,rows,widths=data
    cells=[[para(x,'head') for x in headers]]+[[para(x,'cell') for x in row] for row in rows]
    t=Table(cells,colWidths=[(W-100)*x for x in widths],hAlign='LEFT',repeatRows=1)
    t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor('#18314D')),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,colors.HexColor('#F2F5F8')]),('GRID',(0,0),(-1,-1),.5,colors.HexColor('#D9D9D9')),('VALIGN',(0,0),(-1,-1),'MIDDLE'),('LEFTPADDING',(0,0),(-1,-1),9),('RIGHTPADDING',(0,0),(-1,-1),9),('TOPPADDING',(0,0),(-1,-1),8),('BOTTOMPADDING',(0,0),(-1,-1),8)]))
    return [Spacer(1,2),t,Spacer(1,10)]

story += [Spacer(1,20),para('Manual de usuario de<br/>Sistema Arcano','title'),para('Edición local para Windows','section'),para('Versión 1.1.0 · Diciembre de 2026','intro'),para('Guía para el propietario, el administrador y los instructores de una academia de conductores. Explica cómo configurar el sistema, atender al alumno y conservar la información de su operación.'),para('Para comenzar','h'),para('Instala y configura la academia. Revisa catálogos, planes, instructores y vehículos. Después registra alumnos e inscripciones, programa clases y registra pagos y evaluaciones.'),para('Contenido','h')]
for i,(title,_,_) in enumerate(PAGES,1):story.append(para(f'<link href="#sec{i}" color="#18314D">{i:02d}  {title}</link>','toc'))
story.append(Spacer(1,12));story.append(para('El programa funciona sin internet en la computadora donde se instala. Los respaldos externos permiten recuperar la información si ese equipo falla.'))
for i,(title,intro,blocks) in enumerate(PAGES,1):
    story.append(PageBreak());story.append(para(f'<a name="sec{i}"/>{i} {title}','section'));story.append(para(intro,'intro'))
    for block in blocks:story.extend(render_block(block))

def footer(c,doc):
    c.saveState();c.setFont('Body',8);c.setFillColor(colors.HexColor('#5D6D7D'));c.drawString(50,27,'Sistema Arcano · Manual de usuario · Edición local');c.drawRightString(W-50,27,str(doc.page));c.restoreState()
doc=SimpleDocTemplate(str(OUT/'Manual-de-usuario-Sistema-Arcano.pdf'),pagesize=A4,rightMargin=50,leftMargin=50,topMargin=42,bottomMargin=48,title='Manual de usuario de Sistema Arcano',author='Sistema Arcano')
doc.build(story,onFirstPage=footer,onLaterPages=footer)

# Standalone accessible HTML uses exactly the same reviewed content; no external assets.
parts=['<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Manual de usuario de Sistema Arcano</title><style>body{font:17px/1.65 system-ui;color:#243449;max-width:920px;margin:auto;padding:32px}h1,h2,h3{color:#000;line-height:1.25}h2{margin-top:48px}h3{margin-top:28px}a{color:#18314d}li{padding-bottom:8px}table{border-collapse:collapse;width:100%;font-size:15px;margin:20px 0}td,th{border:1px solid #d9d9d9;padding:12px;text-align:left}th{background:#18314d;color:white}tr:nth-child(even){background:#f2f5f8}@media print{section{break-before:page}body{padding:0;font-size:11pt}a{color:inherit}tr{break-inside:avoid}}</style><h1>Manual de usuario de Sistema Arcano</h1><p>Edición local para Windows · Versión 1.1.0 · Diciembre de 2026</p><p>Guía para configurar la academia, gestionar alumnos y conservar la información. No requiere internet.</p><nav><h2>Contenido</h2><ol>']
parts.extend(f'<li><a href="#sec{i}">{title}</a></li>' for i,(title,_,_) in enumerate(PAGES,1));parts.append('</ol></nav>')
for i,(title,intro,blocks) in enumerate(PAGES,1):
    parts.append(f'<section id="sec{i}"><h2>{i} {title}</h2><p>{intro}</p>')
    for typ,data in blocks:
        if typ in ('h','p'):tag='h3' if typ=='h' else 'p';parts.append(f'<{tag}>{data}</{tag}>')
        elif typ == 'image':
            filename,_=data
            encoded=base64.b64encode((ROOT/'packaging'/'manual'/'imagenes'/filename).read_bytes()).decode()
            parts.append(f'<img alt="Ejemplo ilustrado" style="display:block;max-width:100%;max-height:640px;margin:20px auto" src="data:image/png;base64,{encoded}">')
        elif typ in ('steps','bullets'):
            tag='ol' if typ=='steps' else 'ul';parts.append(f'<{tag}>'+''.join(f'<li>{x}</li>' for x in data)+f'</{tag}>')
        else:
            headers,rows,_=data;parts.append('<table><thead><tr>'+''.join(f'<th scope="col">{x}</th>' for x in headers)+'</tr></thead><tbody>'+''.join('<tr>'+''.join(f'<td>{x}</td>' for x in row)+'</tr>' for row in rows)+'</tbody></table>')
    parts.append('<p><a href="#">Volver al contenido</a></p></section>')
parts.append('</html>')
(OUT/'Manual-de-usuario-Sistema-Arcano.html').write_text('\n'.join(parts),encoding='utf-8')
print('Manual creado:',OUT)
print('Secciones:',len(PAGES))
