import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estadoParaMona } from './estado-mona.js';

const hoy = new Date(2026, 11, 30);
const plata = (c) => `$${(c / 100).toLocaleString('es-AR')}`;
const nombreMes = (m) => m;

test('Mona ve los mismos números que la pantalla: saldo, por gastar, lo que sobra y lo que queda de la reserva', () => {
  const datos = {
    perfil: { saldo: 950000_00, ingresoMensual: { monto: 1200000_00, diaCobro: 5 }, ingresoCobradoMes: '2026-12' },
    gastos: [
      { id: 'alquiler', nombre: 'Alquiler', emoji: '🏠', tipo: 'fijo', monto: 450000_00, mesInicio: '2026-12' },
      { id: 'super', nombre: 'Súper', emoji: '🛒', tipo: 'reserva', modoReserva: 'manual', monto: 300000_00, mesInicio: '2026-12' },
      { id: 'visa', nombre: 'Visa', emoji: '💳', tipo: 'grupo', tarjeta: 'visa', monto: 0, mesInicio: '2026-12' },
      { id: 'zapas', nombre: 'Zapatillas', tipo: 'puntual', monto: 90000_00, mesInicio: '2027-01', grupoId: 'visa' },
    ],
    estados: [{ gastoId: 'alquiler', mes: '2026-12', pagado: true }],
    usos: [{ gastoId: 'super', mes: '2026-12', monto: 25000_00 }],
  };
  const e = estadoParaMona(datos, hoy, '2026-12', {
    plata, nombreMes,
    principal: { nombre: 'Banco', saldo: 800000_00 },
    cuentas: [{ emoji: '💙', nombre: 'Mercado Pago', texto: '$150.000' }],
  });
  assert.match(e, /Saldo hoy, todo junto: \$950\.000\./);
  assert.match(e, /Banco \$800\.000; 💙 Mercado Pago \$150\.000/);
  assert.match(e, /nada por cobrar/);
  assert.match(e, /Por gastar en 2026-12 \(lo que falta pagar o usar\): \$275\.000\./);
  assert.match(e, /lo que sobra a fin de mes\): \$675\.000\./);
  assert.match(e, /🛒 Súper \(reserva\): \$300\.000, usado \$25\.000, quedan \$275\.000/);
  assert.match(e, /🏠 Alquiler \(fijo\): \$450\.000, pagado/);
  assert.match(e, /Próximos meses, estimado: 2027-01: sobra/);
});

test('un mes sin gastos lo dice', () => {
  const datos = { perfil: { saldo: 1000_00, ingresoMensual: null }, gastos: [], estados: [], usos: [] };
  const e = estadoParaMona(datos, hoy, '2026-12', { plata, nombreMes, principal: { nombre: 'Banco', saldo: 1000_00 }, cuentas: [] });
  assert.match(e, /No tiene gastos cargados/);
  assert.doesNotMatch(e, /Repartido en/);
});
