import './estilos.css';
import { consumidoPorDias, historial, ingresoDelMes, mesDe, montoBase, partirBalance, resumenDelMes, sumarMeses, vigente } from './motor.js';
import { animoPara, cosquillas, frases, svgMono } from './mono.js';
import { datosDemo, movimientosDemo } from './demo.js';
import { lineasGastadas, pintarResumenMes } from './resumen-mes.js';
import { mostrarBotonGoogle, olvidarGoogle } from './google.js';
import { unaVez } from './ocupado.js';
import { api, ErrorApi, guardarToken, hayToken } from './api.js';
import { centavos, plata, nombreMes, configurarMoneda, conMiles, borrarUno, paraEditar, monedaSugerida } from './formato.js';
import { alternarSilencio, estaSilenciado, sonar } from './sonidos.js';
import { iniciarOnboarding } from './onboarding.js';
import { MESES_NORMAL, MESES_PREMIUM, montarMetricas } from './metricas.js';
import { aplicarIdioma, cambiarIdioma, idiomaActual, IDIOMAS, locale, t } from './i18n.js';
import { cambiarTema, TEMAS, temaActual } from './tema.js';
import { abrirAhorrar, abrirCajon, cargarCajon, cargarCartera, iniciarCajon, resumenCajon } from './cajon.js';
import { abrirComentarios, iniciarComentarios } from './comentarios.js';
import { gastadoDelMes } from './gastado.js';
import { estadoParaMona } from './estado-mona.js';
import { pintarPanel } from './panel.js';
import { convertirHoy } from './cajon.js';
import {
  abrirCuenta,
  cuentaDe,
  cuentas,
  elegirOrigen,
  enOtras,
  escucharHojaCuenta,
  hayCuentas,
  iniciarCuentas,
  monedaDe,
  nombrePrincipal,
  pintarDestinos,
  pintarListaCuentas,
  plataEn,
  saldoPrincipal,
  sumarCuentas,
  leerUltima,
  origenDeCuenta,
} from './cuentas.js';

const $ = (id) => document.getElementById(id);

// Fede, 30/10/2026: ninguna hoja abre el teclado sola, solo al tocar un campo. Cada
// <dialog> tiene autofocus (el foco queda en la hoja y no en su primer input); esto cubre
// el navegador que igual se lo dé a un campo.
const abrirHoja = HTMLDialogElement.prototype.showModal;
HTMLDialogElement.prototype.showModal = function () {
  abrirHoja.call(this);
  const foco = document.activeElement;
  if (foco && this.contains(foco) && foco.matches('input, textarea, select')) foco.blur();
};
const hoy = new Date();
const mesActual = mesDe(hoy);

// modo: 'real' (API) o 'demo' (todo en memoria, mismas reglas)
const estado = { modo: 'demo', datos: null, perfil: null, mesVisto: mesActual, balanceMostrado: 0, resumenMostrado: null, filas: [], pasados: {} };

// ---------- Entrada ----------

let modoEntrada = 'login';

function mostrarEntrada() {
  $('pantalla-app').hidden = true;
  $('pantalla-onboarding').hidden = true;
  $('pantalla-entrada').hidden = false;
  $('mono-entrada').innerHTML = svgMono('feliz');
  mostrarBotonGoogle($('boton-google'), entrarConGoogle).then((hay) => ($('google-entrada').hidden = !hay));
}

async function entrarConGoogle(credencial) {
  mostrarError('error-entrada', null);
  try {
    const r = await api('POST', '/auth/google', { credencial });
    guardarToken(r.token);
    if (r.nuevo && idiomaActual() !== 'es') await api('PATCH', '/perfil', { idioma: idiomaActual() }).catch(() => {});
    await entrarConToken(r.token);
  } catch (err) {
    mostrarError('error-entrada', err.message);
  }
}

async function entrarConToken(token) {
  guardarToken(token);
  estado.modo = 'real';
  await cargar();
  entrarApp();
}

document.querySelectorAll('.pestana').forEach((b) =>
  b.addEventListener('click', () => {
    modoEntrada = b.dataset.modo;
    document.querySelectorAll('.pestana').forEach((x) => x.classList.toggle('activa', x === b));
    $('campo-nombre').hidden = modoEntrada !== 'registro';
    $('boton-entrada').textContent = modoEntrada === 'registro' ? t('Crear cuenta') : t('Entrar');
    $('form-entrada').clave.autocomplete = modoEntrada === 'registro' ? 'new-password' : 'current-password';
  }),
);

$('form-entrada').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  mostrarError('error-entrada', null);
  $('boton-entrada').disabled = true;
  try {
    const cuerpo = { email: f.email.value, clave: f.clave.value };
    if (modoEntrada === 'registro') Object.assign(cuerpo, { nombre: f.nombre.value, idioma: idiomaActual() });
    const r = await api('POST', `/auth/${modoEntrada}`, cuerpo);
    await entrarConToken(r.token);
  } catch (err) {
    const msg = err instanceof ErrorApi && err.status === 404 ? t('Las cuentas todavía no están activas. Mientras, mirá la demo.') : err.message;
    mostrarError('error-entrada', msg);
  } finally {
    $('boton-entrada').disabled = false;
  }
});

$('boton-demo').addEventListener('click', () => {
  estado.modo = 'demo';
  estado.datos = datosDemo(hoy);
  estado.perfil = { moneda: 'USD', nombre: '' };
  entrarApp();
});

// ---------- Recupero de contraseña y cuenta (L1, L2) ----------

$('boton-olvide').addEventListener('click', () => {
  const f = $('form-olvide');
  f.email.value = $('form-entrada').email.value;
  mostrarError('error-olvide', null);
  $('ok-olvide').hidden = true;
  $('hoja-olvide').showModal();
});

$('form-olvide').addEventListener('submit', async (e) => {
  e.preventDefault();
  mostrarError('error-olvide', null);
  $('boton-mandar-olvide').disabled = true;
  try {
    await api('POST', '/auth/olvide', { email: e.target.email.value });
    $('ok-olvide').hidden = false;
    sonar('pop');
  } catch (err) {
    mostrarError('error-olvide', err.message);
  } finally {
    $('boton-mandar-olvide').disabled = false;
  }
});

/** El link del email trae el código después del #, así no viaja al servidor ni queda en logs. */
function codigoRecupero() {
  const m = /^#recuperar=([\w-]+)$/.exec(location.hash);
  return m ? m[1] : null;
}

$('form-recuperar').addEventListener('submit', unaVez(async (e) => {
  e.preventDefault();
  mostrarError('error-recuperar', null);
  try {
    const r = await api('POST', '/auth/recuperar', { codigo: codigoRecupero(), clave: e.target.clave.value });
    history.replaceState(null, '', location.pathname);
    $('hoja-recuperar').close();
    sonar('fanfarria');
    await entrarConToken(r.token);
  } catch (err) {
    mostrarError('error-recuperar', err.message);
  }
}));
window.addEventListener('hashchange', () => {
  if (codigoRecupero() && !$('hoja-recuperar').open) {
    mostrarError('error-recuperar', null);
    $('hoja-recuperar').showModal();
  }
});
$('hoja-recuperar').addEventListener('close', () => history.replaceState(null, '', location.pathname));

$('boton-cuenta').addEventListener('click', () => {
  const f = $('form-cuenta');
  $('cuenta-email').textContent = estado.perfil?.email ?? '';
  pintarCuenta();
  f.confirmacion.value = '';
  f.querySelector('details').open = false;
  mostrarError('error-cuenta', null);
  $('hoja-cuenta').showModal();
});

iniciarComentarios();
$('boton-mejora').addEventListener('click', () => abrirComentarios('inicio'));
$('cuenta-mejora').addEventListener('click', () => {
  $('hoja-cuenta').close();
  abrirComentarios('cuenta');
});

// Panel de uso (Fede, 31/12/2026): el botón aparece solo si el perfil trae `panel` (el back
// además responde 404 a cualquier otro). También se abre con monasafer.com/#panel.
async function cargarPanel() {
  const el = $('panel');
  el.setAttribute('aria-busy', 'true');
  $('recargar-panel').disabled = true;
  try {
    pintarPanel(el, await api('GET', '/panel'));
  } catch (err) {
    el.innerHTML = `<p class="error">${err.message}</p>`;
  } finally {
    el.removeAttribute('aria-busy');
    $('recargar-panel').disabled = false;
  }
}
function abrirPanel() {
  if (!estado.perfil?.panel) return;
  const pantalla = $('pantalla-panel');
  if (!pantalla.open) {
    $('panel').innerHTML = '<p class="ayuda">Contando bananas… 🍌</p>';
    pantalla.showModal();
    history.pushState({ panel: true }, '');
  }
  sonar('toque');
  cargarPanel();
}
$('cuenta-panel').addEventListener('click', () => {
  $('hoja-cuenta').close();
  abrirPanel();
});
$('recargar-panel').addEventListener('click', unaVez(cargarPanel));
$('pantalla-panel').addEventListener('close', () => {
  if (history.state?.panel) history.back();
});
window.addEventListener('popstate', () => {
  if ($('pantalla-panel').open && !history.state?.panel) $('pantalla-panel').close();
});
function panelPorLink() {
  if (location.hash !== '#panel' || !estado.perfil?.panel) return;
  history.replaceState(null, '', location.pathname);
  abrirPanel();
}

$('boton-borrar-cuenta').addEventListener('click', unaVez(async () => {
  mostrarError('error-cuenta', null);
  try {
    await api('DELETE', '/perfil', { confirmacion: $('form-cuenta').confirmacion.value });
    $('hoja-cuenta').close();
    salir();
  } catch (err) {
    mostrarError('error-cuenta', err.message);
  }
}));

function salir() {
  guardarToken(null);
  olvidarGoogle();
  estado.datos = null;
  mostrarEntrada();
}

$('boton-salir').addEventListener('click', salir);

function entrarApp() {
  $('pantalla-entrada').hidden = true;
  $('pantalla-app').hidden = false;
  $('demo').hidden = estado.modo !== 'demo';
  $('boton-salir').textContent = estado.modo === 'demo' ? t('Entrar') : t('Salir');
  $('boton-cuenta').hidden = estado.modo !== 'real';
  $('boton-mejora').hidden = estado.modo !== 'real';
  cargarConfigPremium();
  configurarMoneda(estado.perfil?.moneda ?? 'USD');
  estado.mesVisto = mesActual;
  estado.pasados = {};
  estado.movimientosPasados = {};
  chat.length = 0;
  cargarCajon();
  const nuevo = estado.modo === 'real' && estado.datos.gastos.length === 0 && estado.datos.perfil.saldo === 0 && !estado.datos.perfil.ingresoMensual;
  if (nuevo) return empezarOnboarding();
  pintar();
}

function empezarOnboarding() {
  $('pantalla-app').hidden = true;
  iniciarOnboarding({
    nombre: estado.perfil?.nombre ?? '',
    mes: mesActual,
    // Las cuentas nacen en USD: si sigue así, se sugiere la del país (Argentina → ARS).
    moneda: estado.perfil?.moneda && estado.perfil.moneda !== 'USD' ? estado.perfil.moneda : monedaSugerida(),
    monedas: MONEDAS,
    guardarMoneda: async (moneda) => {
      if (moneda === estado.perfil?.moneda) return;
      await api('PATCH', '/perfil', { moneda });
      estado.perfil.moneda = moneda;
    },
    guardarPlata: async (saldo, ingreso) => {
      await api('PATCH', '/perfil', { saldo, ingresoMensual: ingreso });
      await cargar();
    },
    crearGasto: async (g) => {
      await api('POST', '/gastos', g);
      await cargar();
    },
    balance: () => resumenDelMes(estado.datos, hoy, mesActual).balance,
    alTerminar: () => {
      $('pantalla-app').hidden = false;
      pintar();
    },
  });
}

async function cargar() {
  const [datos, perfil] = await Promise.all([api('GET', '/datos'), api('GET', '/perfil')]);
  // Primero el perfil: las cuentas en otra moneda se pasan con el dólar que eligió (Fede, 20/11).
  estado.perfil = perfil;
  await sumarCuentas(datos, perfil);
  estado.datos = datos;
  estado.pasados = {};
  estado.movimientosPasados = {};
  if (perfil.idioma && perfil.idioma !== idiomaActual()) {
    cambiarIdioma(perfil.idioma);
    pintarIdioma();
  }
}

// ---------- Acciones (real: API y recarga · demo: en memoria) ----------

async function ejecutar(real, demo) {
  if (estado.modo === 'real') {
    await real();
    await cargar();
  } else demo(estado.datos);
  pintar();
}

/** Mueve plata de una cuenta que no es la principal en la demo (`monto` en la moneda de la persona). */
function moverEnDemo(d, cuentaId, monto, cantidad) {
  if (cuentaId === 'ninguna') return;
  d.perfil.saldo += monto;
  const c = cuentaId && d.cuentas?.find((x) => x.id === cuentaId);
  if (c) {
    c.saldo += cantidad ?? monto;
    d.enOtras = (d.enOtras ?? 0) + monto;
  }
}

/** Lo que se descuenta al pagar: un grupo, lo que le falta (sin lo ya pagado de adentro), como el back. */
const cuantoPagar = (l) => (l.tipo === 'grupo' ? l.pendiente : l.monto);

/**
 * Con más de una cuenta pregunta de cuál sale (Fede, 3/11); null si se canceló.
 * Con una sola, la principal sin preguntar.
 */
const origenPara = (nombre, monto) => elegirOrigen(monto, t('Pagar {nombre} · {monto}', { nombre, monto: plata(monto) }));

const acciones = {
  /** `origen` ({cuentaId, cantidad}) solo al pagar: de qué cuenta sale. */
  pagar: (l, pagar, origen = null) =>
    ejecutar(
      () =>
        pagar
          ? api('POST', `/gastos/${l.gastoId}/meses/${estado.mesVisto}/pagar`, origen?.cuentaId ? origen : undefined)
          : api('DELETE', `/gastos/${l.gastoId}/meses/${estado.mesVisto}/pagar`),
      (d) => {
        let e = d.estados.find((x) => x.gastoId === l.gastoId && x.mes === estado.mesVisto);
        if (!e) d.estados.push((e = { gastoId: l.gastoId, mes: estado.mesVisto, pagado: false }));
        if (pagar) {
          const cuanto = cuantoPagar(l);
          Object.assign(e, { pagado: true, montoPagado: cuanto, cuentaId: origen?.cuentaId ?? null, cantidadPagada: origen?.cantidad ?? null });
          moverEnDemo(d, e.cuentaId, -cuanto, e.cantidadPagada === null ? null : -e.cantidadPagada);
        } else {
          const cuanto = e.montoPagado ?? l.monto;
          moverEnDemo(d, e.cuentaId, cuanto, e.cantidadPagada);
          Object.assign(e, { pagado: false, montoPagado: 0, cuentaId: null, cantidadPagada: null });
        }
      },
    ),
  /**
   * "Pagué algo" (Fede, 21/11): un gasto que nace pagado (`origen` como al pagar: de qué cuenta
   * salió, o 'ninguna'). También lo usa Mona con `yaPagado`.
   */
  crearPagado: (g, origen = null) => {
    const cuentaId = origen?.cuentaId ?? null;
    return ejecutar(
      async () => {
        const nuevo = await api('POST', '/gastos', g);
        await api('POST', `/gastos/${nuevo.id}/meses/${g.mesInicio}/pagar`, cuentaId ? origen : undefined);
      },
      (d) => {
        const id = `demo-${Date.now()}`;
        d.gastos.push({ ...g, id });
        d.estados.push({ gastoId: id, mes: g.mesInicio, pagado: true, montoPagado: g.monto, cuentaId, cantidadPagada: origen?.cantidad ?? null });
        moverEnDemo(d, cuentaId, -g.monto, origen?.cantidad == null ? null : -origen.cantidad);
      },
    );
  },
  guardarGasto: (id, g) =>
    ejecutar(
      () => (id ? api('PATCH', `/gastos/${id}`, g) : api('POST', '/gastos', g)),
      (d) => {
        const previo = id && d.gastos.find((x) => x.id === id);
        if (previo && previo.tipo === 'reserva' && previo.modoReserva !== 'manual' && g.modoReserva === 'manual') anotarLoQueBajo(d, previo);
        if (id) Object.assign(previo, g);
        else d.gastos.push({ ...g, id: `demo-${Date.now()}` });
      },
    ),
  borrarGasto: (id) =>
    ejecutar(
      () => api('DELETE', `/gastos/${id}`),
      // Borrar un grupo se lleva lo de adentro (y Deshacer lo trae), como el back.
      (d) => {
        d.borrados = { ...d.borrados, [id]: d.gastos.filter((x) => x.grupoId === id) };
        d.gastos = d.gastos.filter((x) => x.id !== id && x.grupoId !== id);
      },
    ),
  /** Crea un grupo y mete adentro los gastos elegidos (Fede, 3/11). */
  crearGrupo: (grupo, ids) =>
    ejecutar(
      async () => {
        const g = await api('POST', '/gastos', grupo);
        for (const id of ids) await api('PATCH', `/gastos/${id}`, { grupoId: g.id });
      },
      (d) => {
        const id = `demo-${Date.now()}`;
        d.gastos.push({ ...grupo, id });
        for (const x of d.gastos) if (ids.includes(x.id)) x.grupoId = id;
      },
    ),
  restaurarGasto: (g) =>
    ejecutar(
      () => api('POST', `/gastos/${g.id}/restaurar`),
      (d) => d.gastos.push(g, ...(d.borrados?.[g.id] ?? [])),
    ),
  montoDelMes: (gastoId, mes, montoDelMes) =>
    ejecutar(
      () => api('PUT', `/gastos/${gastoId}/meses/${mes}`, { montoDelMes }),
      (d) => {
        const e = d.estados.find((x) => x.gastoId === gastoId && x.mes === mes);
        if (e) e.montoDelMes = montoDelMes;
        else d.estados.push({ gastoId, mes, pagado: false, montoDelMes });
      },
    ),
  /**
   * Plata que salió de una cuenta (`cantidad` en su moneda, `monto` en la de la persona).
   * Con `gasto` (el nombre) queda un gasto puntual del mes pagado desde esa cuenta, así cuenta
   * en las métricas; si no, solo baja el saldo de la cuenta.
   */
  retirar: (c, cantidad, monto, gasto) => {
    const cuentaId = c.id === 'principal' ? null : c.id;
    const g = gasto && { nombre: gasto.slice(0, 60), emoji: '💸', monto, tipo: 'puntual', mesInicio: mesActual };
    return ejecutar(
      async () => {
        if (g) {
          const nuevo = await api('POST', '/gastos', g);
          await api('POST', `/gastos/${nuevo.id}/meses/${mesActual}/pagar`, cuentaId ? { cuentaId, cantidad } : undefined);
        } else if (cuentaId) await api('PATCH', `/cuentas/${cuentaId}`, { saldo: c.saldo - cantidad });
        else await api('PATCH', '/perfil', { saldo: c.saldo - cantidad });
      },
      (d) => {
        if (g) {
          const id = `demo-${Date.now()}`;
          d.gastos.push({ ...g, id });
          d.estados.push({ gastoId: id, mes: mesActual, pagado: true, montoPagado: monto, cuentaId, cantidadPagada: cuentaId ? cantidad : null });
        }
        moverEnDemo(d, cuentaId, -monto, -cantidad);
      },
    );
  },
  usar: (gastoId, monto, nota, origen = null) =>
    ejecutar(
      () => api('POST', `/gastos/${gastoId}/usos`, { mes: mesActual, monto, nota, ...(origen?.cuentaId ? origen : {}) }),
      (d) => {
        d.usos.push({ id: `demo-${Date.now()}`, gastoId, mes: mesActual, monto, nota, cuentaId: origen?.cuentaId ?? null });
        moverEnDemo(d, origen?.cuentaId, -monto, origen?.cantidad == null ? null : -origen.cantidad);
      },
    ),
  guardarPlata: (saldo, ingresoMensual) =>
    ejecutar(
      () => api('PATCH', '/perfil', { saldo, ingresoMensual }),
      // `saldo` es el de la cuenta principal; las otras cuentas se suman aparte.
      (d) => Object.assign(d.perfil, { saldo: saldo + (d.enOtras ?? 0), ingresoMensual }),
    ),
  /** El sueldo de todos los meses (null: no cobra uno fijo). */
  guardarSueldo: (ingresoMensual) =>
    ejecutar(
      () => api('PATCH', '/perfil', { ingresoMensual }),
      (d) => Object.assign(d.perfil, { ingresoMensual }),
    ),
  /** Ingreso extra en cualquier momento del mes; devuelve su id para el Deshacer. */
  // Con `cuentaId`, entra a esa cuenta: `cantidad` en su moneda, `monto` en la de la persona.
  sumarIngreso: async (monto, detalle, cuentaId = null, cantidad = null) => {
    let id = null;
    await ejecutar(
      async () => (id = (await api('POST', '/ingresos', { monto, detalle, cuentaId, cantidad })).ingreso.id),
      (d) => {
        id = `demo-${Date.now()}`;
        d.ingresosExtra = [...(d.ingresosExtra ?? []), { id, mes: mesActual, monto, detalle, cuentaId, cantidad }];
        d.perfil.saldo += monto;
        if (cuentaId) {
          d.cuentas.find((c) => c.id === cuentaId).saldo += cantidad;
          d.enOtras += monto;
        }
      },
    );
    return id;
  },
  borrarIngreso: (id) =>
    ejecutar(
      () => api('DELETE', `/ingresos/${id}`),
      (d) => {
        const i = (d.ingresosExtra ?? []).find((x) => x.id === id);
        if (!i) return;
        d.ingresosExtra = d.ingresosExtra.filter((x) => x !== i);
        d.perfil.saldo -= i.monto;
        const c = i.cuentaId && d.cuentas.find((x) => x.id === i.cuentaId);
        if (c) {
          c.saldo -= i.cantidad;
          d.enOtras -= i.monto;
        }
      },
    ),
  // Fede (29/12): entra a la cuenta elegida, o a ninguna (ya lo habías puesto en el saldo).
  cobrar: (destino = null) =>
    ejecutar(
      () => api('POST', '/perfil/cobrar-ingreso', destino?.cuentaId ? destino : {}),
      (d) => {
        moverEnDemo(d, destino?.cuentaId, ingresoDelMes(d.perfil, mesActual), destino?.cantidad ?? null);
        d.perfil.ingresoCobradoMes = mesActual;
        d.perfil.ingresoMeses = [...(d.perfil.ingresoMeses ?? []).filter((i) => i.mes !== mesActual), { mes: mesActual, monto: 0 }];
      },
    ),
  /** Ingreso distinto en un mes (Fede, 29/12); null vuelve al de siempre. */
  ingresoDelMes: (mes, monto) =>
    ejecutar(
      () => api('PUT', `/perfil/ingreso/${mes}`, { monto }),
      (d) => {
        const otros = (d.perfil.ingresoMeses ?? []).filter((i) => i.mes !== mes);
        d.perfil.ingresoMeses = monto === null ? otros : [...otros, { mes, monto }];
      },
    ),
};

