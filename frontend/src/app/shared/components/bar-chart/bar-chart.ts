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
    return this.anchoGrafico - this.anchoEtiqueta - 16;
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
}
