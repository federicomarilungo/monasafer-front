import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consumidoPorDias, historial, montoBase, partirBalance, proyectar, restanteReserva, sumarMeses } from './motor.js';

const USD = (n) => Math.round(n * 100);
const hoy = new Date(2026, 9, 15);

test('reserva que bajaba sola y pasa a manual: mismo caso que el back (Fede, 30/12)', () => {
  const dia30 = new Date(2026, 11, 30, 20, 58);
  const consumido = consumidoPorDias(80000000, 2000000, '2026-12', dia30);
  assert.equal(consumido, 80000000 - 2000000 - Math.round(80000000 / 31));
  assert.equal(restanteReserva(80000000, 'manual', 2000000 + consumido + 2350000, '2026-12', dia30), 230645);
  assert.equal(consumidoPorDias(USD(200), USD(150), '2026-10', hoy), 0);
  assert.equal(consumidoPorDias(USD(200), 0, '2026-11', hoy), 0);
});

test('suma meses cruzando el año', () => {
  assert.equal(sumarMeses('2026-11', 3), '2027-02');
});

test('reserva proporcional a mitad de mes', () => {
  assert.equal(restanteReserva(USD(200), 'proporcional', 0, '2026-10', hoy), Math.round((USD(200) * 16) / 31));
});

test('mismos números que el motor del back', () => {
  const datos = {
    perfil: { saldo: USD(1000), ingresoMensual: { monto: USD(800), diaCobro: 5 }, ingresoCobradoMes: '2026-10' },
    gastos: [
      { id: 'alq', nombre: 'Alquiler', monto: USD(400), tipo: 'fijo', mesInicio: '2026-01' },
      { id: 'z', nombre: 'Zapatillas', monto: USD(60), tipo: 'fijo', mesInicio: '2026-06', mesFin: '2026-11' },
      { id: 'cena', nombre: 'Cena', monto: USD(40), tipo: 'puntual', mesInicio: '2026-10' },
      { id: 'tr', nombre: 'Transporte', monto: USD(200), tipo: 'reserva', mesInicio: '2026-10', recurrente: true, modoReserva: 'manual' },
    ],
    estados: [{ gastoId: 'alq', mes: '2026-10', pagado: true }],
    usos: [{ gastoId: 'tr', mes: '2026-10', monto: USD(50) }],
  };
  const [oct, nov, dic] = proyectar(datos, hoy, '2026-12');
  assert.equal(oct.balance, USD(750));
  assert.equal(nov.balance, USD(890));
  assert.equal(dic.balance, USD(1090));
  // Ingreso distinto en un mes (Fede, 29/12): noviembre en 0 → 90 y 290, igual que el back.
  const conIngreso = { ...datos, perfil: { ...datos.perfil, ingresoMeses: [{ mes: '2026-11', monto: 0 }] } };
  const [, nov0, dic0] = proyectar(conIngreso, hoy, '2026-12');
  assert.equal(nov0.ingreso, 0);
  assert.equal(nov0.balance, USD(90));
  assert.equal(dic0.ingreso, USD(800));
  assert.equal(dic0.balance, USD(290));
});

test('historial: mismos números que el motor del back', () => {
  const datos = {
    gastos: [
      { id: 'a', nombre: 'Alquiler', emoji: '🏠', monto: USD(500), tipo: 'fijo', mesInicio: '2026-06' },
      { id: 's', nombre: 'Súper', emoji: '🛒', monto: USD(300), tipo: 'reserva', modoReserva: 'manual', recurrente: true, mesInicio: '2026-07' },
      { id: 'c', nombre: 'Cena', monto: USD(40), tipo: 'puntual', mesInicio: '2026-08' },
      { id: 'g', nombre: 'Gimnasio', monto: USD(30), tipo: 'fijo', mesInicio: '2026-06', mesArchivo: '2026-08' },
    ],
    estados: [{ gastoId: 'a', mes: '2026-08', pagado: true, montoDelMes: USD(520) }],
    usos: [
      { gastoId: 's', mes: '2026-08', monto: USD(120) },
      { gastoId: 's', mes: '2026-08', monto: USD(90) },
    ],
  };
  const h = historial(datos, '2026-05', '2026-09');
  assert.deepEqual(h.map((m) => m.total), [0, USD(530), USD(530), USD(520 + 210 + 40), USD(500)]);
});

