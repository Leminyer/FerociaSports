/* ============================================================
   FEROCIA — ADMIN: SUSCRIPCIÓN DEL COACH (paquete 167)
   Depende de: db.js (window.supabase), auth.js (window.auth),
               admin-coach.js (CoachMode), app.js (window.app)

   La tarjeta "My subscription" del inicio del coach:
     · Free / Manual: sólo lo dice.
     · Stripe y al día: precio, próxima fecha, "Manage billing" (portal
       de Stripe: tarjeta, facturas, cancelar).
     · Stripe y el pago falló: "Update payment method" (portal).
     · Stripe sin suscripción: casilla del Coach Agreement + "Subscribe"
       (pago de Stripe). Sin prueba gratis.
   Lo decide todo el servidor (coach-billing + SQL 167). Aquí sólo se
   enseña y se va a la dirección de Stripe que devuelve el servidor.

   Al volver de Stripe (admin.html?cobro=ok) se le pregunta a Stripe por
   el pago y, cuando entra, el panel vuelve a Active solo.
   ============================================================ */

(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esCoach = () => !!(window.CoachMode && window.CoachMode.esCoach && window.CoachMode.esCoach());
  const esc = (s) => (window.app && window.app.esc ? window.app.esc(s) : String(s == null ? '' : s)
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const toast = (m, err) => (window.app && window.app.toast ? window.app.toast(m, err) : null);

  const ERRORES = {
    not_authorized: 'Your session ended. Please sign in again.',
    billing_not_open: "Online payment isn't open yet. Contact FEROCIA.",
    agreement_required: 'Please accept the Coach Agreement first.',
    agreement_changed: 'The Coach Agreement was just updated. Please read it and accept it again.',
    already_subscribed: 'You already have a subscription. Use "Manage billing" to update it.',
    not_stripe: 'Your billing is handled directly with FEROCIA.',
    no_customer: "You don't have a subscription yet.",
    stripe_failed: "We couldn't reach Stripe. Please try again in a few minutes.",
    stripe_mode_mismatch: "Online payment is being set up. Please contact FEROCIA.",
  };
  const textoError = (cod) => ERRORES[cod] || 'Something went wrong. Please try again.';

  const dinero = (centavos, moneda) => {
    try {
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: String(moneda || 'usd').toUpperCase() })
        .format(Number(centavos) / 100);
    } catch (_) { return `$${(Number(centavos) / 100).toFixed(2)}`; }
  };
  const fechaLarga = (d) => {
    try {
      return new Date(d).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric' });
    } catch (_) { return ''; }
  };
  const precio = (e) => (e.price_amount != null ? `${dinero(e.price_amount, e.price_currency)} / ${esc(e.price_interval || 'month')}` : '');

  /* Lo que dice la base de SU cobro, o null (sin el SQL 167). */
  async function leer() {
    const { data, error } = await window.supabase.rpc('coach_cobro_estado');
    if (error) {
      if (error.code === 'PGRST202') return null;
      throw error;
    }
    return data || null;
  }

  async function funcion(accion) {
    const { data: s } = await window.supabase.auth.getSession();
    const token = s && s.session ? s.session.access_token : '';
    const cfg = window.FEROCIA_CONFIG || {};
    const r = await fetch(`${cfg.SUPABASE_URL}/functions/v1/coach-billing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: accion }),
    });
    const datos = await r.json().catch(() => ({}));
    return { ok: r.ok && datos.ok === true, datos };
  }

  // Sólo se va a páginas de Stripe.
  const irA = (url, base) => {
    if (typeof url !== 'string' || !url.startsWith(base)) { toast(textoError('stripe_failed'), true); return; }
    window.location.assign(url);
  };

  let actual = null;

  function pintar(e) {
    const tarjeta = $('coach-home-cobro');
    const caja = $('coach-cobro');
    if (!tarjeta || !caja) return;
    actual = e;
    tarjeta.hidden = !e;
    if (!e) return;
    if (e.mode === 'free' || e.mode === 'manual') {
      // 169: Manual → hasta cuándo pagó, o que espera el pago.
      const manual = e.paid
        ? `<p class="cobro-linea">${e.status === 'active' ? '<span class="cobro-pagado">Active</span> · ' : ''}Your billing is handled directly with FEROCIA.</p>
           ${e.manual_paid_until ? `<p class="cobro-linea">Paid through <strong>${esc(fechaLarga(`${e.manual_paid_until}T12:00:00Z`))}</strong>.</p>` : ''}`
        : `<p class="cobro-linea"><span class="cobro-problema">Pending payment</span></p>
           <p class="cobro-linea">Your account turns on when FEROCIA receives your payment. Until then it's read-only. Nothing was deleted.</p>`;
      caja.innerHTML = (e.mode === 'free'
        ? '<p class="cobro-linea">Your FEROCIA access is included. No payment needed.</p>'
        : manual)
        // Si le quedó una suscripción de Stripe viva, que la pueda cancelar.
        + (e.live_subscription
          ? `<p class="cobro-linea"><span class="cobro-problema">You still have an online subscription.</span> If you don't need it anymore, cancel it in Manage billing.</p>
             <div class="cobro-botones"><button type="button" class="btn btn-outline btn-sm" data-action="coachCobroPortal">Manage billing</button></div>`
          : '');
      return;
    }

    const prueba = e.livemode === false ? '<span class="cobro-prueba">Test mode</span>' : '';
    if (e.paid) {
      const fin = e.current_period_end ? fechaLarga(e.current_period_end) : '';
      caja.innerHTML = `
        <p class="cobro-linea"><span class="cobro-pagado">Active</span> · ${precio(e)}${prueba}</p>
        <p class="cobro-linea">${e.cancel_at_period_end
          ? `Your subscription ends on <strong>${esc(fin)}</strong>. You keep full access until then.`
          : (fin ? `Next payment: <strong>${esc(fin)}</strong>.` : '')}</p>
        <p class="coach-nota">Update your card, see your invoices or cancel on Stripe's secure page.</p>
        <div class="cobro-botones"><button type="button" class="btn btn-outline btn-sm" data-action="coachCobroPortal">Manage billing</button></div>`;
      return;
    }
    if (e.live_subscription) {
      caja.innerHTML = `
        <p class="cobro-linea"><span class="cobro-problema">Payment didn't go through</span>${prueba}</p>
        <p class="cobro-linea">Your account is read-only until it's paid. Update your card and it turns back on by itself. Nothing was deleted.</p>
        <div class="cobro-botones"><button type="button" class="btn btn-primary btn-sm" data-action="coachCobroPortal">Update payment method</button></div>`;
      return;
    }
    const intro = e.sub_status === 'canceled'
      ? '<p class="cobro-linea"><span class="cobro-problema">Your subscription has ended</span>, so your account is read-only. Nothing was deleted. Subscribe again to keep making changes.</p>'
      : '<p class="cobro-linea"><span class="cobro-problema">Pending payment</span></p><p class="cobro-linea">Subscribe to run your ladders and tournaments at FEROCIA. Until then your account is read-only.</p>';
    if (!e.open) {
      caja.innerHTML = intro + `<p class="coach-nota">${esc(textoError('billing_not_open'))}</p>`;
      return;
    }
    caja.innerHTML = intro + `
      <p class="cobro-linea"><strong>${precio(e)}</strong>${prueba}</p>
      <label class="cobro-casilla"><input type="checkbox" id="coach-cobro-acepto"${e.accepted ? ' checked disabled' : ''}>
        <span>I have read and agree to the <a href="${esc(e.agreement_url)}" target="_blank" rel="noopener noreferrer">FEROCIA Coach Agreement</a> (version ${esc(e.agreement_version)}).</span></label>
      <div class="coach-error" id="coach-cobro-msg" role="alert" hidden></div>
      <div class="cobro-botones"><button type="button" class="btn btn-primary btn-sm" id="coach-cobro-pagar" data-action="coachCobroPagar"${e.accepted ? '' : ' disabled'}>Subscribe</button></div>
      <p class="coach-nota">You pay on Stripe's secure page. FEROCIA never sees your card.</p>`;
    const casilla = $('coach-cobro-acepto');
    if (casilla && !e.accepted) casilla.addEventListener('change', () => { $('coach-cobro-pagar').disabled = !casilla.checked; });
  }

  function mensaje(texto) {
    const m = $('coach-cobro-msg');
    if (m) { m.textContent = texto; m.hidden = false; } else toast(texto, true);
  }

  async function pagar(btn) {
    const e = actual;
    if (!e) return;
    const casilla = $('coach-cobro-acepto');
    if (!e.accepted && !(casilla && casilla.checked)) { mensaje(textoError('agreement_required')); return; }
    if (btn) btn.disabled = true;
    try {
      if (!e.accepted) {
        const { data, error } = await window.supabase.rpc('coach_contrato_aceptar', { p_version: e.agreement_version });
        if (error || !data || !data.ok) {
          // Si el contrato cambió, se vuelve a pintar (casilla sin marcar) y luego se avisa.
          if (data && data.error === 'agreement_changed') await inicio();
          mensaje(textoError(data && data.error));
          return;
        }
      }
      const r = await funcion('checkout');
      if (!r.ok) { mensaje(textoError(r.datos.error)); return; }
      irA(r.datos.url, 'https://checkout.stripe.com/');
    } catch (err) {
      mensaje('Could not reach the server. Please try again.');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function portal(btn) {
    if (btn) btn.disabled = true;
    try {
      const r = await funcion('portal');
      if (!r.ok) { toast(textoError(r.datos.error), true); return; }
      irA(r.datos.url, 'https://billing.stripe.com/');
    } catch (err) {
      toast('Could not reach the server. Please try again.', true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* Al volver de Stripe. */
  let vuelta = null;
  let revisado = false;
  function leerVuelta() {
    if (vuelta !== null) return null;
    const v = new URLSearchParams(window.location.search).get('cobro');
    vuelta = v || '';
    if (v) {
      const limpio = new URL(window.location.href);
      limpio.searchParams.delete('cobro');
      window.history.replaceState(null, '', limpio.pathname + limpio.search + limpio.hash);
    }
    return ['ok', 'cancel', 'portal'].includes(v) ? v : null;
  }

  const espera = (ms) => new Promise((r) => setTimeout(r, ms));

  async function confirmarPago() {
    toast('Thanks! Confirming your payment…');
    for (let i = 0; i < 15; i++) {
      try { await funcion('sync'); } catch (_) { /* se reintenta */ }
      let e = null;
      try { e = await leer(); } catch (_) { /* se reintenta */ }
      if (e && e.paid) {
        if (window.auth && window.auth.soloLectura && window.auth.soloLectura()) { window.location.reload(); return; }
        pintar(e);
        toast('Payment received. Your subscription is active.');
        return;
      }
      await espera(3000);
    }
    toast("We haven't received the payment confirmation yet. Reload this page in a minute.", true);
  }

  async function inicio() {
    if (!esCoach()) return;
    const v = leerVuelta();
    let e = null;
    try { e = await leer(); } catch (err) {
      console.error('[coach-cobro] estado:', err && err.code);
      const caja = $('coach-cobro');
      if (caja) caja.innerHTML = '<div class="coach-vacio">Could not load your subscription. Try again in a moment.</div>';
      if ($('coach-home-cobro')) $('coach-home-cobro').hidden = false;
      return;
    }
    pintar(e);
    if (!e || e.mode !== 'stripe') return;
    // Sin pagar pero con cliente y sin volver de Stripe: se le pregunta a
    // Stripe una vez (por si se perdió un aviso).
    if (!v && !e.paid && e.has_customer && !revisado) {
      revisado = true;
      try {
        await funcion('sync');
        const e2 = await leer();
        if (e2 && e2.paid) {
          if (window.auth && window.auth.soloLectura && window.auth.soloLectura()) { window.location.reload(); return; }
          pintar(e2);
        }
      } catch (_) { /* queda lo que había */ }
      return;
    }
    if (v === 'ok' && !e.paid) confirmarPago();
    else if (v === 'ok') toast('Payment received. Your subscription is active.');
    else if (v === 'cancel') toast('Payment canceled. Nothing was charged.');
    else if (v === 'portal') {
      try { await funcion('sync'); pintar(await leer()); } catch (_) { /* queda lo que había */ }
      if (actual && actual.paid && window.auth && window.auth.soloLectura && window.auth.soloLectura()) window.location.reload();
    }
  }

  Object.assign(window.CLICK_HANDLERS, {
    coachCobroPagar: pagar,
    coachCobroPortal: portal,
    coachIrCobro: () => {
      window.showPage('coach-home', $('sb-home'));
      setTimeout(() => { const t = $('coach-home-cobro'); if (t && t.scrollIntoView) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 300);
    },
  });

  window.CoachCobro = { inicio };
})();