// ---------- Pantalla del mes ----------

function animarNumero(el, desde, hasta, formato = plata, dura = 600) {
  if (desde === hasta) {
    el.textContent = formato(hasta);
    return;
  }
  const inicio = performance.now();
  const paso = (ahora) => {
    const p = Math.min(1, (ahora - inicio) / dura);
    el.textContent = formato(Math.round(desde + (hasta - desde) * (1 - Math.pow(1 - p, 3))));
    if (p < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

/** Un "−US$ 60" que vuela desde la fila hasta el número que cambia (M3). */
function volarMonto(desde, hacia, texto) {
  if (!desde || !hacia) return;
  const a = desde.getBoundingClientRect();
  const b = hacia.getBoundingClientRect();
  const chip = document.createElement('div');
  chip.className = 'monto-volador';
  chip.textContent = texto;
  document.body.append(chip);
  const x0 = a.left + a.width - 90;
  const y0 = a.top + a.height / 2 - 14;
  const x1 = b.left + b.width / 2 - 40;
  const y1 = b.top + b.height / 2 - 14;
  chip
    .animate(
      [
        { transform: `translate(${x0}px, ${y0}px) scale(0.6)`, opacity: 0 },
        { transform: `translate(${x0}px, ${y0 - 30}px) scale(1.15)`, opacity: 1, offset: 0.25 },
        { transform: `translate(${x1}px, ${y1}px) scale(0.9)`, opacity: 1, offset: 0.85 },
        { transform: `translate(${x1}px, ${y1}px) scale(0.4)`, opacity: 0 },
      ],
      { duration: 750, easing: 'cubic-bezier(.5,0,.3,1)' },
    )
    .finished.then(() => chip.remove());
}

function golpe(el) {
  el?.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(1.18)', color: 'var(--selva)' }, { transform: 'scale(1)' }],
    { duration: 420, easing: 'ease-out' },
  );
}

// ---------- Tarjetas de crédito (Fede, 4/11) ----------
// Una tarjeta es un grupo con marca: le anotás lo que comprás con ella y pagás el total.
const esTarjeta = (g) => g?.tipo === 'grupo' && !!g.tarjeta;
const MARCAS = ['visa', 'mastercard', 'amex', 'otra'];
const nombreMarca = (m) => ({ visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express' })[m] ?? t('Otra');
/** El iconito de la marca, dibujado con CSS (sin logos ni librerías). */
function marcaHtml(m) {
  if (m === 'visa') return '<span class="marca marca-visa" aria-hidden="true">VISA</span>';
  if (m === 'mastercard') return '<span class="marca marca-mastercard" aria-hidden="true"><i></i><i></i></span>';
  if (m === 'amex') return '<span class="marca marca-amex" aria-hidden="true">AMEX</span>';
  return '<span class="marca marca-otra" aria-hidden="true">💳</span>';
}
/** Chips para elegir la marca; `alElegir` recibe la marca tocada. */
function pintarMarcas(cont, elegida, alElegir) {
  cont.replaceChildren(
    ...MARCAS.map((m) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `chip chip-marca${m === elegida ? ' activo' : ''}`;
      b.setAttribute('aria-pressed', String(m === elegida));
      b.innerHTML = `${marcaHtml(m)}<span></span>`;
      b.querySelector('span:last-child').textContent = m === 'amex' ? 'Amex' : nombreMarca(m);
      b.addEventListener('click', () => {
        sonar('toque');
        alElegir(m);
        pintarMarcas(cont, m, alElegir);
      });
      return b;
    }),
  );
}
const tarjetaPagadaEn = (id, mes) => !!estado.datos.estados.find((x) => x.gastoId === id && x.mes === mes)?.pagado;

function etiquetaTipo(l, g) {
  const corto = (m) => nombreMes(m).split(' ')[0].toLowerCase();
  const soloEste = l.tipo === 'puntual' || (l.tipo === 'reserva' && !g?.recurrente);
  const duracion = soloEste ? t('solo este mes') : g?.mesFin ? t('hasta {mes}', { mes: corto(g.mesFin) }) : t('todos los meses');
  if (esTarjeta(g)) {
    const n = l.items?.length ?? 0;
    return `${t('tarjeta')} · ${!n ? t('sin compras, tocá + para anotar') : n === 1 ? t('1 compra') : t('{n} compras', { n })}`;
  }
  if (l.tipo === 'grupo') {
    const n = l.items?.length ?? 0;
    const cuantos = !n ? t('vacío, tocá + para sumar') : n === 1 ? t('1 gasto') : t('{n} gastos', { n });
    return `${t('grupo')} · ${cuantos} · ${g?.mesFin === g?.mesInicio ? t('solo este mes') : duracion}`;
  }
  if (!soloEste && l.monto === 0 && g?.monto) return t('salteado este mes');
  if (l.tipo !== 'reserva') return duracion;
  return `${t('reserva')} · ${g?.modoReserva === 'manual' ? t('cargás los usos') : t('baja con los días')} · ${duracion}`;
}

/**
 * En la demo, lo mismo que hace el back al pasar a "cargo cada uso" una reserva que bajaba
 * sola: lo que ya bajó con los días queda como un uso sin saldo, así no vuelve a llenarse.
 */
function anotarLoQueBajo(d, g) {
  if (!vigente(g, mesActual)) return;
  const e = d.estados.find((x) => x.gastoId === g.id && x.mes === mesActual);
  if (e?.pagado) return;
  const monto = e?.montoDelMes ?? montoBase(g, mesActual);
  const usado = d.usos.filter((u) => u.gastoId === g.id && u.mes === mesActual).reduce((s, u) => s + u.monto, 0);
  const consumido = consumidoPorDias(monto, usado, mesActual, new Date());
  if (consumido > 0)
    d.usos.push({ id: `demo-${Date.now()}-dias`, gastoId: g.id, mes: mesActual, monto: consumido, nota: '', sinSaldo: true, porDias: true, fecha: new Date().toISOString() });
}

function filaGasto(l) {
  const g = estado.datos.gastos.find((x) => x.id === l.gastoId);
  const li = document.createElement('li');
  li.className = `gasto gasto-${l.tipo}${l.pagado ? ' pagado' : ''}`;
  li.tabIndex = 0;
  // M1: con usos cargados a mano, si te pasaste lo que queda se muestra en negativo.
  // El balance no cambia: lo usado ya salió del saldo y la reserva no resta menos de 0.
  const quedaReal = l.tipo === 'reserva' && g?.modoReserva === 'manual' ? l.monto - (l.usado ?? 0) : l.pendiente;
  const pasada = l.tipo === 'reserva' && quedaReal < 0;
  if (pasada) li.classList.add('pasada');
  const frasco = l.tipo === 'reserva' ? `<div class="frasco"><span style="width:${l.monto ? (Math.max(0, quedaReal) / l.monto) * 100 : 0}%"></span></div>` : '';
  const grupo = l.tipo === 'grupo';
  // Un grupo vacío no tiene nada que pagar: solo el + para sumarle el primer gasto.
  const puedePagar = l.tipo !== 'reserva' && !(grupo && !l.items?.length && !l.monto);
  // Fede (2/11): a un grupo (la Visa) se le cargan gastos desde la fila, como a una reserva.
  // Fede (23/10): a una reserva se le carga un uso desde la fila, sin abrirla. Si bajaba
  // sola, al cargar el primero pasa a "cargo cada uso" (ver abrirReserva).
  const tarjeta = esTarjeta(g);
  // A una tarjeta pagada se le sigue anotando: la compra va al resumen siguiente.
  const puedeCargar =
    (l.tipo === 'reserva' && !l.pagado && estado.mesVisto === mesActual) ||
    (grupo && !tarjeta && !l.pagado) ||
    (tarjeta && estado.mesVisto >= mesActual);
  if (tarjeta) li.classList.add('gasto-tarjeta');
  li.innerHTML = `
    <span class="emoji">${tarjeta ? marcaHtml(g.tarjeta) : g?.emoji || '💸'}</span>
    <div class="info">
      <p class="nombre"></p>
      <p class="tipo">${etiquetaTipo(l, g)}</p>
      ${frasco}
    </div>
    <div class="montos">
      <p class="monto">${l.tipo === 'reserva' ? (pasada ? `−${plata(-quedaReal)}` : plata(quedaReal)) : plata(l.monto)}</p>
      ${l.tipo === 'reserva' ? `<p class="de">${pasada ? t('te pasaste de') : t('de')} ${plata(l.monto)}</p>` : ''}
      ${grupo && l.estimado > l.sumaItems ? `<p class="de">${t('cargaste {monto}', { monto: plata(l.sumaItems) })}</p>` : ''}
    </div>
    ${puedePagar ? `<button class="check" aria-label="${l.pagado ? t('Desmarcar pagado') : t('Marcar pagado')}">${l.pagado ? '✓' : ''}</button>` : ''}
    ${puedeCargar ? `<button class="cargar" aria-label="${tarjeta ? t('Anotar una compra con la tarjeta') : grupo ? t('Agregar un gasto al grupo') : t('Cargar un uso')}">+</button>` : ''}`;
  li.querySelector('.nombre').textContent = l.nombre;
  li.dataset.fila = estado.filas.length;
  estado.filas.push(l);
  return li;
}

// Un solo listener en la lista (delegación): las filas se rehacen en cada pintar() y al
// cambiar de mes dejaban de responder; así el click no depende de la fila que lo recibe.
$('gastos').addEventListener('click', async (e) => {
  const li = e.target.closest('.gasto');
  const l = li && estado.filas[li.dataset.fila];
  if (!l) return;
  const g = estado.datos.gastos.find((x) => x.id === l.gastoId);
  if (e.target.closest('.cargar')) {
    sonar('pop');
    if (l.tipo === 'grupo') abrirGasto(null, g);
    else abrirReserva(l, g, true);
    return;
  }
  if (!e.target.closest('.check')) {
    sonar('toque');
    if (l.tipo === 'reserva') abrirReserva(l, g);
    else if (l.tipo === 'grupo') abrirGrupo(l.gastoId);
    else abrirGasto(g);
    return;
  }
  const pagar = !l.pagado;
  let origen = null;
  if (pagar) {
    const cuanto = cuantoPagar(l);
    origen = await origenPara(l.nombre, cuanto);
    if (!origen) return;
    // M3: la moneda vuela de la fila al saldo y a "por gastar", suena y el mono la atrapa.
    sonar('moneda');
    volarMonto(li, $('valor-saldo'), `−${plata(cuanto)}`);
    setTimeout(() => volarMonto(li, $('valor-gastar'), `−${plata(cuanto)}`), 120);
    saltoMono();
    if (l.tipo === 'grupo') $('frase').textContent = t('¡{nombre} pagada entera! Todo lo de adentro, listo 🍌', { nombre: l.nombre });
  } else sonar('toque');
  try {
    await acciones.pagar(l, pagar, origen);
  } catch (err) {
    avisar(err);
  }
});

// D1: Mona sigue el dedo o el mouse con los ojos y reacciona cuando la tocás.
document.addEventListener('pointermove', (e) => {
  for (const pupilas of document.querySelectorAll('.pupilas')) {
    const r = pupilas.closest('svg').getBoundingClientRect();
    if (!r.width) continue;
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / 200) * 4;
    pupilas.setAttribute('transform', `translate(${((dx / d) * k).toFixed(1)} ${((dy / d) * k).toFixed(1)})`);
  }
});

let cosquilla = 0;
$('mono').addEventListener('click', () => {
  sonar(cosquilla % 3 === 2 ? 'fanfarria' : 'pop');
  $('frase').textContent = t(cosquillas[cosquilla++ % cosquillas.length]);
  $('mono').animate(
    [{ transform: 'rotate(0) scale(1)' }, { transform: 'rotate(-12deg) scale(1.1)' }, { transform: 'rotate(10deg) scale(1.05)' }, { transform: 'rotate(0) scale(1)' }],
    { duration: 520, easing: 'ease-out' },
  );
});

// El sello de Premium de la cabecera: Mona festeja y tira estrellitas.
const FRASES_PREMIUM = ['Sos Premium: te cuido la plata el doble 🍌', 'Corona puesta. Hoy mando yo 👑', 'Premium y con bananas de sobra 😎'];
let fraseCorona = 0;
$('sello-premium').addEventListener('click', () => {
  sonar('fanfarria');
  $('frase').textContent = t(FRASES_PREMIUM[fraseCorona++ % FRASES_PREMIUM.length]);
  saltoMono();
  const caja = $('tarjeta-balance').getBoundingClientRect();
  for (let i = 0; i < 14; i++) {
    const e = document.createElement('span');
    e.className = 'estrellita';
    e.textContent = i % 3 ? '✦' : '🍌';
    e.style.left = `${caja.left + caja.width * 0.18}px`;
    e.style.top = `${caja.top + caja.height * 0.3}px`;
    document.body.append(e);
    const ang = (Math.PI * 2 * i) / 14;
    const dist = 60 + Math.random() * 50;
    e.animate(
      [{ transform: 'translate(0,0) scale(0.4)', opacity: 1 }, { transform: `translate(${Math.cos(ang) * dist}px, ${Math.sin(ang) * dist}px) scale(1.1)`, opacity: 0 }],
      { duration: 800 + Math.random() * 300, easing: 'cubic-bezier(.2,.7,.3,1)' },
    ).onfinish = () => e.remove();
  }
});

function saltoMono() {
  $('mono').animate(
    [{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(-18px) rotate(-8deg)' }, { transform: 'translateY(0) rotate(0)' }],
    { duration: 450, easing: 'ease-out' },
  );
}

function pintar(direccion = 0) {
  if (estado.mesVisto < mesActual) return pintarPasado(direccion);
  $('pantalla-app').classList.remove('viendo-pasado');
  $('vacio-pasado').hidden = true;
  // Fede (30/12): un mes futuro es una estimación.
  $('etiqueta-balance').textContent = estado.mesVisto === mesActual ? t('Balance del mes') : t('Balance estimado');
  const d = estado.datos;
  const r = resumenDelMes(d, hoy, estado.mesVisto);
  $('titulo-mes').textContent = estado.mesVisto === mesActual ? `${nombreMes(estado.mesVisto)} · ${t('hoy')}` : nombreMes(estado.mesVisto);
  pintarOtroMes();
  // Para atrás solo si hay algo que ver: algún gasto que empezó antes de este mes.
  $('mes-anterior').disabled = estado.mesVisto === mesActual && !d.gastos.some((g) => g.mesInicio < mesActual);

  // Fede (29/12): la celda de saldo muestra el de hoy en todos los meses. El balance de un
  // mes futuro sí arrastra los ingresos y gastos estimados de los meses previos: es el
  // balance del motor (dic: 100 − 20 = 80; ene: 80 − 60 = 20; feb: 20 + 100 − 60 = 60).
  const esActual = estado.mesVisto === mesActual;
  const saldoHoy = esActual ? r.inicio : resumenDelMes(d, hoy, mesActual).inicio;
  const grande = r.balance;
  const animo = animoPara(grande, d.perfil.ingresoMensual?.monto ?? 0);
  const premium = esPremium();
  $('mono').innerHTML = svgMono(animo, premium);
  $('sello-premium').hidden = !premium;
  $('tarjeta-balance').classList.toggle('premium', premium);
  const opciones = frases[animo];
  $('frase').textContent = t(opciones[(Number(r.mes.slice(5)) + r.gastos.length) % opciones.length]);
  pintarBotonPruebaPremium();
  $('tarjeta-balance').dataset.animo = animo;
  // Fede (2/11): el balance es lo que tenés en las cuentas menos los gastos, y ya. Lo que
  // sobró de meses anteriores ya está en el saldo: no se muestra aparte.
  animarNumero($('balance'), estado.balanceMostrado, grande);
  estado.balanceMostrado = grande;
  $('linea-acumulado').textContent = '';
  $('ahorrar-mes').hidden = !esActual || r.balance <= 0;
  // Cuánto vengo gastando (Fede, 19/12): siempre a la vista en el mes en curso.
  $('linea-gastado').hidden = !esActual;
  if (esActual) $('linea-gastado').textContent = t('🧾 Llevás gastado {monto} este mes', { monto: plata(gastadoDelMes(r.gastos)) });

  // Mismo mes que antes: los números cuentan desde el valor anterior (se nota el impacto).
  const previo = estado.resumenMostrado?.mes === r.mes ? estado.resumenMostrado : r;
  $('resumen').innerHTML = `
    <button class="celda" id="celda-saldo"><p class="etiqueta">${hayCuentas() ? t('Saldo · {n} 💳', { n: cuentas().length + 1 }) : t('Saldo hoy ✎')}</p><p id="valor-saldo"></p></button>
    <button class="celda" id="celda-ingreso"><p class="etiqueta">${esActual ? t('Ingreso ＋') : t('Ingreso ✎')}</p><p class="mas">+${plata(r.ingreso)}</p></button>
    <div class="celda" id="celda-gastar"><p class="etiqueta">${t('Por gastar')}</p><p class="menos" id="valor-gastar"></p></div>`;
  // Fede (3/11): tocar el saldo abre primero "Tu plata" (corregir saldo o sueldo).
  $('celda-saldo').addEventListener('click', () => (sonar('toque'), abrirPlata()));
  // Fede (29/12): en un mes futuro, tocar el ingreso lo cambia solo para ese mes.
  $('celda-ingreso').addEventListener('click', () => (esActual ? abrirIngreso() : (sonar('toque'), abrirIngresoMes(estado.mesVisto))));
  animarNumero($('valor-saldo'), previo.saldo ?? saldoHoy, saldoHoy, plata, 900);
  animarNumero($('valor-gastar'), previo.totalPendiente, r.totalPendiente, (c) => `−${plata(c)}`, 900);
  if (previo.saldo != null && previo.saldo !== saldoHoy) golpe($('valor-saldo'));
  if (previo.totalPendiente !== r.totalPendiente) golpe($('valor-gastar'));
  estado.resumenMostrado = { mes: r.mes, saldo: saldoHoy, totalPendiente: r.totalPendiente };

  const ingreso = d.perfil.ingresoMensual;
  const aCobrar = ingresoDelMes(d.perfil, mesActual);
  const cobrar = esActual && aCobrar > 0 && (d.perfil.ingresoCobradoMes === mesActual || (ingreso && hoy.getDate() >= ingreso.diaCobro));
  $('aviso-cobro').hidden = !cobrar;
  if (cobrar) $('aviso-cobro').textContent = t('¿Ya cobraste los {monto} de este mes? Tocá para sumarlos al saldo 🍌', { monto: plata(aCobrar) });

  pintarAviso();
  const lista = $('gastos');
  estado.filas = [];
  // Las tarjetas van arriba de todo (Fede, 4/11).
  const porId = new Map(d.gastos.map((g) => [g.id, g]));
  // Fede (20/11): lo que se sacó de un mes ("Solo en diciembre" al borrar, monto del mes 0)
  // no se ve ese mes; los demás meses siguen igual.
  const salteado = (l) =>
    !l.pagado &&
    d.estados.some((e) => e.gastoId === l.gastoId && e.mes === r.mes && e.montoDelMes === 0) &&
    !d.usos.some((u) => u.gastoId === l.gastoId && u.mes === r.mes);
  const visibles = r.gastos.filter((l) => !salteado(l));
  const orden = [...visibles].sort((a, b) => esTarjeta(porId.get(b.gastoId)) - esTarjeta(porId.get(a.gastoId)));
  lista.replaceChildren(...orden.map(filaGasto));
  $('vacio').hidden = visibles.length > 0;
  // Se animan las filas y no la lista: con la lista animada (transform) Chrome a veces
  // dejaba de registrar los toques sobre los gastos después de cambiar de mes.
  if (direccion) {
    for (const li of lista.children) {
      li.animate([{ opacity: 0, transform: `translateX(${direccion * 40}px)` }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'ease-out' });
    }
  }
}

// ---------- Cajón de bananas (K1) ----------

iniciarCajon({
  estado,
  mesActual,
  recargar: cargar,
  pintar: () => pintar(),
  partido: () => partirBalance(estado.datos, resumenDelMes(estado.datos, hoy, mesActual), estado.datos.ahorros ?? []),
  saltoMono: () => saltoMono(),
  avisar: (err) => avisar(err),
  alertaSuave: (texto, emoji) => alertaSuave(texto, emoji),
  esPremium: () => esPremium(),
  abrirPremium: (motivo) => abrirPremium(motivo),
});
$('ahorrar-mes').addEventListener('click', () => {
  sonar('pop');
  abrirAhorrar();
});
$('boton-cajon').addEventListener('click', abrirCajon);

$('aviso-cobro').addEventListener('click', unaVez(async () => {
  sonar('toque');
  try {
    if (await cobrarSueldo()) {
      sonar('fanfarria');
      saltoMono();
    }
  } catch (err) {
    avisar(err);
  }
}));

// Meses anteriores (Fede, 2/11): hasta 3 atrás para todos, sin tope con Premium.
const MESES_ATRAS_GRATIS = 3;

function moverMes(n) {
  const nuevo = sumarMeses(estado.mesVisto, n);
  if ($('pantalla-app').hidden || document.querySelector('dialog[open]')) return;
  if (n < 0 && $('mes-anterior').disabled) return;
  if (nuevo < sumarMeses(mesActual, -MESES_ATRAS_GRATIS) && !esPremium()) {
    sonar('toque');
    abrirPremium(t('Con Premium ves todos tus meses anteriores, sin límite 📅'));
    return;
  }
  estado.mesVisto = nuevo;
  sonar('pasar');
  pintar(n);
}

/**
 * Mirando otro mes (Fede, 19/12): el encabezado del mes queda pegado arriba, resaltado y con
 * un botón para volver al mes en curso, así nunca se pierde de vista en qué mes estás.
 */
const mesEnFrase = (mes) => (idiomaActual() === 'es' ? nombreMes(mes).toLowerCase() : nombreMes(mes));
const soloMes = (mes) => mesEnFrase(mes).split(' ')[0];

function pintarOtroMes() {
  const otro = estado.mesVisto !== mesActual;
  $('pantalla-app').classList.toggle('otro-mes', otro);
  $('volver-hoy').hidden = !otro;
  if (otro) $('volver-hoy').textContent = t('↩ Volver a {mes} (mes en curso)', { mes: soloMes(mesActual) });
}

function volverAlMesActual() {
  if (estado.mesVisto === mesActual) return;
  const dir = estado.mesVisto > mesActual ? -1 : 1;
  estado.mesVisto = mesActual;
  pintar(dir);
}
$('volver-hoy').addEventListener('click', () => {
  sonar('pasar');
  volverAlMesActual();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

/** Lo gastado en un mes pasado: del back en la cuenta real, del motor en la demo. */
async function mesPasado(mes) {
  if (estado.modo === 'real') return api('GET', `/historial?mes=${mes}`);
  const [h] = historial(estado.datos, mes, mes);
  return { ...h, hayAntes: estado.datos.gastos.some((g) => g.mesInicio < mes) };
}

/**
 * Un mes que ya pasó: no hay saldo guardado de entonces, así que se ve lo que se gastó,
 * sin tocar nada. Lo que sobró se entiende que quedó en el saldo.
 */
async function pintarPasado(direccion) {
  const mes = estado.mesVisto;
  $('pantalla-app').classList.add('viendo-pasado');
  $('titulo-mes').textContent = nombreMes(mes);
  pintarOtroMes();
  // Fede (30/12): en un mes pasado no va la tarjeta del balance; va la franja de lo gastado.
  $('linea-gastado').hidden = false;
  $('linea-acumulado').textContent = '';
  $('ahorrar-mes').hidden = true;
  $('aviso-cobro').hidden = true;
  $('mono').innerHTML = svgMono('feliz', esPremium());
  $('tarjeta-balance').dataset.animo = 'feliz';
  let h = estado.pasados[mes];
  if (!h) {
    $('mes-anterior').disabled = true;
    $('linea-gastado').textContent = t('Buscando ese mes… 🔎');
    try {
      h = await mesPasado(mes);
    } catch (err) {
      if (estado.mesVisto !== mes) return;
      estado.mesVisto = sumarMeses(mes, 1);
      pintar();
      if (err instanceof ErrorApi && err.status === 403) abrirPremium(t('Con Premium ves todos tus meses anteriores, sin límite 📅'));
      else avisar(err);
      return;
    }
    estado.pasados[mes] = h;
    if (estado.mesVisto !== mes) return;
  }
  // En la demo no hay Premium: se frena en el tope gratis.
  $('mes-anterior').disabled = !h.hayAntes || (estado.modo !== 'real' && mes <= sumarMeses(mesActual, -MESES_ATRAS_GRATIS));
  $('linea-gastado').textContent = t('🧾 Gastaste {monto} en {mes}', { monto: plata(h.total), mes: soloMes(mes) });
  estado.filas = [];
  const lista = $('gastos');
  lista.replaceChildren(...h.gastos.map(filaPasada));
  $('vacio').hidden = true;
  $('vacio-pasado').hidden = h.gastos.length > 0;
  if (direccion) {
    for (const li of lista.children) {
      li.animate([{ opacity: 0, transform: `translateX(${direccion * 40}px)` }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'ease-out' });
    }
  }
}

/**
 * Resumen de lo gastado en el mes que se mira (Fede, 30/12): se abre al tocar la franja de
 * "Llevás gastado" o "Gastaste". Los montos ya están (resumen del motor o el mes pasado
 * traído); los días se piden aparte y la hoja se repinta cuando llegan.
 */
async function abrirResumenMes() {
  const mes = estado.mesVisto;
  const esActual = mes === mesActual;
  const h = esActual ? null : estado.pasados[mes];
  if (!esActual && !h) return;
  const lineas = esActual ? lineasGastadas(resumenDelMes(estado.datos, hoy, mes).gastos) : h.gastos.filter((l) => l.monto > 0);
  const base = { mes, lineas, hoy: esActual ? hoy.getDate() : null };
  const caja = $('resumen-mes');
  $('titulo-resumen-mes').textContent = t('🧾 Tus gastos de {mes}', { mes: mes.slice(0, 4) === mesActual.slice(0, 4) ? soloMes(mes) : mesEnFrase(mes) });
  let movs = esActual ? null : estado.movimientosPasados?.[mes];
  pintarResumenMes(caja, { ...base, movimientos: movs, cargando: !movs });
  $('hoja-resumen-mes').showModal();
  caja.parentElement.scrollTop = 0;
  if (movs) return;
  try {
    movs = estado.modo === 'real' ? (await api('GET', `/movimientos?mes=${mes}`)).movimientos : movimientosDemo(estado.datos, mes, hoy);
    if (!esActual) estado.movimientosPasados = { ...estado.movimientosPasados, [mes]: movs };
  } catch {
    movs = null;
  }
  if (!$('hoja-resumen-mes').open || estado.mesVisto !== mes) return;
  pintarResumenMes(caja, { ...base, movimientos: movs, cargando: false });
}
$('linea-gastado').addEventListener('click', () => {
  if ($('linea-gastado').textContent === t('Buscando ese mes… 🔎')) return;
  sonar('toque');
  abrirResumenMes();
});

/** Fila de un mes pasado: solo para mirar (sin data-fila, el click no abre nada). */
function filaPasada(l) {
  const li = document.createElement('li');
  li.className = `gasto gasto-${l.tipo} solo-lectura${l.pagado ? ' pagado' : ''}`;
  const grupo = l.tipo === 'grupo' ? `${t('grupo')} · ${l.items?.length === 1 ? t('1 gasto') : t('{n} gastos', { n: l.items?.length ?? 0 })}` : '';
  const detalle = [grupo, l.pagado ? t('pagado ✓') : l.tipo === 'reserva' ? t('reserva') : ''].filter(Boolean).join(' · ');
  li.innerHTML = `
    <span class="emoji">${l.emoji || '💸'}</span>
    <div class="info"><p class="nombre"></p><p class="tipo">${detalle}</p></div>
    <div class="montos"><p class="monto">${plata(l.monto)}</p></div>`;
  li.querySelector('.nombre').textContent = l.nombre;
  return li;
}

$('mes-anterior').addEventListener('click', () => moverMes(-1));
$('mes-siguiente').addEventListener('click', () => moverMes(1));
document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input')) return;
  if (e.key === 'ArrowLeft') moverMes(-1);
  if (e.key === 'ArrowRight') moverMes(1);
});
let toqueX = null;
document.addEventListener('touchstart', (e) => (toqueX = e.touches[0].clientX), { passive: true });
document.addEventListener('touchend', (e) => {
  if (toqueX === null) return;
  const dx = e.changedTouches[0].clientX - toqueX;
  if (Math.abs(dx) > 70) moverMes(dx < 0 ? 1 : -1);
  toqueX = null;
});

// ---------- Hojas ----------

document.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
document.querySelectorAll('dialog').forEach((d) =>
  d.addEventListener('click', (e) => {
    if (e.target === d) d.close();
  }),
);

function mostrarError(id, msg) {
  if (msg) sonar('error');
  $(id).hidden = !msg;
  $(id).textContent = msg ?? '';
}

function avisar(err) {
  if (err instanceof ErrorApi && err.status === 401) {
    guardarToken(null);
    mostrarEntrada();
    return;
  }
  sonar('error');
  alertaSuave(err.message);
}

function alertaSuave(texto, emoji = '🙈') {
  const t = document.createElement('div');
  t.className = 'tostada';
  t.textContent = emoji ? `${emoji} ${texto}` : texto;
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}

// Gasto
const EMOJIS = ['💸', '🏠', '🛒', '🚌', '⛽', '⚡', '💧', '🔥', '📶', '📱', '💳', '🏦', '👟', '👕', '🍔', '☕', '🍺', '🎁', '🎉', '💊', '🏋️', '💇', '🎓', '📚', '🐶', '👶', '🚗', '✈️', '🏖️', '🎬', '🎮', '🎵', '📺', '🛠️', '🧾', '🍌'];
let gastoEditado = null;
let emojiElegido = '💸';

$('emojis').innerHTML = EMOJIS.map((e) => `<button type="button" class="emoji-boton" data-emoji="${e}">${e}</button>`).join('');
$('emojis').addEventListener('click', (e) => {
  const b = e.target.closest('[data-emoji]');
  if (b) {
    emojiAMano = true;
    elegirEmoji(b.dataset.emoji);
  }
});
// Si no eligieron emoji a mano, Mona adivina por el nombre.
const ADIVINAR = [
  [/alquiler|expensa|casa|depto/i, '🏠'], [/s[uú]per|chino|mercado|verdu/i, '🛒'], [/nafta|combustible|ypf|shell/i, '⛽'], [/transporte|sube|colectivo|subte|uber|taxi/i, '🚌'],
  [/luz|gas|agua|edesur|edenor/i, '⚡'], [/internet|wifi|celular|tel[eé]fono/i, '📶'], [/tarjeta|cuota|visa|master/i, '💳'],
  [/zapa|ropa/i, '👟'], [/comida|delivery|resto|cena|almuerzo/i, '🍔'], [/regalo|cumple/i, '🎁'], [/farmacia|m[eé]dic|prepaga|obra social/i, '💊'],
  [/curso|facu|colegio|escuela/i, '🎓'], [/perro|gato|vete/i, '🐶'], [/viaje|vacaciones|vuelo/i, '✈️'],
];
let emojiAMano = false;
$('form-gasto').nombre.addEventListener('input', (e) => {
  if (emojiAMano) return;
  const hallado = ADIVINAR.find(([re]) => re.test(e.target.value));
  elegirEmoji(hallado ? hallado[1] : '💸');
});
function elegirEmoji(e) {
  emojiElegido = e;
  document.querySelectorAll('.emoji-boton').forEach((b) => b.classList.toggle('activo', b.dataset.emoji === e));
}

// Duración y reserva son dos cosas distintas (Fede, 20/10): cualquier gasto, sea reserva
// o no, puede ser de este mes, de varios meses o para siempre. Se traduce al modelo así:
// no reserva + este mes = puntual; no reserva + varios/siempre = fijo (mesFin o null);
// reserva + este mes = reserva no recurrente; reserva + varios/siempre = recurrente.
// Tarjeta (Fede, 4/11): `enTarjeta` es una compra nueva con la tarjeta (`mesTarjeta`: 0 este
// resumen, 1 el siguiente); `tarjeta` es la marca cuando se edita la tarjeta misma.
// "Pagué algo" (Fede, 21/11): `pague` es lo que ya pagaste hoy, de este mes, sin reserva ni
// duración; al guardar pregunta de dónde salió la plata (una cuenta, una reserva, un grupo o
// una tarjeta).
const forma = { duracion: 'mes', meses: 3, reserva: false, modo: 'proporcional', grupo: false, enGrupo: null, enTarjeta: false, mesTarjeta: 1, tarjeta: null, pague: false };

function mesInicioDelForm() {
  if (!gastoEditado && forma.pague) return mesActual;
  if (!gastoEditado && (forma.enTarjeta || enCuotas())) return sumarMeses(estado.mesVisto, forma.mesTarjeta);
  return gastoEditado?.mesInicio ?? estado.mesVisto;
}

/**
 * Un gasto nuevo de varios meses que no es reserva ni grupo: casi siempre son cuotas, y la
 * primera viene el mes que viene (Fede, 31/12: "es lo más normal"). Se elige como el resumen
 * de una tarjeta, con el mes siguiente marcado; se puede pasar a este mes.
 */
const enCuotas = () => !gastoEditado && !forma.pague && !forma.enTarjeta && !forma.reserva && !forma.grupo && forma.duracion === 'hasta';

function pintarForma() {
  document.querySelectorAll('[data-duracion]').forEach((b) => b.classList.toggle('activo', b.dataset.duracion === forma.duracion));
  // Una compra con tarjeta, en simple: una vez, en cuotas o siempre (Fede, 4/11).
  const compra = forma.enTarjeta || esTarjeta(estado.datos.gastos.find((x) => x.id === gastoEditado?.grupoId));
  const textos = compra ? { mes: 'Una vez', hasta: 'En cuotas', siempre: 'Siempre' } : { mes: 'Solo este mes', hasta: 'Varios meses', siempre: 'Siempre' };
  document.querySelectorAll('[data-duracion]').forEach((b) => {
    b.dataset.t = textos[b.dataset.duracion];
    b.textContent = t(b.dataset.t);
  });
  const cuotas = enCuotas();
  $('campo-mes-tarjeta').hidden = !(forma.enTarjeta || cuotas) || !!gastoEditado;
  $('campo-mes-tarjeta').querySelector('legend').textContent = cuotas ? t('¿Cuándo empieza?') : t('¿En qué resumen entra?');
  if (forma.enTarjeta || cuotas) {
    // Con el resumen de este mes ya pagado, la compra va al siguiente.
    const pagada = forma.enTarjeta && tarjetaPagadaEn(forma.enGrupo.id, estado.mesVisto);
    document.querySelectorAll('[data-mes-tarjeta]').forEach((b) => {
      const n = Number(b.dataset.mesTarjeta);
      const mes = nombreMes(sumarMeses(estado.mesVisto, n)).split(' ')[0];
      const cuando = estado.mesVisto !== mesActual ? '' : n ? t('el mes que viene') : t('este mes');
      b.innerHTML = `${mes}${cuando ? `<small>${cuando}</small>` : ''}`;
      b.hidden = pagada && n === 0;
      b.classList.toggle('activo', n === forma.mesTarjeta);
    });
  }
  const editandoTarjeta = esTarjeta(gastoEditado);
  $('campo-duracion').hidden = editandoTarjeta || forma.pague;
  $('campo-marca-editar').hidden = !editandoTarjeta;
  // Gasté (Fede, 21/11): solo qué es y el monto; el ícono se adivina por el nombre.
  $('emojis').hidden = editandoTarjeta || forma.pague;
  $('resumen-gasto').hidden = forma.pague;
  pintarMesDelGasto();
  $('campo-sale').hidden = !forma.pague || !opcionesSale().length;
  if (forma.pague) pintarSale();
  const varios = forma.duracion === 'hasta';
  $('meses-elegir').hidden = !varios;
  $('meses-rapidos').hidden = !varios;
  $('meses-n').textContent = forma.meses;
  $('meses-palabra').textContent = forma.meses === 1 ? t('mes') : t('meses');
  $('meses-menos').disabled = forma.meses <= 2;
  document.querySelectorAll('[data-meses]').forEach((b) => b.classList.toggle('activo', Number(b.dataset.meses) === forma.meses));
  $('es-reserva').checked = forma.reserva;
  // Adentro de un grupo van gastos comunes (ni reservas ni otro grupo); un grupo no es reserva.
  // Un grupo se crea aparte (Crear grupo); en este formulario solo se edita.
  $('campo-tipo').hidden = !!forma.enGrupo || !!gastoEditado?.grupoId || forma.grupo || forma.pague;
  $('campo-reserva').hidden = forma.grupo;
  $('campo-modo').hidden = !forma.reserva || forma.grupo;
  $('etiqueta-monto-gasto').textContent = forma.grupo ? t('Estimado (opcional)') : t('Monto');
  $('form-gasto').monto.required = !forma.grupo;
  document.querySelectorAll('#campo-modo [data-modo]').forEach((b) => b.classList.toggle('activo', b.dataset.modo === forma.modo));

  // Resumen en palabras de lo que va a pasar
  const monto = centavos($('form-gasto').monto.value) ?? 0;
  const inicio = mesInicioDelForm();
  const mesCorto = (m) => nombreMes(m).toLowerCase();
  const cuanto = monto ? plata(monto) : t('Este gasto');
  const verbo = forma.reserva ? t('se reservan') : t('se descuentan');
  const v = { cuanto, verbo, inicio: mesCorto(inicio) };
  let texto;
  if (forma.duracion === 'mes') texto = t('{cuanto} {verbo} solo en {inicio}.', v);
  else if (forma.duracion === 'siempre') texto = t('{cuanto} {verbo} todos los meses desde {inicio}, hasta que lo borres.', v);
  else {
    const fin = mesCorto(sumarMeses(inicio, forma.meses - 1));
    texto = t('{cuanto} {verbo} por mes de {inicio} a {fin}. Último mes: {fin}.', { ...v, fin });
  }
  if (forma.reserva) texto += ' ' + (forma.modo === 'manual' ? t('Vas cargando cada uso.') : t('Baja sola a medida que pasan los días.'));
  if (forma.grupo) {
    const cuando = forma.duracion === 'mes' ? t('en {inicio}', v) : forma.duracion === 'siempre' ? t('todos los meses desde {inicio}', v) : t('de {inicio} a {fin}', { ...v, fin: mesCorto(sumarMeses(inicio, forma.meses - 1)) });
    texto = `${t('Un grupo {cuando}: le cargás gastos adentro y vale lo que sumen.', { cuando })} ${monto ? t('Mientras sumen menos, cuenta lo estimado ({monto}).', { monto: plata(monto) }) : ''}`.trim();
  }
  if (forma.enTarjeta) texto += ' ' + t('Lo pagás con {tarjeta}.', { tarjeta: forma.enGrupo.nombre });
  else if (forma.enGrupo) texto += ' ' + t('Va adentro de {grupo}.', { grupo: `${forma.enGrupo.emoji || '💳'} ${forma.enGrupo.nombre}` });
  if (editandoTarjeta) texto = t('Una tarjeta de todos los meses: le anotás compras y pagás el total.');
  $('resumen-gasto').textContent = texto;
}

/**
 * En qué mes cae el gasto nuevo, arriba de todo (Fede, 19/12): la gente no se daba cuenta y lo
 * cargaba en otro mes. Fuera del mes en curso se resalta y se puede pasar a este mes.
 * No va en Gasté (siempre es hoy), en una compra con tarjeta (elige el resumen) ni al editar.
 */
function pintarMesDelGasto() {
  const caja = $('mes-del-gasto');
  caja.hidden = !!gastoEditado || forma.pague || forma.enTarjeta || enCuotas();
  if (caja.hidden) return;
  const inicio = mesInicioDelForm();
  const otro = inicio !== mesActual;
  caja.classList.toggle('otro', otro);
  $('mes-del-gasto-texto').textContent = otro
    ? t('⚠️ Lo cargás en {mes}, no en el mes en curso', { mes: mesEnFrase(inicio) })
    : t('📅 Lo cargás en {mes} (mes en curso)', { mes: mesEnFrase(inicio) });
  $('mes-del-gasto-cambiar').hidden = !otro;
  if (otro) $('mes-del-gasto-cambiar').textContent = t('Pasarlo a {mes}', { mes: soloMes(mesActual) });
}
$('mes-del-gasto-cambiar').addEventListener('click', () => {
  sonar('toque');
  volverAlMesActual();
  pintarForma();
});

document.querySelectorAll('[data-duracion]').forEach((b) =>
  b.addEventListener('click', () => {
    forma.duracion = b.dataset.duracion;
    sonar('toque');
    pintarForma();
  }),
);
document.querySelectorAll('[data-mes-tarjeta]').forEach((b) =>
  b.addEventListener('click', () => {
    forma.mesTarjeta = Number(b.dataset.mesTarjeta);
    sonar('toque');
    pintarForma();
  }),
);
$('meses-menos').addEventListener('click', () => {
  forma.meses = Math.max(2, forma.meses - 1);
  sonar('toque');
  pintarForma();
});
$('meses-mas').addEventListener('click', () => {
  forma.meses = Math.min(60, forma.meses + 1);
  sonar('toque');
  pintarForma();
});
document.querySelectorAll('[data-meses]').forEach((b) =>
  b.addEventListener('click', () => {
    forma.meses = Number(b.dataset.meses);
    sonar('toque');
    pintarForma();
  }),
);
// La explicación de la reserva vive detrás del ⓘ (Fede, 3/11): así el interruptor ocupa una línea.
function mostrarAyudaReserva(ver) {
  $('ayuda-reserva').hidden = !ver;
  $('info-reserva').setAttribute('aria-expanded', String(ver));
}
$('info-reserva').addEventListener('click', (e) => {
  e.preventDefault(); // está dentro del <label>: que no prenda la reserva
  e.stopPropagation();
  const ver = $('ayuda-reserva').hidden;
  mostrarAyudaReserva(ver);
  if (ver) $('ayuda-reserva').animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' });
  sonar('toque');
});
$('es-reserva').addEventListener('change', (e) => {
  forma.reserva = e.target.checked;
  sonar(forma.reserva ? 'pop' : 'toque');
  pintarForma();
});
document.querySelectorAll('#campo-modo [data-modo]').forEach((b) =>
  b.addEventListener('click', () => {
    forma.modo = b.dataset.modo;
    sonar('toque');
    pintarForma();
  }),
);
$('form-gasto').monto.addEventListener('input', pintarForma);

/** Lee un gasto guardado y deja el formulario en los dos ejes. */
function formaDesdeGasto(g) {
  forma.reserva = g?.tipo === 'reserva';
  forma.grupo = g?.tipo === 'grupo';
  forma.modo = g?.modoReserva ?? 'proporcional';
  forma.meses = 3;
  if (!g || g.tipo === 'puntual' || (g.tipo === 'reserva' && !g.recurrente)) forma.duracion = 'mes';
  else if (!g.mesFin) forma.duracion = 'siempre';
  else {
    const [a1, m1] = g.mesInicio.split('-').map(Number);
    const [a2, m2] = g.mesFin.split('-').map(Number);
    const n = (a2 - a1) * 12 + (m2 - m1) + 1;
    forma.duracion = n <= 1 ? 'mes' : 'hasta';
    forma.meses = Math.max(2, n);
  }
}

/** De los dos ejes al modelo del back. */
function gastoDesdeForma() {
  const inicio = mesInicioDelForm();
  const mesFin = forma.duracion === 'hasta' ? sumarMeses(inicio, forma.meses - 1) : null;
  if (forma.grupo && forma.tarjeta) return { tipo: 'grupo', mesFin: gastoEditado?.mesFin ?? null, tarjeta: forma.tarjeta };
  if (forma.grupo) return { tipo: 'grupo', mesFin: forma.duracion === 'mes' ? inicio : mesFin };
  if (forma.reserva) {
    return { tipo: 'reserva', modoReserva: forma.modo, recurrente: forma.duracion !== 'mes', mesFin };
  }
  if (forma.duracion === 'mes') return { tipo: 'puntual', mesFin: null };
  return { tipo: 'fijo', mesFin };
}

/** `enGrupo`: un gasto nuevo que va adentro de ese grupo (la Visa), en el mes que se mira. */
function abrirGasto(g = null, enGrupo = null, pague = false) {
  gastoEditado = g;
  const f = $('form-gasto');
  f.reset();
  mostrarError('error-gasto', null);
  const enTarjeta = esTarjeta(enGrupo);
  $('titulo-hoja-gasto').textContent = enTarjeta
    ? t('Compra con {tarjeta}', { tarjeta: enGrupo.nombre })
    : enGrupo
      ? t('Nuevo gasto en {grupo}', { grupo: `${enGrupo.emoji || '💳'} ${enGrupo.nombre}` })
      : esTarjeta(g) ? t('Editar tarjeta') : g?.tipo === 'grupo' ? t('Editar grupo') : g ? t('Editar gasto') : pague ? t('🧾 Gasté') : t('Nuevo gasto');
  $('boton-guardar-gasto').textContent = pague ? t('Siguiente') : t('Guardar');
  $('boton-borrar-gasto').hidden = !g;
  // El monto del mes que estás mirando: si cambió desde algún mes, el que rige ahí.
  f.monto.value = g ? paraEditar(montoEn(g, estado.mesVisto)) : '';
  f.nombre.value = g?.nombre ?? '';
  elegirEmoji(g?.emoji || '💸');
  emojiAMano = !!g;
  formaDesdeGasto(g);
  forma.pague = pague && !g && !enGrupo;
  forma.sale = null;
  forma.enGrupo = enGrupo;
  // Lo que pagás hoy con la tarjeta te viene el mes que viene (Fede, 4/11): por defecto, el
  // resumen siguiente y de una vez. Si fuiste a mirar otro mes, ese.
  forma.enTarjeta = enTarjeta;
  // Fuera de una tarjeta, unas cuotas arrancan el mes que viene (Fede, 31/12).
  forma.mesTarjeta = !enTarjeta || estado.mesVisto === mesActual || tarjetaPagadaEn(enGrupo?.id, estado.mesVisto) ? 1 : 0;
  forma.tarjeta = esTarjeta(g) ? g.tarjeta : null;
  if (forma.tarjeta) pintarMarcas(document.querySelector('[data-marcas="editar"]'), forma.tarjeta, (m) => (forma.tarjeta = m));
  pintarForma();
  mostrarAyudaReserva(false);
  $('hoja-gasto').showModal();
  // Primero el nombre (Fede, 21/10): con él se adivina el ícono y después va el monto.
}

// El + (Fede, 21/11): dos botones, Gasté (ya pagado) y Gastaré (a futuro).
$('boton-nuevo').addEventListener('click', () => {
  sonar('toque');
  // En un mes pasado no se cargan gastos: se vuelve a hoy y se carga ahí.
  if (estado.mesVisto < mesActual) {
    estado.mesVisto = mesActual;
    pintar(1);
  }
  $('hoja-nuevo').showModal();
});
const nuevoPague = () => {
  $('hoja-nuevo').close();
  abrirPague();
};
$('nuevo-pague').addEventListener('click', nuevoPague);
// Confirmar (Fede, 24/12): sigue con Gasté, que es el que viene marcado.
$('nuevo-confirmar').addEventListener('click', nuevoPague);
$('nuevo-futuro').addEventListener('click', () => {
  $('hoja-nuevo').close();
  sonar('pop');
  abrirGasto();
  $('titulo-hoja-gasto').textContent = t('📅 Gastaré');
});

/** Lo que ya pagaste es de hoy: si estabas mirando otro mes, se vuelve a este. */
function abrirPague() {
  sonar('pop');
  if (estado.mesVisto !== mesActual) {
    const dir = estado.mesVisto > mesActual ? -1 : 1;
    estado.mesVisto = mesActual;
    pintar(dir);
  }
  abrirGasto(null, null, true);
}

/**
 * Gasté, paso 1 (Fede, 21/11): debajo del monto, de dónde sale: tus cuentas (los bolsillos)
 * o una tarjeta de crédito. Con solo la cuenta principal y sin tarjetas no se muestra.
 */
const mesTarjetaGaste = () => sumarMeses(mesActual, 1);
function opcionesSale() {
  const tarjetas = estado.datos.gastos.filter((x) => esTarjeta(x) && vigente(x, mesTarjetaGaste()));
  if (!hayCuentas() && !tarjetas.length) return [];
  return [
    { id: 'principal', texto: `🏦 ${nombrePrincipal()}` },
    ...cuentas().map((c) => ({ id: c.id, texto: `${c.emoji || '💳'} ${c.nombre}` })),
    ...tarjetas.map((x) => ({ id: x.id, tarjeta: x, texto: `💳 ${x.nombre}` })),
    { id: 'ninguna', texto: `🚫 ${t('Ninguna')}` },
  ];
}
function pintarSale() {
  const ops = opcionesSale();
  if (!ops.length) return;
  if (!ops.some((o) => o.id === forma.sale)) forma.sale = ops.find((o) => o.id === leerUltima())?.id ?? 'principal';
  $('chips-sale').replaceChildren(
    ...ops.map((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `chip${o.id === forma.sale ? ' activo' : ''}`;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(o.id === forma.sale));
      b.textContent = o.texto;
      b.addEventListener('click', () => {
        if (forma.sale !== o.id) sonar('toque');
        forma.sale = o.id;
        pintarSale();
      });
      return b;
    }),
  );
}

/**
 * Gasté, paso 2 (Fede, 21/11): con la cuenta ya elegida, si hay reservas (o grupos) en el
 * mes pregunta si lo resta de alguna. Con tarjeta no: entra a la tarjeta en el resumen que
 * viene (se paga con el total). Devuelve false si se canceló.
 */
async function pagueAlgo(g) {
  const tarjeta = opcionesSale().find((o) => o.id === forma.sale)?.tarjeta;
  if (tarjeta) return anotarEnTarjeta(g, tarjeta);
  const origen = await origenDeCuenta(forma.sale, g.monto);
  if (!origen) throw new Error(t('Sin cotización de {moneda} hoy', { moneda: cuentaDe(forma.sale)?.moneda ?? '' }));
  return paguePaso2(g, origen);
}

/** Lo que se pagó con una tarjeta va adentro, en el resumen que viene (se paga con el total). */
async function anotarEnTarjeta(g, tarjeta) {
  const mes = nombreMes(mesTarjetaGaste()).split(' ')[0].toLowerCase();
  await acciones.guardarGasto(null, { ...g, grupoId: tarjeta.id, mesInicio: mesTarjetaGaste() });
  $('frase').textContent = t('Anotado en {tarjeta}: lo pagás en {mes} 💳', { tarjeta: tarjeta.nombre, mes });
  alertaSuave(t('Anotado en {tarjeta}: lo pagás en {mes}', { tarjeta: tarjeta.nombre, mes }), '💳');
  return true;
}

/**
 * "Pagué algo" que propone Mona (Fede, 31/12: que valide como a mano): el paso 1 del Gasté
 * (de qué cuenta o con qué tarjeta) en la hoja de origen y después el mismo paso 2.
 * `cuentaId`: la que nombró la persona, queda marcada. Devuelve false si se canceló.
 */
async function pagueAlgoDeMona(g, cuentaId = null) {
  const tarjetas = g.grupoId ? [] : opcionesSale().filter((o) => o.tarjeta).map((o) => o.tarjeta);
  const mesT = nombreMes(mesTarjetaGaste()).split(' ')[0].toLowerCase();
  const r = await elegirOrigen(g.monto, `${g.emoji || '💸'} ${g.nombre} · ${plata(g.monto)}`, {
    ayuda: tarjetas.length ? t('¿De dónde sale?') : null,
    preferida: cuentaId,
    extras: [
      {
        titulo: t('Con tarjeta'),
        items: tarjetas.map((x) => ({
          tipo: 'tarjeta', tarjeta: x, emoji: '💳', nombre: x.nombre,
          detalle: t('Lo pagás en {mes}', { mes: mesT }),
          resumen: t('Anotado en {tarjeta}: lo pagás en {mes}', { tarjeta: x.nombre, mes: mesT }),
        })),
      },
    ],
  });
  if (!r) return false;
  if (r.destino?.tipo === 'tarjeta') return anotarEnTarjeta(g, r.destino.tarjeta);
  // Ya en un grupo común (lo dijo la persona): queda pagado adentro, sin preguntar reservas.
  if (g.grupoId) {
    await acciones.crearPagado(g, r);
    return true;
  }
  return paguePaso2(g, r);
}

/** Gasté, paso 2, con la cuenta ya elegida (`origen` como lo da elegirOrigen). */
async function paguePaso2(g, origen) {
  const lineas = resumenDelMes(estado.datos, hoy, mesActual)?.gastos ?? [];
  const deLista = (id) => estado.datos.gastos.find((x) => x.id === id);
  const reservas = lineas
    .filter((l) => l.tipo === 'reserva' && !l.pagado)
    .map((l) => {
      const queda = deLista(l.gastoId)?.modoReserva === 'manual' ? l.monto - (l.usado ?? 0) : l.pendiente;
      return {
        tipo: 'reserva', l, emoji: l.emoji || '🫙', nombre: l.nombre,
        detalle: t('Quedan {queda}', { queda: plata(queda) }),
        resumen: t('Se usa de {nombre}: quedan {queda}', { nombre: l.nombre, queda: plata(queda - g.monto) }),
      };
    });
  const grupos = lineas
    .filter((l) => l.tipo === 'grupo' && !l.pagado && !esTarjeta(deLista(l.gastoId)))
    .map((l) => ({
      tipo: 'grupo', grupo: deLista(l.gastoId), emoji: l.emoji || '🗂️', nombre: l.nombre,
      detalle: t('Lleva {suma}', { suma: plata(l.sumaItems ?? 0) }),
      resumen: t('Queda pagado adentro de {grupo}', { grupo: l.nombre }),
    }))
    .filter((x) => x.grupo && cabeEnGrupo(g, x.grupo));
  let d = null;
  if (reservas.length || grupos.length) {
    const no = { tipo: 'no', emoji: '➖', nombre: t('No, de ninguna'), detalle: '', resumen: '', marcada: true };
    const r = await elegirOrigen(g.monto, `${g.emoji} ${g.nombre} · ${plata(g.monto)}`, {
      ayuda: reservas.length ? t('¿Lo restás de alguna reserva?') : t('¿Va en algún grupo?'),
      sinCuentas: true,
      extras: [
        { titulo: '', items: [no] },
        { titulo: reservas.length && grupos.length ? t('Reservas') : '', items: reservas },
        { titulo: t('En un grupo'), items: reservas.length ? grupos : [] },
        { titulo: '', items: reservas.length ? [] : grupos },
      ],
    });
    if (!r) return false;
    d = r.destino?.tipo === 'no' ? null : r.destino;
  }
  if (d?.tipo === 'reserva') {
    // Una reserva que bajaba sola pasa a "cargo cada uso" desde este mes, como al cargar un uso.
    const res = deLista(d.l.gastoId);
    if (res && res.modoReserva !== 'manual') await acciones.guardarGasto(res.id, { modoReserva: 'manual' });
    await acciones.usar(d.l.gastoId, g.monto, g.nombre, origen);
    $('frase').textContent = t('Lo saqué de {reserva} 🍌', { reserva: d.nombre });
  } else if (d?.tipo === 'grupo') {
    await acciones.crearPagado({ ...g, grupoId: d.grupo.id }, origen);
    $('frase').textContent = t('Pagado y adentro de {grupo} 🍌', { grupo: d.nombre });
  } else {
    await acciones.crearPagado(g, origen);
    $('frase').textContent = t('¡Anotado y pagado! Ya salió de tu plata 🍌');
  }
  return true;
}

function pintarBotonSonido() {
  $('boton-sonido').textContent = estaSilenciado() ? '🔇' : '🔊';
  $('boton-sonido').setAttribute('aria-label', estaSilenciado() ? t('Activar sonidos') : t('Silenciar sonidos'));
}
$('boton-sonido').addEventListener('click', () => {
  alternarSilencio();
  pintarBotonSonido();
});
pintarBotonSonido();

// Botón 👑 para todos (Fede, 23/10): prende y apaga premium.
function pintarBotonPruebaPremium() {
  const b = $('boton-prueba-premium');
  b.hidden = estado.modo !== 'real';
  b.classList.toggle('apagado', !esPremium());
  b.setAttribute('aria-pressed', String(esPremium()));
  b.setAttribute('aria-label', esPremium() ? t('Apagar Premium de prueba') : t('Prender Premium de prueba'));
}
$('boton-prueba-premium').addEventListener('click', async () => {
  const b = $('boton-prueba-premium');
  b.disabled = true;
  try {
    const r = await api('POST', '/premium/prueba', { activo: !esPremium() });
    estado.perfil.premium = r.premium;
    estado.perfil.usosGratis = r.usosGratis;
    pintar();
    b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.5) rotate(-15deg)' }, { transform: 'scale(1)' }], { duration: 400, easing: 'ease-out' });
    if (r.premium.activo) {
      sonar('fanfarria');
      saltoMono();
      alertaSuave(t('Premium de prueba prendido. ¡A probar todo!'), '👑');
    } else {
      sonar('toque');
      alertaSuave(t('Premium apagado. Volvés a tener los usos de regalo.'), '🍌');
    }
  } catch (err) {
    avisar(err);
  }
  b.disabled = false;
});

$('form-gasto').addEventListener('submit', unaVez(async (e) => {
  e.preventDefault();
  const f = e.target;
  // Un grupo puede no tener estimado: vale lo que le cargues adentro.
  const monto = forma.grupo && !f.monto.value.trim() ? 0 : centavos(f.monto.value);
  if (monto === null) return mostrarError('error-gasto', t('Poné un monto válido'));
  const g = { nombre: f.nombre.value.trim(), emoji: emojiElegido, monto, ...gastoDesdeForma() };
  if (!gastoEditado) g.mesInicio = mesInicioDelForm();
  if (!gastoEditado && forma.enGrupo) g.grupoId = forma.enGrupo.id;
  const volverAlGrupo = forma.enGrupo?.id ?? gastoEditado?.grupoId;
  const grupoDestino = forma.enGrupo ?? estado.datos.gastos.find((x) => x.id === gastoEditado?.grupoId);
  if (grupoDestino && !cabeEnGrupo({ ...gastoEditado, ...g }, grupoDestino)) return mostrarError('error-gasto', avisoNoCabe(grupoDestino));
  if (forma.pague) {
    if (!monto) return mostrarError('error-gasto', t('Poné un monto válido'));
    $('hoja-gasto').close();
    try {
      // Cancelar en "de dónde salió" vuelve a la hoja con lo que habías escrito.
      if (!(await pagueAlgo(g))) return $('hoja-gasto').showModal();
      sonar('moneda');
      saltoMono();
    } catch (err) {
      $('hoja-gasto').showModal();
      mostrarError('error-gasto', err.message);
    }
    return;
  }
  try {
    const directos = gastoEditado ? cambiosDirectos(gastoEditado, estado.mesVisto, g) : g;
    if (!directos) {
      $('hoja-gasto').close();
      if (await pedirEditar(gastoEditado, estado.mesVisto, g)) saltoMono();
      return;
    }
    await acciones.guardarGasto(gastoEditado?.id, directos);
    $('hoja-gasto').close();
    sonar('pop');
    saltoMono();
    if (g.tipo === 'grupo' && !gastoEditado) $('frase').textContent = t('¡Listo el grupo! Tocá el + para ir cargándole gastos 🍌');
    if (forma.enTarjeta && g.mesInicio !== estado.mesVisto) {
      // Va a otro resumen: no está en el mes que mirás, Mona avisa dónde quedó.
      const mes = nombreMes(g.mesInicio).split(' ')[0].toLowerCase();
      $('frase').textContent = t('Anotado en {tarjeta}: lo pagás en {mes} 💳', { tarjeta: forma.enGrupo.nombre, mes });
      alertaSuave(t('Anotado en {tarjeta}: lo pagás en {mes}', { tarjeta: forma.enGrupo.nombre, mes }), '💳');
    } else if (volverAlGrupo) {
      $('frase').textContent = t('Adentro de {grupo}. Cuando llegue el resumen, comparamos 🧐', { grupo: estado.datos.gastos.find((x) => x.id === volverAlGrupo)?.nombre ?? '' });
      abrirGrupo(volverAlGrupo);
    }
  } catch (err) {
    mostrarError('error-gasto', err.message);
  }
}));

$('boton-borrar-gasto').addEventListener('click', () => {
  if (!gastoEditado) return;
  $('hoja-gasto').close();
  pedirBorrar(gastoEditado, estado.mesVisto);
});

// ---------- Borrar sin perder el pasado, y Deshacer ----------

const DURA_DESHACER = 6000;
let deshacerPendiente = null;

/** Un aviso abajo con "Deshacer" durante unos segundos, por si pifiaste. */
function ofrecerDeshacer(texto, deshacer, icono = '🗑️') {
  const el = $('deshacer');
  // Adentro de la hoja abierta (el chat, por ejemplo): fuera de ella el botón no se puede tocar.
  const padre = document.querySelector('dialog[open]') ?? document.body;
  if (el.parentElement !== padre) padre.append(el);
  if (el.matches(':popover-open')) el.hidePopover();
  clearTimeout(deshacerPendiente?.timer);
  $('texto-deshacer').textContent = `${icono} ${texto}`;
  el.showPopover();
  $('barra-deshacer').animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: DURA_DESHACER });
  deshacerPendiente = { deshacer, timer: setTimeout(cerrarDeshacer, DURA_DESHACER) };
}

