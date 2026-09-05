export interface Vehiculo {
  id: string;
  placa: string;
  marca?: string | null;
  modelo?: string | null;
  transmision?: string | null;
  instructorId?: string | null;
  instructor?: { id: string; nombre: string } | null;
  activo: boolean;
  academiaId: string;
}

export interface CreateVehiculo {
  placa: string;
  marca?: string | null;
  modelo?: string | null;
  transmision?: string | null;
  instructorId?: string | null;
}
