// Resumen de un mes (Fede, 30/12/2026): al tocar "Llevás gastado X este mes" o "Gastaste X
// en <mes>" se abre una hoja con lo gastado ese mes: cuánto por día, por categoría y cada
// gasto. Es como Métricas pero de un solo mes.
// Los montos salen de lo mismo que ya muestra la franja (el resumen del motor en el mes en
// curso, GET /historial en uno pasado), así el total de la hoja es el de la franja. De
// GET /movimientos se toma solo cuándo se pagó o usó cada cosa, para repartirlo por día.
import { diasDelMes } from './motor.js';
import { plata, nombreMes } from './formato.js';
import { locale, t } from './i18n.js';
import { categoriaDe, lineasSueltas, porCategoria } from './metricas.js';
import { svgMono } from './mono.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Las líneas del mes en curso con lo ya gastado como monto (lo mismo que suma
 * gastadoDelMes): lo pagado entero, de una reserva lo usado, de un grupo sin pagar lo pagado
 * de adentro. Lo que no tiene nada gastado no va.
 */
export function lineasGastadas(lineas = []) {
  const out = [];
  for (const l of lineas) {
    if (l.items) {
      const items = lineasGastadas(l.pagado ? l.items.map((i) => ({ ...i, pagado: true })) : l.items);
      const monto = l.pagado ? l.monto : items.reduce((s, i) => s + i.monto, 0);
      if (monto > 0) out.push({ ...l, monto, items });
      continue;
    }
    const monto = l.pagado ? l.monto : (l.usado ?? 0);
    if (monto > 0) out.push({ ...l, monto });
  }
  return out;
}

