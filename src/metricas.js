// Métricas (S2), en pantalla completa y partidas en dos: Gastos y Ahorros (Fede, 23/10/2026:
// "cuando uno ve métricas quiere tener espacio"). En el celular se pasa de una a otra con
// pestañas; en la PC van una al lado de la otra.
// Normales: 3 meses para atrás y para adelante. Premium: 12 para atrás (para adelante
// siempre 3, Fede 29/12/2026: más lejos es adivinar), el gráfico de una
// categoría elegida, números destacados, los gastos más grandes y el ritmo del cajón.
// Lo que viene sale del motor; lo pasado, de GET /historial (en la demo, del mismo
// historial() del motor); lo guardado, de los movimientos del cajón.
import { historial as historialLocal, mesDe, partirBalance, proyectar, sumarMeses } from './motor.js';
import { plata, nombreMes } from './formato.js';
import { locale, t } from './i18n.js';
import { animoPara, svgMono } from './mono.js';

export const MESES_NORMAL = 3;
export const MESES_PREMIUM = 12;
// Para adelante se proyectan siempre 3 meses, con premium o sin (Fede, 29/12/2026).
export const MESES_ADELANTE = 3;
// Qué parte de lo que sobra cada mes se supone que va al cajón, si la persona no la cambió.
export const PCT_AHORRO = 50;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const corto = (m) => nombreMes(m).slice(0, 3) + (m.endsWith('-01') ? ` ${m.slice(2, 4)}` : '');

// No hay campo de categoría: sale del ícono que se elige (o que Mona adivina) al cargar el gasto.
const CATEGORIAS = [
  { id: 'casa', emoji: '🏠', nombre: 'Casa', iconos: ['🏠', '🛠️'] },
  { id: 'comida', emoji: '🛒', nombre: 'Súper y comida', iconos: ['🛒', '🍔', '☕', '🍌'] },
  { id: 'transporte', emoji: '🚌', nombre: 'Transporte', iconos: ['🚌', '⛽', '🚗'] },
  { id: 'servicios', emoji: '⚡', nombre: 'Servicios', iconos: ['⚡', '💧', '🔥', '📶', '📱', '📺'] },
  { id: 'finanzas', emoji: '💳', nombre: 'Tarjetas y bancos', iconos: ['💳', '🏦', '🧾'] },
  { id: 'ropa', emoji: '👕', nombre: 'Ropa', iconos: ['👟', '👕'] },
  { id: 'salud', emoji: '💊', nombre: 'Salud y cuidado', iconos: ['💊', '🏋️', '💇'] },
  { id: 'educacion', emoji: '🎓', nombre: 'Educación', iconos: ['🎓', '📚'] },
  { id: 'familia', emoji: '🐶', nombre: 'Familia y mascotas', iconos: ['🐶', '👶'] },
  { id: 'ocio', emoji: '🎉', nombre: 'Salidas y ocio', iconos: ['🍺', '🎁', '🎉', '🎬', '🎮', '🎵'] },
  { id: 'viajes', emoji: '✈️', nombre: 'Viajes', iconos: ['✈️', '🏖️'] },
];
const OTROS = { id: 'otros', emoji: '💸', nombre: 'Otros', iconos: [] };
const limpio = (e) => String(e ?? '').replace(/️/g, '');

export function categoriaDe(emoji) {
  const e = limpio(emoji);
  return CATEGORIAS.find((c) => c.iconos.some((i) => limpio(i) === e)) ?? OTROS;
}

/** Suma de un mes por categoría, de mayor a menor. */
export function porCategoria(gastos) {
  const mapa = new Map();
  for (const l of gastos) {
    const c = categoriaDe(l.emoji);
    const fila = mapa.get(c.id) ?? { cat: c, monto: 0, gastos: [] };
    fila.monto += l.monto;
    fila.gastos.push(l);
    mapa.set(c.id, fila);
  }
  return [...mapa.values()].sort((a, b) => b.monto - a.monto);
}

/**
 * Las líneas de un mes con los grupos abiertos (Fede, 30/12/2026): lo de adentro de la Visa
 * va a su propia categoría y lo estimado que falta cargar queda con el grupo. Así "Tarjetas"
 * no se traga todo y se ve en qué se fue la plata.
 */
export function lineasSueltas(gastos) {
  const r = [];
  for (const l of gastos) {
    if (l.tipo === 'grupo' || l.items) {
      const items = (l.items ?? []).filter((i) => i.monto > 0);
      for (const i of items) r.push({ ...i, emoji: i.emoji || l.emoji, en: l.nombre });
      const falta = l.monto - items.reduce((s, i) => s + i.monto, 0);
      if (falta > 0) r.push({ ...l, items: undefined, monto: falta, sinCargar: items.length > 0 });
    } else if (l.monto > 0) r.push(l);
  }
  return r;
}

/**
 * Cada categoría con lo que se gastó en cada mes (`valores`, alineado con `meses`), de la que
 * más pesa a la que menos en todo el período: el orden de las capas del gráfico y los chips.
 */
export function seriesPorCategoria(meses) {
  const porMes = meses.map((m) => porCategoria(lineasSueltas(m.gastos)));
  const mapa = new Map();
  porMes.forEach((cats, i) =>
    cats.forEach(({ cat, monto }) => {
      const s = mapa.get(cat.id) ?? { cat, valores: meses.map(() => 0), total: 0 };
      s.valores[i] = monto;
      s.total += monto;
      mapa.set(cat.id, s);
    }),
  );
  return [...mapa.values()].sort((a, b) => b.total - a.total);
}

/**
 * Qué decir del mes elegido: cuánto contra el promedio de los otros meses con gasto, qué
 * categoría pesó más y cuál subió más contra su propio promedio. Solo las categorías prendidas.
 */
export function lecturaDelMes(meses, series, i) {
  const total = series.reduce((s, x) => s + x.valores[i], 0);
  const otros = meses.map((_, j) => j).filter((j) => j !== i && series.some((x) => x.valores[j] > 0));
  const promedio = promedioDe(otros.map((j) => series.reduce((s, x) => s + x.valores[j], 0)));
  const vsPromedio = promedio ? Math.round(((total - promedio) / promedio) * 100) : null;
  const pesada = [...series].sort((a, b) => b.valores[i] - a.valores[i])[0];
  let subio = null;
  for (const x of series) {
    const prom = promedioDe(otros.map((j) => x.valores[j]));
    const dif = x.valores[i] - prom;
    if (otros.length && dif > 0 && (!subio || dif > subio.dif)) subio = { cat: x.cat, dif, promedio: prom };
  }
  return { total, promedio, vsPromedio, pesada: pesada?.valores[i] ? pesada : null, subio };
}

const nombreTipo = (l) => (l.tipo === 'fijo' ? 'fijo' : l.tipo === 'reserva' ? 'reserva' : l.tipo === 'grupo' ? 'por cargar' : 'de una vez');

/**
 * Lo que va adentro de una categoría en un mes (Fede, 30/12/2026): qué gastos fueron, con su
 * monto y su parte, y cómo viene la categoría contra su promedio. Lo usa Métricas al tocar una
 * categoría; sirve igual para el resumen de un solo mes.
 */
