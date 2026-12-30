import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detalleCategoria, lecturaDelMes, lineasSueltas, resumenParaMona, seriesPorCategoria, ahorroHistorico, ahorroProyectado, armarMeses, ritmoReciente, categoriaDe, guardadoPorMes, lineasPorTipo, porCategoria, porTipo, ritmoDeAhorro, sobraPorMes } from './metricas.js';
import { datosDemo } from './demo.js';
import { cambiarIdioma } from './i18n.js';

const hoy = new Date(2026, 9, 15);

test('la categoría sale del ícono, con o sin selector de variante', () => {
  assert.equal(categoriaDe('🏠').id, 'casa');
  assert.equal(categoriaDe('🏋️').id, 'salud');
  assert.equal(categoriaDe('🏋').id, 'salud');
  assert.equal(categoriaDe('🦄').id, 'otros');
  assert.equal(categoriaDe('').id, 'otros');
});

test('suma por categoría de mayor a menor', () => {
  const cats = porCategoria([
    { nombre: 'Súper', emoji: '🛒', monto: 300 },
    { nombre: 'Delivery', emoji: '🍔', monto: 200 },
    { nombre: 'Alquiler', emoji: '🏠', monto: 400 },
  ]);
  assert.deepEqual(cats.map((c) => [c.cat.id, c.monto]), [['comida', 500], ['casa', 400]]);
});