function cerrarDeshacer() {
  clearTimeout(deshacerPendiente?.timer);
  deshacerPendiente = null;
  const el = $('deshacer');
  if (el.matches(':popover-open')) el.hidePopover();
}

$('boton-deshacer').addEventListener('click', async () => {
  const p = deshacerPendiente;
  cerrarDeshacer();
  if (!p) return;
  try {
    await p.deshacer();
    sonar('pop');
    saltoMono();
    $('frase').textContent = t('¡Uf! Ya está como antes.');
    if ($('hoja-chat').open) pintarChat(false);
  } catch (err) {
    avisar(err);
  }
});

/** Fijos y reservas recurrentes aparecen en varios meses: borrarlos pregunta cuáles. */
function seRepite(g) {
  return g.tipo === 'fijo' || (g.tipo === 'reserva' && !!g.recurrente) || (g.tipo === 'grupo' && g.mesFin !== g.mesInicio);
}

/**
 * Qué se puede hacer al borrar un gasto que se repite, mirando el mes `mes`. Lo sugerido
 * es terminarlo (mesFin): los meses que ya pasaron quedan como estaban y no mienten.
 * Si ese mes ya se pagó (o tiene usos), termina después de ese mes, porque esa plata ya
 * salió del saldo.
 */
function opcionesBorrar(g, mes) {
  const d = estado.datos;
  const estadoMes = d.estados.find((e) => e.gastoId === g.id && e.mes === mes);
  // Un grupo con gastos cargados en ese mes también empezó: terminarlo antes los dejaría sueltos.
  const empezado =
    !!estadoMes?.pagado ||
    d.usos.some((u) => u.gastoId === g.id && u.mes === mes) ||
    (g.tipo === 'grupo' && d.gastos.some((i) => i.grupoId === g.id && vigente(i, mes)));
  const { nombre } = g;
  // Copiado antes: en la demo guardarGasto cambia el mismo objeto.
  const finAntes = g.mesFin ?? null;
  const opciones = [];
  const ultimo = empezado ? mes : sumarMeses(mes, -1);
  if (ultimo >= g.mesInicio)
    opciones.push({
      titulo: empezado ? t('Que {mes} sea el último', { mes: nombreMes(mes) }) : t('Terminarlo desde {mes}', { mes: nombreMes(mes) }),
      detalle: t('No aparece más desde {mes}. Los meses anteriores quedan como estaban.', { mes: nombreMes(sumarMeses(ultimo, 1)) }),
      sugerida: true,
      hacer: () => acciones.guardarGasto(g.id, { mesFin: ultimo }),
      deshacer: () => acciones.guardarGasto(g.id, { mesFin: finAntes }),
      aviso: t('{nombre} ya no está desde {mes}', { nombre, mes: nombreMes(sumarMeses(ultimo, 1)) }),
    });
  if (!empezado)
    opciones.push({
      titulo: t('Solo en {mes}', { mes: nombreMes(mes) }),
      detalle: t('Ese mes no va. Los demás quedan igual.'),
      hacer: () => acciones.montoDelMes(g.id, mes, 0),
      deshacer: () => acciones.montoDelMes(g.id, mes, estadoMes?.montoDelMes ?? null),
      aviso: t('Sacaste {nombre} de {mes}', { nombre, mes: nombreMes(mes) }),
    });
  const hayPasado = g.mesInicio < mes;
  opciones.push({
    titulo: t('Borrar de todos los meses'),
    detalle: hayPasado
      ? t('También desaparece de los meses anteriores, desde {mes}. Para algo que cargaste por error.', { mes: nombreMes(g.mesInicio) })
      : t('Desaparece de todos los meses.'),
    peligro: hayPasado,
    sugerida: !opciones.some((o) => o.sugerida),
    hacer: () => acciones.borrarGasto(g.id),
    deshacer: () => acciones.restaurarGasto(g),
    aviso: t('Borraste {nombre}', { nombre }),
  });
  return opciones;
}

