/* ============================================================
   FEROCIA — Ventana "Two-step verification" (paquete 161)

   Para la administradora y para los coaches: ver los dispositivos con
   la verificación en dos pasos, añadir otro (recomendado: un segundo
   teléfono o el iPad, por si se pierde uno) y quitar uno (siempre debe
   quedar al menos uno).

   164: cada dispositivo puede tener un nombre ("iPhone", "iPad", "PC")
   que se pone al agregarlo o con "Rename". Supabase no deja cambiar el
   suyo, así que se guarda en la base (SQL 164: mis_dispositivos_nombres,
   dispositivo_nombrar). Sin nombre: "Device 1", "Device 2"…

   Las pantallas para configurar el primero y para poner el código al
   entrar están en auth.js. Estilos: admin-coach.css (seg-*).
   Depende de: auth.js (window.auth.anadirDispositivo), db.js
   (window.supabase), app.js (CLICK_HANDLERS, app.esc, app.toast).
   ============================================================ */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => (window.app && window.app.esc ? window.app.esc(s) : String(s == null ? '' : s));
  const toast = (m, err) => (window.app && window.app.toast ? window.app.toast(m, err) : null);
  // 164: con la hora, para distinguir dispositivos agregados el mismo día.
  const fecha = (d) => (d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

  let dispositivos = [];
  let nombres = null;   // 164: factor_id -> nombre; null = SQL 164 sin instalar
  const MAX_NOMBRE = 30;

  function nombreDe(f, i) {
    const n = nombres && nombres.get(f.id);
    return n || `Device ${i + 1}`;
  }

  async function leerNombres() {
    try {
      const { data, error } = await window.supabase.rpc('mis_dispositivos_nombres');
      if (error) {
        if (error.code !== 'PGRST202') console.error('[seguridad] nombres:', error);
        return error.code === 'PGRST202' ? null : new Map();
      }
      return new Map((data || []).map((x) => [x.factor_id, x.nombre]));
    } catch (e) {
      console.error('[seguridad] nombres:', e);
      return new Map();
    }
  }

  function mensaje(texto, ok) {
    const m = $('seg-msg');
    m.textContent = texto;
    m.classList.toggle('coach-msg-ok', !!ok);
    m.hidden = !texto;
  }

  async function cargar() {
    const lista = $('seg-lista');
    lista.innerHTML = '<div class="coach-vacio">Loading…</div>';
    const [res, mapa] = await Promise.all([window.supabase.auth.mfa.listFactors(), leerNombres()]);
    const { data, error } = res;
    if (error) {
      lista.innerHTML = '<div class="coach-vacio">Could not load your devices. Try again in a moment.</div>';
      return;
    }
    nombres = mapa;
    // Siempre en el mismo orden (el más viejo primero), para que
    // "Device 1" sea siempre el mismo.
    dispositivos = ((data && data.totp) || []).slice()
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    if (!dispositivos.length) {
      lista.innerHTML = '<div class="coach-vacio">Two-step verification is off. Add a device to turn it on.</div>';
      return;
    }
    const varios = dispositivos.length > 1;
    lista.innerHTML = dispositivos.map((f, i) => `
      <div class="seg-fila" data-fila="${esc(f.id)}">
        <div class="seg-dato">
          <div class="seg-nombre">${esc(nombreDe(f, i))}</div>
          <div class="coach-fila-dato">Added ${esc(fecha(f.created_at))}</div>
          <form class="seg-renombrar" data-form="${esc(f.id)}" hidden novalidate>
            <input type="text" id="seg-nombre-${esc(f.id)}" aria-label="Device name" maxlength="${MAX_NOMBRE}" autocomplete="off" placeholder="e.g. iPhone, iPad, PC">
            <button type="submit" class="btn btn-primary btn-sm">Save</button>
            <button type="button" class="btn btn-outline btn-sm" data-action="segCancelarNombre" data-id="${esc(f.id)}">Cancel</button>
          </form>
        </div>
        <div class="seg-botones">
          ${nombres ? `<button type="button" class="btn btn-outline btn-sm" data-action="segRenombrar" data-id="${esc(f.id)}">Rename</button>` : ''}
          ${varios ? `<button type="button" class="btn btn-outline btn-sm coach-peligro" data-action="segQuitar" data-id="${esc(f.id)}">Remove</button>` : ''}
        </div>
      </div>`).join('');
  }

  /* 164: "Rename": el campo aparece en la misma fila. */
  function fila(id) { return $('seg-lista').querySelector(`[data-fila="${CSS.escape(id)}"]`); }

  function renombrar(b) {
    const id = b.dataset.id;
    const f = fila(id);
    if (!f) return;
    mensaje('');
    const form = f.querySelector('.seg-renombrar');
    const input = form.querySelector('input');
    input.value = (nombres && nombres.get(id)) || '';
    form.hidden = false;
    f.classList.add('seg-editando');
    input.focus();
  }

  function cancelarNombre(b) {
    const f = fila(b.dataset.id);
    if (!f) return;
    f.querySelector('.seg-renombrar').hidden = true;
    f.classList.remove('seg-editando');
  }

  async function guardarNombre(form) {
    const id = form.dataset.form;
    const input = form.querySelector('input');
    const nombre = input.value.trim();
    if (nombre.length > MAX_NOMBRE) { mensaje(`Use ${MAX_NOMBRE} characters or fewer.`); return; }
    const boton = form.querySelector('[type="submit"]');
    boton.disabled = true;
    const { error } = await window.supabase.rpc('dispositivo_nombrar', { p_factor_id: id, p_nombre: nombre });
    boton.disabled = false;
    if (error) {
      const m = String(error.message || '');
      mensaje(m.includes('name_too_long') ? `Use ${MAX_NOMBRE} characters or fewer.`
        : m.includes('device_not_found') ? 'That device no longer exists. The list is refreshed.'
        : 'Could not save the name. Please try again.');
      if (m.includes('device_not_found')) cargar();
      return;
    }
    toast(nombre ? 'Device renamed' : 'Name removed');
    await cargar();
  }

  document.addEventListener('submit', (ev) => {
    const form = ev.target;
    if (!(form instanceof HTMLFormElement) || !form.classList.contains('seg-renombrar')) return;
    ev.preventDefault();
    guardarNombre(form);
  });

  function abrir() {
    mensaje('');
    $('seg-modal').classList.add('open');
    cargar();
  }

  async function anadir() {
    $('seg-modal').classList.remove('open');
    const hecho = window.auth && window.auth.anadirDispositivo ? await window.auth.anadirDispositivo() : false;
    $('seg-modal').classList.add('open');
    await cargar();
    if (hecho) mensaje('Device added. You can use either one to sign in.', true);
  }

  async function quitar(b) {
    if (dispositivos.length < 2) return;   // siempre queda al menos uno
    const ok = await (window.app && window.app.confirmModal
      ? window.app.confirmModal({ title: `Remove ${nombreDe(dispositivos.find((f) => f.id === b.dataset.id) || {}, dispositivos.findIndex((f) => f.id === b.dataset.id))}?`, danger: true, okLabel: 'Remove',
          message: 'That device will stop working for FEROCIA. Your other devices keep working.' })
      : Promise.resolve(false));
    if (!ok) return;
    const { error } = await window.supabase.auth.mfa.unenroll({ factorId: b.dataset.id });
    if (error) { mensaje('Could not remove it. Please try again.'); return; }
    toast('Device removed');
    cargar();
  }

  Object.assign(window.CLICK_HANDLERS, {
    abrirSeguridad: abrir,
    segCerrar: () => $('seg-modal').classList.remove('open'),
    segAnadir: anadir,
    segQuitar: quitar,
    segRenombrar: renombrar,
    segCancelarNombre: cancelarNombre,
  });
})();
