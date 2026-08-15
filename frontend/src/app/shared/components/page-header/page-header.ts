import { Component, Input } from '@angular/core';

/**
 * Encabezado de página: barra navy con ícono redondo + título en mayúsculas, acciones
 * (botones/filtros) a la derecha y un subtítulo opcional debajo, fuera de la barra.
 * Ver Archivos/2.jpeg — replica el estilo de cabecera de las tarjetas del mockup.
 * Uso: <app-page-header titulo="Alumnos"><svg icon>...</svg><button actions>...</button></app-page-header>
 */
@Component({
  selector: 'app-page-header',
  templateUrl: './page-header.html',
  styleUrl: './page-header.scss',
})
export class PageHeader {
  @Input({ required: true }) titulo = '';
  @Input() subtitulo?: string;
}
