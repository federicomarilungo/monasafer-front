// Datos de ejemplo para ver la app sin back ni login (hasta B2/B6).
import { mesDe, sumarMeses } from './motor.js';

const USD = (n) => Math.round(n * 100);

export function datosDemo(hoy = new Date()) {
  const mes = mesDe(hoy);
  return {
    perfil: { saldo: USD(1450), ingresoMensual: { monto: USD(1200), diaCobro: 1 }, ingresoCobradoMes: mes },
    gastos: [
      { id: 'alq', nombre: 'Alquiler', emoji: '🏠', monto: USD(500), tipo: 'fijo', mesInicio: sumarMeses(mes, -6) },
      // Una tarjeta (Fede, 2/11 y 4/11): la Visa, con lo que se pagó con ella adentro.
      { id: 'visa', nombre: 'Visa', emoji: '💳', monto: USD(150), tipo: 'grupo', mesInicio: sumarMeses(mes, -2), mesFin: null, tarjeta: 'visa' },
      { id: 'zap', nombre: 'Zapatillas en cuotas', emoji: '👟', monto: USD(60), tipo: 'fijo', mesInicio: sumarMeses(mes, -2), mesFin: sumarMeses(mes, 2), grupoId: 'visa' },
      { id: 'cen', nombre: 'Cena con amigos', emoji: '🍔', monto: USD(70), tipo: 'puntual', mesInicio: mes, grupoId: 'visa' },
      { id: 'nfx', nombre: 'Netflix', emoji: '📺', monto: USD(12), tipo: 'fijo', mesInicio: sumarMeses(mes, -6), grupoId: 'visa' },
      { id: 'int', nombre: 'Internet', emoji: '📶', monto: USD(30), tipo: 'fijo', mesInicio: sumarMeses(mes, -12) },
      { id: 'cum', nombre: 'Regalo cumple Juli', emoji: '🎁', monto: USD(45), tipo: 'puntual', mesInicio: mes },
      { id: 'tra', nombre: 'Transporte', emoji: '🚌', monto: USD(200), tipo: 'reserva', mesInicio: sumarMeses(mes, -3), recurrente: true, modoReserva: 'proporcional' },
      { id: 'sup', nombre: 'Súper', emoji: '🛒', monto: USD(350), tipo: 'reserva', mesInicio: sumarMeses(mes, -3), recurrente: true, modoReserva: 'manual' },
    ],
    estados: [{ gastoId: 'alq', mes, pagado: true }],
    usos: [
      { gastoId: 'sup', mes, monto: USD(120) },
      // El mes pasado el súper se pasó de lo reservado.
      { gastoId: 'sup', mes: sumarMeses(mes, -1), monto: USD(412) },
    ],
  };
}

/**
 * Cuándo se pagó o usó cada cosa en la demo (para el resumen por día del mes): un día
 * inventado pero fijo para cada gasto, hasta hoy en el mes en curso.
 */
export function movimientosDemo(datos, mes, hoy = new Date()) {
  const actual = mesDe(hoy);
  const [a, m] = mes.split('-').map(Number);
  const tope = mes === actual ? hoy.getDate() : new Date(a, m, 0).getDate();
  const dia = (texto) => ([...texto].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) % tope) + 1;
  const fecha = (texto) => new Date(a, m - 1, dia(texto), 12).toISOString();
  return [
    ...datos.estados.filter((e) => e.mes === mes && e.pagado).map((e) => ({ tipo: 'pago', gastoId: e.gastoId, fecha: fecha(e.gastoId), monto: 0 })),
    ...datos.usos.filter((u) => u.mes === mes).map((u, i) => ({ tipo: 'uso', gastoId: u.gastoId, fecha: u.fecha ?? fecha(`${u.gastoId}${i}`), monto: u.monto, ...(u.porDias ? { porDias: true } : {}) })),
  ];
}
