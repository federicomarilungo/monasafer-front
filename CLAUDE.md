# monasafer-front — para la IA que trabaje en este repositorio

Web de **Monasafer**. HTML, CSS y JS puros con Vite (Fede, 20/10/2026: sin React ni otro
framework). La API es `monasafer-back`, que además guarda el backlog y los documentos del
proyecto en `proyecto/`: empezá por ahí.

## Reglas

1. **`main` es producción** (static site de DO con `deploy_on_push`). Antes de pushear:
   `npm test` y `npm run build`.
2. **`src/motor.js` es copia del motor del back** (`monasafer-back/src/motor/`). Sirve
   para que el balance se recalcule al instante. Si cambia una regla, se cambia en los dos
   el mismo día, primero en el back, y el test "mismos números que el motor del back" se
   actualiza con los mismos casos.
3. **Montos en centavos** y meses `AAAA-MM`, igual que el back.
4. **Estilo**: divertido, dinámico, el mono (Mona) siempre reacciona. Animaciones con CSS
   y la Web Animations API, sin librerías. Mobile primero (ancho base 480 px).
5. `VITE_API_URL` apunta al back (se lee en el build).
6. **Nunca abrir el teclado solo** (Fede, 30/10/2026): ninguna hoja ni paso hace `.focus()`
   en un campo; el teclado se abre cuando la persona toca el input. Cada `<dialog>` lleva
   `autofocus` y `showModal` saca el foco de un campo si el navegador igual se lo da (`main.js`).
7. **Guardar una sola vez** (Fede, 2/11/2026): todo handler que guarda va con `unaVez` o
   `mientrasGuarda` de `src/ocupado.js` (en el cajón, `enviar`): mientras espera la API, el
   form no vuelve a disparar y su botón queda apagado y latiendo. Si no, tocar varias veces
   creaba 3 gastos, bolsillos o cuentas.
8. **Mona valida como a mano** (Fede, 31/12/2026): lo que propone se confirma con los mismos
   pasos que la carga a mano (`pagueAlgoDeMona` reusa el Gasté: cuenta o tarjeta y después si
   sale de una reserva; pagar, usar y sumar un ingreso preguntan la cuenta con `elegirOrigen`,
   con la que nombró la persona marcada). Cada mensaje a `/asistente` lleva `estado`
   (`src/estado-mona.js`): los números de la pantalla, para que conteste preguntas sin calcular.
9. **Panel de uso** (Fede, 31/12/2026): `src/panel.js` pinta `GET /panel` en `#pantalla-panel`.
   Solo para Fede: el botón de ⚙️ aparece si el perfil trae `panel`, y `monasafer.com/#panel`
   lo abre directo. Va solo en castellano (no pasa por `t()`).