async function hacerConDeshacer(o) {
  await o.hacer();
  sonar(o.sonido ?? 'caer');
  ofrecerDeshacer(o.aviso, o.deshacer, o.icono);
}

/** Monto de un gasto en un mes, con el monto del mes si lo hay (lo que muestra la fila). */
function montoEn(g, mes) {
  const e = estado.datos.estados.find((x) => x.gastoId === g.id && x.mes === mes);
  return e?.montoDelMes ?? montoBase(g, mes);
}

/** Lo que se guarda sin preguntar, o null si cambia el monto de un gasto que se repite. */
function cambiosDirectos(g, mes, cambios) {
  const { monto, ...resto } = cambios;
  if (monto === undefined || monto === montoEn(g, mes)) return resto;
  if (!seRepite(g) || !seRepite({ ...g, ...resto })) return { ...resto, monto, cambiosMonto: [] };
  return null;
}

/**
 * Editar un gasto. Si se repite y cambia el monto, pregunta a qué meses aplica: solo
 * este, de este en adelante (sugerido; los anteriores no se tocan, regla de Fede del
 * 22/10) o todos. Nombre, ícono y duración se cambian en el gasto entero.
 */
function pedirEditar(g, mes, cambios) {
  const directos = cambiosDirectos(g, mes, cambios);
  if (directos)
    return acciones.guardarGasto(g.id, directos).then(
      () => (sonar('pop'), true),
      (err) => (avisar(err), false),
    );
  const { monto, ...resto } = cambios;
  const estadoMes = estado.datos.estados.find((x) => x.gastoId === g.id && x.mes === mes);

  // Para deshacer: lo que había antes en los campos que se tocan.
  const previo = { monto: g.monto, cambiosMonto: [...(g.cambiosMonto ?? [])] };
  for (const k of Object.keys(resto)) {
    if (k === 'mesFin') previo.mesFin = g.mesFin ?? null;
    else if (g[k] !== undefined && g[k] !== null) previo[k] = g[k];
  }
  const mdmAntes = estadoMes?.montoDelMes ?? null;
  const deshacer = async () => {
    await acciones.guardarGasto(g.id, previo);
    if ((estado.datos.estados.find((x) => x.gastoId === g.id && x.mes === mes)?.montoDelMes ?? null) !== mdmAntes)
      await acciones.montoDelMes(g.id, mes, mdmAntes);
  };
  // Si ese mes tenía un monto propio, le ganaría al cambio: se saca.
  const sacarMontoDelMes = () => (mdmAntes !== null ? acciones.montoDelMes(g.id, mes, null) : null);
  const hayPasado = g.mesInicio < mes;
  const nombre = g.nombre;
  const comun = { deshacer, sonido: 'pop', icono: '✏️' };
  const opciones = [];
  if (hayPasado)
    opciones.push({
      ...comun,
      titulo: t('De {mes} en adelante', { mes: nombreMes(mes) }),
      detalle: t('Los meses anteriores quedan con {monto}.', { monto: plata(montoBase(g, sumarMeses(mes, -1))) }),
      sugerida: true,
      hacer: async () => {
        const tramos = (g.cambiosMonto ?? []).filter((c) => c.desde < mes);
        await acciones.guardarGasto(g.id, { ...resto, cambiosMonto: [...tramos, { desde: mes, monto }] });
        await sacarMontoDelMes();
      },
      aviso: t('{nombre}: {monto} desde {mes}', { nombre, monto: plata(monto), mes: nombreMes(mes) }),
    });
  opciones.push({
    ...comun,
    titulo: t('Solo en {mes}', { mes: nombreMes(mes) }),
    detalle: t('Los otros meses siguen con su monto.'),
    hacer: async () => {
      if (Object.keys(resto).length) await acciones.guardarGasto(g.id, resto);
      await acciones.montoDelMes(g.id, mes, monto);
    },
    aviso: t('{nombre}: {monto} solo en {mes}', { nombre, monto: plata(monto), mes: nombreMes(mes) }),
  });
  opciones.push({
    ...comun,
    titulo: t('Todos los meses'),
    detalle: hayPasado
      ? t('También cambia los meses anteriores, desde {mes}. Para corregir algo mal cargado.', { mes: nombreMes(g.mesInicio) })
      : t('Cambia en todos sus meses.'),
    peligro: hayPasado,
    sugerida: !hayPasado,
    hacer: async () => {
      await acciones.guardarGasto(g.id, { ...resto, monto, cambiosMonto: [] });
      await sacarMontoDelMes();
    },
    aviso: t('{nombre}: {monto} en todos los meses', { nombre, monto: plata(monto) }),
  });
  return elegirOpcion(
    t('¿Desde cuándo vale {monto}?', { monto: plata(monto) }),
    t('{nombre} se repite en varios meses. Lo que ya pasó no tiene por qué cambiar.', { nombre: `${g.emoji || '💸'} ${nombre}` }),
    opciones,
  );
}

