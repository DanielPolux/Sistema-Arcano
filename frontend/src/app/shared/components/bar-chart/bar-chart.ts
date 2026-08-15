import { Component, Input, signal } from '@angular/core';

export interface BarChartDato {
  etiqueta: string;
  valor: number;
  detalle?: string; // texto extra solo para el tooltip (ej. "6 clases")
}

const ALTO_BARRA = 20;
const GAP_FILA = 14;
const ANCHO_ETIQUETA = 108;
const ANCHO_GRAFICO = 420;
const ANCHO_TOOLTIP = 170;
// Reservado a la derecha de la barra para el texto del valor (ej. "12 clases") — sin esto,
// el valor de la barra más larga (la del máximo) se dibuja fuera del viewBox y se corta contra
// el borde de la tarjeta en vez de contra el borde del propio SVG.
const ANCHO_VALOR = 64;
// Máximo de caracteres para la etiqueta de fila antes de truncar con "…" — evita que un nombre
// largo (instructor, vehículo) se salga por la izquierda del gráfico. El texto completo sigue
// disponible en el aria-label y en el tooltip al pasar el cursor.
const MAX_CHARS_ETIQUETA = 14;

/**
 * Barras horizontales con hover+tooltip, para comparar una magnitud entre categorías
 * (horas por instructor, clases por día, uso por vehículo). Un solo hue por gráfico —
 * las categorías van en las etiquetas, no en el color (ver skill de dataviz).
 */
@Component({
  selector: 'app-bar-chart',
  imports: [],
  templateUrl: './bar-chart.html',
  styleUrl: './bar-chart.scss',
})
export class BarChart {
  @Input({ required: true }) datos: BarChartDato[] = [];
  @Input() color = '#2a78d6';
  @Input() unidad = '';
  @Input() titulo = '';
  @Input() formatoValor: (v: number) => string = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

  hoverIndex = signal<number | null>(null);

  readonly altoBarra = ALTO_BARRA;
  readonly anchoEtiqueta = ANCHO_ETIQUETA;
  readonly anchoGrafico = ANCHO_GRAFICO;
  readonly anchoTooltip = ANCHO_TOOLTIP;

  get anchoPlot(): number {
    return this.anchoGrafico - this.anchoEtiqueta - ANCHO_VALOR;
  }

  get alto(): number {
    return this.datos.length * (this.altoBarra + GAP_FILA) + GAP_FILA;
  }

  get maxValor(): number {
    return Math.max(1, ...this.datos.map((d) => d.valor));
  }

  get filaActiva(): BarChartDato | null {
    const i = this.hoverIndex();
    return i === null ? null : this.datos[i];
  }

  get filaActivaY(): number {
    const i = this.hoverIndex();
    return i === null ? 0 : this.y(i);
  }

  anchoBarra(valor: number): number {
    return (valor / this.maxValor) * this.anchoPlot;
  }

  y(i: number): number {
    return GAP_FILA + i * (this.altoBarra + GAP_FILA);
  }

  etiquetaValor(valor: number): string {
    return `${this.formatoValor(valor)}${this.unidad}`;
  }

  etiquetaCorta(etiqueta: string): string {
    return etiqueta.length > MAX_CHARS_ETIQUETA ? `${etiqueta.slice(0, MAX_CHARS_ETIQUETA - 1)}…` : etiqueta;
  }
}
