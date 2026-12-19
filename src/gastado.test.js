import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gastadoDelMes } from './gastado.js';
import { resumenDelMes } from './motor.js';

const hoy = new Date(2026, 11, 19);
const perfil = { saldo: 500000_00, ingresoMensual: null };

test('cuenta lo pagado y lo usado de las reservas, no lo que falta pagar', () => {
  const datos = {
    perfil,
    gastos: [
      { id: 'alquiler', nombre: 'Alquiler', tipo: 'fijo', monto: 300000_00, mesInicio: '2026-01' },
      { id: 'luz', nombre: 'Luz', tipo: 'fijo', monto: 25000_00, mesInicio: '2026-01' },
      { id: 'super', nombre: 'Súper', tipo: 'reserva', modoReserva: 'manual', monto: 120000_00, mesInicio: '2026-12' },
    ],
    estados: [{ gastoId: 'alquiler', mes: '2026-12', pagado: true }],
    usos: [
      { gastoId: 'super', mes: '2026-12', monto: 18500_00 },
      { gastoId: 'super', mes: '2026-12', monto: 9300_00 },
    ],
  };
  const r = resumenDelMes(datos, hoy, '2026-12');
  assert.equal(gastadoDelMes(r.gastos), 300000_00 + 27800_00);
});

test('una tarjeta sin pagar cuenta lo pagado de adentro; pagada, el total', () => {
  const gastos = [
    { id: 'visa', nombre: 'Visa', tipo: 'grupo', tarjeta: 'visa', monto: 0, mesInicio: '2026-10' },
    { id: 'zapas', nombre: 'Zapas', tipo: 'puntual', monto: 80000_00, mesInicio: '2026-12', grupoId: 'visa' },
    { id: 'cine', nombre: 'Cine', tipo: 'puntual', monto: 12000_00, mesInicio: '2026-12', grupoId: 'visa' },
  ];
  const sinPagar = { perfil, gastos, estados: [{ gastoId: 'cine', mes: '2026-12', pagado: true }], usos: [] };
  assert.equal(gastadoDelMes(resumenDelMes(sinPagar, hoy, '2026-12').gastos), 12000_00);
  const pagada = { perfil, gastos, estados: [{ gastoId: 'visa', mes: '2026-12', pagado: true }], usos: [] };
  assert.equal(gastadoDelMes(resumenDelMes(pagada, hoy, '2026-12').gastos), 92000_00);
});

test('sin gastos, cero', () => {
  assert.equal(gastadoDelMes([]), 0);
});