/**
 * Borra un gasto. Si es de un solo mes lo borra y ofrece deshacer; si se repite, pregunta
 * qué meses sacar. Devuelve true si se borró algo.
 */
function pedirBorrar(g, mes) {
  if (!seRepite(g)) {
    const o = { hacer: () => acciones.borrarGasto(g.id), deshacer: () => acciones.restaurarGasto(g), aviso: t('Borraste {nombre}', { nombre: g.nombre }) };
    return hacerConDeshacer(o).then(
      () => true,
      (err) => (avisar(err), false),
    );
  }
  return elegirOpcion(
    t('¿Qué hacemos con {nombre}?', { nombre: `${g.emoji || '💸'} ${g.nombre}` }),
    t('Se repite en varios meses. Elegí qué sacar: lo que ya pasó no tiene por qué perderse.'),
    opcionesBorrar(g, mes),
  );
}

/**
 * Hoja con opciones grandes (borrar, editar). Fede (20/11): tocar una opción solo la marca
 * (arranca marcada la sugerida) y OK la aplica. Devuelve true si se eligió y salió bien.
 */
function elegirOpcion(titulo, ayuda, opciones) {
  const hoja = $('hoja-borrar');
  $('titulo-borrar').textContent = titulo;
  $('ayuda-borrar').textContent = ayuda;
  const lista = $('opciones-borrar');
  lista.replaceChildren();
  let marcada = opciones.find((o) => o.sugerida) ?? opciones[0];
  const botones = opciones.map((o) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.className = `opcion-borrar${o.peligro ? ' peligro' : ''}`;
    b.innerHTML = '<b></b><small></small>';
    b.querySelector('b').textContent = o.titulo;
    b.querySelector('small').textContent = o.detalle;
    b.addEventListener('click', () => {
      if (marcada !== o) sonar('toque');
      marcada = o;
      pintar();
    });
    lista.append(b);
    return b;
  });
  const ok = $('ok-borrar');
  const pintar = () => {
    botones.forEach((b, i) => {
      const si = opciones[i] === marcada;
      b.classList.toggle('marcada', si);
      b.setAttribute('aria-checked', String(si));
    });
    ok.classList.toggle('peligro', !!marcada.peligro);
  };
  pintar();
  return new Promise((listo) => {
    let elegida = false;
    ok.onclick = async () => {
      if (elegida) return;
      elegida = true;
      hoja.close();
      try {
        await hacerConDeshacer(marcada);
        listo(true);
      } catch (err) {
        avisar(err);
        listo(false);
      }
    };
    hoja.addEventListener('close', () => elegida || listo(false), { once: true });
    hoja.showModal();
  });
}

/**
 * Fede (3/11): un gasto que sigue en los meses siguientes no entra en un grupo que termina
 * antes (el de "solo este mes"). La misma regla que la API.
 */
function cabeEnGrupo(g, grupo) {
  if (!grupo.mesFin) return true;
  const ultimo = g.tipo === 'puntual' ? g.mesInicio : g.mesFin;
  return !!ultimo && ultimo <= grupo.mesFin;
}
const avisoNoCabe = (grupo) =>
  t('{grupo} termina en {mes}: para un gasto que sigue los meses siguientes, el grupo tiene que existir esos meses también.', { grupo: grupo.nombre, mes: nombreMes(grupo.mesFin).toLowerCase() });

// Crear grupo: aparte de "nuevo gasto" (Fede, 3/11). Con nombre, vacío o con gastos del mes.
let duraGrupo = 'mes';
const elegidosGrupo = new Set();

// ＋ Agregar (Fede, 4/11): un gasto, un grupo o una tarjeta de crédito.
function volverAHoySiPasado() {
  if (estado.mesVisto < mesActual) {
    estado.mesVisto = mesActual;
    pintar(1);
  }
}
$('boton-agregar').addEventListener('click', () => {
  sonar('toque');
  volverAHoySiPasado();
  $('hoja-agregar').showModal();
});
$('agregar-pague').addEventListener('click', () => {
  $('hoja-agregar').close();
  abrirPague();
});
$('agregar-gasto').addEventListener('click', () => {
  $('hoja-agregar').close();
  sonar('pop');
  abrirGasto();
  $('titulo-hoja-gasto').textContent = t('📅 Gastaré');
});
$('agregar-grupo').addEventListener('click', () => {
  $('hoja-agregar').close();
  abrirCrearGrupo();
});
$('agregar-tarjeta').addEventListener('click', () => {
  $('hoja-agregar').close();
  abrirNuevaTarjeta();
});

let marcaNueva = 'visa';
function abrirNuevaTarjeta() {
  sonar('pop');
  $('form-nueva-tarjeta').reset();
  mostrarError('error-nueva-tarjeta', null);
  marcaNueva = 'visa';
  pintarMarcas(document.querySelector('[data-marcas="nueva"]'), marcaNueva, (m) => (marcaNueva = m));
  $('hoja-nueva-tarjeta').showModal();
}
$('form-nueva-tarjeta').addEventListener('submit', unaVez(async (e) => {
  e.preventDefault();
  const nombre = e.target.nombre.value.trim() || nombreMarca(marcaNueva);
  // Una tarjeta es de todos los meses desde hoy: lo de adentro decide en qué resumen cae.
  const tarjeta = { nombre, emoji: '💳', monto: 0, tipo: 'grupo', mesInicio: mesActual, mesFin: null, tarjeta: marcaNueva };
  try {
    await acciones.crearGrupo(tarjeta, []);
    $('hoja-nueva-tarjeta').close();
    sonar('fanfarria');
    saltoMono();
    $('frase').textContent = t('¡{nombre} lista! Tocá su + cada vez que compres con ella 💳', { nombre });
  } catch (err) {
    mostrarError('error-nueva-tarjeta', err.message);
  }
}));

function abrirCrearGrupo() {
  sonar('toque');
  volverAHoySiPasado();
  const f = $('form-nuevo-grupo');
  f.reset();
  mostrarError('error-nuevo-grupo', null);
  duraGrupo = 'mes';
  elegidosGrupo.clear();
  document.querySelectorAll('[data-dura-grupo]').forEach((b) => b.classList.toggle('activo', b.dataset.duraGrupo === duraGrupo));
  // Los gastos comunes del mes que se mira y que no están ya en un grupo.
  const sueltos = estado.datos.gastos.filter((g) => (g.tipo === 'puntual' || g.tipo === 'fijo') && !g.grupoId && vigente(g, estado.mesVisto));
  $('campo-gastos-grupo').hidden = !sueltos.length;
  $('gastos-para-grupo').replaceChildren(
    ...sueltos.map((g) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = `${g.emoji || '💸'} ${g.nombre} · ${plata(montoEn(g, estado.mesVisto))}`;
      b.addEventListener('click', () => {
        if (elegidosGrupo.has(g.id)) elegidosGrupo.delete(g.id);
        else elegidosGrupo.add(g.id);
        b.classList.toggle('activo', elegidosGrupo.has(g.id));
        sonar('toque');
      });
      return b;
    }),
  );
  $('hoja-nuevo-grupo').showModal();
}
document.querySelectorAll('[data-dura-grupo]').forEach((b) =>
  b.addEventListener('click', () => {
    duraGrupo = b.dataset.duraGrupo;
    sonar('toque');
    document.querySelectorAll('[data-dura-grupo]').forEach((x) => x.classList.toggle('activo', x === b));
  }),
);
$('form-nuevo-grupo').addEventListener('submit', unaVez(async (e) => {
  e.preventDefault();
  const nombre = e.target.nombre.value.trim();
  if (!nombre) return mostrarError('error-nuevo-grupo', t('Ponele un nombre'));
  const hallado = ADIVINAR.find(([re]) => re.test(nombre));
  const mes = estado.mesVisto;
  const grupo = { nombre, emoji: hallado ? hallado[1] : '🗂️', monto: 0, tipo: 'grupo', mesInicio: mes, mesFin: duraGrupo === 'mes' ? mes : null };
  const siguen = estado.datos.gastos.filter((x) => elegidosGrupo.has(x.id) && !cabeEnGrupo(x, grupo));
  if (siguen.length)
    return mostrarError('error-nuevo-grupo', `${avisoNoCabe(grupo)} ${t('Sigue después: {gastos}. Elegí "Todos los meses" o sacalos.', { gastos: siguen.map((x) => x.nombre).join(', ') })}`);
  try {
    await acciones.crearGrupo(grupo, [...elegidosGrupo]);
    $('hoja-nuevo-grupo').close();
    sonar('pop');
    saltoMono();
    $('frase').textContent = elegidosGrupo.size ? t('¡Grupo {nombre} armado! 🍌', { nombre }) : t('¡Listo el grupo! Tocá el + para ir cargándole gastos 🍌');
  } catch (err) {
    mostrarError('error-nuevo-grupo', err.message);
  }
}));

// Grupo (la Visa): lo que tiene adentro, pagar todo o de a uno, y cargarle más.
let grupoAbierto = null;

