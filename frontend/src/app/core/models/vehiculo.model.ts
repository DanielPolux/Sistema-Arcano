export interface Vehiculo {
  id: string;
  placa: string;
  marca?: string | null;
  modelo?: string | null;
  transmision?: string | null;
  instructorId?: string | null;
  activo: boolean;
  academiaId: string;
}
