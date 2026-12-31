import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abiertos, lineasGastadas, porDia } from './resumen-mes.js';
import { gastadoDelMes } from './gastado.js';
import { resumenDelMes } from './motor.js';

const hoy = new Date(2026, 11, 19);
const perfil = { saldo: 500000_00, ingresoMensual: null };
const fecha = (dia) => new Date(2026, 11, dia, 12).toISOString();

const datos = {
  perfil,
  gastos: [
    { id: 'alquiler', nombre: 'Alquiler', emoji: '🏠', tipo: 'fijo', monto: 300000_00, mesInicio: '2026-01' },
    { id: 'luz', nombre: 'Luz', emoji: '⚡', tipo: 'fijo', monto: 25000_00, mesInicio: '2026-01' },
    { id: 'super', nombre: 'Súper', emoji: '🛒', tipo: 'reserva', modoReserva: 'manual', monto: 120000_00, mesInicio: '2026-12' },
    { id: 'visa', nombre: 'Visa', emoji: '💳', tipo: 'grupo', tarjeta: 'visa', monto: 0, mesInicio: '2026-10' },
    { id: 'zapas', nombre: 'Zapas', emoji: '👟', tipo: 'puntual', monto: 80000_00, mesInicio: '2026-12', grupoId: 'visa' },
    { id: 'cine', nombre: 'Cine', emoji: '🎬', tipo: 'puntual', monto: 12000_00, mesInicio: '2026-12', grupoId: 'visa' },
  ],
  estados: [
    { gastoId: 'alquiler', mes: '2026-12', pagado: true },
    { gastoId: 'visa', mes: '2026-12', pagado: true },
  ],
  usos: [
    { gastoId: 'super', mes: '2026-12', monto: 18500_00 },
    { gastoId: 'super', mes: '2026-12', monto: 9300_00 },
  ],
};
const movimientos = [
  { tipo: 'pago', gastoId: 'alquiler', fecha: new Date(2026, 10, 28, 12).toISOString() },
  { tipo: 'pago', gastoId: 'visa', fecha: fecha(10) },
  { tipo: 'uso', gastoId: 'super', monto: 18500_00, fecha: fecha(3) },
  { tipo: 'uso', gastoId: 'super', monto: 9300_00, fecha: fecha(10) },
];

test('lo gastado del mes en curso suma lo mismo que la franja', () => {
  const r = resumenDelMes(datos, hoy, '2026-12');
  const lineas = lineasGastadas(r.gastos);
  assert.equal(lineas.reduce((s, l) => s + l.monto, 0), gastadoDelMes(r.gastos));
  // La luz no se pagó: no está.
  assert.ok(!lineas.some((l) => l.gastoId === 'luz'));
});

test('por día: cada pago a su día, cada uso al suyo, la tarjeta pagada con todo lo de adentro', () => {
  const lineas = lineasGastadas(resumenDelMes(datos, hoy, '2026-12').gastos);
  const d = porDia(lineas, movimientos, '2026-12');
  assert.equal(d.dias.length, 31);
  assert.equal(d.dias[2].total, 18500_00);
  assert.equal(d.dias[9].total, 9300_00 + 92000_00);
  assert.deepEqual(d.dias[9].gastos.map((g) => g.nombre), ['Zapas', 'Cine', 'Súper']);
  // El alquiler se pagó en noviembre, por adelantado.
  assert.equal(d.antes.total, 300000_00);
  assert.equal(d.sinDia.total, 0);
});

test('un mes pasado: lo que no se marcó como pagado queda sin día', () => {
  const pasado = [
    { gastoId: 'alquiler', nombre: 'Alquiler', emoji: '🏠', tipo: 'fijo', monto: 300000_00, pagado: false },
    { gastoId: 'luz', nombre: 'Luz', emoji: '⚡', tipo: 'fijo', monto: 25000_00, pagado: true },
  ];
  const d = porDia(pasado, [{ tipo: 'pago', gastoId: 'luz', fecha: new Date(2026, 9, 5, 12).toISOString() }], '2026-10');
  assert.equal(d.dias[4].total, 25000_00);
  assert.equal(d.sinDia.total, 300000_00);
});

test('para las categorías se abren los grupos', () => {
  const lineas = lineasGastadas(resumenDelMes(datos, hoy, '2026-12').gastos);
  const nombres = abiertos(lineas).map((l) => l.nombre).sort();
  assert.deepEqual(nombres, ['Alquiler', 'Cine', 'Súper', 'Zapas']);
});

test('lo que bajó con los días se reparte del 1 al día en que pasó a "cargo cada uso"', () => {
  const lineas = [{ gastoId: 'comida', nombre: 'Comida', emoji: '🍔', tipo: 'reserva', monto: 1000, pagado: false, usado: 1000 }];
  const d = porDia(lineas, [
    { tipo: 'uso', gastoId: 'comida', fecha: new Date(2026, 11, 4, 12).toISOString(), monto: 900, porDias: true },
    { tipo: 'uso', gastoId: 'comida', fecha: new Date(2026, 11, 4, 13).toISOString(), monto: 100 },
  ], '2026-12');
  assert.deepEqual(d.dias.slice(0, 5).map((x) => x.total), [225, 225, 225, 325, 0]);
});
