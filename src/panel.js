// Panel de uso (Fede, 31/12/2026): solo lo ve Fede (el back responde 404 a cualquier otro).
// Usuarios, qué usan, Mona y su costo, y cómo anda la API. Es de Fede, va solo en castellano.
import { svgMono } from './mono.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (n) => Number(n ?? 0).toLocaleString('es-AR');
export const usd = (n) => {
  const v = Number(n ?? 0);
  return `US$ ${v.toLocaleString('es-AR', { minimumFractionDigits: v && v < 0.1 ? 4 : 2, maximumFractionDigits: v && v < 0.1 ? 4 : 2 })}`;
};
export const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
/** "2026-12-31" → "31/12". */
export const diaCorto = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '—');

const NOMBRES_AREA = {
  datos: '🏠 Abrir la app',
  gastos: '📝 Gastos',
  pagar: '✅ Pagar',
  usos: '🫙 Usos de reserva',
  cajon: '🍌 Cajón',
  cuentas: '👛 Cuentas',
  ingresos: '💰 Ingresos extra',
  perfil: '⚙️ Perfil',
  asistente: '🐒 Mona',
  historial: '📊 Métricas',
  movimientos: '📅 Resumen del mes',
  premium: '⭐ Premium',
  comentarios: '💡 Comentarios',
  meses: '🗓️ Meses',
  proyeccion: '🔮 Proyección',
  auth: '🔑 Entrar',
};
export const nombreArea = (a) => NOMBRES_AREA[a] ?? a;

/** Barras verticales simples (divs), una por día u hora. */
function barras(serie, valor, etiqueta, { clase = '', formato = num } = {}) {
  const max = Math.max(1, ...serie.map(valor));
  return `<div class="pn-barras ${clase}" role="img" aria-label="${esc(etiqueta)}">${serie
    .map((x) => {
      const v = valor(x);
      return `<span style="--h:${Math.round((v / max) * 100)}%" title="${esc(`${x.dia ? diaCorto(x.dia) : x.hora?.slice(11) + ' h'}: ${formato(v)}`)}"></span>`;
    })
    .join('')}</div>`;
}

const dato = (valor, texto, extra = '') => `<div class="pn-dato"><b>${valor}</b><span>${texto}</span>${extra ? `<small>${extra}</small>` : ''}</div>`;

export function animoPanel(p) {
  if (!p.salud.base) return 'panico';
  if (p.salud.semana.errores > 0 && p.salud.semana.errores / Math.max(1, p.salud.semana.pedidos) > 0.02) return 'nervioso';
  return p.usuarios.activos.hoy > 0 ? 'rico' : 'feliz';
}

export function frasePanel(p) {
  if (!p.salud.base) return 'La API no llega a la base. Mirá DigitalOcean.';
  const a = p.usuarios.activos.hoy;
  if (a === 0) return 'Hoy todavía no entró nadie. ¡Tranqui, recién arranca!';
  return a === 1 ? 'Hoy entró 1 persona.' : `Hoy entraron ${a} personas.`;
}

