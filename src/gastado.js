// Lo que ya gastaste en el mes (Fede, 19/12: "un lugar visible que se vea cuánto vengo
// gastando en el mes"). Sale de las líneas del resumen del motor: lo pagado entero y, de
// una reserva sin pagar, lo usado. De un grupo pagado cuenta el total; sin pagar, lo pagado
// de adentro. Lo que falta pagar no es gasto todavía: eso es el "Por gastar".

export function gastadoDelMes(lineas = []) {
  return lineas.reduce((s, l) => s + gastadoDeLinea(l), 0);
}

function gastadoDeLinea(l) {
  if (l.pagado) return l.monto;
  if (l.items) return l.items.reduce((s, i) => s + gastadoDeLinea(i), 0);
  return l.usado ?? 0;
}