function abrirGrupo(id) {
  grupoAbierto = id;
  pintarGrupo();
  if (!$('hoja-grupo').open) $('hoja-grupo').showModal();
}

function pintarGrupo() {
  const r = resumenDelMes(estado.datos, hoy, estado.mesVisto);
  const l = r?.gastos.find((x) => x.gastoId === grupoAbierto);
  const g = estado.datos.gastos.find((x) => x.id === grupoAbierto);
  if (!l || !g) return $('hoja-grupo').open && $('hoja-grupo').close();
  $('titulo-grupo').textContent = `${g.emoji || '💳'} ${g.nombre} · ${nombreMes(estado.mesVisto)}`;
  const n = l.items.length;
  const tarjeta = esTarjeta(g);
  // De una tarjeta no se paga cada compra: solo el total (Fede, 4/11).
  $('texto-grupo').textContent = tarjeta
    ? l.pagado
      ? t('Resumen pagado ✓ Lo que anotes ahora va al mes que viene.')
      : !n
        ? t('En este resumen no hay compras. Anotá lo que compres con {nombre} y cuando llegue el resumen pagás el total.', { nombre: g.nombre })
        : `${t('En este resumen: {suma} en {n}.', { suma: plata(l.sumaItems), n: n === 1 ? t('1 compra') : t('{n} compras', { n }) })} ${t('Falta pagar {monto}.', { monto: plata(l.pendiente) })}`
    : l.pagado
    ? t('Pagado entero ✓ Todo lo de adentro quedó pagado.')
    : !n
      ? t('Todavía no tiene gastos. Cargale lo que pagás con {nombre} y cuando llegue el resumen lo comparás.', { nombre: g.nombre })
      : `${t('Cargaste {suma} en {n}.', { suma: plata(l.sumaItems), n: n === 1 ? t('1 gasto') : t('{n} gastos', { n }) })}${l.estimado > l.sumaItems ? ' ' + t('Mientras, cuenta lo estimado: {monto}.', { monto: plata(l.estimado) }) : ''} ${t('Falta pagar {monto}.', { monto: plata(l.pendiente) })}`;
  $('lista-grupo').replaceChildren(
    ...l.items.map((i) => {
      const li = document.createElement('li');
      li.className = `item-grupo${i.pagado ? ' pagado' : ''}`;
      const ig = estado.datos.gastos.find((x) => x.id === i.gastoId);
      const cuotas = i.tipo === 'fijo' ? (ig?.mesFin ? t('hasta {mes}', { mes: nombreMes(ig.mesFin).split(' ')[0].toLowerCase() }) : t('todos los meses')) : '';
      li.innerHTML = `
        <button type="button" class="abrir"><span class="emoji">${i.emoji || '💸'}</span><span class="info"><b></b><small>${cuotas}</small></span><span class="monto">${plata(i.monto)}</span></button>
        ${tarjeta ? (l.pagado ? '<span class="check hecho">✓</span>' : '') : l.pagado ? '<span class="check hecho">✓</span>' : `<button type="button" class="check" aria-label="${i.pagado ? t('Desmarcar pagado') : t('Marcar pagado')}">${i.pagado ? '✓' : ''}</button>`}`;
      li.querySelector('b').textContent = i.nombre;
      li.querySelector('.abrir').addEventListener('click', () => {
        sonar('toque');
        $('hoja-grupo').close();
        abrirGasto(ig);
      });
      li.querySelector('button.check')?.addEventListener('click', async () => {
        const origen = i.pagado ? null : await origenPara(i.nombre, cuantoPagar(i));
        if (!i.pagado && !origen) return;
        sonar(i.pagado ? 'toque' : 'moneda');
        try {
          await acciones.pagar(i, !i.pagado, origen);
          if (!i.pagado) saltoMono();
          pintarGrupo();
        } catch (err) {
          avisar(err);
        }
      });
      return li;
    }),
  );
  const pasado = estado.mesVisto < mesActual;
  $('boton-pagar-grupo').hidden = pasado || (!l.pagado && !l.pendiente);
  $('boton-pagar-grupo').textContent = tarjeta
    ? l.pagado ? t('Desmarcar el pago del resumen') : t('Pagar el resumen ({monto})', { monto: plata(l.pendiente) })
    : l.pagado ? t('Desmarcar el pago del grupo') : t('Pagar todo ({monto})', { monto: plata(l.pendiente) });
  $('boton-pagar-grupo').classList.toggle('principal', !l.pagado);
  $('boton-agregar-grupo').hidden = tarjeta ? pasado : l.pagado;
  $('boton-agregar-grupo').dataset.t = tarjeta ? '＋ Anotar compra' : '＋ Agregar gasto';
  $('boton-agregar-grupo').textContent = t($('boton-agregar-grupo').dataset.t);
}

$('boton-pagar-grupo').addEventListener('click', async () => {
  const l = resumenDelMes(estado.datos, hoy, estado.mesVisto)?.gastos.find((x) => x.gastoId === grupoAbierto);
  if (!l) return;
  const pagar = !l.pagado;
  const origen = pagar ? await origenPara(l.nombre, cuantoPagar(l)) : null;
  if (pagar && !origen) return;
  sonar(pagar ? 'moneda' : 'toque');
  try {
    await acciones.pagar(l, pagar, origen);
    if (pagar) {
      saltoMono();
      $('frase').textContent = t('¡{nombre} pagada entera! Todo lo de adentro, listo 🍌', { nombre: l.nombre });
    }
    pintarGrupo();
  } catch (err) {
    avisar(err);
  }
});
$('boton-agregar-grupo').addEventListener('click', () => {
  const g = estado.datos.gastos.find((x) => x.id === grupoAbierto);
  sonar('pop');
  $('hoja-grupo').close();
  abrirGasto(null, g);
});
$('boton-editar-grupo').addEventListener('click', () => {
  $('hoja-grupo').close();
  abrirGasto(estado.datos.gastos.find((x) => x.id === grupoAbierto));
});

// Reserva
let reservaAbierta = null;

async function abrirReserva(l, g, aCargar = false) {
  reservaAbierta = { l, g };
  const f = $('form-uso');
  f.reset();
  mostrarError('error-uso', null);
  $('titulo-reserva').textContent = `${g?.emoji ?? ''} ${l.nombre}`;
  const manual = g?.modoReserva === 'manual';
  const esActual = estado.mesVisto === mesActual;
  const queda = manual ? l.monto - (l.usado ?? 0) : l.pendiente;
  $('frasco-reserva').style.width = `${l.monto ? (Math.max(0, queda) / l.monto) * 100 : 0}%`;
  $('texto-reserva').textContent = esActual
    ? queda < 0
      ? t('Te pasaste por {pasado} (usaste {usado} de {monto}). Ya salió de tu saldo, así que el balance está bien; capaz conviene subir la reserva.', { pasado: plata(-queda), usado: plata(l.usado), monto: plata(l.monto) })
      : `${t('Quedan {queda} de {monto}.', { queda: plata(queda), monto: plata(l.monto) })} ${manual ? t('Cargá cada uso y Mona lo resta.') : t('Baja sola con los días del mes. Si cargás un uso, desde este mes pasa a "cargo cada uso": lo que ya bajó cuenta como usado y cada uso resta desde ahí.')}`
    : `${t('En {mes} vas a tener {monto} reservados.', { mes: nombreMes(estado.mesVisto), monto: plata(l.monto) })}${manual ? ' ' + t('Los usos se cargan en el mes de hoy.') : ''}`;
  // Fede (24/10): toda reserva del mes de hoy acepta usos, no solo las de "cargo cada uso".
  const puedeUsar = esActual && !l.pagado;
  $('carga-uso').hidden = !puedeUsar;
  $('boton-usar').hidden = !puedeUsar;
  $('lista-usos').replaceChildren();
  $('hoja-reserva').showModal();
  if (manual && esActual) {
    const usos = estado.modo === 'real' ? await api('GET', `/gastos/${l.gastoId}/usos?mes=${mesActual}`).catch(() => []) : estado.datos.usos.filter((u) => u.gastoId === l.gastoId && u.mes === mesActual);
    $('lista-usos').replaceChildren(
      ...usos.map((u) => {
        const li = document.createElement('li');
        li.textContent = `${u.porDias ? t('Lo que bajó con los días') : u.nota || t('Uso')} · ${plata(u.monto)}`;
        return li;
      }),
    );
  }
}

$('form-uso').addEventListener('submit', unaVez(async (e) => {
  e.preventDefault();
  const monto = centavos(e.target.monto.value);
  if (!monto) return mostrarError('error-uso', t('Poné cuánto usaste'));
  try {
    const { l, g } = reservaAbierta;
    // Una reserva que bajaba sola pasa a "cargo cada uso" desde este mes (el back guarda
    // manualDesde, así los meses anteriores no cambian).
    const origen = await elegirOrigen(monto, t('Usar {monto} de {nombre}', { monto: plata(monto), nombre: l.nombre }));
    if (!origen) return;
    if (g && g.modoReserva !== 'manual') await acciones.guardarGasto(g.id, { modoReserva: 'manual' });
    await acciones.usar(l.gastoId, monto, e.target.nota.value.trim(), origen);
    $('hoja-reserva').close();
    sonar('plop');
    saltoMono();
  } catch (err) {
    mostrarError('error-uso', err.message);
  }
}));

$('boton-editar-reserva').addEventListener('click', () => {
  $('hoja-reserva').close();
  abrirGasto(reservaAbierta.g);
});

// Te entró plata: un ingreso en cualquier momento del mes (o cobrar el sueldo antes de tiempo).
let destinoIngreso = 'principal';

/** `conservar`: vuelve de crear una cuenta, con lo que ya había escrito. */
function abrirIngreso(destino = 'principal', conservar = false) {
  const f = $('form-ingreso');
  if (!conservar) f.reset();
  mostrarError('error-ingreso', null);
  elegirDestino(destino === 'principal' || cuentaDe(destino) ? destino : 'principal');
  pintarIngresos();
  $('hoja-ingreso').showModal();
}

function elegirDestino(id) {
  destinoIngreso = id;
  const m = monedaDe(id);
  $('etiqueta-monto-ingreso').textContent = m === (estado.perfil?.moneda ?? 'USD') ? t('¿Cuánto te entró?') : t('¿Cuánto te entró? ({moneda})', { moneda: m });
  pintarDestinos($('destinos-ingreso'), id, elegirDestino, () => {
    const f = $('form-ingreso');
    const escrito = { monto: f.monto.value, detalle: f.detalle.value };
    $('hoja-ingreso').close();
    abrirCuenta(null, (c) => {
      abrirIngreso(c?.id ?? destinoIngreso, true);
      f.monto.value = escrito.monto;
      f.detalle.value = escrito.detalle;
    });
  });
}

function pintarIngresos() {
  const p = estado.datos.perfil;
  const sueldo = $('boton-cobrar-sueldo');
  const aCobrar = ingresoDelMes(p, mesActual);
  sueldo.hidden = !aCobrar;
  // Lo que falta cobrar este mes se cambia como un gasto (Fede, 29/12): cobrado queda en 0 y
  // se puede cargar otro que todavía va a entrar.
  const falta = $('falta-cobrar');
  if (aCobrar) {
    falta.textContent = `${t('Te falta cobrar')} `;
    const b = document.createElement('b');
    b.textContent = plata(aCobrar);
    falta.append(b);
  } else falta.textContent = p.ingresoCobradoMes === mesActual ? t('✅ Ya cobraste lo de este mes') : t('No esperás ningún ingreso este mes');
  $('boton-ingreso-este-mes').textContent = aCobrar ? t('✏️ Cambiar') : t('＋ Va a entrar más');
  // El sueldo de todos los meses (Fede, 30/12: antes estaba en "Tu plata").
  $('texto-sueldo').textContent = p.ingresoMensual
    ? t('🗓️ Todos los meses: {monto}, el día {dia}', { monto: plata(p.ingresoMensual.monto), dia: p.ingresoMensual.diaCobro })
    : t('🗓️ ¿Cobrás un sueldo todos los meses? Anotalo');
  const lista = (estado.datos.ingresosExtra ?? []).filter((i) => i.mes === mesActual);
  $('lista-ingresos').replaceChildren(
    ...lista.map((i) => {
      const li = document.createElement('li');
      const txt = document.createElement('span');
      const c = i.cuentaId ? cuentaDe(i.cuentaId) : null;
      txt.textContent = `${i.detalle || t('Ingreso extra')} · +${c ? plataEn(i.cantidad, c.moneda) : plata(i.monto)}${c ? ` · ${c.nombre}` : ''}`;
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'quitar';
      x.textContent = '✕';
      x.setAttribute('aria-label', t('Quitar'));
      x.addEventListener('click', async () => {
        x.disabled = true;
        try {
          await acciones.borrarIngreso(i.id);
          sonar('caer');
          pintarIngresos();
          ofrecerDeshacer(t('Sacaste {monto} de tu saldo', { monto: plata(i.monto) }), () => acciones.sumarIngreso(i.monto, i.detalle, c ? i.cuentaId : null, c ? i.cantidad : null), '↩️');
        } catch (err) {
          x.disabled = false;
          mostrarError('error-ingreso', err.message);
        }
      });
      li.append(txt, x);
      return li;
    }),
  );
}

/**
 * Cobrar el sueldo del mes (Fede, 29/12): pregunta a qué cuenta entra, o a ninguna si ya lo
 * habías sumado al saldo. false si se canceló.
 */
async function cobrarSueldo() {
  const monto = ingresoDelMes(estado.datos.perfil, mesActual);
  const destino = await elegirOrigen(monto, t('💰 Tu sueldo: +{monto}', { monto: plata(monto) }), { entra: true });
  if (!destino) return false;
  await acciones.cobrar(destino);
  return true;
}

$('boton-cobrar-sueldo').addEventListener('click', unaVez(async () => {
  try {
    $('hoja-ingreso').close();
    if (!(await cobrarSueldo())) return abrirIngreso();
    sonar('fanfarria');
    saltoMono();
  } catch (err) {
    avisar(err);
  }
}));

$('boton-ingreso-este-mes').addEventListener('click', () => {
  $('hoja-ingreso').close();
  abrirIngresoMes(mesActual);
});

// ---------- Ingreso de un mes (Fede, 29/12) ----------
// "Si ya cobré el sueldo del mes que viene, al mes que viene le pongo 0." El cambio vale
// solo para ese mes; los demás siguen con el ingreso de siempre.
let mesIngreso = mesActual;

function abrirIngresoMes(mes) {
  mesIngreso = mes;
  const p = estado.datos.perfil;
  const f = $('form-ingreso-mes');
  f.reset();
  mostrarError('error-ingreso-mes', null);
  const propio = (p.ingresoMeses ?? []).some((i) => i.mes === mes);
  const deSiempre = p.ingresoMensual?.monto ?? 0;
  $('titulo-ingreso-mes').textContent = t('Ingreso de {mes}', { mes: nombreMes(mes) });
  f.monto.value = paraEditar(ingresoDelMes(p, mes));
  $('ayuda-ingreso-mes').textContent = deSiempre
    ? t('Cambia solo {mes}. Los otros meses siguen con {monto}.', { mes: nombreMes(mes), monto: plata(deSiempre) })
    : t('Cambia solo {mes}.', { mes: nombreMes(mes) });
  $('boton-ingreso-de-siempre').hidden = !propio;
  $('boton-ingreso-de-siempre').textContent = t('↩️ Volver al de siempre ({monto})', { monto: plata(deSiempre) });
  // "Ya lo cobré" es para un mes que viene: el de este mes se cobra con "Ya cobré mi sueldo".
  $('boton-ingreso-ya-cobrado').hidden = mes === mesActual || ingresoDelMes(p, mes) === 0;
  $('hoja-ingreso-mes').showModal();
}

async function guardarIngresoMes(monto) {
  await acciones.ingresoDelMes(mesIngreso, monto);
  $('hoja-ingreso-mes').close();
  sonar('pop');
  golpe($('celda-ingreso'));
}

$('form-ingreso-mes').addEventListener('submit', unaVez(async (e) => {
  e.preventDefault();
  const monto = e.target.monto.value.trim() ? centavos(e.target.monto.value) : 0;
  if (monto === null) return mostrarError('error-ingreso-mes', t('Ingreso inválido'));
  try {
    await guardarIngresoMes(monto);
  } catch (err) {
    mostrarError('error-ingreso-mes', err.message);
  }
}));

$('boton-ingreso-de-siempre').addEventListener('click', unaVez(async () => {
  try {
    await guardarIngresoMes(null);
  } catch (err) {
    mostrarError('error-ingreso-mes', err.message);
  }
}));

/**
 * Ya cobré el sueldo de un mes que viene: ese mes queda en 0 y pregunta si la plata se suma
 * hoy a alguna cuenta (como un ingreso de este mes) o a ninguna, porque ya está en el saldo.
 */
$('boton-ingreso-ya-cobrado').addEventListener('click', unaVez(async () => {
  const f = $('form-ingreso-mes');
  const monto = f.monto.value.trim() ? centavos(f.monto.value) : 0;
  if (!monto) return mostrarError('error-ingreso-mes', t('Poné cuánto cobraste'));
  const mes = mesIngreso;
  $('hoja-ingreso-mes').close();
  const destino = await elegirOrigen(monto, t('Ya cobré {mes}: {monto}', { mes: nombreMes(mes), monto: plata(monto) }), {
    entra: true,
    ayuda: t('¿Lo sumo a alguna cuenta?'),
  });
  if (!destino) return abrirIngresoMes(mes);
  try {
    if (destino.cuentaId !== 'ninguna') await acciones.sumarIngreso(monto, t('Sueldo de {mes}', { mes: nombreMes(mes) }), destino.cuentaId, destino.cantidad);
    await acciones.ingresoDelMes(mes, 0);
    sonar(destino.cuentaId === 'ninguna' ? 'pop' : 'fanfarria');
    saltoMono();
  } catch (err) {
    avisar(err);
  }
}));

$('form-ingreso').addEventListener('submit', unaVez(async (e) => {
  e.preventDefault();
  const f = e.target;
  const cantidad = centavos(f.monto.value);
  if (!cantidad) return mostrarError('error-ingreso', t('Poné cuánto te entró'));
  const cuentaId = destinoIngreso === 'principal' ? null : destinoIngreso;
  try {
    // En otra moneda, el ingreso del mes se cuenta con la cotización de hoy.
    const monto = cuentaId ? await convertirHoy(cantidad, monedaDe(cuentaId), estado.perfil?.moneda ?? 'USD') : cantidad;
    if (monto === null) return mostrarError('error-ingreso', t('No tengo la cotización de hoy. Probá en un rato.'));
    const id = await acciones.sumarIngreso(monto, f.detalle.value.trim(), cuentaId, cuentaId ? cantidad : null);
    $('hoja-ingreso').close();
    sonar('fanfarria');
    saltoMono();
    $('frase').textContent = t('¡Más bananas! 🍌');
    ofrecerDeshacer(
      cuentaId ? t('Sumaste {monto} a {cuenta}', { monto: plataEn(cantidad, monedaDe(cuentaId)), cuenta: cuentaDe(cuentaId)?.nombre ?? '' }) : t('Sumaste {monto} a tu saldo', { monto: plata(monto) }),
      () => acciones.borrarIngreso(id),
      '🍌',
    );
  } catch (err) {
    mostrarError('error-ingreso', err.message);
  }
}));

// El sueldo de todos los meses y su día de cobro (Fede, 30/12): se edita desde Ingreso.
$('boton-sueldo').addEventListener('click', () => {
  sonar('toque');
  const p = estado.datos.perfil;
  const f = $('form-sueldo');
  mostrarError('error-sueldo', null);
  f.ingreso.value = p.ingresoMensual ? paraEditar(p.ingresoMensual.monto) : '';
  f.dia.value = p.ingresoMensual?.diaCobro ?? '';
  $('hoja-ingreso').close();
  $('hoja-sueldo').showModal();
});

$('form-sueldo').addEventListener('submit', unaVez(async (e) => {
  e.preventDefault();
  const f = e.target;
  const monto = f.ingreso.value.trim() ? centavos(f.ingreso.value) : 0;
  if (monto === null) return mostrarError('error-sueldo', t('Ingreso inválido'));
  const dia = Math.min(31, Math.max(1, Math.round(Number(f.dia.value || 1)) || 1));
  try {
    await acciones.guardarSueldo(monto ? { monto, diaCobro: dia } : null);
    $('hoja-sueldo').close();
    sonar('pop');
  } catch (err) {
    mostrarError('error-sueldo', err.message);
  }
}));
// Al cerrar (guardado o no) vuelve a Ingreso, que es de donde vino.
$('hoja-sueldo').addEventListener('close', () => abrirIngreso());