export function pintarPanel(el, p) {
  const u = p.usuarios;
  const m = p.mona;
  const s = p.salud;
  const ret = u.retencion;
  const tipos = p.uso.gastosPorTipo ?? {};
  const errRate = pct(s.semana.errores, s.semana.pedidos);
  el.innerHTML = `
  <section class="pm-hero hero-gastos pn-hero">
    <div class="mono-chico">${svgMono(animoPanel(p))}</div>
    <div><small>Usuarios</small><b>${num(u.total)}</b><span>${esc(frasePanel(p))}</span></div>
  </section>

  <section class="pm-tarjeta">
    <h4>👥 Usuarios</h4>
    <div class="pn-datos">
      ${dato(num(u.activos.hoy), 'activos hoy')}
      ${dato(num(u.activos.semana), 'en 7 días')}
      ${dato(num(u.activos.mes), 'en 30 días')}
      ${dato(num(u.nuevos.hoy), 'nuevos hoy')}
      ${dato(num(u.nuevos.semana), 'nuevos en 7 días')}
      ${dato(num(u.nuevos.mes), 'nuevos en 30 días')}
    </div>
    <p class="ayuda">Activos por día (30 días)</p>
    ${barras(u.porDia, (d) => d.activos, 'Activos por día')}
    <p class="ayuda">Nuevos por día</p>
    ${barras(u.porDia, (d) => d.nuevos, 'Nuevos por día', { clase: 'banana' })}
    <div class="pn-datos">
      ${dato(ret.base ? pct(ret.volvieron, ret.base) : '—', 'vuelven después de la 1ª semana', ret.base ? `${ret.volvieron} de ${ret.base}` : 'nadie tiene 7 días todavía')}
      ${dato(num(u.conGoogle), 'entran con Google')}
      ${dato(num(u.premiumPago), 'pagan Premium', `${num(u.premiumPrueba)} con la prueba`)}
    </div>
  </section>

  <section class="pm-tarjeta">
    <h4>🧭 Qué usan (últimos 7 días)</h4>
    ${
      p.uso.areasSemana.length
        ? `<ul class="pn-lista">${p.uso.areasSemana
            .map((a) => `<li><span>${esc(nombreArea(a.area))}</span><b>${num(a.personas)} ${a.personas === 1 ? 'persona' : 'personas'}</b><small>${num(a.pedidos)} ${a.pedidos === 1 ? 'vez' : 'veces'}</small></li>`)
            .join('')}</ul>`
        : '<p class="ayuda">Se empieza a contar desde hoy: en unos días vas a ver qué partes usa la gente.</p>'
    }
    <div class="pn-datos">
      ${dato(num((tipos.puntual ?? 0) + (tipos.fijo ?? 0) + (tipos.reserva ?? 0) + (tipos.grupo ?? 0)), 'gastos cargados', `${num(tipos.fijo)} fijos · ${num(tipos.puntual)} puntuales · ${num(tipos.reserva)} reservas · ${num(p.uso.tarjetas)} tarjetas`)}
      ${dato(num(p.uso.ultimos30.gastosNuevos), 'gastos nuevos', 'en 30 días')}
      ${dato(num(p.uso.ultimos30.pagos), 'pagos marcados', 'en 30 días')}
      ${dato(num(p.uso.ultimos30.usosReserva), 'usos de reserva', 'en 30 días')}
      ${dato(num(p.uso.ultimos30.movimientosCajon), 'movimientos del cajón', `${num(p.uso.bolsillos)} bolsillos`)}
      ${dato(num(p.uso.comentariosNuevos), 'comentarios sin leer')}
    </div>
  </section>

  <section class="pm-tarjeta">
    <h4>🐒 Mona</h4>
    <div class="pn-credito">
      <div><b>${usd(m.credito.quedaUsd)}</b><span>quedan de ${usd(m.credito.cargadoUsd)} (desde el ${diaCorto(m.credito.desde)})</span></div>
      <div class="frasco"><span style="width:${Math.min(100, Math.round((m.credito.gastadoUsd / Math.max(0.01, m.credito.cargadoUsd)) * 100))}%"></span></div>
      <small>Gastado ${usd(m.credito.gastadoUsd)} en ${num(m.credito.mensajes)} mensajes de ${num(m.credito.personas)} ${m.credito.personas === 1 ? 'persona' : 'personas'}${m.credito.mensajes ? ` · ${usd(m.credito.gastadoUsd / m.credito.mensajes)} por mensaje` : ''}. Es una estimación con los tokens; el saldo exacto está en la consola de Anthropic.</small>
    </div>
    <p class="ayuda">Mensajes por día (30 días)</p>
    ${barras(m.porDia, (d) => d.mensajes, 'Mensajes a Mona por día', { clase: 'selva' })}
    <div class="pn-datos">
      ${dato(num(m.porDia.at(-1)?.mensajes), 'mensajes hoy', usd(m.porDia.at(-1)?.costoUsd))}
      ${dato(num(m.porDia.reduce((a, d) => a + d.mensajes, 0)), 'en 30 días', usd(m.porDia.reduce((a, d) => a + d.costoUsd, 0)))}
      ${dato(usd(m.topeDiarioUsd), 'tope por día')}
    </div>
  </section>

  <section class="pm-tarjeta">
    <h4>${s.base ? '💚' : '🔴'} Cómo anda</h4>
    <div class="pn-datos">
      ${dato(s.base ? 'Bien' : 'Sin base', 'base de datos')}
      ${dato(errRate, 'pedidos con error', `${num(s.semana.errores)} de ${num(s.semana.pedidos)} en 7 días`)}
      ${dato(`${num(s.semana.msPromedio)} ms`, 'demora promedio', `${num(s.semana.lentos)} lentos (+1,5 s) · máx ${num(s.semana.maxMs)} ms`)}
      ${dato(hace(s.proceso.minutosArriba), 'arriba sin reiniciar', `${num(s.arranques.length)} arranques en 7 días · ${num(s.proceso.memoriaMb)} MB`)}
    </div>
    ${s.horas.length ? `<p class="ayuda">Pedidos por hora (24 h)</p>${barras(s.horas, (h) => h.pedidos, 'Pedidos por hora')}` : ''}
    ${s.horas.some((h) => h.errores) ? `<p class="ayuda">Errores por hora</p>${barras(s.horas, (h) => h.errores, 'Errores por hora', { clase: 'rojo' })}` : ''}
    ${
      s.errores.length
        ? `<details class="pn-errores"><summary>Últimos errores (${s.errores.length})</summary><ul>${s.errores
            .map((e) => `<li><b>${esc(e.metodo)} ${esc(e.ruta)}</b> · ${e.estado} · ${new Date(e.fecha).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}<br><small>${esc(e.mensaje)}</small></li>`)
            .join('')}</ul></details>`
        : '<p class="ayuda">Sin errores 500 guardados. 🎉</p>'
    }
    <p class="ayuda">Si la web se cae te llega un mail: GitHub te avisa cuando no contesta (mira cada 10 min) y la API te escribe si pierde la base o fallan muchos pedidos.</p>
  </section>

  <section class="pm-tarjeta">
    <h4>📋 Personas</h4>
    <ul class="pn-personas">${u.lista
      .map(
        (x) => `<li><div><b>${esc(x.nombre || x.email.split('@')[0])}</b>${x.premium ? ` <span class="pn-sello">${x.premium === 'pago' ? '⭐ paga' : '👑 prueba'}</span>` : ''}<small>${esc(x.email)}${x.google ? ' · Google' : ''}</small></div>
        <div class="pn-derecha"><b>${diaCorto(x.ultimoDia)}</b><small>${num(x.diasActivos)} ${x.diasActivos === 1 ? 'día' : 'días'} · ${num(x.gastos)} ${x.gastos === 1 ? 'gasto' : 'gastos'} · alta ${diaCorto(x.alta)}</small></div></li>`,
      )
      .join('')}</ul>
  </section>
  <p class="ayuda pn-pie">Actualizado ${new Date(p.generado).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}. Los días activos salen de lo que cada persona cargó o tocó; lo de qué partes usa y la salud se cuenta desde el 31/12.</p>`;
}

/** 95 → "1 h 35 min", 3000 → "2 días". */
export function hace(min) {
  if (min < 60) return `${min} min`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} h ${min % 60} min`;
  return `${Math.floor(min / 1440)} días`;
}
