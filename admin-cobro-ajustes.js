/* ============================================================
   FEROCIA — ADMIN: COBRO EN LÍNEA DE LOS COACHES (paquete 167)
   Sólo la administradora, en la pantalla Coaches.

   La caja "Online billing (Stripe)":
     · el precio de Stripe (price_…): al guardar se comprueba EN STRIPE
       (función coach-billing, admin_price) y se enseña "$49.00 / month";
     · el enlace y la versión del Coach Agreement (7A);
     · Stripe Tax (8A: sólo cuando el contador lo confirme);
     · el interruptor "Coaches can pay online".
   El cobro sólo se abre con las cuatro cosas: interruptor, precio
   comprobado, enlace y versión (lo decide la base: _cobro_abierto).
   ============================================================ */

(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => (window.app && window.app.esc ? window.app.esc(s) : String(s == null ? '' : s)
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  const ERRORES = {
    invalid_price_id: 'The price ID must look like price_1AbC… (copy it from the product in Stripe).',
    invalid_agreement_url: 'The agreement link must start with https:// and have no spaces.',
    invalid_agreement_version: 'The version can have up to 40 characters.',
    price_not_found: "Stripe doesn't know that price. Check it was created in the same mode (Test or Live) as your key.",
    price_inactive: 'That price is archived in Stripe. Use an active price.',
    price_not_recurring: "That price isn't a subscription. Create a recurring monthly price.",
    price_not_fixed: 'That price must be a fixed amount.',
    price_changed: 'The price changed while checking. Press Save again.',
    no_price: 'Add the Stripe price ID first.',
    stripe_failed: "Couldn't reach Stripe. Check the STRIPE_COACH_KEY secret in Supabase.",
    server_error: "Couldn't reach Stripe. Check the STRIPE_COACH_KEY secret in Supabase.",
    not_authorized: 'Your session is not an active administrator.',
  };
  const textoError = (c) => ERRORES[c] || 'Something went wrong. Please try again.';

  const dinero = (centavos, moneda) => {
    try {
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: String(moneda || 'usd').toUpperCase() })
        .format(Number(centavos) / 100);
    } catch (_) { return `$${(Number(centavos) / 100).toFixed(2)}`; }
  };

  let k = null;

  async function leer() {
    const { data, error } = await window.supabase.rpc('admin_cobro_config');
    if (error) {
      if (error.code === 'PGRST202') return null;
      throw error;
    }
    return data || null;
  }

  function pintar() {
    const caja = $('cobro-ajustes');
    if (!caja) return;
    caja.hidden = !k;
    if (!k) return;
    $('cobro-aj-precio').value = k.price_id || '';
    $('cobro-aj-url').value = k.agreement_url || '';
    $('cobro-aj-version').value = k.agreement_version || '';
    $('cobro-aj-impuesto').checked = k.automatic_tax === true;
    $('cobro-aj-abierto').checked = k.enabled === true;
    $('cobro-aj-importe').innerHTML = k.price_amount != null
      ? `${esc(dinero(k.price_amount, k.price_currency))} / ${esc(k.price_interval || '')}${k.price_livemode === false ? ' <span class="cobro-prueba">Test mode</span>' : ' <span class="cobro-pagado">Live</span>'}`
      : (k.price_id ? 'Not checked yet' : '—');
    const est = $('cobro-aj-estado');
    if (k.open) {
      est.textContent = 'Online payment is ON: coaches with Billing "Stripe" can subscribe.';
      est.className = 'cobro-estado cobro-estado-on';
    } else {
      const falta = [];
      if (!k.price_id || k.price_amount == null) falta.push('a checked Stripe price');
      if (!k.agreement_url) falta.push('the agreement link');
      if (!k.agreement_version) falta.push('the agreement version');
      if (!k.enabled) falta.push('the "Coaches can pay online" switch');
      est.textContent = `Online payment is OFF. Missing: ${falta.join(', ')}.`;
      est.className = 'cobro-estado cobro-estado-off';
    }
  }

  async function cargar() {
    try { k = await leer(); } catch (e) { k = null; console.error('[cobro-ajustes] leer:', e && e.code); }
    pintar();
  }

  function msg(texto, ok) {
    const m = $('cobro-aj-msg');
    m.textContent = texto;
    m.classList.toggle('coach-msg-ok', !!ok);
    m.hidden = false;
  }

  async function comprobarPrecio() {
    const { data: s } = await window.supabase.auth.getSession();
    const token = s && s.session ? s.session.access_token : '';
    const cfg = window.FEROCIA_CONFIG || {};
    const r = await fetch(`${cfg.SUPABASE_URL}/functions/v1/coach-billing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'admin_price' }),
    });
    const datos = await r.json().catch(() => ({}));
    return { ok: r.ok && datos.ok === true, datos };
  }

  async function guardar(ev) {
    ev.preventDefault();
    const btn = $('cobro-aj-btn');
    $('cobro-aj-msg').hidden = true;
    btn.disabled = true;
    try {
      const datos = {
        price_id: $('cobro-aj-precio').value.trim(),
        agreement_url: $('cobro-aj-url').value.trim(),
        agreement_version: $('cobro-aj-version').value.trim(),
        automatic_tax: $('cobro-aj-impuesto').checked,
        enabled: $('cobro-aj-abierto').checked,
      };
      const { data: r, error } = await window.supabase.rpc('admin_cobro_config_guardar', { p: datos });
      if (error || !r || !r.ok) { msg(textoError(r && r.error)); return; }
      // Comprobar el precio en Stripe si es nuevo o todavía no se comprobó.
      if (datos.price_id && (r.price_changed || !k || k.price_amount == null)) {
        let p;
        try { p = await comprobarPrecio(); } catch (_) { p = { ok: false, datos: { error: 'server_error' } }; }
        await cargar();
        if (!p.ok) { msg(`Saved, but the price could not be checked: ${textoError(p.datos.error)}`); return; }
      } else {
        await cargar();
      }
      msg(k && k.open ? 'Saved. Online payment is ON.' : 'Saved.', true);
    } catch (e) {
      msg('Could not save. Please try again.');
    } finally {
      btn.disabled = false;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('cobro-aj-form') && $('cobro-aj-form').addEventListener('submit', guardar);
  });

  // 168: el precio comprobado, para enseñarlo en el formulario del coach.
  const precio = () => (k && k.price_amount != null
    ? { texto: `${dinero(k.price_amount, k.price_currency)} / ${k.price_interval || 'month'}`, prueba: k.price_livemode === false }
    : null);

  window.CobroAjustes = { cargar, precio };
})();