test('reserva que pasó a manual: antes de manualDesde cuenta entera, mismo caso que el back', () => {
  const nafta = { id: 'n', nombre: 'Súper', monto: USD(300), tipo: 'reserva', modoReserva: 'manual', recurrente: true, mesInicio: '2026-07', manualDesde: '2026-09' };
  const h = historial({ gastos: [nafta], estados: [], usos: [{ gastoId: 'n', mes: '2026-09', monto: USD(70) }] }, '2026-08', '2026-10');
  assert.deepEqual(h.map((m) => m.total), [USD(300), USD(70), 0]);
});

test('historial con cambios de monto: mismo caso que el back', () => {
  const tarjeta = { id: 't', nombre: 'Tarjeta', monto: USD(300), tipo: 'fijo', mesInicio: '2026-06', cambiosMonto: [{ desde: '2026-08', monto: USD(200) }] };
  const h = historial({ gastos: [tarjeta], estados: [], usos: [] }, '2026-07', '2026-08');
  assert.deepEqual(h.map((m) => m.total), [USD(300), USD(200)]);
});

test('cambios de monto desde un mes: mismos casos que el back', () => {
  const tarjeta = {
    id: 't',
    nombre: 'Tarjeta',
    monto: USD(300),
    tipo: 'fijo',
    mesInicio: '2026-03',
    cambiosMonto: [
      { desde: '2027-02', monto: USD(150) },
      { desde: '2026-12', monto: USD(200) },
    ],
  };
  assert.equal(montoBase(tarjeta, '2026-05'), USD(300));
  assert.equal(montoBase(tarjeta, '2026-11'), USD(300));
  assert.equal(montoBase(tarjeta, '2026-12'), USD(200));
  assert.equal(montoBase(tarjeta, '2027-01'), USD(200));
  assert.equal(montoBase(tarjeta, '2027-02'), USD(150));
  const datos = {
    perfil: { saldo: USD(1000), ingresoMensual: null },
    gastos: [tarjeta],
    estados: [{ gastoId: 't', mes: '2027-01', pagado: false, montoDelMes: USD(250) }],
    usos: [],
  };
  const [oct, nov, dic, ene] = proyectar(datos, hoy, '2027-01');
  assert.equal(oct.totalPendiente, USD(300));
  assert.equal(nov.totalPendiente, USD(300));
  assert.equal(dic.totalPendiente, USD(200));
  assert.equal(ene.totalPendiente, USD(250));
  assert.equal(ene.balance, USD(1000 - 300 - 300 - 200 - 250));
});

// Mismo caso que src/motor/ahorro.spec.ts del back.
test('balance partido: mismos números que el motor del back', () => {
  const datos = {
    perfil: { saldo: USD(1000), ingresoMensual: { monto: USD(800), diaCobro: 5 }, ingresoCobradoMes: '2026-10' },
    gastos: [
      { id: 'alq', nombre: 'Alquiler', monto: USD(400), tipo: 'fijo', mesInicio: '2026-01' },
      { id: 'cena', nombre: 'Cena', monto: USD(40), tipo: 'puntual', mesInicio: '2026-10' },
      { id: 'tr', nombre: 'Transporte', monto: USD(200), tipo: 'reserva', mesInicio: '2026-10', recurrente: true, modoReserva: 'manual' },
    ],
    estados: [{ gastoId: 'alq', mes: '2026-10', pagado: true }],
    usos: [{ gastoId: 'tr', mes: '2026-10', monto: USD(50) }],
  };
  const [oct, nov] = proyectar(datos, hoy, '2026-11');
  assert.deepEqual(partirBalance(datos, oct), { delMes: USD(160), acumulado: USD(650), total: USD(810) });
  assert.deepEqual(partirBalance(datos, nov), { delMes: USD(200), acumulado: oct.balance, total: oct.balance + USD(200) });
  const ahorrado = { ...datos, perfil: { ...datos.perfil, saldo: USD(1000 - 160 - 300) } };
  const [octAhorrado] = proyectar(ahorrado, hoy, '2026-10');
  const ahorros = [
    { mes: '2026-10', monto: USD(160), origen: 'mes' },
    { mes: '2026-10', monto: USD(300), origen: 'acumulado' },
  ];
  assert.deepEqual(partirBalance(ahorrado, octAhorrado, ahorros), { delMes: 0, acumulado: USD(350), total: USD(350) });
});

