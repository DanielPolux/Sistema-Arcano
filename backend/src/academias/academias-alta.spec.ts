import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateAcademiaDto } from './dto/create-academia.dto';

describe('Validación del alta conjunta', () => {
  const valido = {
    nombre: 'Academia QA',
    administrador: {
      nombre: 'Admin QA',
      email: 'admin@example.com',
      password: 'ClavePrueba123',
    },
  };
  it.each([
    { nombre: 'Academia QA' },
    { ...valido, administrador: null },
    { ...valido, administrador: { ...valido.administrador, password: '123' } },
    {
      ...valido,
      administrador: { ...valido.administrador, email: 'incorrecto' },
    },
    { ...valido, administrador: { ...valido.administrador, nombre: '  ' } },
  ])('rechaza un alta incompleta o inválida', async (dto) => {
    expect(
      (await validate(plainToInstance(CreateAcademiaDto, dto))).length,
    ).toBeGreaterThan(0);
  });
  it('normaliza el correo y no admite que el cliente elija un rol', async () => {
    const dto = plainToInstance(CreateAcademiaDto, {
      ...valido,
      administrador: {
        ...valido.administrador,
        email: ' ADMIN@Example.com ',
        rol: 'SUPER_ADMIN',
      },
    });
    expect(dto.administrador.email).toBe('admin@example.com');
    expect(
      (await validate(dto, { whitelist: true, forbidNonWhitelisted: true }))
        .length,
    ).toBeGreaterThan(0);
  });
});