// Saldo e ingreso
function abrirPlata() {
  const f = $('form-plata');
  mostrarError('error-plata', null);
  f.saldo.value = paraEditar(saldoPrincipal());
  // Con varias cuentas, el saldo se corrige en cada una.
  $('campo-saldo-plata').hidden = hayCuentas();
  $('boton-nueva-cuenta').hidden = hayCuentas();
  // Con cuentas, la lista no deja lugar al botón de abajo: va al lado del título (Fede, 20/11).
  $('boton-otra-cuenta').hidden = !hayCuentas();
  $('mover-principal').hidden = hayCuentas();
  if (hayCuentas()) pintarListaCuentas($('cuentas-plata'), (id) => volverAPlata(() => abrirMover(id)));
  else $('cuentas-plata').replaceChildren();
  $('hoja-plata').showModal();
}

$('form-plata').addEventListener('submit', unaVez(async (e) => {
  e.preventDefault();
  const f = e.target;
  const saldo = hayCuentas() ? saldoPrincipal() : centavos(f.saldo.value, true);
  if (saldo === null) return mostrarError('error-plata', t('Poné tu saldo'));
  try {
    await acciones.guardarPlata(saldo, estado.datos.perfil.ingresoMensual ?? null);
    $('hoja-plata').close();
    sonar('pop');
  } catch (err) {
    mostrarError('error-plata', err.message);
  }
}));

function volverAPlata(abrir) {
  $('hoja-plata').close();
  abrir();
}

$('boton-nueva-cuenta').addEventListener('click', () => volverAPlata(() => abrirCuenta(null, abrirPlata)));
$('boton-otra-cuenta').addEventListener('click', () => volverAPlata(() => abrirCuenta(null, abrirPlata)));

// Tocar una cuenta (Fede, 3/11): agregar plata, retirar plata o editarla.
let cuentaMover = 'principal';
const datosCuenta = (id) =>
  id === 'principal' ? { id, emoji: '🏦', nombre: nombrePrincipal(), saldo: saldoPrincipal(), moneda: estado.perfil?.moneda ?? 'USD' } : cuentaDe(id);

function abrirMover(id) {
  const c = datosCuenta(id);
  if (!c) return abrirPlata();
  cuentaMover = id;
  $('titulo-mover').textContent = `${c.emoji || '💳'} ${c.nombre}`;
  $('ayuda-mover').textContent = t('Hoy hay {monto}.', { monto: plataEn(c.saldo, c.moneda) });
  $('hoja-mover').showModal();
}
$('boton-mover-agregar').addEventListener('click', () => {
  sonar('pop');
  $('hoja-mover').close();
  abrirIngreso(cuentaMover);
});
$('boton-mover-retirar').addEventListener('click', () => {
  sonar('pop');
  $('hoja-mover').close();
  abrirRetiro(cuentaMover);
});
$('boton-mover-editar').addEventListener('click', () => {
  sonar('toque');
  $('hoja-mover').close();
  abrirCuenta(cuentaMover, abrirPlata);
});
$('boton-agregar-principal').addEventListener('click', () => volverAPlata(() => abrirIngreso('principal')));
$('boton-retirar-principal').addEventListener('click', () => volverAPlata(() => abrirRetiro('principal')));

function abrirRetiro(id) {
  const c = datosCuenta(id);
  const f = $('form-retiro');
  f.reset();
  cuentaMover = id;
  mostrarError('error-retiro', null);
  $('titulo-retiro').textContent = t('Retirar de {cuenta}', { cuenta: `${c.emoji || '💳'} ${c.nombre}` });
  $('etiqueta-monto-retiro').textContent = c.moneda === (estado.perfil?.moneda ?? 'USD') ? t('¿Cuánto sacaste?') : t('¿Cuánto sacaste? ({moneda})', { moneda: c.moneda });
  $('hoja-retiro').showModal();
}

$('form-retiro').addEventListener('submit', unaVez(async (e) => {
  e.preventDefault();
  const f = e.target;
  const c = datosCuenta(cuentaMover);
  const cantidad = centavos(f.monto.value);
  if (!cantidad) return mostrarError('error-retiro', t('Poné cuánto sacaste'));
  const monto = await convertirHoy(cantidad, c.moneda, estado.perfil?.moneda ?? 'USD');
  if (monto === null) return mostrarError('error-retiro', t('Sin cotización de {moneda} hoy', { moneda: c.moneda }));
  const detalle = f.detalle.value.trim();
  try {
    await acciones.retirar(c, cantidad, monto, f.gasto.checked ? detalle || t('Retiro') : null);
    $('hoja-retiro').close();
    sonar(f.gasto.checked ? 'moneda' : 'plop');
    saltoMono();
    if (f.gasto.checked) $('frase').textContent = t('Anoté {nombre} como gasto pagado 🍌', { nombre: detalle || t('Retiro') });
  } catch (err) {
    mostrarError('error-retiro', err.message);
  }
}));

iniciarCuentas({ estado, recargar: cargar, pintar: () => pintar(), alertaSuave: (texto, emoji) => alertaSuave(texto, emoji) });
escucharHojaCuenta();

// ---------- Idioma y moneda ----------

const MONEDAS = {
  USD: 'Dólar (USD)',
  ARS: 'Peso argentino (ARS)',
  EUR: 'Euro (EUR)',
  MXN: 'Peso mexicano (MXN)',
  CLP: 'Peso chileno (CLP)',
  COP: 'Peso colombiano (COP)',
  UYU: 'Peso uruguayo (UYU)',
  PEN: 'Sol peruano (PEN)',
  BRL: 'Real brasileño (BRL)',
};

function pintarIdioma() {
  aplicarIdioma();
  $('boton-idioma-entrada').textContent = idiomaActual() === 'es' ? 'English' : 'Español';
  $('boton-entrada').textContent = modoEntrada === 'registro' ? t('Crear cuenta') : t('Entrar');
  $('boton-salir').textContent = estado.modo === 'demo' ? t('Entrar') : t('Salir');
  configurarMoneda();
  pintarBotonSonido();
  if (!$('pantalla-app').hidden && estado.datos) pintar();
}

$('boton-idioma-entrada').addEventListener('click', () => {
  cambiarIdioma(idiomaActual() === 'es' ? 'en' : 'es');
  sonar('toque');
  pintarIdioma();
});

$('elegir-moneda').addEventListener('change', async (e) => {
  try {
    await api('PATCH', '/perfil', { moneda: e.target.value });
    await cargar();
    configurarMoneda(estado.perfil.moneda);
    sonar('pop');
    pintar();
  } catch (err) {
    avisar(err);
  }
});

$('elegir-idioma').addEventListener('change', async (e) => {
  cambiarIdioma(e.target.value);
  pintarIdioma();
  await api('PATCH', '/perfil', { idioma: e.target.value }).catch(avisar);
  if (estado.perfil) estado.perfil.idioma = e.target.value;
  pintarCuenta();
});

$('elegir-tema').addEventListener('change', (e) => cambiarTema(e.target.value));

function pintarCuenta() {
  const p = estado.perfil;
  $('cuenta-panel').hidden = !p?.panel;
  $('elegir-moneda').innerHTML = Object.entries(MONEDAS)
    .map(([c, n]) => `<option value="${c}" ${c === p?.moneda ? 'selected' : ''}>${t(n)}</option>`)
    .join('');
  $('elegir-idioma').innerHTML = Object.entries(IDIOMAS)
    .map(([c, n]) => `<option value="${c}" ${c === idiomaActual() ? 'selected' : ''}>${n}</option>`)
    .join('');
  $('elegir-tema').innerHTML = Object.entries(TEMAS)
    .map(([c, n]) => `<option value="${c}" ${c === temaActual() ? 'selected' : ''}>${t(n)}</option>`)
    .join('');
  const caja = $('premium-caja');
  const prem = p?.premium;
  if (prem?.activo) {
    caja.innerHTML = `<p>⭐ <b>${t('Sos Premium')}</b> · ${t('hasta el {fecha}', { fecha: new Date(prem.hasta).toLocaleDateString(locale()) })}</p>
      <button type="button" class="boton enlace chico" id="boton-cancelar-premium">${t('Cancelar la renovación')}</button>`;
    caja.querySelector('#boton-cancelar-premium').addEventListener('click', unaVez(async () => {
      try {
        await api('POST', '/premium/cancelar');
        alertaSuave(t('Listo, no se renueva más. Seguís con Premium hasta el final del mes pagado.'));
      } catch (err) {
        avisar(err);
      }
    }));
  } else {
    caja.innerHTML = `<button type="button" class="boton principal" id="boton-ir-premium">⭐ ${t('Hacete Premium')}</button>`;
    caja.querySelector('#boton-ir-premium').addEventListener('click', () => {
      $('hoja-cuenta').close();
      abrirPremium('');
    });
  }
}

// ---------- Premium (S1, S2, S5, S8) ----------

let configPremium = { pagos: false, asistente: false, precio: null };
async function cargarConfigPremium() {
  configPremium = await api('GET', '/premium/config').catch(() => configPremium);
}
const esPremium = () => estado.modo === 'real' && !!estado.perfil?.premium?.activo;

function abrirPremium(motivo) {
  mostrarError('error-premium', null);
  $('premium-mono').innerHTML = svgMono('rico', true);
  $('premium-motivo').textContent = motivo || t('Con Premium te cuido la plata el doble 🍌');
  const precio = configPremium.precio;
  $('premium-precio').innerHTML = precio
    ? t('<b>{precio}</b> por mes', { precio: new Intl.NumberFormat(locale(), { style: 'currency', currency: precio.moneda, maximumFractionDigits: 0 }).format(precio.monto) })
    : '';
  $('boton-suscribir').disabled = estado.modo !== 'real';
  $('hoja-premium').showModal();
}

$('form-premium').addEventListener('submit', unaVez(async (e) => {
  e.preventDefault();
  mostrarError('error-premium', null);
  $('boton-suscribir').disabled = true;
  try {
    const r = await api('POST', '/premium/suscribir');
    if (r.url) {
      location.href = r.url;
      return;
    }
    // Si no se pudo iniciar el cobro, el back reinicia los usos gratis: no bloqueamos a nadie.
    if (r.regalo && estado.perfil) estado.perfil.usosGratis = r.usosGratis;
    $('hoja-premium').close();
    sonar('fanfarria');
    saltoMono();
    alertaSuave(t('No pudimos abrir el pago, así que te regalo más usos de Premium 🍌'), '');
  } catch (err) {
    mostrarError('error-premium', err.message);
  }
  $('boton-suscribir').disabled = false;
}));

/** Al volver de Mercado Pago (#premium): se pregunta el estado sin esperar la notificación. */
async function volverDePago() {
  if (location.hash !== '#premium' || estado.modo !== 'real') return;
  history.replaceState(null, '', location.pathname);
  try {
    const r = await api('POST', '/premium/sincronizar');
    await cargar();
    pintar();
    if (r.premium) {
      sonar('fanfarria');
      saltoMono();
      alertaSuave(t('¡Ya sos Premium! Mona está feliz 🍌'), '');
    } else alertaSuave(t('Todavía no nos llegó el pago. Si ya pagaste, en unos minutos se activa.'));
  } catch (err) {
    avisar(err);
  }
}

// S5: un solo aviso liviano, propio, que se cierra por el día. Con Premium sigue, como atajo
// al asistente (es la función que pagó), sin el texto de venta.
const CLAVE_AVISO = 'monasafer.aviso-cerrado';
function pintarAviso() {
  let cerrado = null;
  try {
    cerrado = localStorage.getItem(CLAVE_AVISO);
  } catch {
    /* sin storage */
  }
  const premium = esPremium();
  $('aviso-premium').hidden = cerrado === hoy.toDateString();
  $('aviso-gratis').hidden = premium;
  $('aviso-probar').hidden = premium;
  $('aviso-con-premium').hidden = !premium;
  $('aviso-hablar').hidden = !premium;
}
$('aviso-cerrar').addEventListener('click', () => {
  try {
    localStorage.setItem(CLAVE_AVISO, hoy.toDateString());
  } catch {
    /* sin storage */
  }
  sonar('toque');
  $('aviso-premium').hidden = true;
});
$('aviso-probar').addEventListener('click', () => abrirChat());
$('aviso-hablar').addEventListener('click', () => abrirChat());

// S2: métricas. Todos ven las normales (3 meses y categorías); las Premium gastan una vista
// gratis a quien no paga. Sin vistas se avisa y se ven las normales: nunca se cortan.
$('boton-metricas').addEventListener('click', unaVez(async () => {
  sonar('toque');
  let premium = estado.modo !== 'real' || esPremium();
  let encabezado = '';
  if (estado.modo === 'real' && !premium) {
    const r = await api('POST', '/premium/usar', { funcion: 'metricas' }).catch(() => ({ permitido: false, error: true }));
    if (r.permitido) {
      premium = true;
      if (estado.perfil?.usosGratis) estado.perfil.usosGratis.metricas = r.quedan;
      encabezado =
        r.quedan > 0
          ? `<p class="quedan-aviso">👑 ${t('Vista Premium de regalo. Te quedan {n}.', { n: r.quedan })}</p>`
          : avisoMetricas(t('Esta es tu última vista Premium de regalo. La próxima vez vas a ver las métricas básicas.'), 'nervioso');
    } else if (!r.error) {
      encabezado = avisoMetricas(t('Se terminaron tus vistas Premium de regalo. Ves las métricas básicas: 3 meses para atrás y para adelante.'), 'nervioso');
    }
  } else if (estado.modo !== 'real') {
    encabezado = `<p class="quedan-aviso">👑 ${t('En la demo ves todo lo de Premium.')}</p>`;
  }
  const [pasados, cajon] = await Promise.all([
    estado.modo === 'real' ? api('GET', `/historial?meses=${premium ? MESES_PREMIUM : MESES_NORMAL}`).catch(() => []) : null,
    resumenCajon().catch(() => null),
  ]);
  const pantalla = $('pantalla-metricas');
  pantalla.showModal();
  pantalla.scrollTop = 0;
  // El "atrás" del celular cierra las métricas en vez de salir de la app.
  history.pushState({ metricas: true }, '');
  montarMetricas($('metricas'), estado.datos, hoy, estado.mesVisto, {
    premium,
    pasados,
    encabezado,
    cajon,
    pestanas: $('pestanas-metricas'),
    seccion: seccionMetricas,
    alSeccion: (s) => {
      sonar('toque');
      seccionMetricas = s;
      pantalla.scrollTo({ top: 0, behavior: 'smooth' });
    },
    alCajon: () => abrirCajon(),
    // "¿Cómo gasto menos?" (Fede, 30/12/2026): el chat de siempre, arriba de las métricas, con
    // el resumen de los meses para Mona y la primera pregunta ya hecha.
    alMona: (resumen) => {
      sonar('toque');
      contextoChat = resumen;
      abrirChat();
      $('form-chat').texto.value = t('Mirá mis gastos de estos meses: ¿en qué se me va la plata y cómo puedo gastar menos?');
      $('form-chat').requestSubmit();
    },
    alPremium: () => {
      pantalla.close();
      abrirPremium(t('Con Premium ves 12 meses para atrás y cada categoría en el tiempo.'));
    },
  });
}));

let seccionMetricas = 'gastos';
$('pantalla-metricas').addEventListener('close', () => {
  if (history.state?.metricas) history.back();
});
window.addEventListener('popstate', () => {
  if ($('pantalla-metricas').open) $('pantalla-metricas').close();
});

function avisoMetricas(texto, animo) {
  return `<div class="aviso-metricas"><div class="mono-chico">${svgMono(animo)}</div>
    <p>${texto}</p>
    <button type="button" class="boton principal chico" data-ir-premium>⭐ ${t('Hacete Premium')}</button></div>`;
}

// ---------- Chat con Mona (S3) y voz (S4) ----------

const chat = [];
// El resumen de Métricas que Mona tiene a mano en esta charla, si se abrió desde ahí.
let contextoChat = null;
/** `alFinal`: baja hasta el último mensaje (uno nuevo); al confirmar una propuesta vieja, no. */
function pintarChat(alFinal = true) {
  const caja = $('chat');
  const arriba = caja.scrollTop;
  caja.replaceChildren(
    ...chat.map((m) => {
      const d = document.createElement('div');
      d.className = `burbuja ${m.rol}`;
      if (m.imagen) {
        const img = document.createElement('img');
        img.src = m.imagen;
        img.alt = '';
        d.append(img);
      }
      if (m.texto) {
        const p = document.createElement('p');
        // Mona a veces marca **negritas**: acá es texto plano, sin los asteriscos.
        p.textContent = m.texto.replace(/\*\*(.+?)\*\*/g, '$1');
        d.append(p);
      }
      for (const prop of m.propuestas ?? []) d.append(tarjetaPropuesta(prop));
      return d;
    }),
  );
  caja.scrollTop = alFinal ? caja.scrollHeight : arriba;
  pintarAtajos();
}

/**
 * Lo más común, a un toque (Fede, 31/12: "quizá es tipo chatbot los features más comunes").
 * Las preguntas se mandan solas; "Gasté…" y "Tengo que pagar…" dejan el comienzo escrito y la
 * persona sigue tocando la caja (sin abrir el teclado solo). Solo al empezar la charla.
 */
function pintarAtajos() {
  const el = $('chat-atajos');
  const empezada = chat.some((m) => m.rol === 'usuario');
  el.hidden = empezada;
  if (empezada) return;
  const hayReservas = (estado.datos?.gastos ?? []).some((g) => g.tipo === 'reserva' && vigente(g, mesActual));
  const atajos = [
    { texto: `🧾 ${t('Gasté…')}`, escribir: `${t('Gasté')} ` },
    { texto: `📅 ${t('Tengo que pagar…')}`, escribir: `${t('Tengo que pagar')} ` },
    { texto: `💰 ${t('¿Cuánto me sobra este mes?')}`, mandar: t('¿Cuánto me sobra este mes?') },
    ...(hayReservas ? [{ texto: `🛒 ${t('¿Cuánto me queda de mis reservas?')}`, mandar: t('¿Cuánto me queda de mis reservas?') }] : []),
    { texto: `🐒 ${t('¿Llego a fin de mes?')}`, mandar: t('¿Llego a fin de mes?') },
  ];
  el.replaceChildren(
    ...atajos.map((a) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = a.texto;
      b.addEventListener('click', () => {
        sonar('toque');
        cajaTexto.value = a.escribir ?? a.mandar;
        crecerTexto();
        if (a.mandar) $('form-chat').requestSubmit();
      });
      return b;
    }),
  );
}

/** Para Mona: lo que propuso y si se confirmó, así no lo vuelve a proponer. */
function textoParaMona(m) {
  const props = (m.propuestas ?? []).map((p) => `(Propuse: ${textoPropuesta(p)} — ${p.hecha ? 'la persona lo confirmó y ya está guardado' : 'todavía no lo confirmó'})`);
  return [m.texto, ...props].filter(Boolean).join('\n');
}

/** Cómo está hoy, con los números de la pantalla (ver estado-mona.js). */
function estadoDelMesParaMona() {
  try {
    return estadoParaMona(estado.datos, hoy, mesActual, {
      plata,
      nombreMes,
      principal: { nombre: nombrePrincipal(), saldo: saldoPrincipal() },
      cuentas: cuentas().map((c) => ({ emoji: c.emoji || '💳', nombre: c.nombre, texto: plataEn(c.saldo, c.moneda) })),
    }).slice(0, 6000);
  } catch {
    return '';
  }
}