test('normal: 3 meses para atrás, el actual y 3 para adelante', () => {
  const meses = armarMeses(datosDemo(hoy), hoy, 3);
  assert.deepEqual(meses.map((m) => m.mes), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01']);
  assert.deepEqual(meses.map((m) => m.pasado), [true, true, true, false, false, false, false]);
  assert.equal(meses[0].balance, null);
});

test('premium: 12 y 12, y lo pasado puede venir del back', () => {
  const pasados = [{ mes: '2026-09', gastos: [{ nombre: 'Luz', emoji: '⚡', monto: 100 }], total: 100 }];
  const meses = armarMeses(datosDemo(hoy), hoy, 12, pasados);
  assert.equal(meses.filter((m) => !m.pasado).length, 13);
  assert.deepEqual(meses.filter((m) => m.pasado).map((m) => m.total), [100]);
});

test('el gasto de un mes se parte en fijos, reservas y de una vez', () => {
  assert.deepEqual(
    porTipo([
      { tipo: 'fijo', monto: 50000 },
      { tipo: 'reserva', monto: 20000 },
      { tipo: 'puntual', monto: 4500 },
      { tipo: 'fijo', monto: 3000 },
    ]),
    { fijo: 53000, reserva: 20000, puntual: 4500, grupo: 0 },
  );
});

test('una reserva de "Solo este mes" cuenta como de una vez', () => {
  const todos = [
    { id: 's', tipo: 'reserva', recurrente: true },
    { id: 'r', tipo: 'reserva', recurrente: false },
  ];
  assert.deepEqual(
    porTipo([{ gastoId: 's', tipo: 'reserva', monto: 30000 }, { gastoId: 'r', tipo: 'reserva', monto: 8000 }], todos),
    { fijo: 0, reserva: 30000, puntual: 8000, grupo: 0 },
  );
});

test('un grupo se abre: cada gasto de adentro va a su tipo y lo estimado sin cargar queda aparte', () => {
  const visa = {
    gastoId: 'v',
    nombre: 'Visa',
    tipo: 'grupo',
    monto: 30000,
    items: [
      { gastoId: 'c', nombre: 'Cena', tipo: 'puntual', monto: 8000 },
      { gastoId: 'z', nombre: 'Zapatillas', tipo: 'fijo', monto: 6000 },
    ],
  };
  const l = lineasPorTipo([visa, { gastoId: 'a', nombre: 'Alquiler', tipo: 'fijo', monto: 50000 }]);
  assert.deepEqual(l.fijo.map((x) => [x.nombre, x.monto, x.en]), [['Alquiler', 50000, undefined], ['Zapatillas', 6000, 'Visa']]);
  assert.deepEqual(l.puntual.map((x) => [x.nombre, x.en]), [['Cena', 'Visa']]);
  assert.deepEqual(l.grupo.map((x) => [x.nombre, x.monto]), [['Visa', 16000]]);
});

test('lo guardado por mes: ahorros menos retiros, más los ajustes a mano valuados; los traspasos no cuentan', () => {
  const movimientos = [
    { tipo: 'ingreso', mes: '2026-08', monto: 0, cantidad: 50000, valor: 50000 },
    { tipo: 'ahorro', mes: '2026-09', monto: 10000, cantidad: 10000 },
    { tipo: 'retiro', mes: '2026-09', monto: 2500, cantidad: -2500 },
    { tipo: 'ahorro', mes: '2026-10', monto: 7000, cantidad: 700000 },
    { tipo: 'gasto', mes: '2026-10', monto: 0, cantidad: -3000, valor: -3000 },
    { tipo: 'traspaso', mes: '2026-10', monto: 0, cantidad: 5000 },
    { tipo: 'ahorro', mes: '2026-05', monto: 99999, cantidad: 99999 },
  ];
  assert.deepEqual(guardadoPorMes(movimientos, ['2026-08', '2026-09', '2026-10']), [50000, 7500, 4000]);
});

test('el ritmo de ahorro no cuenta el primer mes (la carga de golpe) ni el mes en curso', () => {
  const movimientos = [{ tipo: 'ingreso', mes: '2026-07' }, { tipo: 'ahorro', mes: '2026-08' }];
  const meses = ['2026-07', '2026-08', '2026-09', '2026-10'];
  assert.equal(ritmoDeAhorro(movimientos, meses, [500000, 10000, 20000, 90000]), 15000);
});

test('lo que sobra: sin acumular, ingreso menos gastos del mes; acumulando, el balance de fin de mes', () => {
  const datos = datosDemo(hoy);
  const meses = armarMeses(datos, hoy, 3);
  const suelto = sobraPorMes(datos, meses, false);
  const junto = sobraPorMes(datos, meses, true);
  assert.deepEqual(suelto.slice(0, 3), [null, null, null]);
  const nov = meses[4].resumen;
  assert.equal(suelto[4], nov.ingreso - nov.totalPendiente);
  assert.deepEqual(junto.slice(3), meses.slice(3).map((m) => m.balance));
  // Lo acumulado es lo que había más lo que sobra cada mes.
  assert.equal(junto[5], junto[4] + suelto[5]);
});

test('ahorro proyectado: cajón de hoy + lo que venís ahorrando por mes + el % del balance', () => {
  const r = ahorroProyectado([1000, -3000, 2000], 50000, 50, -200);
  assert.deepEqual(r.map((m) => m.total), [50300, 49600, 50400]);
  // Balance negativo: esa parte no suma; lo que venís ahorrando sí resta.
  assert.deepEqual(r[1], { total: 49600, porRitmo: -400, delBalance: 0, balance: -3000 });
});

test('ritmo reciente: promedio de los últimos meses, con negativos, sin el primer mes del cajón', () => {
  const movs = [{ tipo: 'ingreso', mes: '2026-09' }, { tipo: 'ahorro', mes: '2026-11' }];
  const meses = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  const r = ritmoReciente(movs, meses, [0, 900000, 0, 6000, -9000]);
  assert.deepEqual(r.meses.map((m) => m.mes), ['2026-10', '2026-11', '2026-12']);
  assert.equal(r.promedio, -1000);
  assert.deepEqual(ritmoReciente([], meses, [0, 0, 0, 0, 0]), { promedio: 0, meses: [] });
});

test('ahorro histórico: lo que valía el cajón al cierre de cada mes pasado', () => {
  // Entró 30000 hace dos meses, 5000 el mes pasado y 2000 en este: hoy hay 37000.
  assert.deepEqual(ahorroHistorico([30000, 5000, 2000], 37000), [30000, 35000]);
  assert.deepEqual(ahorroHistorico([], 0), []);
});

test('para adelante se miran 3 meses aunque para atrás sean 12', () => {
  const datos = { perfil: { saldo: 0 }, gastos: [], estados: [], usos: [] };
  const meses = armarMeses(datos, new Date('2026-12-24T12:00:00'), 12, [], 3);
  assert.deepEqual(meses.filter((m) => !m.pasado).map((m) => m.mes), ['2026-12', '2027-01', '2027-02', '2027-03']);
});

// En qué se te va la plata (Fede, 30/12/2026)
const visa = { tipo: 'grupo', nombre: 'Visa', emoji: '💳', monto: 1000, items: [{ nombre: 'Cena', emoji: '🍺', monto: 300 }, { nombre: 'Remera', emoji: '👕', monto: 200 }] };

test('los grupos se abren: cada compra va a su categoría y lo que falta queda en el grupo', () => {
  const ls = lineasSueltas([visa, { nombre: 'Alquiler', emoji: '🏠', monto: 400 }]);
  assert.deepEqual(ls.map((l) => [l.nombre, l.monto, l.en]), [['Cena', 300, 'Visa'], ['Remera', 200, 'Visa'], ['Visa', 500, undefined], ['Alquiler', 400, undefined]]);
  assert.deepEqual(porCategoria(ls).map((c) => [c.cat.id, c.monto]), [['finanzas', 500], ['casa', 400], ['ocio', 300], ['ropa', 200]]);
});

test('series por categoría alineadas con los meses y la lectura del mes', () => {
  const meses = [
    { mes: '2026-10', gastos: [{ nombre: 'Alquiler', emoji: '🏠', monto: 400 }, { nombre: 'Regalo', emoji: '🦄', monto: 100 }] },
    { mes: '2026-11', gastos: [{ nombre: 'Alquiler', emoji: '🏠', monto: 400 }, { nombre: 'Regalo', emoji: '🦄', monto: 100 }] },
    { mes: '2026-12', gastos: [{ nombre: 'Alquiler', emoji: '🏠', monto: 400 }, { nombre: 'Regalos', emoji: '🦄', monto: 900 }] },
  ];
  const series = seriesPorCategoria(meses);
  assert.deepEqual(series.map((s) => [s.cat.id, s.valores]), [['casa', [400, 400, 400]], ['otros', [100, 100, 900]]]);
  const l = lecturaDelMes(meses, series, 2);
  assert.equal(l.total, 1300);
  assert.equal(l.promedio, 500);
  assert.equal(l.vsPromedio, 160);
  assert.equal(l.pesada.cat.id, 'otros');
  assert.deepEqual([l.subio.cat.id, l.subio.dif], ['otros', 800]);
  // Con Otros apagado, diciembre es como siempre.
  const sinOtros = lecturaDelMes(meses, series.filter((s) => s.cat.id !== 'otros'), 2);
  assert.equal(sinOtros.vsPromedio, 0);
  assert.equal(sinOtros.subio, null);
});

test('el detalle de una categoría lista sus gastos de mayor a menor', () => {
  cambiarIdioma('es');
  const html = detalleCategoria(categoriaDe('🦄'), [{ nombre: 'Peaje', monto: 100 }, { nombre: 'Regalos', monto: 900 }], { total: 2000, promedio: 100, mes: 'diciembre' });
  assert.ok(html.indexOf('Regalos') < html.indexOf('Peaje'));
  assert.match(html, /el 50% de lo que gastaste/);
  assert.match(html, /▲ 900%/);
});

test('el resumen para Mona trae cada mes con sus categorías y gastos', () => {
  cambiarIdioma('es');
  const meses = [
    { mes: '2026-11', total: 500, gastos: [{ nombre: 'Alquiler', emoji: '🏠', monto: 400 }, { nombre: 'Regalo', emoji: '🦄', monto: 100 }] },
    { mes: '2026-12', total: 1300, gastos: [visa] },
  ];
  const r = resumenParaMona(meses, '2026-12');
  assert.match(r, /Noviembre[^\n]*\[cerrado\]/i);
  assert.match(r, /\[mes actual, lo anotado\]/);
  assert.match(r, /Cena/);
  assert.ok(r.length <= 6000);
});