export function detalleCategoria(cat, lineas, { total, promedio = null, mes = '' } = {}) {
  const suma = lineas.reduce((s, l) => s + l.monto, 0);
  const ordenadas = [...lineas].sort((a, b) => b.monto - a.monto);
  const pct = (m) => (suma ? Math.round((m / suma) * 100) : 0);
  const cambio = promedio ? Math.round(((suma - promedio) / promedio) * 100) : null;
  const cabeza = `<p class="cat-resumen">${t('{monto} en {mes}: el {pct}% de lo que gastaste.', {
    monto: `<b>${plata(suma)}</b>`,
    mes,
    pct: total ? Math.round((suma / total) * 100) : 0,
  })}${
    promedio
      ? ` ${t('Tu promedio en {cat}: {promedio} por mes', { cat: `${cat.emoji} ${esc(t(cat.nombre))}`, promedio: plata(promedio) })}${
          cambio ? ` <span class="cambio ${cambio > 0 ? 'sube' : 'baja'}">${cambio > 0 ? '▲' : '▼'} ${Math.abs(cambio)}%</span>` : ''
        }.`
      : ''
  }</p>`;
  const filas = ordenadas
    .map(
      (l) => `<li><span>${esc(l.emoji || cat.emoji)} ${esc(l.nombre)}<small>${t(nombreTipo(l))}${l.en ? ` · ${t('en {grupo}', { grupo: esc(l.en) })}` : ''}</small></span><b>${plata(l.monto)}</b><i style="width:${pct(l.monto)}%"></i><small>${pct(l.monto)}%</small></li>`,
    )
    .join('');
  return `${cabeza}<ul class="top-gastos cat-gastos">${filas}</ul>`;
}

/**
 * Lo que Mona recibe al tocar "Preguntale a Mona" (Fede, 30/12/2026): cada mes con su total y
 * sus categorías, y en cada categoría los gastos más grandes. Texto plano y corto (el back
 * corta en 6000 caracteres): los meses pasados primero, lo anotado después.
 */
export function resumenParaMona(meses, actual, { premium = false } = {}) {
  const series = seriesPorCategoria(meses);
  const promedio = promedioDe(meses.filter((m) => m.total > 0 && m.mes <= actual).map((m) => m.total));
  const lineas = meses.map((m) => {
    const cats = porCategoria(lineasSueltas(m.gastos));
    const estado = m.mes < actual ? 'cerrado' : m.mes === actual ? 'mes actual, lo anotado' : 'anotado, todavía no pasó';
    const detalle = cats
      .slice(0, 6)
      .map(({ cat, monto, gastos }) => {
        const top = [...gastos].sort((a, b) => b.monto - a.monto).slice(0, 4).map((l) => `${l.nombre} ${plata(l.monto)}`).join(', ');
        return `${cat.nombre} ${plata(monto)} (${top})`;
      })
      .join('; ');
    return `- ${nombreMes(m.mes)} [${estado}]: ${plata(m.total)}${detalle ? `. ${detalle}` : ''}`;
  });
  const cats = series.map((x) => `${x.cat.nombre} ${plata(promedioDe(x.valores.filter((v) => v > 0)))}`).join(', ');
  let texto = `Gasto promedio por mes (hasta hoy): ${plata(promedio)}.\nPromedio por categoría en los meses que tuvo gasto: ${cats}.\nMes por mes:\n${lineas.join('\n')}`;
  if (!premium) texto += '\n(Ve 3 meses para atrás; con Premium vería 12.)';
  return texto.slice(0, 6000);
}

/**
 * Los meses que se miran: `n` para atrás (cerrados) y el actual más `nAdelante` para adelante.
 * `pasados` es la respuesta de GET /historial; sin ella se calcula con los datos locales.
 */
export function armarMeses(datos, hoy, n, pasados = null, nAdelante = n) {
  const actual = mesDe(hoy);
  const desde = sumarMeses(actual, -n);
  const atras = (pasados ?? historialLocal(datos, desde, sumarMeses(actual, -1)))
    .filter((m) => m.mes >= desde && m.mes < actual)
    .map((m) => ({ mes: m.mes, gastos: m.gastos, total: m.total, balance: null, pasado: true }));
  const adelante = proyectar(datos, hoy, sumarMeses(actual, nAdelante)).map((r) => ({
    mes: r.mes,
    gastos: r.gastos.filter((l) => l.monto > 0),
    total: r.gastos.reduce((s, l) => s + l.monto, 0),
    balance: r.balance,
    resumen: r,
    pasado: false,
  }));
  return [...atras, ...adelante];
}


/**
 * A qué grupo de la tarjeta "Fijos, reservas y de una vez" va un gasto. Se mira el gasto
 * guardado cuando está (las líneas del motor no traen `recurrente`): una reserva de "Solo
 * este mes" es de una vez, igual que un puntual.
 */
function tipoDe(l, porId) {
  const g = porId.get(l.gastoId);
  const tipo = g?.tipo ?? l.tipo;
  if (tipo === 'fijo') return 'fijo';
  if (tipo === 'reserva') return g && !g.recurrente ? 'puntual' : 'reserva';
  return 'puntual';
}

/**
 * Las líneas de un mes repartidas en fijos, reservas y de una vez. Un grupo (la Visa) se
 * abre: cada gasto de adentro va a lo suyo, y lo estimado que todavía no tiene gastos
 * cargados queda aparte en `grupo`.
 */
export function lineasPorTipo(gastos, todos = []) {
  const porId = new Map(todos.map((g) => [g.id, g]));
  const r = { fijo: [], reserva: [], puntual: [], grupo: [] };
  for (const l of gastos) {
    if (l.tipo === 'grupo' || l.items) {
      const items = l.items ?? [];
      for (const i of items) if (i.monto > 0) r[tipoDe(i, porId)].push({ ...i, emoji: i.emoji || l.emoji, en: l.nombre });
      const falta = l.monto - items.reduce((s, i) => s + i.monto, 0);
      if (falta > 0) r.grupo.push({ ...l, items: undefined, monto: falta });
    } else if (l.monto > 0) r[tipoDe(l, porId)].push(l);
  }
  for (const k in r) r[k].sort((a, b) => b.monto - a.monto);
  return r;
}

/** Fijos, reservas y de una vez: cómo se reparte el gasto de un mes. */
export function porTipo(gastos, todos = []) {
  const lineas = lineasPorTipo(gastos, todos);
  return Object.fromEntries(Object.entries(lineas).map(([k, ls]) => [k, ls.reduce((s, l) => s + l.monto, 0)]));
}

/**
 * Lo que entró al cajón en cada mes (Fede, 2/11/2026): lo ahorrado menos lo que volvió a la
 * cuenta, más los ajustes a mano (crear un bolsillo con plata o editar su total, suba o
 * baje) valuados hoy en la moneda de la cuenta (`valor`, lo pone resumenCajon). Los
 * traspasos entre bolsillos no cuentan: la plata no entró ni salió.
 */
export function guardadoPorMes(movimientos, meses) {
  const mapa = new Map(meses.map((m) => [m, 0]));
  for (const m of movimientos) {
    if (!mapa.has(m.mes)) continue;
    const v = m.tipo === 'ahorro' ? (m.monto ?? 0) : m.tipo === 'retiro' ? -(m.monto ?? 0) : m.tipo === 'gasto' || m.tipo === 'ingreso' ? (m.valor ?? 0) : 0;
    mapa.set(m.mes, mapa.get(m.mes) + v);
  }
  return meses.map((m) => mapa.get(m));
}

/**
 * Cuánto guardás por mes en promedio: los meses cerrados con algo guardado, sin el primero
 * en que usaste el cajón (ahí se carga de golpe lo que ya tenías).
 */