function textoPropuesta(p) {
  if (p.accion === 'pagar') return t('Marcar pagado: {nombre} ({mes})', { nombre: p.nombre, mes: nombreMes(p.mes) });
  if (p.accion === 'usar_reserva') return t('Usar {monto} de {nombre}', { monto: plata(p.monto), nombre: p.nombre });
  if (p.accion === 'editar_gasto') {
    const c = p.cambios;
    const partes = [c.emoji && c.nombre ? `${c.emoji} ${c.nombre}` : c.nombre || c.emoji, c.monto != null && plata(c.monto)].filter(Boolean);
    return t('Cambiar {nombre}: {cambios}', { nombre: p.nombre, cambios: partes.join(' · ') });
  }
  if (p.accion === 'monto_del_mes')
    return p.monto === 0
      ? t('Sacar {nombre} solo de {mes}', { nombre: p.nombre, mes: nombreMes(p.mes) })
      : t('{nombre} en {mes}: {monto}', { nombre: p.nombre, mes: nombreMes(p.mes), monto: plata(p.monto) });
  if (p.accion === 'terminar_gasto') return t('{nombre} hasta {mes} y después no va más', { nombre: p.nombre, mes: nombreMes(p.mesFin) });
  if (p.accion === 'borrar_gasto') return t('Borrar {nombre}', { nombre: p.nombre });
  if (p.accion === 'cambiar_saldo') return t('Saldo de hoy: {monto}', { monto: plata(p.saldo) });
  if (p.accion === 'sumar_ingreso') return `🍌 ${t('Sumar {monto} a tu saldo', { monto: plata(p.monto) })}${p.detalle ? ` · ${p.detalle}` : ''}`;
  if (p.accion === 'cambiar_ingreso') return t('Ingreso: {monto} por mes, cobrás el día {dia}', { monto: plata(p.monto), dia: p.diaCobro });
  if (p.accion === 'cargar_cartera')
    return `📈 ${t('Cartera')}: ${p.posiciones
      .map((x) => (x.cantidad !== null ? `${x.cantidad} ${x.ticker}` : t('{ticker} por {valor}', { ticker: x.ticker, valor: plataArs(x.valor) })))
      .join(' · ')}`;
  const g = p.gasto;
  const cuando =
    g.tipo === 'puntual'
      ? nombreMes(g.mesInicio)
      : g.mesFin
        ? t('de {desde} a {hasta}', { desde: nombreMes(g.mesInicio), hasta: nombreMes(g.mesFin) })
        : t('todos los meses');
  if (g.tipo === 'grupo') return `${g.emoji || '💳'} ${g.nombre} · ${t('grupo')}${g.monto ? ` · ${t('estimado {monto}', { monto: plata(g.monto) })}` : ''} · ${cuando}`;
  const grupo = g.grupoId && estado.datos.gastos.find((x) => x.id === g.grupoId);
  return `${g.emoji || '💸'} ${g.nombre} · ${plata(g.monto)}${g.tipo === 'puntual' ? '' : ` ${t('por mes')}`} · ${cuando}${g.tipo === 'reserva' ? ` · ${t('reserva')}` : ''}${grupo ? ` · ${t('en {grupo}', { grupo: grupo.nombre })}` : ''}${p.yaPagado ? ` · ✓ ${t('ya pagado')}` : ''}`;
}

function tarjetaPropuesta(p) {
  const div = document.createElement('div');
  div.className = 'propuesta';
  const txt = document.createElement('p');
  txt.textContent = textoPropuesta(p);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'boton principal chico';
  b.textContent = p.hecha ? `✓ ${t('Listo')}` : p.accion === 'crear_gasto' ? t('Agregar') : p.accion === 'borrar_gasto' ? t('Borrar') : t('Confirmar');
  b.disabled = !!p.hecha;
  b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      if (p.accion === 'crear_gasto' && p.yaPagado) {
        // "Pagué algo" desde el chat: los mismos pasos que el Gasté a mano (cuenta o
        // tarjeta, y después si lo restás de una reserva).
        if (!(await pagueAlgoDeMona(p.gasto, p.cuentaId ?? null))) {
          b.disabled = false;
          return;
        }
        sonar('moneda');
      } else if (p.accion === 'crear_gasto') await acciones.guardarGasto(null, p.gasto);
      else if (p.accion === 'pagar') {
        estado.mesVisto = p.mes;
        // La línea del mes (un grupo descuenta lo que le falta, no su estimado).
        const l = resumenDelMes(estado.datos, hoy, p.mes)?.gastos.find((x) => x.gastoId === p.gastoId) ?? { gastoId: p.gastoId, monto: estado.datos.gastos.find((g) => g.id === p.gastoId)?.monto ?? 0 };
        // Igual que a mano: con varias cuentas, de cuál sale.
        const origen = await elegirOrigen(cuantoPagar(l), t('Pagar {nombre} · {monto}', { nombre: p.nombre, monto: plata(cuantoPagar(l)) }), { preferida: p.cuentaId ?? null });
        if (!origen) {
          b.disabled = false;
          return;
        }
        await acciones.pagar(l, true, origen);
        sonar('moneda');
      } else if (p.accion === 'usar_reserva') {
        const origen = await elegirOrigen(p.monto, t('Usar {monto} de {nombre}', { monto: plata(p.monto), nombre: p.nombre }), { preferida: p.cuentaId ?? null });
        if (!origen) {
          b.disabled = false;
          return;
        }
        await acciones.usar(p.gastoId, p.monto, p.nota, origen);
      }
      else if (p.accion === 'editar_gasto') {
        // Si cambia el monto de uno que se repite, la misma pregunta que al editar a mano.
        const g = estado.datos.gastos.find((x) => x.id === p.gastoId);
        if (!g || !(await pedirEditar(g, mesActual, p.cambios))) {
          b.disabled = false;
          return;
        }
      }
      else if (p.accion === 'monto_del_mes') await acciones.montoDelMes(p.gastoId, p.mes, p.monto);
      else if (p.accion === 'terminar_gasto') {
        const finAntes = estado.datos.gastos.find((x) => x.id === p.gastoId)?.mesFin ?? null;
        await acciones.guardarGasto(p.gastoId, { mesFin: p.mesFin });
        ofrecerDeshacer(t('{nombre} ya no está desde {mes}', { nombre: p.nombre, mes: nombreMes(sumarMeses(p.mesFin, 1)) }), () => acciones.guardarGasto(p.gastoId, { mesFin: finAntes }));
      } else if (p.accion === 'borrar_gasto') {
        // Mismo camino que el botón Borrar: si se repite, pregunta qué meses sacar.
        const g = estado.datos.gastos.find((x) => x.id === p.gastoId);
        if (!g || !(await pedirBorrar(g, mesActual))) {
          b.disabled = false;
          return;
        }
      }
      else if (p.accion === 'cambiar_saldo') await acciones.guardarPlata(p.saldo - enOtras(), estado.datos.perfil.ingresoMensual ?? null);
      else if (p.accion === 'sumar_ingreso') {
        // Igual que "¿Te entró plata?": con varias cuentas, a cuál entra.
        const destino = hayCuentas()
          ? await elegirOrigen(p.monto, `🍌 ${t('Sumar {monto} a tu saldo', { monto: plata(p.monto) })}`, { preferida: p.cuentaId ?? null, entra: true, sinNinguna: true })
          : { cuentaId: null, cantidad: null };
        if (!destino) {
          b.disabled = false;
          return;
        }
        const enCuenta = destino.cuentaId && destino.cuentaId !== 'principal' ? destino.cuentaId : null;
        await acciones.sumarIngreso(p.monto, p.detalle, enCuenta, enCuenta ? destino.cantidad : null);
      }
      else if (p.accion === 'cambiar_ingreso') await acciones.guardarPlata(saldoPrincipal(), { monto: p.monto, diaCobro: p.diaCobro });
      else if (p.accion === 'cargar_cartera') {
        const cargadas = await cargarCartera(p.posiciones);
        alertaSuave(t('Cartera al día: {lista}', { lista: cargadas.join(' · ') }), '📈');
      }
      p.hecha = true;
      sonar('pop');
      saltoMono();
      pintarChat(false);
    } catch (err) {
      b.disabled = false;
      avisar(err);
    }
  });
  div.append(txt, b);
  return div;
}

function abrirChat() {
  if (!chat.length) chat.push({ rol: 'mona', texto: t('¡Hola! Contame qué gastaste o qué vas a gastar y lo cargo por vos. Por ejemplo: "compré una campera en 6 cuotas".') });
  pintarChat();
  const q = estado.perfil?.usosGratis?.asistente;
  $('chat-quedan').textContent = estado.modo === 'real' && !esPremium() && q != null ? t('{n} mensajes gratis', { n: q }) : '';
  $('boton-mic').hidden = !Reconocimiento;
  $('hoja-chat').showModal();
  ajustarAlTeclado();
  $('chat').scrollTop = $('chat').scrollHeight;
}

// El teclado del celular: la hoja del chat mide lo que queda visible y queda pegada arriba
// del teclado, con la entrada a la vista y el último mensaje abajo. Android ya achica la
// página (interactive-widget en el viewport); iOS no, así que se mide con visualViewport.
function ajustarAlTeclado() {
  const hoja = $('hoja-chat');
  const vv = window.visualViewport;
  if (!hoja.open || !vv) return;
  const caja = $('chat');
  const abajo = caja.scrollHeight - caja.scrollTop - caja.clientHeight < 40;
  const tapado = Math.max(0, Math.round(document.documentElement.clientHeight - vv.height - vv.offsetTop));
  hoja.style.setProperty('--alto-visible', `${Math.round(vv.height)}px`);
  hoja.style.setProperty('--bajo-teclado', `${tapado}px`);
  if (abajo) caja.scrollTop = caja.scrollHeight;
}
window.visualViewport?.addEventListener('resize', ajustarAlTeclado);
window.visualViewport?.addEventListener('scroll', ajustarAlTeclado);

// La caja de texto crece con lo que se escribe (hasta 4 renglones, en el CSS). Enter manda;
// Shift+Enter hace un renglón nuevo.
const cajaTexto = $('form-chat').texto;
function crecerTexto() {
  cajaTexto.style.height = 'auto';
  cajaTexto.style.height = `${cajaTexto.scrollHeight + 4}px`;
}
cajaTexto.addEventListener('input', crecerTexto);
cajaTexto.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $('form-chat').requestSubmit();
  }
});
$('boton-chat').addEventListener('click', () => {
  sonar('toque');
  abrirChat();
});

// Capturas para Mona (premium): se achican en el navegador antes de mandarlas.
let adjunto = null;
const plataArs = (c) => new Intl.NumberFormat(locale(), { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(c / 100);

function mostrarAdjunto() {
  $('chat-adjunto').hidden = !adjunto;
  if (adjunto) $('chat-adjunto').querySelector('img').src = adjunto.url;
}

/** Hasta 1568 px de lado (lo que Claude aprovecha) y en JPEG: una captura queda en ~300 kB. */
async function achicarImagen(archivo) {
  const bmp = await createImageBitmap(archivo);
  const escala = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(bmp.width * escala);
  lienzo.height = Math.round(bmp.height * escala);
  const c = lienzo.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, lienzo.width, lienzo.height);
  c.drawImage(bmp, 0, 0, lienzo.width, lienzo.height);
  const url = lienzo.toDataURL('image/jpeg', 0.85);
  return { url, tipo: 'image/jpeg', datos: url.split(',')[1] };
}

$('boton-foto').addEventListener('click', () => {
  sonar('toque');
  if (!esPremium()) {
    $('hoja-chat').close();
    return abrirPremium(t('Con Premium le mandás a Mona una captura (un ticket, el resumen de la tarjeta o tu cartera del broker) y ella lo carga.'));
  }
  $('chat-foto').click();
});
$('chat-foto').addEventListener('change', async (e) => {
  const archivo = e.target.files?.[0];
  e.target.value = '';
  if (!archivo) return;
  try {
    adjunto = await achicarImagen(archivo);
    mostrarAdjunto();
    sonar('pop');
  } catch {
    alertaSuave(t('No pude abrir esa imagen. Probá con otra captura.'));
  }
});
$('chat-adjunto').querySelector('button').addEventListener('click', () => {
  adjunto = null;
  mostrarAdjunto();
});

$('form-chat').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = e.target.texto;
  const foto = adjunto;
  const texto = input.value.trim() || (foto ? t('Cargá lo que ves en esta captura') : '');
  if (!texto) return;
  input.value = '';
  crecerTexto();
  adjunto = null;
  mostrarAdjunto();
  chat.push({ rol: 'usuario', texto, imagen: foto?.url });
  if (estado.modo !== 'real') {
    chat.push({ rol: 'mona', texto: t('En la demo no puedo cargar nada. Creá tu cuenta y probame gratis 🐒') });
    return pintarChat();
  }
  // Sin ANTHROPIC_API_KEY en el back, /premium/config lo dice: no llamamos para no mostrar un error crudo.
  if (!configPremium.asistente) {
    chat.push({ rol: 'mona', texto: t('Todavía estoy aprendiendo a charlar 🙈 El asistente se activa muy pronto.') });
    return pintarChat();
  }
  const pensando = { rol: 'mona', texto: '…' };
  chat.push(pensando);
  pintarChat();
  try {
    const estadoMona = estadoDelMesParaMona();
    const r = await api('POST', '/asistente', {
      mensajes: chat
        .filter((m) => m !== pensando && m.texto !== '…' && (m.texto || m.propuestas?.length))
        .map((m) => ({ rol: m.rol, texto: (m.rol === 'mona' ? textoParaMona(m) : m.texto).slice(0, 1000) })),
      ...(estadoMona ? { estado: estadoMona } : {}),
      ...(foto ? { imagen: { tipo: foto.tipo, datos: foto.datos } } : {}),
      ...(contextoChat ? { contexto: contextoChat } : {}),
    });
    chat.pop();
    if (r.requierePremium) {
      chat.push({ rol: 'mona', texto: t('Se terminaron los mensajes gratis. Con Premium seguimos charlando todo lo que quieras.') });
      pintarChat();
      $('hoja-chat').close();
      return abrirPremium(t('Se terminaron tus mensajes gratis con Mona.'));
    }
    chat.push({ rol: 'mona', texto: r.texto, propuestas: r.propuestas });
    if (r.quedan != null && estado.perfil?.usosGratis) {
      estado.perfil.usosGratis.asistente = r.quedan;
      $('chat-quedan').textContent = t('{n} mensajes gratis', { n: r.quedan });
    }
    sonar('pop');
  } catch (err) {
    chat.pop();
    chat.push({ rol: 'mona', texto: `🙈 ${err.message}` });
    sonar('error');
  }
  pintarChat();
});

const Reconocimiento = window.SpeechRecognition || window.webkitSpeechRecognition;
let escuchando = null;
$('boton-mic').addEventListener('click', () => {
  if (!Reconocimiento) return;
  if (escuchando) return escuchando.stop();
  const rec = new Reconocimiento();
  rec.lang = idiomaActual() === 'en' ? 'en-US' : 'es-AR';
  rec.interimResults = true;
  rec.onresult = (ev) => {
    $('form-chat').texto.value = Array.from(ev.results).map((r) => r[0].transcript).join(' ');
    crecerTexto();
    if (ev.results[ev.results.length - 1].isFinal) $('form-chat').requestSubmit();
  };
  rec.onend = () => {
    escuchando = null;
    $('boton-mic').classList.remove('escuchando');
  };
  rec.onerror = () => alertaSuave(t('No te escuché bien. Probá de nuevo o escribilo.'));
  escuchando = rec;
  $('boton-mic').classList.add('escuchando');
  sonar('toque');
  rec.start();
});

// ---------- Arranque ----------

// PWA (C7): instalable y abre sin señal. Solo en prod, para no pelear con el dev server.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

// Versión nueva (Fede, 2/11): la pestaña puede quedar abierta días y mostrar la versión
// vieja. Al volver a la pestaña (y cada 30 min) se mira si el deploy cambió el bundle; si
// cambió y no hay nada abierto a medio cargar, se recarga sola.
if (import.meta.env.PROD) {
  const bundle = () => document.querySelector('script[type=module][src*="/assets/"]')?.getAttribute('src');
  let mirando = false;
  const revisarVersion = async () => {
    if (mirando || document.hidden || !bundle()) return;
    mirando = true;
    try {
      const html = await (await fetch('/', { cache: 'no-store' })).text();
      const nuevo = html.match(/<script[^>]+src="(\/assets\/[^"]+\.js)"/)?.[1];
      if (nuevo && nuevo !== bundle() && !document.querySelector('dialog[open]')) location.reload();
    } catch {
      /* sin red: se revisa la próxima */
    } finally {
      mirando = false;
    }
  };
  document.addEventListener('visibilitychange', revisarVersion);
  setInterval(revisarVersion, 30 * 60 * 1000);
}

pintarIdioma();

(async () => {
  if (codigoRecupero()) {
    mostrarEntrada();
    mostrarError('error-recuperar', null);
    return $('hoja-recuperar').showModal();
  }
  if (hayToken()) {
    try {
      estado.modo = 'real';
      await cargar();
      entrarApp();
      panelPorLink();
      return volverDePago();
    } catch (err) {
      if (err instanceof ErrorApi && err.status === 401) guardarToken(null);
    }
  }
  mostrarEntrada();
})();

// Un monto en 0 se limpia al tocarlo (escribir 100 no deja "0100"). Si te vas sin
// escribir nada, vuelve el 0.
const MONTO = 'input[inputmode=decimal], input[inputmode=numeric], input[data-monto]';
document.addEventListener('focusin', (e) => {
  const el = e.target;
  if (!el.matches?.(MONTO) || !/^\s*0+([.,]0*)?\s*$/.test(el.value)) return;
  el.dataset.cero = el.value;
  el.value = '';
});
document.addEventListener('focusout', (e) => {
  const el = e.target;
  if (el.dataset?.cero === undefined) return;
  if (!el.value.trim()) el.value = el.dataset.cero;
  delete el.dataset.cero;
});


// Sin sugerencias ni autocorrector en los montos: en Android el teclado toma "560.000" como
// una palabra y puede reemplazarla entera. Va antes del foco (al tocar) para que el
// teclado lo lea al abrirse.
const sinSugerencias = (el) => {
  if (!el.matches?.(MONTO) || el.hasAttribute('spellcheck')) return;
  el.setAttribute('spellcheck', 'false');
  el.setAttribute('autocorrect', 'off');
  el.setAttribute('autocapitalize', 'off');
  if (!el.hasAttribute('autocomplete')) el.setAttribute('autocomplete', 'off');
};
document.addEventListener('pointerdown', (e) => sinSugerencias(e.target), true);
document.addEventListener('focusin', (e) => sinSugerencias(e.target), true);

// Un ⌫ (o Supr) borra un solo dígito. En el celular, editar un monto precargado (560.000 →
// 580.000) a veces se llevaba el número entero: el teclado borraba toda la "palabra".
// Antes de borrar se anota cómo estaba; si después falta más de un dígito, se deja como
// habría quedado con un solo ⌫. También salta el punto de miles en vez de borrarlo.
const antesDeBorrar = new WeakMap();
document.addEventListener('beforeinput', (e) => {
  const el = e.target;
  if (!el.matches?.(MONTO)) return;
  if (!/^delete(Content)?(Backward|Forward)$/.test(e.inputType ?? '') || el.selectionStart !== el.selectionEnd) {
    antesDeBorrar.delete(el);
    return;
  }
  antesDeBorrar.set(el, { valor: el.value, pos: el.selectionStart, atras: !e.inputType.endsWith('Forward') });
});
const significativos = (s) => s.replace(idiomaActual() === 'en' ? /[^\d.\-]/g : /[^\d,\-]/g, '');
function corregirBorrado(el, e) {
  const previo = antesDeBorrar.get(el);
  antesDeBorrar.delete(el);
  if (!previo || !/^delete/.test(e.inputType ?? '') || /Word|Line/.test(e.inputType)) return false;
  const esperado = borrarUno(previo.valor, previo.pos, previo.atras);
  if (!esperado || significativos(esperado.valor) === significativos(el.value)) return false;
  el.value = esperado.valor;
  try {
    el.setSelectionRange(esperado.pos, esperado.pos);
  } catch {
    /* inputs sin selección */
  }
  return true;
}

// Separador de miles mientras se escribe (700000 → 700.000). El cursor queda después del
// mismo dígito. En castellano un "." pegado como decimal ("12.50") se toma como coma.
// Va en captura, antes que los 'input' de cada campo: si no, el resumen de "Gastaré" leía
// "40.0000" a medio formatear (= 40) y quedaba en $ 40 con 400.000 escrito (Fede, 27/11).
document.addEventListener('input', (e) => {
  const el = e.target;
  if (!el.matches?.(MONTO)) return;
  if (corregirBorrado(el, e) || e.isComposing) return;
  let valor = el.value;
  if (e.inputType === 'insertFromPaste' && idiomaActual() !== 'en' && /^\s*-?\d+\.\d{1,2}\s*$/.test(valor)) valor = valor.replace('.', ',');
  const nuevo = conMiles(valor);
  if (nuevo === el.value) return;
  const antes = significativos(el.value.slice(0, el.selectionStart ?? el.value.length)).length;
  el.value = nuevo;
  let pos = 0;
  for (let n = 0; pos < nuevo.length && n < antes; pos++) if (significativos(nuevo[pos]).length) n++;
  try {
    el.setSelectionRange(pos, pos);
  } catch {
    /* inputs sin selección */
  }
}, true);
