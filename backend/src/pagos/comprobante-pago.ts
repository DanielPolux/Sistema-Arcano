import PDFDocument from 'pdfkit';

export interface DatosComprobante {
  id: string;
  monto: { toString(): string };
  fecha: Date;
  anulado: boolean;
  notas: string | null;
  academia: {
    nombre: string;
    direccion: string | null;
    telefono: string | null;
  };
  formaPago: { nombre: string };
  inscripcion: {
    nombrePlan: string;
    alumno: { nombre: string; documentoId: string | null };
  };
}

export function comprobantePago(pago: DatosComprobante): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A5',
      margin: 32,
      info: { Title: 'Constancia de pago', Author: 'Sistema Arcano' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc
      .fillColor('#173650')
      .font('Helvetica-Bold')
      .fontSize(17)
      .text(pago.academia.nombre);
    doc.font('Helvetica').fontSize(9).fillColor('#475569');
    if (pago.academia.direccion) doc.text(pago.academia.direccion);
    if (pago.academia.telefono) doc.text(`Teléfono: ${pago.academia.telefono}`);
    doc
      .moveDown()
      .font('Helvetica-Bold')
      .fontSize(15)
      .text('CONSTANCIA DE PAGO');
    if (pago.anulado)
      doc.fillColor('#b91c1c').text('ANULADO · Sin validez como pago');
    doc.moveDown().fillColor('#172534').font('Helvetica').fontSize(10);
    const datos = [
      ['Referencia', pago.id],
      [
        'Fecha del pago',
        new Intl.DateTimeFormat('es-PE', {
          timeZone: 'UTC',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        }).format(pago.fecha),
      ],
      ['Alumno', pago.inscripcion.alumno.nombre],
      ['DNI', pago.inscripcion.alumno.documentoId || 'No registrado'],
      ['Plan', pago.inscripcion.nombrePlan],
      ['Forma de pago', pago.formaPago.nombre],
    ];
    for (const [etiqueta, valor] of datos) {
      doc.font('Helvetica-Bold').text(etiqueta);
      doc.font('Helvetica').text(valor).moveDown(0.65);
    }
    doc
      .font('Helvetica-Bold')
      .fontSize(17)
      .text(`Importe: S/ ${Number(pago.monto.toString()).toFixed(2)}`)
      .moveDown();
    if (pago.notas)
      doc
        .font('Helvetica')
        .fontSize(10)
        .text(`Notas: ${pago.notas}`)
        .moveDown();
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#64748b')
      .text('Constancia interna del abono registrado en Sistema Arcano.');
    doc.text(
      `Emitido: ${new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short', hour12: false }).format(new Date())} (Perú)`,
    );
    doc.end();
  });
}