export function ritmoDeAhorro(movimientos, meses, guardado) {
  const primero = movimientos.reduce((a, m) => (m.tipo !== 'traspaso' && (!a || m.mes < a) ? m.mes : a), null);
  return promedioDe(guardado.filter((v, i) => i < meses.length - 1 && meses[i] !== primero && meses[i] >= (primero ?? '') && v > 0));
}

/**
 * Lo que sobra en cada mes para el gráfico de gastos (Fede, 2/11/2026), con los mismos
 * números del inicio. Sin acumular: lo que da el mes solo (ingreso menos gastos; en el mes
 * actual, el "te sobra este mes"). Acumulando: lo que quedaría en la cuenta a fin de mes
 * (el "Acumulado" del inicio). Los meses pasados no tienen: null.
 */
export function sobraPorMes(datos, meses, acumular) {
  return meses.map((m, i) => {
    if (m.pasado) return null;
    if (acumular) return m.balance;
    const anteriorPasado = i === 0 || meses[i - 1].pasado;
    return anteriorPasado ? partirBalance(datos, m.resumen, datos.ahorros ?? []).delMes : m.resumen.ingreso - m.resumen.totalPendiente;
  });
}

/**
 * Lo que entró al cajón por mes en los últimos meses (Fede, 30/12/2026): el promedio de los
 * últimos `n` meses hasta el actual, con lo que salió en negativo. No cuenta el primer mes
 * en que se usó el cajón (ahí se carga de golpe lo que ya había) ni los de antes.
 */
export function ritmoReciente(movimientos, meses, guardado, n = 3) {
  const primero = movimientos.reduce((a, m) => (m.tipo !== 'traspaso' && (!a || m.mes < a) ? m.mes : a), null);
  const vistos = primero ? meses.map((mes, i) => ({ mes, valor: guardado[i] })).filter((m) => m.mes > primero).slice(-n) : [];
  return { promedio: promedioDe(vistos.map((m) => m.valor)), meses: vistos };
}

/**
 * Ahorro proyectado (Fede, 29 y 30/12/2026): a fin de cada mes que viene, el cajón de hoy más
 * lo que venís ahorrando por mes (`ritmo`, puede ser negativo) por los meses que pasan, más
 * `pct`% del balance estimado de ese mes (el del motor, que ya arrastra los meses previos;
 * si da negativo no suma). Devuelve cada mes con sus partes para explicarlo.
 */
export function ahorroProyectado(balances, enCajon, pct, ritmo = 0) {
  return balances.map((b, i) => {
    const porRitmo = ritmo * (i + 1);
    const delBalance = Math.round((Math.max(0, b ?? 0) * pct) / 100);
    return { total: enCajon + porRitmo + delBalance, porRitmo, delBalance, balance: b };
  });
}

/**
 * Cómo venía el cajón: lo que valía al cierre de cada mes pasado, contando para atrás desde
 * hoy con lo que entró cada mes (guardadoPorMes, el último es el actual). Valuado a hoy.
 */
export function ahorroHistorico(guardado, enCajon) {
  const r = [];
  let valor = enCajon;
  for (let i = guardado.length - 1; i > 0; i--) r.unshift((valor -= guardado[i]));
  return r;
}

// En qué moneda se ven los ahorros (Fede, 30/12/2026): 'cajon' (la del cajón de bananas, por
// defecto) o 'cuenta' (la de los gastos). Se recuerda en este navegador.
const CLAVE_MONEDA = 'monasafer.metricas.monedaAhorro';
function leerMoneda() {
  try {
    return localStorage.getItem(CLAVE_MONEDA) === 'cuenta' ? 'cuenta' : 'cajon';
  } catch {
    return 'cajon';
  }
}
function guardarMoneda(v) {
  try {
    localStorage.setItem(CLAVE_MONEDA, v);
  } catch {
    // Sin almacenamiento: vale para esta vez.
  }
}

// El % de ahorro se recuerda en este navegador (si se puede).
const CLAVE_PCT = 'monasafer.metricas.pctAhorro';
function leerPct() {
  try {
    const v = Number(localStorage.getItem(CLAVE_PCT));
    return localStorage.getItem(CLAVE_PCT) !== null && v >= 0 && v <= 100 ? v : PCT_AHORRO;
  } catch {
    return PCT_AHORRO;
  }
}
function guardarPct(v) {
  try {
    localStorage.setItem(CLAVE_PCT, String(v));
  } catch {
    // Sin almacenamiento: vale para esta vez.
  }
}

const corta = (c) => new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(c / 100);
const promedioDe = (vs) => (vs.length ? Math.round(vs.reduce((s, v) => s + v, 0) / vs.length) : 0);

/** Barras verticales en SVG; negativos en rojo y para abajo. Cada barra se puede tocar. */
function barras(meses, valores, { elegido, actual, promedio = null, tocable = true, formato = plata, color = null } = {}) {
  const paso = 30;
  const ancho = Math.max(320, meses.length * paso);
  const anchoBarra = ancho / meses.length;
  const grosor = Math.min(anchoBarra - 6, 36);
  const alto = 150;
  const max = Math.max(1, ...valores.map(Math.abs), promedio ?? 0);
  const hayNeg = valores.some((v) => v < 0);
  const cero = hayNeg ? alto / 2 : alto - 16;
  const escala = (hayNeg ? alto / 2 - 20 : alto - 34) / max;
  const cols = meses
    .map((m, i) => {
      const v = valores[i];
      const h = v ? Math.max(2, Math.abs(v) * escala) : 0;
      const y = v >= 0 ? cero - h : cero;
      const x = i * anchoBarra + anchoBarra / 2;
      const clase = [color ?? (v < 0 ? 'neg' : 'pos'), m.pasado && 'pasado', m.mes > actual && 'estimado', m.mes === elegido && 'elegido'].filter(Boolean).join(' ');
      // El valor va escrito solo arriba del mes elegido: un número en cada barra no se lee.
      const valor = m.mes === elegido && v ? `<text x="${x}" y="${(v >= 0 ? y - 4 : y + h + 10).toFixed(1)}" text-anchor="middle" class="valor">${esc(corta(v))}</text>` : '';
      return `<g${tocable ? ` data-mes="${m.mes}"` : ''}><rect class="toque" x="${i * anchoBarra}" y="0" width="${anchoBarra}" height="${alto}"><title>${esc(nombreMes(m.mes))}: ${formato(v)}</title></rect>
        <rect x="${(x - grosor / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${grosor.toFixed(1)}" height="${h.toFixed(1)}" rx="4" class="${clase}"/>${valor}
        <text x="${x}" y="${alto - 2}" text-anchor="middle" class="${m.mes === actual ? 'hoy' : ''}">${esc(corto(m.mes))}</text></g>`;
    })
    .join('');
  const media = promedio ? `<line x1="0" x2="${ancho}" y1="${(cero - promedio * escala).toFixed(1)}" y2="${(cero - promedio * escala).toFixed(1)}" class="media"/>` : '';
  const i = meses.findIndex((m) => m.mes === actual);
  return `<div class="grafico-scroll" data-hoy-x="${i < 0 ? 0 : i * anchoBarra + anchoBarra / 2}"><svg class="grafico" viewBox="0 0 ${ancho} ${alto}" style="min-width:${ancho}px" role="img"><line x1="0" x2="${ancho}" y1="${cero}" y2="${cero}" class="eje"/>${media}${cols}</svg></div>`;
}

