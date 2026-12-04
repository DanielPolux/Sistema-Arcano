import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { ReporteGenerado } from './reporte.model';
import { fechaTexto } from './fechas-reporte';

export function valorReporte(valor: string | number, tipo?: string) {
  return typeof valor === 'number'
    ? new Intl.NumberFormat(
        'es-PE',
        tipo === 'dinero'
          ? { style: 'currency', currency: 'PEN' }
          : { maximumFractionDigits: 2 },
      ).format(valor)
    : valor;
}
export async function reporteExcel(reporte: ReporteGenerado): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Sistema Arcano';
  libro.created = new Date(reporte.generado);
  const info = libro.addWorksheet('Resumen');
  const resumen = [
    ['Reporte', reporte.titulo],
    ['Academia', reporte.academia],
    ['Período', reporte.periodo],
    ['Generado', fechaTexto(new Date(reporte.generado)) + ' (Perú)'],
    ['Generado por', reporte.generadoPor],
    ['Criterio', reporte.criterio],
    ['Filtros', reporte.filtros.join(' | ') || 'Sin filtros adicionales'],
    ['Registros', reporte.filas.length],
  ];
  info.addRows(resumen);
  info.columns = [{ width: 24 }, { width: 95 }];
  info.eachRow((r) => {
    r.getCell(1).font = { bold: true, color: { argb: 'FF16304D' } };
    r.getCell(2).alignment = { wrapText: true, vertical: 'top' };
  });
  info.getRow(6).height = 60;
  info.getRow(7).height = 45;
  for (const t of reporte.totales) {
    const fila = info.addRow([t.etiqueta, t.valor]);
    fila.getCell(2).numFmt = t.tipo === 'dinero' ? '"S/ "#,##0.00' : '#,##0.##';
  }
  const hoja = libro.addWorksheet('Datos', {
    views: [{ state: 'frozen', ySplit: 1 }],
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });
  hoja.columns = reporte.columnas.map((c) => ({
    header: c.titulo,
    key: c.clave,
    width: c.ancho ?? (c.tipo ? 18 : 25),
  }));
  for (const fila of reporte.filas) {
    const row = hoja.addRow(reporte.columnas.map((c) => fila[c.clave] ?? ''));
    row.alignment = { vertical: 'top', wrapText: true };
  }
  hoja.getRow(1).height = 30;
  hoja.getRow(1).eachCell((c) => {
    c.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF16304D' },
    };
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  });
  hoja.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, hoja.rowCount), column: reporte.columnas.length },
  };
  reporte.columnas.forEach((c, i) => {
    if (c.tipo)
      hoja.getColumn(i + 1).numFmt =
        c.tipo === 'dinero' ? '"S/ "#,##0.00' : '#,##0.##';
  });
  // Strings remain literal cells, never formulas, including names starting with =, +, - or @.
  return Buffer.from(await libro.xlsx.writeBuffer());
}

