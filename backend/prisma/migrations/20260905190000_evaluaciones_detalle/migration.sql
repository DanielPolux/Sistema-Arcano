ALTER TABLE evaluaciones ADD COLUMN logros TEXT, ADD COLUMN "porMejorar" TEXT, ADD COLUMN "proximaClase" TEXT;
CREATE TABLE revisiones_evaluacion (
  id TEXT PRIMARY KEY,
  "evaluacionId" TEXT NOT NULL REFERENCES evaluaciones(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "autorId" TEXT,
  "autorNombre" TEXT NOT NULL,
  fecha TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  anterior JSONB,
  posterior JSONB NOT NULL
);
CREATE INDEX "revisiones_evaluacion_evaluacionId_fecha_idx" ON revisiones_evaluacion("evaluacionId",fecha);