/**
 * Línea con área para el ahorro: se lee como algo que crece (o se hunde). Hasta `desde`
 * (el mes actual) es cómo venía, llena; de ahí en adelante, la proyección, punteada.
 */
function linea(meses, valores, actual, desde = 0, formato = plata) {
  // Cada punto lleva su valor (Fede, 30/12/2026): más lugar entre meses para que entren.
  const paso = 54;
  const ancho = Math.max(320, meses.length * paso);
  const alto = 170;
  const margen = 24;
  const min = Math.min(0, ...valores);
  const max = Math.max(1, ...valores);
  const y = (v) => margen + ((max - v) / (max - min || 1)) * (alto - margen * 2 - 12);
  const x = (i) => (meses.length === 1 ? ancho / 2 : 26 + (i * (ancho - 52)) / (meses.length - 1));
  const puntosDe = (vs) => vs.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const puntos = puntosDe(valores);
  const cero = y(0);
  const hasta = Math.min(desde, valores.length - 1);
  const ultimo = valores.length - 1;
  const area = `M${x(0).toFixed(1)},${cero.toFixed(1)} L${puntos.join(' L')} L${x(ultimo).toFixed(1)},${cero.toFixed(1)} Z`;
  const marcas = valores
    .map(
      (v, i) => `<g><rect class="toque" x="${(x(i) - paso / 2).toFixed(1)}" y="0" width="${paso}" height="${alto}"><title>${esc(`${nombreMes(meses[i].mes)}: ${formato(v)}`)}</title></rect>
        <circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${i > hasta ? 3 : 4}" class="${i > hasta ? 'ideal ' : ''}${v < 0 ? 'neg' : 'pos'}"/>
        <text x="${x(i).toFixed(1)}" y="${(y(v) - 9).toFixed(1)}" text-anchor="middle" class="valor${i > hasta ? ' ideal' : ''}">${esc(corta(v))}</text>
        <text x="${x(i).toFixed(1)}" y="${alto - 2}" text-anchor="middle" class="${meses[i].mes === actual ? 'hoy' : ''}">${esc(corto(meses[i].mes))}</text></g>`,
    )
    .join('');
  const llena = hasta > 0 ? `<polyline points="${puntos.slice(0, hasta + 1).join(' ')}" class="trazo"/>` : '';
  const punteada = ultimo > hasta ? `<polyline points="${puntos.slice(hasta).join(' ')}" class="trazo-ideal"/>` : '';
  return `<div class="grafico-scroll" data-hoy-x="${x(hasta).toFixed(1)}"><svg class="grafico linea" viewBox="0 0 ${ancho} ${alto}" style="min-width:${ancho}px" role="img">
    <line x1="0" x2="${ancho}" y1="${cero.toFixed(1)}" y2="${cero.toFixed(1)}" class="eje"/>
    <path d="${area}" class="area"/>${llena}${punteada}${marcas}</svg></div>`;
}

/**
 * Barras apiladas por categoría (Fede, 30/12/2026): cada mes, cuánto se gastó y en qué. Solo
 * las categorías prendidas; los meses que vienen, más claros y con borde punteado.
 */
function barrasApiladas(meses, series, { elegido, actual, promedio = null }) {
  const paso = 38;
  const ancho = Math.max(320, meses.length * paso);
  const anchoBarra = ancho / meses.length;
  const grosor = Math.min(anchoBarra - 8, 34);
  const alto = 170;
  const cero = alto - 16;
  const totales = meses.map((_, i) => series.reduce((s, x) => s + x.valores[i], 0));
  const max = Math.max(1, ...totales, promedio ?? 0);
  const escala = (alto - 36) / max;
  const cols = meses
    .map((m, i) => {
      const x = i * anchoBarra + anchoBarra / 2;
      const x0 = (x - grosor / 2).toFixed(1);
      let y = cero;
      const capas = series
        .filter((s) => s.valores[i] > 0)
        .map((s) => {
          const h = Math.max(1.5, s.valores[i] * escala);
          y -= h;
          return `<rect x="${x0}" y="${y.toFixed(1)}" width="${grosor.toFixed(1)}" height="${h.toFixed(1)}" class="capa c-${s.cat.id}"><title>${esc(t(s.cat.nombre))}: ${plata(s.valores[i])}</title></rect>`;
        })
        .join('');
      const total = totales[i];
      const h = cero - y;
      const clase = ['pila', m.mes > actual && 'estimado', m.mes === elegido && 'elegido'].filter(Boolean).join(' ');
      const marco = total ? `<rect x="${x0}" y="${y.toFixed(1)}" width="${grosor.toFixed(1)}" height="${h.toFixed(1)}" rx="3" class="marco"/>` : '';
      const valor = m.mes === elegido && total ? `<text x="${x}" y="${(y - 5).toFixed(1)}" text-anchor="middle" class="valor">${esc(corta(total))}</text>` : '';
      return `<g data-mes="${m.mes}" class="${clase}"><rect class="toque" x="${i * anchoBarra}" y="0" width="${anchoBarra}" height="${alto}"><title>${esc(nombreMes(m.mes))}: ${plata(total)}</title></rect>
        ${capas}${marco}${valor}
        <text x="${x}" y="${alto - 2}" text-anchor="middle" class="${m.mes === actual ? 'hoy' : ''}">${esc(corto(m.mes))}</text></g>`;
    })
    .join('');
  const media = promedio ? `<line x1="0" x2="${ancho}" y1="${(cero - promedio * escala).toFixed(1)}" y2="${(cero - promedio * escala).toFixed(1)}" class="media"/>` : '';
  const i = meses.findIndex((m) => m.mes === actual);
  return `<div class="grafico-scroll" data-hoy-x="${i < 0 ? 0 : i * anchoBarra + anchoBarra / 2}"><svg class="grafico apilado" viewBox="0 0 ${ancho} ${alto}" style="min-width:${ancho}px" role="img" aria-label="${esc(t('Gastos de cada mes por categoría'))}"><line x1="0" x2="${ancho}" y1="${cero}" y2="${cero}" class="eje"/>${cols}${media}</svg></div>`;
}

const TIPOS = [
  ['fijo', 'Fijos', 'Se repiten todos los meses'],
  ['reserva', 'Reservas', 'Plata apartada que vas usando'],
  ['puntual', 'De una vez', 'Solo este mes'],
  ['grupo', 'Por cargar en grupos', 'Lo estimado que todavía no tiene gastos adentro'],
];

/**
 * Una barra partida en fijos, reservas y de una vez y debajo cada tipo con su monto. Tocar
 * un tipo despliega sus gastos. Los tres tipos se ven siempre, aunque estén en cero, para
 * que se entienda qué falta; lo de grupos, solo si hay.
 */