test('balance partido: un ingreso extra del mes cuenta como del mes (mismo caso que el back)', () => {
  const datos = {
    perfil: { saldo: USD(1300), ingresoMensual: { monto: USD(800), diaCobro: 5 }, ingresoCobradoMes: '2026-10' },
    gastos: [
      { id: 'alq', nombre: 'Alquiler', monto: USD(400), tipo: 'fijo', mesInicio: '2026-01' },
      { id: 'cena', nombre: 'Cena', monto: USD(40), tipo: 'puntual', mesInicio: '2026-10' },
      { id: 'tr', nombre: 'Transporte', monto: USD(200), tipo: 'reserva', mesInicio: '2026-10', recurrente: true, modoReserva: 'manual' },
    ],
    estados: [{ gastoId: 'alq', mes: '2026-10', pagado: true }],
    usos: [{ gastoId: 'tr', mes: '2026-10', monto: USD(50) }],
    ingresosExtra: [
      { mes: '2026-10', monto: USD(300) },
      { mes: '2026-09', monto: USD(999) },
    ],
  };
  const [oct, nov] = proyectar(datos, hoy, '2026-11');
  assert.deepEqual(partirBalance(datos, oct), { delMes: USD(460), acumulado: USD(650), total: USD(1110) });
  assert.deepEqual(partirBalance(datos, nov), { delMes: USD(200), acumulado: USD(1110), total: USD(1310) });
});

test('balance partido: con gastos sin cargar el acumulado queda en 0 (igual que el back)', () => {
  const datos = { perfil: { saldo: USD(495030), ingresoMensual: { monto: USD(5550000), diaCobro: 1 }, ingresoCobradoMes: '2026-10' }, gastos: [], estados: [], usos: [] };
  const [oct] = proyectar(datos, hoy, '2026-10');
  assert.deepEqual(partirBalance(datos, oct), { delMes: USD(495030), acumulado: 0, total: USD(495030) });
});

test('grupos: mismos números que el motor del back', () => {
  const visa = { id: 'v', nombre: 'Visa', monto: USD(300), tipo: 'grupo', mesInicio: '2026-10', mesFin: '2026-11' };
  const cena = { id: 'c', nombre: 'Cena', monto: USD(80), tipo: 'puntual', mesInicio: '2026-10', grupoId: 'v' };
  const zapas = { id: 'z', nombre: 'Zapatillas', monto: USD(60), tipo: 'fijo', mesInicio: '2026-10', mesFin: '2026-12', grupoId: 'v' };
  const nafta = { id: 'n', nombre: 'Nafta', monto: USD(250), tipo: 'puntual', mesInicio: '2026-11', grupoId: 'v' };
  const base = { perfil: { saldo: USD(1000), ingresoMensual: null }, gastos: [visa, cena, zapas, nafta], estados: [], usos: [] };
  const [oct, nov, dic] = proyectar(base, hoy, '2026-12');
  assert.deepEqual(oct.gastos.map((l) => l.gastoId), ['v']);
  assert.equal(oct.gastos[0].sumaItems, USD(140));
  assert.equal(nov.gastos[0].monto, USD(310));
  assert.deepEqual(dic.gastos.map((l) => [l.gastoId, l.monto]), [['z', USD(60)]]);
  assert.deepEqual([oct.balance, nov.balance, dic.balance], [USD(700), USD(390), USD(330)]);
  const [pagoZapas] = proyectar({ ...base, perfil: { saldo: USD(940) }, estados: [{ gastoId: 'z', mes: '2026-10', pagado: true }] }, hoy, '2026-10');
  assert.equal(pagoZapas.gastos[0].pendiente, USD(240));
  const [visaPaga] = proyectar({ ...base, perfil: { saldo: USD(700) }, estados: [{ gastoId: 'v', mes: '2026-10', pagado: true }] }, hoy, '2026-10');
  assert.equal(visaPaga.balance, USD(700));
  assert.ok(visaPaga.gastos[0].items.every((i) => i.pagado));
});

test('historial con grupos: mismo caso que el back', () => {
  const visa = { id: 'v', nombre: 'Visa', emoji: '💳', monto: USD(300), tipo: 'grupo', mesInicio: '2026-08' };
  const cena = { id: 'c', nombre: 'Cena', monto: USD(80), tipo: 'puntual', mesInicio: '2026-08', grupoId: 'v' };
  const nafta = { id: 'n', nombre: 'Nafta', monto: USD(400), tipo: 'puntual', mesInicio: '2026-09', grupoId: 'v' };
  const h = historial({ gastos: [visa, cena, nafta], estados: [], usos: [] }, '2026-08', '2026-09');
  assert.deepEqual(h.map((m) => m.total), [USD(300), USD(400)]);
  assert.deepEqual(h[0].gastos[0].items.map((i) => i.gastoId), ['c']);
});
