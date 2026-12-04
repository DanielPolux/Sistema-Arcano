import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Subscription, finalize } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { environment } from '../../../environments/environment';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { descargarArchivo } from '../../shared/utils/descargar-archivo';

interface InstructorDia {
  id: string;
  nombre: string;
}
interface ClaseDia {
  id: string;
  instructorId: string;
  alumno: string;
  inicio: string;
  fin: string;
  numero: number | null;
  total: number | null;
  practica: string;
  vehiculo: string;
}
interface ProgramacionDia {
  id: string;
  academia: string;
  fecha: string;
  generado: string;
  instructores: InstructorDia[];
  clases: ClaseDia[];
}
export function mananaPeru(ahora = new Date()) {
  return new Date(ahora.getTime() - 5 * 3600000 + 86400000).toISOString().slice(0, 10);
}

@Component({
  selector: 'app-programacion',
  imports: [FormsModule, DatePipe, PageHeader],
  templateUrl: './programacion.html',
  styleUrl: './programacion.scss',
})
export class Programacion implements OnInit, OnDestroy {
  private http = inject(HttpClient);
  readonly auth = inject(AuthService);
  fecha = mananaPeru();
  academiaId = '';
  instructorId = signal('');
  academias = signal<InstructorDia[]>([]);
  dato = signal<ProgramacionDia | null>(null);
  cargando = signal(false);
  descargando = signal(false);
  error = signal('');
  errorAcademias = signal('');
  instructores = computed(
    () =>
      this.dato()?.instructores.filter(
        (i) => !this.instructorId() || i.id === this.instructorId(),
      ) ?? [],
  );
  cantidad = computed(
    () =>
      this.dato()?.clases.filter(
        (c) => !this.instructorId() || c.instructorId === this.instructorId(),
      ).length ?? 0,
  );
  horas = Array.from({ length: 17 }, (_, i) => i + 5);
  private consulta?: Subscription;
  private descarga?: Subscription;
  private opciones?: Subscription;
  ngOnInit() {
    if (this.auth.usuario()?.rol === 'SUPER_ADMIN') this.cargarAcademias();
    else this.generar();
  }
  ngOnDestroy() {
    this.consulta?.unsubscribe();
    this.descarga?.unsubscribe();
    this.opciones?.unsubscribe();
  }
  cargarAcademias() {
    this.errorAcademias.set('');
    this.opciones = this.http
      .get<InstructorDia[]>(`${environment.apiUrl}/academias`)
      .subscribe({
        next: (a) => this.academias.set(a),
        error: () => this.errorAcademias.set('No se pudieron cargar las academias.'),
      });
  }
  invalidar() {
    this.consulta?.unsubscribe();
    this.descarga?.unsubscribe();
    this.dato.set(null);
    this.instructorId.set('');
    this.error.set('');
    this.cargando.set(false);
    this.descargando.set(false);
  }
  generar() {
    this.invalidar();
    if (!this.fecha) {
      this.error.set('Selecciona una fecha.');
      return;
    }
    if (this.auth.usuario()?.rol === 'SUPER_ADMIN' && !this.academiaId) {
      this.error.set('Selecciona una academia.');
      return;
    }
    this.cargando.set(true);
    const params: Record<string, string> = { fecha: this.fecha };
    if (this.academiaId) params['academiaId'] = this.academiaId;
    this.consulta = this.http
      .get<ProgramacionDia>(`${environment.apiUrl}/reportes/programacion`, { params })
      .pipe(finalize(() => this.cargando.set(false)))
      .subscribe({
        next: (d) => this.dato.set(d),
        error: (err) =>
          this.error.set(
            typeof err.error?.message === 'string'
              ? err.error.message
              : 'No se pudo generar la programación.',
          ),
      });
  }
  fechaTexto(fecha: string) {
    return new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', dateStyle: 'full' }).format(
      new Date(fecha + 'T12:00:00Z'),
    );
  }
  hora(h: number) {
    return `${String(h).padStart(2, '0')}:00`;
  }
  clases(i: string, h: number) {
    return (
      this.dato()?.clases.filter(
        (c) => c.instructorId === i && c.inicio < this.hora(h + 1) && c.fin > this.hora(h),
      ) ?? []
    );
  }
  etiqueta(c: ClaseDia, hora: number) {
    const inicio = Number(c.inicio.slice(0, 2));
    const numeroHora = c.numero ? (c.numero - 1) * 2 + (hora - inicio) + 1 : null;
    return `(${numeroHora ? String(numeroHora).padStart(2, '0') : '—'})`;
  }
  async pdf() {
    const dato = this.dato();
    if (!dato || this.descargando()) return;
    this.descargando.set(true);
    this.error.set('');
    const params: Record<string, string> = this.instructorId()
      ? { instructorId: this.instructorId() }
      : {};
    this.descarga = this.http
      .get(`${environment.apiUrl}/reportes/programacion/${dato.id}/pdf`, {
        params,
        responseType: 'blob',
      })
      .pipe(finalize(() => this.descargando.set(false)))
      .subscribe({
        next: (b) =>
          descargarArchivo(
            b,
            `Programacion-${dato.fecha}${this.instructorId() ? '-instructor' : '-general'}.pdf`,
          ),
        error: () =>
          this.error.set(
            'No se pudo descargar el PDF. La vista previa dura 15 minutos; genera nuevamente la programación y reintenta.',
          ),
      });
  }
  png() {
    const dato = this.dato();
    const instructores = this.instructores();
    if (!dato || !instructores.length || instructores.length > 3 || this.descargando()) return;
    this.error.set('');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      this.error.set('El navegador no pudo crear la imagen. Utiliza PDF.');
      return;
    }
    const col = 420;
    const width = 180 + col * instructores.length;
    // Calcula la altura antes de dibujar para conservar los nombres completos.
    const lineas = (texto: string, ancho: number) => {
      const resultado: string[] = [];
      for (const parrafo of texto.split('\n')) {
        let linea = '';
        for (const letra of parrafo) {
          if (ctx.measureText(linea + letra).width > ancho && linea) {
            resultado.push(linea);
            linea = '';
          }
          linea += letra;
        }
        resultado.push(linea);
      }
      return resultado;
    };
    ctx.font = '18px Arial';
    const titulo = lineas(dato.academia, width - 60);
    ctx.font = 'bold 30px Arial';
    const cabeceras = instructores.map((i) => lineas(i.nombre, col - 24));
    const altoCabecera = Math.max(92, ...cabeceras.map((l) => l.length * 34 + 24));
    const filas = this.horas.map((h) => {
      const celdas = instructores.map((i) => {
        const clases = this.clases(i.id, h);
        const texto = clases.length
          ? clases
              .map(
                (c) =>
                  `${c.alumno} ${this.etiqueta(c, h)}`,
              )
              .join('\n')
          : h === 13
            ? 'REFRIGERIO'
            : 'Libre';
        return { lineas: lineas(texto, col - 24), ocupado: clases.length > 0 };
      });
      return { h, celdas, alto: Math.max(72, ...celdas.map((c) => c.lineas.length * 34 + 24)) };
    });
    const inicio = 140 + titulo.length * 23;
    canvas.width = width;
    canvas.height = inicio + altoCabecera + filas.reduce((n, f) => n + f.alto, 0) + 45;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#173650';
    ctx.font = 'bold 25px Arial';
    ctx.fillText('PROGRAMACIÓN DE MANEJO', 30, 40);
    ctx.font = '18px Arial';
    titulo.forEach((t, n) => ctx.fillText(t, 30, 70 + n * 23));
    const yFecha = 95 + (titulo.length - 1) * 23;
    ctx.fillText(
      new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', dateStyle: 'full' }).format(
        new Date(dato.fecha + 'T12:00:00Z'),
      ),
      30,
      yFecha,
    );
    ctx.font = '15px Arial';
    ctx.fillText(
      `Generado: ${new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short', hour12: false }).format(new Date(dato.generado))} (Perú)`,
      30,
      yFecha + 27,
    );
    const celda = (
      ls: string[],
      x: number,
      y: number,
      w: number,
      h: number,
      fondo: string,
      color = '#172534',
    ) => {
      ctx.fillStyle = fondo;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#cbd5e1';
      ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = color;
      ctx.font = x === 30 ? 'bold 24px Arial' : 'bold 30px Arial';
      ls.forEach((l, n) => ctx.fillText(l, x + 12, y + 34 + n * 34));
    };
    celda(['INICIO', 'FIN'], 30, inicio, 120, altoCabecera, '#173650', '#ffffff');
    cabeceras.forEach((ls, n) =>
      celda(ls, 150 + n * col, inicio, col, altoCabecera, '#173650', '#ffffff'),
    );
    let y = inicio + altoCabecera;
    for (const f of filas) {
      celda([this.hora(f.h), this.hora(f.h + 1)], 30, y, 120, f.alto, '#f1f5f9');
      f.celdas.forEach((c, n) =>
        celda(
          c.lineas,
          150 + n * col,
          y,
          col,
          f.alto,
          c.ocupado ? '#fef3c7' : f.h === 13 ? '#e2e8f0' : '#eff6ff',
          c.ocupado ? '#b91c1c' : '#172534',
        ),
      );
      y += f.alto;
    }
    canvas.toBlob((b) => {
      if (b) descargarArchivo(b, `Programacion-${dato.fecha}.png`);
      else this.error.set('No se pudo crear la imagen. Utiliza PDF.');
    }, 'image/png');
  }
}