/** Día del mes (1 a 31) de una fecha ISO, en la hora del navegador; null si cae en otro mes. */
function diaEn(mes, iso) {
  if (!iso) return null;
  const f = new Date(iso);
  if (Number.isNaN(f.getTime())) return null;
  const m = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}`;
  if (m < mes) return 'antes';
  return m === mes ? f.getDate() : null;
}

/**
 * Reparte lo gastado del mes por día. Un pago va entero al día en que se pagó; una reserva,
 * cada uso a su día (lo que bajó con los días, repartido hasta ese día); lo de adentro de un grupo pagado sin pago propio, al día del grupo.
 * Lo que se pagó antes de que empezara el mes (pagar por adelantado) va en `antes`, y lo que
 * no tiene fecha (en un mes pasado, un fijo que no se marcó como pagado) en `sinDia`.
 */
export function porDia(lineas, movimientos, mes) {
  const pagos = new Map();
  const usos = new Map();
  for (const m of movimientos ?? []) {
    if (m.tipo === 'pago') pagos.set(m.gastoId, m.fecha);
    else usos.set(m.gastoId, [...(usos.get(m.gastoId) ?? []), m]);
  }
  const dias = Array.from({ length: diasDelMes(mes) }, (_, i) => ({ dia: i + 1, total: 0, gastos: [] }));
  const r = { dias, antes: { total: 0, gastos: [] }, sinDia: { total: 0, gastos: [] } };
  const poner = (dia, l, monto, en) => {
    if (monto <= 0) return 0;
    const caja = dia === 'antes' ? r.antes : typeof dia === 'number' ? dias[dia - 1] : r.sinDia;
    caja.total += monto;
    const previo = caja.gastos.find((g) => g.gastoId === l.gastoId);
    if (previo) previo.monto += monto;
    else caja.gastos.push({ gastoId: l.gastoId, nombre: l.nombre, emoji: l.emoji, monto, en });
    return monto;
  };
  const repartir = (l, fechaGrupo, en) => {
    let puesto = 0;
    if (l.items?.length) {
      const fecha = pagos.get(l.gastoId) ?? fechaGrupo;
      for (const i of l.items) puesto += repartir({ ...i, emoji: i.emoji || l.emoji }, fecha, l.nombre);
      return puesto + poner(diaEn(mes, fecha), l, l.monto - puesto, en);
    }
    const fecha = pagos.get(l.gastoId);
    if (fecha) return poner(diaEn(mes, fecha), l, l.monto, en);
    for (const u of usos.get(l.gastoId) ?? []) {
      const monto = Math.min(u.monto, l.monto - puesto);
      const dia = diaEn(mes, u.fecha);
      // Lo que bajó con los días hasta pasar a "cargo cada uso" se reparte del 1 a ese día.
      if (u.porDias && typeof dia === 'number') {
        for (let i = 1; i <= dia; i++) puesto += poner(i, l, Math.floor((monto * i) / dia) - Math.floor((monto * (i - 1)) / dia), en);
      } else puesto += poner(dia, l, monto, en);
    }
    return puesto + poner(diaEn(mes, fechaGrupo), l, l.monto - puesto, en);
  };
  for (const l of lineas) repartir(l, null);
  for (const c of [...dias, r.antes, r.sinDia]) c.gastos.sort((a, b) => b.monto - a.monto);
  return r;
}

/**
 * Para las categorías se abren los grupos (lo de la Visa se reparte entre súper, ropa, salidas)
 * y lo que el grupo tiene de más sin cargar queda en la categoría del grupo.
 */
export function abiertos(lineas) {
  // El mismo criterio que Métricas, así una categoría suma igual en los dos lados.
  return lineasSueltas(lineas);
}

const nombreDia = (mes, dia) =>
  new Date(Number(mes.slice(0, 4)), Number(mes.slice(5)) - 1, dia).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric' });

/**
 * Pinta el resumen en `caja`. `lineas` son las del mes con lo gastado como monto;
 * `movimientos` puede ser null mientras se busca (o si falló: entonces no hay por día).
 * `hoy` es el día del mes en curso (null en un mes pasado).
 */
export function pintarResumenMes(caja, { mes, lineas, movimientos, hoy, cargando }) {
  const total = lineas.reduce((s, l) => s + l.monto, 0);
  const sueltos = abiertos(lineas);
  const cats = porCategoria(sueltos);
  const pct = (m) => (total ? Math.round((m / total) * 100) : 0);
  const mesNombre = nombreMes(mes);
  const diasContados = hoy ?? diasDelMes(mes);

  if (!total) {
    caja.innerHTML = `
      <div class="rm-mona"><div class="mono-chico">${svgMono('feliz')}</div><p>${hoy ? t('Todavía no gastaste nada este mes. ¡Así me gusta! 🍌') : t('No hay gastos en {mes}.', { mes: mesNombre })}</p></div>`;
    return;
  }

  const d = movimientos ? porDia(lineas, movimientos, mes) : null;
  let bloqueDias;
  if (cargando) bloqueDias = `<p class="ayuda">${t('Buscando qué día pagaste cada cosa… 🔎')}</p>`;
  else if (!d) bloqueDias = `<p class="ayuda">${t('No pude traer los días. Probá de nuevo en un rato.')}</p>`;
  else {
    const max = Math.max(1, ...d.dias.map((x) => x.total));
    const barras = d.dias
      .map((x) => {
        const futuro = hoy && x.dia > hoy;
        const h = x.total ? Math.max(4, Math.round((x.total / max) * 100)) : 0;
        const etiqueta = x.dia === 1 || x.dia % 5 === 0 || x.dia === hoy ? x.dia : '';
        return `<button type="button" class="rm-dia${futuro ? ' futuro' : ''}${x.dia === hoy ? ' hoy' : ''}" data-dia="${x.dia}" ${x.total ? '' : 'disabled'} aria-label="${esc(`${nombreDia(mes, x.dia)}: ${plata(x.total)}`)}"><span class="rm-columna"><i style="height:${h}%"></i></span><small>${etiqueta}</small></button>`;
      })
      .join('');
    const conGasto = d.dias.filter((x) => x.total > 0);
    const pico = conGasto.reduce((a, b) => (b.total > a.total ? b : a), conGasto[0]);
    const extras = [
      d.antes.total ? `<li data-dia="antes" role="button" tabindex="0"><span>⏪ ${t('Pagado antes de que empiece el mes')}</span><b>${plata(d.antes.total)}</b></li>` : '',
      d.sinDia.total ? `<li data-dia="sin" role="button" tabindex="0"><span>🗓️ ${t('Sin día (no lo marcaste como pagado)')}</span><b>${plata(d.sinDia.total)}</b></li>` : '',
    ].join('');
    bloqueDias = `
      <div class="rm-barras" role="group" aria-label="${t('Gastos por día')}">${barras}</div>
      ${extras ? `<ul class="rm-extras">${extras}</ul>` : ''}
      <div class="rm-detalle-dia" id="rm-detalle-dia" aria-live="polite">${
        pico ? `<p class="ayuda">🐒 ${t('El día que más gastaste fue el {dia}: {monto}. Tocá una barra para ver qué fue.', { dia: pico.dia, monto: plata(pico.total) })}</p>` : `<p class="ayuda">${t('Tocá una barra para ver qué gastaste ese día.')}</p>`
      }</div>`;
  }

  const filasCat = cats
    .map(
      ({ cat, monto, gastos }) =>
        `<li><details><summary><span><i class="punto c-${cat.id}"></i>${cat.emoji} ${esc(t(cat.nombre))} <small>· ${gastos.length === 1 ? t('1 gasto') : t('{n} gastos', { n: gastos.length })}</small></span><b>${plata(monto)}</b><i class="c-${cat.id}" style="width:${pct(monto)}%"></i><small>${pct(monto)}%</small></summary>
          <ul class="rm-lista">${[...gastos].sort((a, b) => b.monto - a.monto).map(filaGasto).join('')}</ul></details></li>`,
    )
    .join('');
  const todos = [...sueltos].sort((a, b) => b.monto - a.monto);

  caja.innerHTML = `
    <div class="rm-total">
      <div class="mono-chico">${svgMono('feliz')}</div>
      <div>
      <p class="etiqueta">${hoy ? t('Llevás gastado') : t('Gastaste')}</p>
      <p class="monto-grande menos" data-contar="${total}">${plata(total)}</p>
      <p class="ayuda">${t(sueltos.length === 1 ? '1 gasto' : '{n} gastos', { n: sueltos.length })} · ${t('{monto} por día en promedio', { monto: plata(Math.round(total / diasContados)) })}</p>
      ${cats[0] ? `<p class="frase">🐒 ${t('Donde más se te va: {cat} ({pct}%).', { cat: `${cats[0].cat.emoji} ${esc(t(cats[0].cat.nombre))}`, pct: pct(cats[0].monto) })}</p>` : ''}
      </div>
    </div>
    <section class="rm-bloque">
      <h4>${t('Por día')}</h4>
      ${bloqueDias}
    </section>
    <section class="rm-bloque">
      <h4>${t('Por categoría')}</h4>
      <ul class="top-gastos categorias rm-categorias">${filasCat}</ul>
      <p class="ayuda">${t('Tocá una categoría para ver sus gastos.')}</p>
    </section>
    <section class="rm-bloque">
      <h4>${t('Todos los gastos')}</h4>
      <ul class="rm-lista">${todos.map(filaGasto).join('')}</ul>
    </section>`;

  if (!d) return;
  const detalle = caja.querySelector('#rm-detalle-dia');
  const elegir = (clave) => {
    const c = clave === 'antes' ? d.antes : clave === 'sin' ? d.sinDia : d.dias[Number(clave) - 1];
    const titulo = clave === 'antes' ? t('Pagado antes de que empiece el mes') : clave === 'sin' ? t('Sin día') : nombreDia(mes, Number(clave));
    caja.querySelectorAll('[data-dia]').forEach((b) => b.classList.toggle('elegido', b.dataset.dia === String(clave)));
    detalle.innerHTML = `<p class="rm-dia-titulo"><b>${esc(titulo[0].toUpperCase() + titulo.slice(1))}</b><b class="menos">${plata(c.total)}</b></p><ul class="rm-lista">${c.gastos.map(filaGasto).join('')}</ul>`;
    // Mona salta cada vez que se elige un día.
    caja.querySelector('.rm-total .mono-chico')?.animate([{ transform: 'none' }, { transform: 'translateY(-10px) rotate(-6deg)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
    detalle.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' });
  };
  caja.querySelectorAll('[data-dia]').forEach((b) => {
    b.addEventListener('click', () => elegir(b.dataset.dia));
    b.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), elegir(b.dataset.dia)));
  });
  // Las barras crecen desde abajo, una detrás de otra.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    caja.querySelectorAll('.rm-columna i').forEach((i, n) =>
      i.animate([{ transform: 'scaleY(0)' }, { transform: 'none' }], { duration: 380, delay: n * 12, easing: 'cubic-bezier(.3,1.4,.5,1)', fill: 'backwards' }),
    );
  }
}

function filaGasto(l) {
  const emoji = l.emoji || categoriaDe(l.emoji).emoji;
  return `<li><span>${esc(emoji)} ${esc(l.nombre)}${l.en ? ` <small>${t('en {grupo}', { grupo: esc(l.en) })}</small>` : ''}</span><b>${plata(l.monto)}</b></li>`;
}
