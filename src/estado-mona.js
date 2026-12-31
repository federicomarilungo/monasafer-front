// Lo que Mona sabe de cómo está la persona hoy (Fede, 31/12/2026: "preguntarle algo sobre tus
// gastos"). Se arma con el mismo motor que pinta la pantalla, así Mona contesta con los números
// que la persona ve (saldo de todas las cuentas, por gastar, lo que sobra, lo que queda de cada
// reserva) y no los recalcula por su cuenta. Va al back como `estado` en POST /asistente.
// Es texto para Mona, no para la persona: queda en castellano aunque la app esté en inglés.

import { resumenDelMes, sumarMeses } from './motor.js';
import { gastadoDelMes } from './gastado.js';

/**
 * `f`: `{plata, nombreMes, principal: {nombre, saldo}, cuentas: [{emoji, nombre, moneda, saldo, texto}]}`
 * (`texto` de cada cuenta: su saldo ya formateado en su moneda).
 */
export function estadoParaMona(d, hoy, mes, f) {
  const r = resumenDelMes(d, hoy, mes);
  if (!r) return '';
  const { plata } = f;
  const mesTxt = f.nombreMes(mes);
  const porId = new Map(d.gastos.map((g) => [g.id, g]));
  const out = [];
  out.push(`Saldo hoy, todo junto: ${plata(r.inicio)}.`);
  if (f.cuentas.length)
    out.push(`Repartido en: ${f.principal.nombre} ${plata(f.principal.saldo)}; ${f.cuentas.map((c) => `${c.emoji} ${c.nombre} ${c.texto}`).join('; ')}.`);
  out.push(r.ingreso > 0 ? `Ingreso de ${mesTxt} que falta cobrar: ${plata(r.ingreso)}.` : `Ingreso de ${mesTxt}: nada por cobrar (ya cobrado o sin ingreso).`);
  out.push(`Por gastar en ${mesTxt} (lo que falta pagar o usar): ${plata(r.totalPendiente)}.`);
  out.push(`Balance de ${mesTxt} (lo que sobra a fin de mes): ${plata(r.balance)}.`);
  out.push(`Llevás gastado en ${mesTxt}: ${plata(gastadoDelMes(r.gastos))}.`);
  if (r.gastos.length) {
    out.push(`Gastos de ${mesTxt}:`);
    for (const l of r.gastos) out.push(`- ${linea(l, porId, plata)}`);
  } else out.push(`No tiene gastos cargados en ${mesTxt}.`);
  // Los dos que siguen, estimados, para "¿llego en enero?".
  const futuros = [1, 2]
    .map((n) => resumenDelMes(d, hoy, sumarMeses(mes, n)))
    .filter(Boolean)
    .map((x) => `${f.nombreMes(x.mes)}: sobra ${plata(x.balance)} (gastos ${plata(x.gastos.reduce((s, l) => s + l.monto, 0))}, ingreso ${plata(x.ingreso)})`);
  if (futuros.length) out.push(`Próximos meses, estimado: ${futuros.join('; ')}.`);
  return out.join('\n');
}

function linea(l, porId, plata) {
  const g = porId.get(l.gastoId);
  const nombre = `${g?.emoji ?? ''} ${l.nombre}`.trim();
  if (l.tipo === 'reserva') {
    const usado = l.usado ?? 0;
    // Una reserva que baja con los días: lo que falta es su pendiente; a mano, monto − usado.
    const queda = g?.modoReserva === 'manual' ? l.monto - usado : l.pendiente;
    return `${nombre} (reserva${g?.modoReserva === 'manual' ? '' : ', baja sola con los días'}): ${plata(l.monto)}, usado ${plata(usado)}, quedan ${plata(queda)}`;
  }
  if (l.tipo === 'grupo') {
    const tipo = g?.tarjeta ? `tarjeta ${g.tarjeta}` : 'grupo';
    const items = (l.items ?? []).map((i) => `${i.nombre} ${plata(i.monto)}`).join(', ');
    return `${nombre} (${tipo}): ${plata(l.monto)}, ${l.pagado ? 'pagado' : `falta pagar ${plata(l.pendiente)}`}${items ? `; adentro: ${items}` : ''}`;
  }
  return `${nombre} (${l.tipo}): ${plata(l.monto)}, ${l.pagado ? 'pagado' : 'sin pagar'}`;
}