function barraTipos(gastos, total, todos, { abiertos, ingreso, pasado }) {
  if (!total) return `<p class="ayuda">${t('Todavía no hay gastos en este mes.')}</p>`;
  const lineas = lineasPorTipo(gastos, todos);
  const suma = (k) => lineas[k].reduce((s, l) => s + l.monto, 0);
  const tipos = TIPOS.map(([id, nombre, ayuda]) => ({ id, nombre, ayuda, monto: suma(id), lineas: lineas[id] })).filter(
    (x) => x.id !== 'grupo' || x.monto > 0,
  );
  const pct = (m) => Math.round((m / total) * 100);
  const barra = `<div class="barra-tipos" role="img" aria-label="${esc(tipos.map((x) => `${t(x.nombre)} ${pct(x.monto)}%`).join(', '))}">${tipos
    .filter((x) => x.monto > 0)
    .map((x) => `<span class="tipo-${x.id}" style="flex-grow:${x.monto}" title="${esc(t(x.nombre))}: ${plata(x.monto)}"></span>`)
    .join('')}</div>`;
  const filas = tipos
    .map((x) => {
      const cabeza = `<i class="tipo-${x.id}"></i><span>${t(x.nombre)}<small>${x.lineas.length ? t(x.lineas.length === 1 ? '1 gasto' : '{n} gastos', { n: x.lineas.length }) + ' · ' : ''}${t(x.ayuda)}</small></span><b>${plata(x.monto)}</b><em>${pct(x.monto)}%</em>`;
      if (!x.lineas.length) return `<li class="vacio"><div class="tipo-fila">${cabeza}</div></li>`;
      const lista = x.lineas
        .map((l) => `<li><span>${esc(l.emoji || '💸')} ${esc(l.nombre)}${l.en ? ` <small>${t('en {grupo}', { grupo: esc(l.en) })}</small>` : ''}</span><b>${plata(l.monto)}</b></li>`)
        .join('');
      return `<li><details data-tipo="${x.id}"${abiertos.has(x.id) ? ' open' : ''}><summary class="tipo-fila">${cabeza}</summary><ul class="tipo-lista">${lista}</ul></details></li>`;
    })
    .join('');
  const fijo = suma('fijo');
  const unaVez = suma('puntual');
  let dato;
  if (ingreso && fijo && !pasado) dato = t('Los fijos se llevan el {pct}% de lo que ganás.', { pct: Math.round((fijo / ingreso) * 100) });
  else if (unaVez && pct(unaVez) >= 30) dato = t('Este mes pesan los gastos de una vez: son el {pct}%.', { pct: pct(unaVez) });
  else if (fijo) dato = t('El {pct}% es fijo: lo que se repite todos los meses.', { pct: pct(fijo) });
  return `${barra}<ul class="tipos">${filas}</ul>${dato ? `<p class="ayuda">🐒 ${dato} ${t('Tocá un tipo para ver sus gastos.')}</p>` : ''}`;
}

function candado(lista) {
  return `<div class="candado">
    <p>🔒 <b>${t('Con Premium ves mucho más')}</b></p>
    <ul>${lista.map((l) => `<li>${t(l)}</li>`).join('')}</ul>
    <button type="button" class="boton principal" data-ir-premium>⭐ ${t('Hacete Premium')}</button>
  </div>`;
}