export async function reportePdf(reporte: ReporteGenerado): Promise<Buffer> {
  const doc = new PDFDocument({
    size: reporte.columnas.length > 10 ? 'A3' : 'A4',
    layout: 'landscape',
    margin: 32,
    bufferPages: false,
    info: { Title: reporte.titulo, Author: reporte.generadoPor },
  });
  const chunks: Buffer[] = [];
  const terminado = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (b: Buffer) => chunks.push(b));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  let pagina = 0;
  let y = 0;
  const left = 32,
    width = doc.page.width - 64,
    bottom = doc.page.height - 48;
  const pesos = reporte.columnas.map((c) =>
    c.ancho ? 2.3 : c.tipo ? 0.85 : c.clave === 'dni' ? 0.9 : 1.5,
  );
  const suma = pesos.reduce((a, b) => a + b, 0);
  const widths = pesos.map((p) => (p * width) / suma);
  const nuevaPagina = (primera = false) => {
    if (!primera) doc.addPage();
    pagina++;
    doc
      .fillColor('#16304D')
      .font('Helvetica-Bold')
      .fontSize(17)
      .text(reporte.titulo, left, 25, { width });
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#334155')
      .text(`${reporte.academia} · ${reporte.periodo}`, left, 49, { width });
    doc
      .fontSize(8)
      .text(
        `Generado: ${fechaTexto(new Date(reporte.generado))} (Perú) · ${reporte.generadoPor}`,
        left,
        64,
        { width },
      );
    doc.fontSize(8).text(reporte.criterio, left, 80, { width });
    y = Math.max(106, doc.y + 8);
    if (reporte.filtros.length) {
      doc.text(reporte.filtros.join(' | '), left, y, { width });
      y = doc.y + 8;
    }
    if (primera) {
      doc
        .font('Helvetica-Bold')
        .text(
          reporte.totales
            .map((t) => `${t.etiqueta}: ${valorReporte(t.valor, t.tipo)}`)
            .join('   |   '),
          left,
          y,
          { width },
        );
      y = doc.y + 12;
    }
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#64748B')
      .text(`Sistema Arcano · Página ${pagina}`, left, doc.page.height - 28, {
        width,
        height: 12,
        lineBreak: false,
      });
    doc.rect(left, y, width, 32).fill('#16304D');
    let x = left;
    reporte.columnas.forEach((c, i) => {
      doc
        .fillColor('white')
        .font('Helvetica-Bold')
        .fontSize(8)
        .text(c.titulo, x + 4, y + 5, { width: widths[i] - 8, height: 25 });
      x += widths[i];
    });
    y += 32;
    doc.font('Helvetica').fontSize(8).fillColor('#0F172A');
  };
  const lineas = (text: string, w: number) => {
    const resultado: string[] = [];
    for (const parrafo of text.replace(/\r/g, '').split('\n')) {
      let linea = '';
      for (const palabra of parrafo.split(/\s+/)) {
        let texto = palabra;
        if (doc.widthOfString((linea ? linea + ' ' : '') + texto) <= w) {
          linea += (linea ? ' ' : '') + texto;
          continue;
        }
        if (linea) {
          resultado.push(linea);
          linea = '';
        }
        while (doc.widthOfString(texto) > w) {
          let n = 1;
          while (
            n < texto.length &&
            doc.widthOfString(texto.slice(0, n + 1)) <= w
          )
            n++;
          resultado.push(texto.slice(0, n));
          texto = texto.slice(n);
        }
        linea = texto;
      }
      resultado.push(linea);
    }
    return resultado.length ? resultado : [''];
  };
  nuevaPagina(true);
  if (!reporte.filas.length)
    doc.text('No hay registros para los filtros seleccionados.', left, y + 15, {
      width,
    });
  reporte.filas.forEach((fila, indice) => {
    const celdas = reporte.columnas.map((c, i) =>
      lineas(valorReporte(fila[c.clave] ?? '', c.tipo), widths[i] - 8),
    );
    const total = Math.max(...celdas.map((c) => c.length));
    let offset = 0;
    while (offset < total) {
      if (bottom - y < 24) nuevaPagina();
      const n = Math.min(total - offset, Math.floor((bottom - y - 10) / 11));
      const alto = n * 11 + 10;
      doc.rect(left, y, width, alto).fill(indice % 2 ? '#F1F5F9' : '#FFFFFF');
      let x = left;
      celdas.forEach((celda, i) => {
        doc
          .font('Helvetica')
          .fontSize(8)
          .fillColor('#0F172A')
          .text(celda.slice(offset, offset + n).join('\n'), x + 4, y + 5, {
            width: widths[i] - 8,
            height: alto - 8,
            lineGap: 1,
          });
        x += widths[i];
      });
      doc
        .moveTo(left, y + alto)
        .lineTo(left + width, y + alto)
        .strokeColor('#CBD5E1')
        .stroke();
      y += alto;
      offset += n;
      if (offset < total) nuevaPagina();
    }
  });
  doc.end();
  return terminado;
}
