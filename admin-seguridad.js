/* ============================================================
   FEROCIA — Ventana "Two-step verification" (paquete 161)

   Para la administradora y para los coaches: ver los dispositivos con
   la verificación en dos pasos, añadir otro (recomendado: un segundo
   teléfono o el iPad, por si se pierde uno) y quitar uno (siempre debe
   quedar al menos uno).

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
  const fecha = (d) => (d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

  let dispositivos = [];

  function mensaje(texto, ok) {
    const m = $('seg-msg');
    m.textContent = texto;
    m.classList.toggle('coach-msg-ok', !!ok);
    m.hidden = !texto;
  }

  async function cargar() {
    const lista = $('seg-lista');
    lista.innerHTML = '<div class="coach-vacio">Loading…</div>';
    const { data, error } = await window.supabase.auth.mfa.listFactors();
    if (error) {
      lista.innerHTML = '<div class="coach-vacio">Could not load your devices. Try again in a moment.</div>';
      return;
    }
    dispositivos = (data && data.totp) || [];
    if (!dispositivos.length) {
      lista.innerHTML = '<div class="coach-vacio">Two-step verification is off. Add a device to turn it on.</div>';
      return;
    }
    const varios = dispositivos.length > 1;
    lista.innerHTML = dispositivos.map((f, i) => `
      <div class="seg-fila">
        <div><div class="seg-nombre">Device ${i + 1}</div>
          <div class="coach-fila-dato">Added ${esc(fecha(f.created_at))}</div></div>
        ${varios ? `<button type="button" class="btn btn-outline btn-sm coach-peligro" data-action="segQuitar" data-id="${esc(f.id)}">Remove</button>` : ''}
      </div>`).join('');
  }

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
      ? window.app.confirmModal({ title: 'Remove device?', danger: true, okLabel: 'Remove',
          message: 'That device will stop working for FEROCIA. Your other device keeps working.' })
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
  });
})();