/** Cuenta de 0 al número final la primera vez que se ve (Web Animations no anima texto). */
function contar(el, formatos = {}) {
  const fin = Number(el.dataset.contar);
  const formato = el.dataset.formato === 'pct' ? (v) => `${v}%` : formatos[el.dataset.formato] ?? plata;
  if (!fin || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const inicio = performance.now();
  const paso = (ahora) => {
    const p = Math.min(1, (ahora - inicio) / 700);
    el.textContent = formato(Math.round(fin * (1 - (1 - p) ** 3)));
    if (p < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

/**
 * Pinta las métricas en `caja` y las deja interactivas. En Gastos, tocar un mes del gráfico
 * cambia el mes de las categorías; en Premium, tocar una categoría la grafica en el tiempo.
 * `cajon` es lo que da resumenCajon() de cajon.js (null si no cargó).
 */
export function montarMetricas(
  caja,
  datos,
  hoy,
  mesVisto,
  { premium = false, pasados = null, encabezado = '', cajon = null, pestanas = null, seccion = 'gastos', alPremium = () => {}, alCajon = () => {}, alSeccion = () => {}, alMona = () => {} } = {},
) {
  const n = premium ? MESES_PREMIUM : MESES_NORMAL;
  const actual = mesDe(hoy);
  const meses = armarMeses(datos, hoy, n, pasados, MESES_ADELANTE);
  const futuros = meses.filter((m) => !m.pasado);
  const hastaHoy = meses.filter((m) => m.mes <= actual);
  const ingreso = datos.perfil.ingresoMensual?.monto ?? 0;
  let mesCat = meses.some((m) => m.mes === mesVisto) ? mesVisto : actual;
  // Categorías apagadas en el gráfico y la que está abierta en la lista del mes.
  const apagadas = new Set();
  let catAbierta = null;
  const abiertos = new Set();
  let primera = true;
  let pct = leerPct();
  let monedaAhorro = leerMoneda();
  // Se puede ver en la moneda del cajón si es otra y hay cotización para pasarla.
  const puedeCajon = !!cajon?.aBase && cajon.base !== cajon.cuenta && cajon.aBase(100_00) !== null;
  const enMonedaCajon = () => puedeCajon && monedaAhorro === 'cajon';
  // Lo que cambia de moneda son diferencias (lo que entró, lo que se proyecta): lo de hoy en la
  // moneda del cajón es su total, así no se pierde el spread en la ida y vuelta.
  const ver = (c) => (enMonedaCajon() ? (cajon.aBase(c) ?? 0) : c);
  const fmt = (c) => (enMonedaCajon() ? cajon.plataBase(c) : plata(c));

  const gastosHtml = () => {
    const visto = meses.find((m) => m.mes === mesCat);
    const anterior = meses.find((m) => m.mes === sumarMeses(mesCat, -1));
    const cambio = anterior?.total ? Math.round(((visto.total - anterior.total) / anterior.total) * 100) : null;
    const cats = porCategoria(lineasSueltas(visto.gastos));
    const conGasto = meses.filter((m) => m.total > 0);
    const promedio = promedioDe(conGasto.map((m) => m.total));
    const pagado = visto.gastos.filter((l) => l.pagado).reduce((s, l) => s + l.monto, 0);
    const animo = cambio === null || cambio <= 0 ? 'feliz' : cambio > 30 ? 'panico' : 'nervioso';
    const mes = nombreMes(mesCat).toLowerCase();

    let html = `<h3 class="pm-titulo">💸 ${t('Gastos')}</h3>
      <div class="pm-hero hero-gastos">
        <div class="mono-chico">${svgMono(animo)}</div>
        <div>
          <small>${visto.pasado ? t('Gastaste en {mes}', { mes }) : t('Tenés anotado para {mes}', { mes })}</small>
          <b data-contar="${visto.total}">${plata(visto.total)}</b>
          ${
            cambio === null
              ? ''
              : `<span class="cambio ${cambio > 0 ? 'sube' : 'baja'}">${cambio > 0 ? '▲' : '▼'} ${Math.abs(cambio)}% ${t('vs. {mes}', { mes: nombreMes(anterior.mes).toLowerCase() })}</span>`
          }
        </div>
        ${
          !visto.pasado && visto.total
            ? `<div class="pm-pagado"><div class="frasco"><span style="width:${Math.round((pagado / visto.total) * 100)}%"></span></div>
          <small>${t('Pagaste {pagado} de {total}', { pagado: plata(pagado), total: plata(visto.total) })}</small></div>`
            : ''
        }
      </div>`;

    if (premium) {
      const caro = meses.reduce((a, b) => (b.total > a.total ? b : a), meses[0]);
      const fijos = porTipo(futuros[0].gastos, datos.gastos).fijo;
      html += `<div class="fichas">
        <div><small>${t('Gastás por mes')}</small><b>${plata(promedio)}</b><span>${t('en promedio')}</span></div>
        <div><small>${t('Mes más caro')}</small><b>${plata(caro.total)}</b><span>${esc(nombreMes(caro.mes))}</span></div>
        <div><small>${t('Fijos por mes')}</small><b>${plata(fijos)}</b><span>${ingreso ? t('{pct}% de lo que ganás', { pct: Math.round((fijos / ingreso) * 100) }) : t('lo que no se mueve')}</span></div>
      </div>`;
    }

    // Fede (30/12/2026): lo gastado cada mes y en qué, en un solo gráfico. Las categorías se
    // prenden y apagan; tocar una en la lista del mes muestra qué gastos fueron.
    const series = seriesPorCategoria(meses);
    const prendidas = series.filter((x) => !apagadas.has(x.cat.id));
    const iVisto = meses.findIndex((m) => m.mes === mesCat);
    const lectura = lecturaDelMes(meses, prendidas, iVisto);
    const promVisible = promedioDe(meses.map((_, i) => prendidas.reduce((s, x) => s + x.valores[i], 0)).filter((v) => v > 0));
    const filtrado = apagadas.size > 0 && prendidas.length > 0;
    const chips = series
      .map((x) => {
        const on = !apagadas.has(x.cat.id);
        return `<button type="button" class="chip chip-cat${on ? ' activo' : ''}" data-chip-cat="${x.cat.id}" aria-pressed="${on}"><i class="c-${x.cat.id}"></i>${x.cat.emoji} ${esc(t(x.cat.nombre))}</button>`;
      })
      .join('');
    const lecturaHtml = !lectura.total
      ? `<p class="ayuda">${t('Todavía no hay gastos en este mes.')}</p>`
      : `<p class="pm-elegido"><b>${esc(nombreMes(mesCat))}</b> · ${t(visto.pasado ? 'gastaste' : mesCat === actual ? 'llevás anotado' : 'tenés anotado')} <b class="menos">${plata(lectura.total)}</b>${filtrado ? ` <small>${t('en lo que elegiste')}</small>` : ''}${
          lectura.vsPromedio !== null && Math.abs(lectura.vsPromedio) >= 5
            ? ` <span class="cambio ${lectura.vsPromedio > 0 ? 'sube' : 'baja'}">${lectura.vsPromedio > 0 ? '▲' : '▼'} ${t('{pct}% vs. tu promedio', { pct: Math.abs(lectura.vsPromedio) })}</span>`
            : ''
        }</p>
        <ul class="lectura">${
          lectura.pesada
            ? `<li>🏋️ ${t('Lo que más pesa: {cat}, {monto} ({pct}%).', {
                cat: `<b>${lectura.pesada.cat.emoji} ${esc(t(lectura.pesada.cat.nombre))}</b>`,
                monto: plata(lectura.pesada.valores[iVisto]),
                pct: Math.round((lectura.pesada.valores[iVisto] / lectura.total) * 100),
              })}</li>`
            : ''
        }${
          lectura.subio && lectura.subio.dif >= lectura.total * 0.05
            ? `<li>📈 ${t('Lo que más subió: {cat}, {dif} más que en tus otros meses.', {
                cat: `<b>${lectura.subio.cat.emoji} ${esc(t(lectura.subio.cat.nombre))}</b>`,
                dif: plata(lectura.subio.dif),
              })}</li>`
            : ''
        }</ul>`;

    html += `<div class="pm-tarjeta">
        <h4>${t('En qué se te va la plata')}</h4>
        ${series.length ? barrasApiladas(meses, prendidas, { elegido: mesCat, actual, promedio: promVisible || null }) : ''}
        ${series.length > 1 ? `<div class="chips chips-cat" role="group" aria-label="${esc(t('Categorías'))}">${chips}${apagadas.size ? `<button type="button" class="chip" data-todas-cat>↺ ${t('Todas')}</button>` : ''}</div>` : ''}
        ${lecturaHtml}
        <p class="ayuda">${t('Cada barra es un mes, partida por categoría. Tocá una categoría para apagarla o prenderla, y un mes para verlo. Los que vienen, más claros, son lo que tenés anotado. La línea es tu promedio.')}</p>
      </div>
      <button type="button" class="pm-mona" data-preguntar-mona>
        <span class="mono-chico">${svgMono('feliz')}</span>
        <span><b>${t('¿Cómo gasto menos?')}</b><small>${t('Mona mira tus meses, te dice en qué se te va la plata y te da ideas. Después preguntale lo que quieras.')}</small></span>
        <em>💬</em>
      </button>
      <div class="pm-tarjeta">
        <h4>${t('Por categoría en {mes}', { mes })}</h4>
        ${
          cats.length
            ? `<ul class="top-gastos categorias tocables">${cats
                .map(({ cat, monto, gastos }) => {
                  const pct = visto.total ? Math.round((monto / visto.total) * 100) : 0;
                  const abierta = cat.id === catAbierta;
                  const serie = series.find((x) => x.cat.id === cat.id);
                  const otros = serie.valores.filter((v, j) => j !== iVisto && v > 0);
                  return `<li class="${abierta ? 'elegida' : ''}" data-cat="${cat.id}" role="button" tabindex="0" aria-expanded="${abierta}"><span><i class="punto c-${cat.id}"></i>${cat.emoji} ${esc(t(cat.nombre))} <small>${t(gastos.length === 1 ? '1 gasto' : '{n} gastos', { n: gastos.length })}</small></span><b>${plata(monto)}</b><i class="c-${cat.id}" style="width:${pct}%"></i><small>${pct}% ${abierta ? '▴' : '▾'}</small></li>${
                    abierta
                      ? `<li class="cat-detalle">${detalleCategoria(cat, gastos, { total: visto.total, promedio: promedioDe(otros), mes })}${barras(meses, serie.valores, { elegido: mesCat, actual, color: `cat c-${cat.id}` })}</li>`
                      : ''
                  }`;
                })
                .join('')}</ul><p class="ayuda">${t('Tocá una categoría para ver qué gastos fueron.')}</p>`
            : `<p class="ayuda">${t('Todavía no hay gastos en este mes.')}</p>`
        }
      </div>
      <div class="pm-tarjeta">
        <h4>${t('Fijos, reservas y de una vez en {mes}', { mes })}</h4>
        ${barraTipos(visto.gastos, visto.total, datos.gastos, { abiertos, ingreso, pasado: visto.pasado })}
      </div>`;

    if (premium) {
      const top = lineasSueltas(visto.gastos).sort((a, b) => b.monto - a.monto).slice(0, 5);
      html += `<div class="pm-tarjeta">
        <h4>${t('Los gastos más grandes de {mes}', { mes })}</h4>
        ${top.length ? `<ul class="top-gastos">${top.map((l) => {
          const pct = visto.total ? Math.round((l.monto / visto.total) * 100) : 0;
          return `<li><span>${esc(l.emoji || '💸')} ${esc(l.nombre)}</span><b>${plata(l.monto)}</b><i style="width:${pct}%"></i><small>${pct}%</small></li>`;
        }).join('')}</ul>` : `<p class="ayuda">${t('Todavía no hay gastos en este mes.')}</p>`}
      </div>`;
    } else {
      html += candado(['12 meses para atrás', 'Tu promedio, tu mes más caro y tus gastos más grandes']);
    }
    return html;
  };

  // La proyección del ahorro depende del % que elige la persona: se rearma sola al moverlo.
  const proyeccionAhorro = () => {
    const mesesHastaHoy = hastaHoy.map((m) => m.mes);
    const guardado = cajon ? guardadoPorMes(cajon.movimientos, mesesHastaHoy) : [];
    const enCajon = enMonedaCajon() ? cajon.total : (cajon?.enCuenta ?? 0);
    const guardadoV = guardado.map(ver);
    const historico = ahorroHistorico(guardadoV, enCajon);
    const reciente = cajon ? ritmoReciente(cajon.movimientos, mesesHastaHoy, guardadoV) : { promedio: 0, meses: [] };
    // El mes actual es lo que hay hoy (llena); la punteada son los meses que vienen.
    const proy = ahorroProyectado(futuros.slice(1).map((m) => ver(m.balance)), enCajon, pct, reciente.promedio);
    const pasadosVistos = hastaHoy.slice(0, historico.length);
    const meta = futuros[futuros.length - 1];
    const ultimo = proy[proy.length - 1];
    const firma = (v) => `${v < 0 ? '−' : '+'} ${fmt(Math.abs(v))}`;
    const lista = reciente.meses.map((m) => `${nombreMes(m.mes).slice(0, 3).toLowerCase()} ${firma(m.valor)}`).join(', ');
    const general = `<p class="ayuda">${t('La línea llena es lo que valía tu cajón 🍌 al cierre de cada mes. La punteada es la proyección. Mové la barra para cambiar qué parte del balance guardás.')}</p>`;
    const explica = ultimo
      ? `<p class="ayuda">${t('Lo que venís ahorrando: {ritmo} por mes, el promedio de lo que entró (o salió) del cajón en los últimos meses ({lista}).', {
          ritmo: `<b class="${reciente.promedio < 0 ? 'menos' : 'mas'}">${firma(reciente.promedio)}</b>`,
          lista: lista || t('todavía no hay meses para mirar'),
        })}</p>
        <p class="ayuda cuenta-ahorro">${t('Cómo sale {mes}: tu cajón hoy {cajon} {ritmo} ({n} meses de lo que venís ahorrando) {balance} (el {pct}% del balance estimado de {mes}, {estimado}{nada}) = {total}.', {
          mes: nombreMes(meta.mes).toLowerCase(),
          cajon: `<b>${fmt(enCajon)}</b>`,
          ritmo: `<b>${firma(ultimo.porRitmo)}</b>`,
          n: proy.length,
          balance: `<b>${firma(ultimo.delBalance)}</b>`,
          pct,
          estimado: fmt(ultimo.balance),
          nada: ultimo.balance < 0 ? t(': negativo, no suma') : '',
          total: `<b class="${ultimo.total < 0 ? 'menos' : 'mas'}">${fmt(ultimo.total)}</b>`,
        })}</p>`
      : '';
    return {
      guardado,
      guardadoV,
      meta,
      valorMeta: ultimo ? ultimo.total : enCajon,
      grafico: `${linea([...pasadosVistos, ...futuros], [...historico, enCajon, ...proy.map((p) => p.total)], actual, historico.length, fmt)}${general}${explica}`,
    };
  };
  const textoHero = () => t('Con tu cajón de hoy, lo que venís ahorrando por mes y el {pct}% del balance estimado.', { pct });

  const ahorrosHtml = () => {
    const delActual = futuros[0];
    const tasa = ingreso ? Math.round(((ingreso - delActual.total) / ingreso) * 100) : null;
    const delMes = partirBalance(datos, delActual.resumen, datos.ahorros ?? []).delMes;
    const mesesHastaHoy = hastaHoy.map((m) => m.mes);
    const { guardado, guardadoV, meta, valorMeta, grafico } = proyeccionAhorro();
    const ritmo = cajon ? ritmoDeAhorro(cajon.movimientos, mesesHastaHoy, guardadoV) : 0;
    const selector = puedeCajon
      ? `<div class="chips moneda-ahorro" role="group" aria-label="${esc(t('Moneda'))}">${[
          ['cajon', cajon.base],
          ['cuenta', cajon.cuenta],
        ]
          .map(([id, cod]) => `<button type="button" class="chip${monedaAhorro === id ? ' activo' : ''}" data-moneda-ahorro="${id}" aria-pressed="${monedaAhorro === id}">${esc(cod)}</button>`)
          .join('')}</div>`
      : '';

    let html = `<h3 class="pm-titulo">🍌 ${t('Ahorros')}</h3>
      <div class="pm-hero hero-ahorros">
        <div class="mono-chico">${svgMono(animoPara(valorMeta, ver(ingreso)), premium)}</div>
        <div>
          <small>${t('En {mes} vas a tener ahorrado', { mes: nombreMes(meta.mes).toLowerCase() })}</small>
          <b class="${valorMeta < 0 ? 'menos' : ''}" data-contar="${valorMeta}" data-formato="ahorro" data-meta-ahorro>${fmt(valorMeta)}</b>
          <span data-texto-ahorro>${textoHero()}</span>
        </div>
      </div>
      <div class="fichas">
        <div><small>${t('Te sobra este mes')}</small><b class="${delMes < 0 ? 'menos' : 'mas'}">${plata(delMes)}</b><span>${esc(nombreMes(actual))}</span></div>
        <div><small>${t('Ahorrás')}</small><b>${tasa === null ? '—' : `${tasa}%`}</b><span>${tasa === null ? t('sin ingreso cargado') : t('de lo que ganás')}</span></div>
        <div><small>${t('Tu cajón vale')}</small><b>${cajon ? `≈ ${esc(cajon.plataBase(cajon.total))}` : '—'}</b><span>${cajon ? esc(cajon.base) : t('sin datos')}</span></div>
      </div>
      <div class="pm-tarjeta">
        <div class="pm-cabeza"><h4>${t('Tu ahorro: cómo viene y los próximos 3 meses')}</h4>${selector}</div>
        <label class="pct-ahorro"><span>${t('Guardo del balance')} <b data-pct>${pct}%</b></span>
          <input type="range" min="0" max="100" step="5" value="${pct}" data-pct-ahorro aria-label="${esc(t('Guardo del balance'))}"></label>
        <ul class="leyenda leyenda-dobles"><li><i class="l-real"></i>${t('Cómo viene tu cajón')}</li><li><i class="l-ideal"></i>${t('Proyección')}</li></ul>
        <div class="grafico-ahorro" data-grafico-ahorro>${grafico}</div>
      </div>`;

    if (cajon) {
      const llenos = cajon.bolsillos;
      html += `<div class="pm-tarjeta">
        <h4>${t('🍌 Cajón de bananas')}</h4>
        ${
          llenos.length
            ? `<ul class="top-gastos bolsillos-metricas">${llenos
                .map((b) => {
                  const pct = cajon.total > 0 && b.valor ? Math.max(0, Math.round((b.valor / cajon.total) * 100)) : 0;
                  return b.valor === null
                    ? `<li><span>${esc(b.emoji)} ${esc(b.nombre)}</span><b>${esc(b.texto)}</b></li>`
                    : `<li><span>${esc(b.emoji)} ${esc(b.nombre)}</span><b>≈ ${esc(cajon.plataBase(b.valor))}</b><i style="width:${pct}%"></i><small>${esc(b.texto)} · ${pct}%</small></li>`;
                })
                .join('')}</ul>
              ${cajon.sinCotizar ? `<p class="ayuda">${t('{n} sin cotización', { n: cajon.sinCotizar })}</p>` : ''}`
            : `<p class="ayuda">${t('Todavía no guardaste nada. Cuando te sobre, tocá Ahorrar y Mona lo trae acá.')}</p>`
        }
        <button type="button" class="boton chico" data-abrir-cajon>${t('Abrir el cajón')}</button>
      </div>
      <div class="pm-tarjeta">
        <h4>${t('Lo que guardaste cada mes')}</h4>
        ${
          guardado.some(Boolean)
            ? `${barras(hastaHoy, guardadoV, { actual, elegido: actual, tocable: false, promedio: ritmo || null, formato: fmt })}
        <p class="ayuda">${t('Lo que entró a tu cajón cada mes: lo que guardaste y lo que sumaste a mano a tus bolsillos (el primer mes, todo lo que ya tenías), menos lo que sacaste o gastaste. Los traspasos entre bolsillos no cuentan.')}</p>`
            : `<p class="ayuda">${t('En estos meses no entró plata al cajón. Cuando te sobre, tocá Ahorrar 🍌')}</p>`
        }
        ${
          premium && ritmo
            ? `<p class="ritmo">👑 ${t('Guardás {ritmo} por mes en promedio: a este ritmo, en un año sumás {anio} al cajón.', { ritmo: fmt(ritmo), anio: fmt(ritmo * 12) })}</p>`
            : ''
        }
      </div>`;
    }
    if (!premium) html += candado(['12 meses de cómo viene tu ahorro', 'Tu ritmo de ahorro y cuánto juntás en un año']);
    return html;
  };

  const pintar = () => {
    const scrolls = [...caja.querySelectorAll('.grafico-scroll')].map((s) => s.scrollLeft);
    caja.innerHTML = `${encabezado}<div class="pm-secciones" data-ver="${seccion}">
      <section class="pm-seccion" data-seccion="gastos">${gastosHtml()}</section>
      <section class="pm-seccion" data-seccion="ahorros">${ahorrosHtml()}</section></div>`;
    caja.querySelectorAll('.grafico-scroll').forEach((s, i) => {
      if (!primera && scrolls[i] != null && !s.closest('.cat-detalle')) s.scrollLeft = scrolls[i];
      else s.scrollLeft = Math.max(0, Number(s.dataset.hoyX) - s.clientWidth / 2);
    });
    if (primera) caja.querySelectorAll('[data-contar]').forEach((el) => contar(el, { ahorro: fmt }));
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      caja.querySelectorAll('.barra-tipos span').forEach((s, i) =>
        s.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 380, delay: i * 90, easing: 'cubic-bezier(.3,1.4,.6,1)', fill: 'backwards' }),
      );
    }
    primera = false;
  };

  const elegir = (s, inicial = false) => {
    seccion = s;
    pestanas?.querySelectorAll('[data-seccion]').forEach((b) => {
      b.classList.toggle('activo', b.dataset.seccion === s);
      b.setAttribute('aria-selected', String(b.dataset.seccion === s));
    });
    caja.querySelector('.pm-secciones').dataset.ver = s;
    const el = caja.querySelector(`.pm-seccion[data-seccion="${s}"]`);
    el.animate([{ opacity: 0, transform: `translateX(${s === 'ahorros' ? 16 : -16}px)` }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
    el.querySelectorAll('.mono-chico').forEach((m) => m.animate([{ transform: 'scale(0.6) rotate(-10deg)' }, { transform: 'scale(1.1) rotate(4deg)' }, { transform: 'none' }], { duration: 420, easing: 'ease-out' }));
    // Cada sección arranca centrada en hoy, como la primera vez.
    el.querySelectorAll('.grafico-scroll').forEach((g) => (g.scrollLeft = Math.max(0, Number(g.dataset.hoyX) - g.clientWidth / 2)));
    if (!inicial) alSeccion(s);
  };

  // Un solo listener: sobrevive a cada repintada.
  caja.onclick = (e) => {
    const mes = e.target.closest('[data-mes]');
    const cat = e.target.closest('[data-cat]');
    const moneda = e.target.closest('[data-moneda-ahorro]');
    if (moneda) {
      monedaAhorro = moneda.dataset.monedaAhorro;
      guardarMoneda(monedaAhorro);
      pintar();
      caja.querySelector('[data-meta-ahorro]')?.animate([{ opacity: 0.2, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
      return;
    }
    if (e.target.closest('[data-ir-premium]')) return alPremium();
    if (e.target.closest('[data-abrir-cajon]')) return alCajon();
    if (e.target.closest('[data-preguntar-mona]')) return alMona(resumenParaMona(meses, actual, { premium }));
    const chip = e.target.closest('[data-chip-cat]');
    if (chip) {
      const id = chip.dataset.chipCat;
      // La última prendida no se apaga: el gráfico quedaría vacío.
      if (apagadas.has(id)) apagadas.delete(id);
      else if (apagadas.size < seriesPorCategoria(meses).length - 1) apagadas.add(id);
      else return;
    } else if (e.target.closest('[data-todas-cat]')) apagadas.clear();
    else if (mes) mesCat = mes.dataset.mes;
    else if (cat) catAbierta = catAbierta === cat.dataset.cat ? null : cat.dataset.cat;
    else return;
    pintar();
    if (cat && catAbierta && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      caja.querySelector('.cat-detalle')?.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' });
  };
  // Lo que la persona desplegó sigue abierto al cambiar de mes. `toggle` no burbujea.
  if (!caja.dataset.toggleTipos) {
    caja.dataset.toggleTipos = '1';
    caja.addEventListener('toggle', (e) => caja._alToggleTipo?.(e), true);
  }
  caja._alToggleTipo = (e) => {
    const d = e.target;
    if (!d.matches?.('details[data-tipo]')) return;
    if (d.open) {
      abiertos.add(d.dataset.tipo);
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        d.querySelector('.tipo-lista')?.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' });
    } else abiertos.delete(d.dataset.tipo);
  };
  // El % de ahorro: mientras se mueve, se rearman el número y el gráfico (no toda la pantalla,
  // que se llevaría la barra que se está arrastrando); al soltar, se guarda.
  caja.oninput = (e) => {
    if (!e.target.matches('[data-pct-ahorro]')) return;
    pct = Number(e.target.value);
    const p = proyeccionAhorro();
    caja.querySelector('[data-pct]').textContent = `${pct}%`;
    const b = caja.querySelector('[data-meta-ahorro]');
    b.textContent = fmt(p.valorMeta);
    b.classList.toggle('menos', p.valorMeta < 0);
    caja.querySelector('[data-texto-ahorro]').textContent = textoHero();
    const g = caja.querySelector('[data-grafico-ahorro]');
    const scroll = g.querySelector('.grafico-scroll')?.scrollLeft ?? 0;
    g.innerHTML = p.grafico;
    g.querySelector('.grafico-scroll').scrollLeft = scroll;
  };
  caja.onchange = (e) => {
    if (e.target.matches('[data-pct-ahorro]')) guardarPct(pct);
  };
  caja.onkeydown = (e) => {
    if (e.key === 'Enter' && e.target.matches('[data-cat]')) e.target.click();
  };
  if (pestanas) pestanas.onclick = (e) => {
    const b = e.target.closest('[data-seccion]');
    if (b && b.dataset.seccion !== seccion) elegir(b.dataset.seccion);
  };
  caja.innerHTML = '';
  pintar();
  elegir(seccion, true);
}
