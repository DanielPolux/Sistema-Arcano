import PDFDocument from 'pdfkit';
import type { ProgramacionDia } from './programacion.service';

export function programacionPdf(dato: ProgramacionDia): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A3',
      layout: 'landscape',
      margin: 25,
      autoFirstPage: false,
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    const grupos = Math.max(1, Math.ceil(dato.instructores.length / 3));
    for (let pagina = 0; pagina < grupos; pagina++) {
      doc.addPage();
      const instructores = dato.instructores.slice(pagina * 3, pagina * 3 + 3);
      const ancho = doc.page.width - 50;
      doc
        .fillColor('#173650')
        .font('Helvetica-Bold')
        .fontSize(17)
        .text('PROGRAMACIÓN DE MANEJO', 25, 22);
      doc.fontSize(11).text(dato.academia, { width: ancho });
      doc
        .font('Helvetica')
        .fontSize(10)
        .text(
          new Intl.DateTimeFormat('es-PE', {
            timeZone: 'UTC',
            dateStyle: 'full',
          }).format(new Date(`${dato.fecha}T12:00:00Z`)),
        );
      const generado = new Intl.DateTimeFormat('es-PE', {
        timeZone: 'America/Lima',
        dateStyle: 'short',
        timeStyle: 'short',
        hour12: false,
      }).format(new Date(dato.generado));
      doc
        .fontSize(8)
        .text(`Generado: ${generado} (Perú) · Grupo ${pagina + 1}/${grupos}`);
      if (!instructores.length) {
        doc.moveDown().text('No hay instructores registrados.');
        continue;
      }
      let y = Math.max(108, doc.y + 10);
      const col = (ancho - 120) / instructores.length;
      const celda = (
        texto: string,
        x: number,
        top: number,
        w: number,
        h: number,
        fondo: string,
        color = '#172534',
        negrita = false,
        tamano = 14,
      ) => {
        doc.rect(x, top, w, h).fillAndStroke(fondo, '#cbd5e1');
        doc
          .font(negrita ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(tamano)
          .fillColor(color)
          .text(texto, x + 5, top + 6, { width: w - 10, align: 'center' });
      };
      const hh = Math.max(
        27,
        ...instructores.map((i) => {
          doc.font('Helvetica-Bold').fontSize(16);
          return doc.heightOfString(i.nombre, { width: col - 10 }) + 12;
        }),
      );
      celda('INICIO / FIN', 25, y, 120, hh, '#173650', '#ffffff', true, 13);
      instructores.forEach((i, n) =>
        celda(i.nombre, 145 + n * col, y, col, hh, '#173650', '#ffffff', true),
      );
      y += hh;
      for (let hora = 5; hora < 22; hora++) {
        const inicio = `${String(hora).padStart(2, '0')}:00`;
        const fin = `${String(hora + 1).padStart(2, '0')}:00`;
        const textos = instructores.map((i) => {
          const clases = dato.clases.filter(
            (c) => c.instructorId === i.id && c.inicio < fin && c.fin > inicio,
          );
          return clases.length
            ? clases
                .map(
                  (c) =>
                    `${c.alumno} (${c.numero ? String((c.numero - 1) * 2 + hora - Number(c.inicio.slice(0, 2)) + 1).padStart(2, '0') : '—'})`,
                )
                .join('\n')
            : hora === 13
              ? 'REFRIGERIO'
              : 'Libre';
        });
        doc.font('Helvetica-Bold').fontSize(16);
        const alto = Math.max(
          34,
          ...textos.map((t) => doc.heightOfString(t, { width: col - 10 }) + 12),
        );
        if (y + alto > doc.page.height - 28) {
          doc.addPage();
          y = 28;
          celda('INICIO / FIN', 25, y, 120, hh, '#173650', '#fff', true, 13);
          instructores.forEach((i, n) =>
            celda(i.nombre, 145 + n * col, y, col, hh, '#173650', '#fff', true),
          );
          y += hh;
        }
        celda(
          `${inicio} / ${fin}`,
          25,
          y,
          120,
          alto,
          '#f1f5f9',
          '#172534',
          true,
          13,
        );
        textos.forEach((t, n) =>
          celda(
            t,
            145 + n * col,
            y,
            col,
            alto,
            t === 'REFRIGERIO'
              ? '#e2e8f0'
              : t === 'Libre'
                ? '#eff6ff'
                : '#fef3c7',
            t === 'Libre' || t === 'REFRIGERIO' ? '#172534' : '#b91c1c',
            true,
            t === 'Libre' || t === 'REFRIGERIO' ? 16 : 14,
          ),
        );
        y += alto;
      }
    }
    doc.end();
  });
}
