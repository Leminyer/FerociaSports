/* ============================================================
   FEROCIA — Pantalla "Coaches" (paquete 160, sólo la administradora)

     · Lista de coaches (admin_coaches, SQL 155).
     · Crear / editar: nombre, nombre público ("Coach X"), contacto,
       sede, estado (active / read_only / paused), precio, notas
       (admin_coach_guardar).
     · Invite: la función coach-invite manda la invitación (o vincula
       una cuenta que ya existe) — el coach elige su contraseña.
     · Asignar una escalera o un torneo a un coach, o devolverlo a
       FEROCIA (admin_coach_asignar).

   Estilos: admin-coach.css (cch-*). Depende de: app.js (window.app,
   CLICK_HANDLERS, AdminPageLoaders), db.js (window.supabase, api).
   ============================================================ */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => (window.app && window.app.esc ? window.app.esc(s) : String(s == null ? '' : s));
  const toast = (m, err) => (window.app && window.app.toast ? window.app.toast(m, err) : null);
  const api = (...a) => (window.app && window.app.api ? window.app.api(...a) : window.api(...a));

  async function rpc(nombre, args) {
    const { data, error } = await window.supabase.rpc(nombre, args || {});
    if (error) throw error;
    return data;
  }

  const ESTADOS = { active: 'Active', read_only: 'Read-only', paused: 'Paused' };
  const ERRORES = {
    invalid_data: 'Please check the form: full name is required.',
    invalid_price: 'Please check the monthly price.',
    not_found: 'This coach no longer exists. Reload the page.',
    coach_not_found: 'This coach no longer exists. Reload the page.',
    invalid_email: 'Please check the email address.',
    already_linked: 'This coach already has a login.',
    is_admin: 'That email belongs to a FEROCIA administrator account. Use a different email for the coach.',
    account_in_use: 'That email is already the login of another coach.',
    no_account: 'We could not create the account for that email. Please try again.',
    invite_failed: 'Supabase could not send the invitation. Check the email and try again in a few minutes.',
    link_failed: 'The account could not be linked to the coach. Please try again.',
    not_authorized: 'Your session is not an active administrator.',
    no_login: 'This coach has no login yet.',
    reset_failed: 'Supabase could not reset it. Please try again in a few minutes.',
    mixed_divisions: 'This tournament has data from more than one division. Ask for help before giving it to a coach.',
  };
  const textoError = (r) => ERRORES[r && r.error] || 'Something went wrong. Please try again.';

  let coaches = [];
  let con2fa = new Map();   // 161: coach_id -> tiene la verificación en dos pasos
  /* 163: coach_id -> { emails_enabled, monthly_email_cap, used_this_month }.
     null = el SQL 163 no está (no se enseña nada de los avisos). */
  let avisos = null;
  /* 167: coach_id -> { billing_mode, effective_status, sub_status, … }.
     null = el SQL 167 no está (no se enseña nada del cobro). */
  let cobro = null;

  async function cargar() {
    const caja = $('cch-lista');
    if (caja) caja.innerHTML = '<div class="coach-vacio">Loading…</div>';
    try {
      coaches = (await rpc('admin_coaches')) || [];
    } catch (e) {
      if (caja) caja.innerHTML = '<div class="coach-vacio">Could not load the coaches. Did you run SQL 155?</div>';
      return;
    }
    // 161: quién tiene la verificación en dos pasos (sin el SQL 161, nada).
    con2fa = new Map();
    try {
      const filas = await rpc('admin_coaches_2fa');
      (filas || []).forEach((f) => con2fa.set(Number(f.coach_id), f.tiene_2fa === true));
    } catch (_) { /* SQL 161 sin instalar */ }
    // 163: los avisos de cada coach (tope, interruptor, gastados).
    avisos = null;
    try {
      const filas = await rpc('admin_coaches_avisos');
      avisos = new Map((filas || []).map((f) => [Number(f.coach_id), f]));
    } catch (_) { /* SQL 163 sin instalar */ }
    // 167: el cobro de cada coach.
    cobro = null;
    try {
      const filas = await rpc('admin_coaches_cobro');
      cobro = new Map((filas || []).map((f) => [Number(f.coach_id), f]));
    } catch (_) { /* SQL 167 sin instalar */ }
    window.CobroAjustes?.cargar?.();
    pintar();
    cargarAsignar();
  }

  function pintar() {
    const caja = $('cch-lista');
    if (!caja) return;
    if (!coaches.length) {
      caja.innerHTML = '<div class="coach-vacio">No coaches yet. Press "+ New coach" to add the first one.</div>';
      return;
    }
    caja.innerHTML = coaches.map((c) => `
      <div class="cch-fila">
        <div class="cch-quien">
          <div class="coach-fila-nombre">${esc(c.full_name)} <span class="cch-publico">${esc(c.public_name || '')}</span>${
            c.login_email && con2fa.has(c.id) ? `<span class="cch-2fa${con2fa.get(c.id) ? ' cch-2fa-on' : ''}">${con2fa.get(c.id) ? '2FA on' : '2FA off'}</span>` : ''}</div>
          <div class="coach-fila-dato">${c.login_email ? 'Login: ' + esc(c.login_email) : 'No login yet'}${c.default_location ? ' · ' + esc(c.default_location) : ''}</div>
        </div>
        <div class="coach-fila-dato">${Number(c.ladders) || 0} ladders · ${Number(c.tournaments) || 0} tournaments · ${Number(c.players) || 0} players${textoAvisos(c.id)}${textoCobro(c.id)}</div>
        ${insigniaEstado(c)}
        <div class="cch-botones">
          ${c.login_email ? '' : `<button type="button" class="btn btn-teal btn-sm" data-action="cchInvitar" data-id="${c.id}">Invite</button>`}
          ${con2fa.get(c.id) ? `<button type="button" class="btn btn-outline btn-sm" data-action="cchReset2fa" data-id="${c.id}">Reset 2FA</button>` : ''}
          ${cobro && cobro.get(c.id) && cobro.get(c.id).billing_mode === 'stripe' && cobro.get(c.id).has_customer ? `<button type="button" class="btn btn-outline btn-sm" data-action="cchCobroRevisar" data-id="${c.id}">Check Stripe</button>` : ''}
          ${cobro && cobro.get(c.id) && cobro.get(c.id).billing_mode === 'manual' && 'manual_paid_until' in cobro.get(c.id) ? `<button type="button" class="btn btn-outline btn-sm" data-action="cchPagoManual" data-id="${c.id}">Mark payment received</button>` : ''}
          <button type="button" class="btn btn-outline btn-sm" data-action="cchEditar" data-id="${c.id}">Edit</button>
        </div>
      </div>`).join('');
  }

  /* 163: " · Emails 12 of 300 this month" o " · Emails off". */
  function textoAvisos(id) {
    const a = avisos && avisos.get(Number(id));
    if (!a) return '';
    if (!a.emails_enabled) return ' · <span class="cch-avisos-off">Emails off</span>';
    return ` · Emails ${Number(a.used_this_month) || 0} of ${Number(a.monthly_email_cap) || 0} this month`;
  }

  /* 167: " · Paid · next Jan 19", " · Payment failed", " · Billing: Free"… */
  const fechaCorta = (d) => {
    try { return new Date(d).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' }); }
    catch (_) { return ''; }
  };
  function textoCobro(id) {
    const b = cobro && cobro.get(Number(id));
    if (!b) return '';
    if (b.billing_mode === 'free' || b.billing_mode === 'manual') {
      // Un coach que pasó a Free/Manual con la suscripción de Stripe viva sigue pagando.
      const viva = ['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused'].includes(b.sub_status);
      // 169: Manual → hasta cuándo pagó.
      let pago = '';
      if (b.billing_mode === 'manual') {
        const hasta = b.manual_paid_until;
        if (!hasta) pago = ' · <span class="cch-avisos-off">Not paid yet</span>';
        else if (hasta >= hoyFlorida()) pago = ` · Paid through ${fechaDia(hasta)}`;
        else pago = ` · <span class="cch-avisos-off">Payment due (paid through ${fechaDia(hasta)})</span>`;
      }
      return ` · Billing: ${b.billing_mode === 'free' ? 'Free' : 'Manual'}${pago}`
        + (viva ? ' · <span class="cch-cobro-alerta">Stripe subscription still running: cancel it in Stripe</span>' : '');
    }
    const prueba = b.livemode === false ? ' (test)' : '';
    const fin = b.current_period_end ? fechaCorta(b.current_period_end) : '';
    let t;
    if (b.sub_status === 'active' || b.sub_status === 'trialing') {
      t = b.cancel_at_period_end ? `Paid · ends ${fin}` : `Paid${fin ? ' · next ' + fin : ''}`;
    } else if (b.sub_status === 'past_due' || b.sub_status === 'unpaid') t = '<span class="cch-avisos-off">Payment failed</span>';
    else if (b.sub_status === 'canceled') t = '<span class="cch-avisos-off">Subscription ended</span>';
    else if (b.sub_status === 'incomplete' || b.sub_status === 'incomplete_expired') t = '<span class="cch-avisos-off">Payment not finished</span>';
    else if (b.sub_status === 'paused') t = '<span class="cch-avisos-off">Subscription paused</span>';
    else t = 'Not subscribed yet';
    const alerta = b.alert === 'duplicate_subscription'
      ? ' · <span class="cch-cobro-alerta">Two subscriptions in Stripe: cancel one</span>' : '';
    return ` · Stripe: ${t}${prueba}${alerta}`;
  }

  /* El estado que ella puso; si es Active pero no pagó, "Read-only (billing)". */
  function insigniaEstado(c) {
    const b = cobro && cobro.get(Number(c.id));
    if (c.status === 'active' && b && b.effective_status === 'read_only') {
      return '<span class="coach-estado coach-estado-pendiente">Pending payment</span>';   // 169
    }
    return `<span class="coach-estado coach-estado-${esc(c.status)}">${esc(ESTADOS[c.status] || c.status)}</span>`;
  }

  async function revisarCobro(c) {
    try {
      const r = await llamarFuncion('coach-billing', { action: 'admin_sync', coach_id: c.id });
      if (!r.ok) { toast(r.datos.error === 'no_customer' ? 'This coach has not started a subscription yet.' : "Couldn't reach Stripe. Please try again.", true); return; }
      toast('Updated from Stripe');
      cargar();
    } catch (e) {
      toast('Could not reach the server. Please try again.', true);
    }
  }

  /* 169: fechas de Florida ("YYYY-MM-DD") y el pago manual. */
  function hoyFlorida() {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    return p;   // en-CA da AAAA-MM-DD
  }
  function sumarDias(iso, n) {
    const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function unMesDespues(iso) {
    const d = new Date(`${iso}T12:00:00Z`); const dia = d.getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1);
    const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(dia, ultimo));
    return d.toISOString().slice(0, 10);
  }
  const fechaDia = (iso) => {
    try { return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }); }
    catch (_) { return iso; }
  };
  function abrirPago(c) {
    const b = cobro && cobro.get(Number(c.id));
    const hoy = hoyFlorida();
    // Propuesta: UN mes exacto que empieza el día después de lo ya pagado (o
    // hoy): del 20 dic al 19 ene; del 20 ene al 19 feb.
    const desde = b && b.manual_paid_until && b.manual_paid_until >= hoy ? sumarDias(b.manual_paid_until, 1) : hoy;
    $('cch-pago-id').value = String(c.id);
    $('cch-pago-nombre').textContent = c.public_name || c.full_name || '';
    const campo = $('cch-pago-hasta');
    campo.min = hoy; campo.max = sumarDias(hoy, 400);
    let propuesta = sumarDias(unMesDespues(desde), -1);
    if (propuesta > campo.max) propuesta = campo.max;
    campo.value = propuesta;
    $('cch-pago-msg').hidden = true;
    $('cch-pago-modal').classList.add('open');
  }
  async function marcarPago(ev) {
    ev.preventDefault();
    const id = Number($('cch-pago-id').value);
    const hasta = $('cch-pago-hasta').value;
    const msg = $('cch-pago-msg');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(hasta)) { msg.textContent = 'Choose a date.'; msg.hidden = false; return; }
    const btn = $('cch-pago-btn'); btn.disabled = true;
    try {
      const r = await rpc('admin_coach_pago_manual', { p_coach_id: id, p_until: hasta });
      if (!r || !r.ok) {
        msg.textContent = ({ invalid_date: 'Choose a date from today up to 400 days ahead.',
                             not_manual: 'This coach is not on Manual billing.',
                             coach_not_found: 'Coach not found.' })[r && r.error] || 'Could not save. Please try again.';
        msg.hidden = false; return;
      }
      $('cch-pago-modal').classList.remove('open');
      toast(`Payment recorded: active through ${fechaDia(hasta)}`);
      cargar();
    } catch (e) {
      msg.textContent = 'Could not save. Please try again.'; msg.hidden = false;
    } finally { btn.disabled = false; }
  }

  /* 168: el precio según Billing.
       Stripe → el precio comprobado en "Online billing" (sin escribir nada).
       Manual (o sin el SQL 167) → el campo, para anotar lo que cobras tú.
       Free → nada. */
  let precioPedido = false;
  function modoElegido() {
    return cobro && !$('cch-cobro-grupo').hidden ? $('cch-cobro').value : null;
  }
  function pintarPrecio() {
    const modo = modoElegido();
    const grupo = $('cch-precio-grupo');
    const campo = $('cch-precio');
    const fijo = $('cch-precio-fijo');
    const etiqueta = $('cch-precio-etiqueta');
    grupo.hidden = modo === 'free';
    campo.hidden = modo === 'stripe';
    fijo.hidden = modo !== 'stripe';
    etiqueta.textContent = modo === 'manual' ? 'Monthly price you charge (USD)' : modo === 'stripe' ? 'Price' : 'Monthly price (USD)';
    if (modo === 'stripe') etiqueta.removeAttribute('for'); else etiqueta.setAttribute('for', 'cch-precio');
    if (modo === 'stripe') {
      const p = window.CobroAjustes?.precio?.();
      fijo.classList.toggle('cch-precio-falta', !p);
      fijo.textContent = p ? `${p.texto} (Stripe)${p.prueba ? ' · test mode' : ''}`
                           : 'Set the price in "Online billing (Stripe)" below';
      // Si la caja de abajo todavía no había cargado, se vuelve a mirar una vez.
      if (!p && !precioPedido && window.CobroAjustes?.cargar) {
        precioPedido = true;
        Promise.resolve(window.CobroAjustes.cargar()).then(() => { precioPedido = false; if (window.CobroAjustes.precio()) pintarPrecio(); });
      }
    }
  }

  /* ─── Crear / editar ─────────────────────────────────────── */
  function abrir(c) {
    // 163: los avisos del coach (sólo con el SQL 163).
    const a = c && avisos ? avisos.get(Number(c.id)) : null;
    $('cch-avisos-fila').hidden = !avisos;
    $('cch-avisos').value = a && a.emails_enabled === false ? 'off' : 'on';
    $('cch-tope').value = a ? String(a.monthly_email_cap) : '300';
    // 167: cómo paga (un coach nuevo: Stripe).
    const b = c && cobro ? cobro.get(Number(c.id)) : null;
    // Un coach sin fila de cobro (no debería pasar): no se enseña ni se guarda.
    $('cch-cobro-grupo').hidden = !cobro || (!!c && !b);
    $('cch-cobro').value = b ? b.billing_mode : 'stripe';
    pintarPrecio();
    $('cch-titulo').textContent = c ? `Edit ${c.full_name}` : 'New coach';
    $('cch-id').value = c ? String(c.id) : '';
    $('cch-nombre').value = c ? (c.full_name || '') : '';
    $('cch-publico').value = c ? (c.public_name || '') : '';
    $('cch-email').value = c ? (c.email || '') : '';
    $('cch-tel').value = c ? (c.phone || '') : '';
    $('cch-sede').value = c ? (c.default_location || '') : '';
    $('cch-estado').value = c ? (c.status || 'active') : 'active';
    // 169: el Status sólo se elige al editar; uno nuevo nace Active y su
    // Billing decide (Stripe/Manual → Pending payment hasta que pague).
    $('cch-estado-grupo').hidden = !c;
    $('cch-precio').value = c && c.monthly_price != null ? String(c.monthly_price) : '';
    $('cch-notas').value = c ? (c.notes || '') : '';
    $('cch-error').hidden = true;
    $('cch-modal').classList.add('open');
    $('cch-nombre').focus();
  }

  async function guardar(ev) {
    ev.preventDefault();
    const id = $('cch-id').value;
    const nombre = $('cch-nombre').value.trim();
    const datos = {
      full_name: nombre,
      public_name: $('cch-publico').value.trim() || nombre,
      email: $('cch-email').value.trim(),
      phone: $('cch-tel').value.trim(),
      default_location: $('cch-sede').value.trim(),
      status: $('cch-estado-grupo').hidden ? 'active' : $('cch-estado').value,
      // 168: el precio a mano sólo se guarda si se ve el campo (Manual, o
      // sin el cobro de Stripe). Si no, se deja el que hubiera.
      ...($('cch-precio').hidden || $('cch-precio-grupo').hidden ? {} : { monthly_price: $('cch-precio').value.trim() }),
      notes: $('cch-notas').value.trim(),
    };
    if (!nombre) { mostrarError('cch-error', ERRORES.invalid_data); return; }
    // 163: el tope, un número entero de 0 a 5000.
    const tope = Number($('cch-tope').value);
    if (avisos && (!Number.isInteger(tope) || tope < 0 || tope > 5000)) {
      mostrarError('cch-error', 'The monthly email limit must be a whole number from 0 to 5000.');
      return;
    }
    try {
      const r = await rpc('admin_coach_guardar', { p_id: id ? Number(id) : null, p: datos });
      if (!r || !r.ok) { mostrarError('cch-error', textoError(r)); return; }
      if (avisos) {
        const cid = Number(id || r.id);
        const a = avisos.get(cid);
        const on = $('cch-avisos').value !== 'off';
        if (!a || a.emails_enabled !== on || Number(a.monthly_email_cap) !== tope) {
          try {
            await rpc('admin_coach_avisos_guardar', { p_coach_id: cid, p_enabled: on, p_cap: tope });
          } catch (e) {
            mostrarError('cch-error', 'The coach was saved, but the email settings were not. Please try again.');
            cargar();
            return;
          }
        }
      }
      if (cobro && !$('cch-cobro-grupo').hidden) {
        const cid = Number(id || r.id);
        const b = cobro.get(cid);
        const modo = $('cch-cobro').value;
        // Existente: sólo si cambió. Nuevo: la base ya lo deja en Stripe.
        if ((id && b && b.billing_mode !== modo) || (!id && modo !== 'stripe')) {
          try {
            const rm = await rpc('admin_coach_cobro_modo', { p_coach_id: cid, p_mode: modo });
            if (!rm || !rm.ok) throw new Error((rm && rm.error) || 'x');
          } catch (e) {
            mostrarError('cch-error', 'The coach was saved, but the billing setting was not. Please try again.');
            cargar();
            return;
          }
        }
      }
      $('cch-modal').classList.remove('open');
      toast(id ? 'Coach updated' : 'Coach added');
      cargar();
    } catch (e) {
      mostrarError('cch-error', 'Could not save. Please try again.');
    }
  }

  function mostrarError(id, texto) {
    const e = $(id);
    e.textContent = texto;
    e.classList.remove('coach-msg-ok');
    e.hidden = false;
  }

  /* ─── Invitar ────────────────────────────────────────────── */
  function abrirInvitar(c) {
    $('cch-inv-id').value = String(c.id);
    $('cch-inv-nombre').textContent = c.full_name;
    $('cch-inv-email').value = c.email || '';
    $('cch-inv-msg').hidden = true;
    $('cch-inv-btn').disabled = false;
    $('cch-inv-modal').classList.add('open');
    $('cch-inv-email').focus();
  }

  async function invitar(ev) {
    ev.preventDefault();
    const msg = $('cch-inv-msg');
    const btn = $('cch-inv-btn');
    const email = $('cch-inv-email').value.trim();
    msg.hidden = true;
    btn.disabled = true;
    try {
      const { data: s } = await window.supabase.auth.getSession();
      const token = s && s.session ? s.session.access_token : '';
      const cfg = window.FEROCIA_CONFIG || {};
      const r = await fetch(`${cfg.SUPABASE_URL}/functions/v1/coach-invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_KEY, Authorization: `Bearer ${token}` },
        body: JSON.stringify({ coach_id: Number($('cch-inv-id').value), email }),
      });
      const cuerpo = await r.json().catch(() => ({}));
      if (!r.ok || !cuerpo.ok) {
        mostrarError('cch-inv-msg', textoError(cuerpo));
        btn.disabled = false;
        return;
      }
      msg.textContent = cuerpo.status === 'invited'
        ? 'Invitation sent. The coach will get an email to choose a password, then can sign in here.'
        : 'This email already had a FEROCIA account, so it is now linked. The coach signs in here with the password they already use (or "Forgot password?").';
      msg.classList.add('coach-msg-ok');
      msg.hidden = false;
      cargar();
    } catch (e) {
      mostrarError('cch-inv-msg', 'Could not reach the server. Please try again.');
      btn.disabled = false;
    }
  }

  /* ─── 161: el coach perdió el teléfono ───────────────────── */
  async function llamarFuncion(nombre, cuerpo) {
    const { data: s } = await window.supabase.auth.getSession();
    const token = s && s.session ? s.session.access_token : '';
    const cfg = window.FEROCIA_CONFIG || {};
    const r = await fetch(`${cfg.SUPABASE_URL}/functions/v1/${nombre}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify(cuerpo),
    });
    const datos = await r.json().catch(() => ({}));
    return { ok: r.ok && datos.ok === true, datos };
  }

  async function reset2fa(c) {
    const ok = await (window.app && window.app.confirmModal
      ? window.app.confirmModal({ title: `Reset two-step verification for ${c.full_name}?`, danger: true, okLabel: 'Reset',
          message: 'Use this only if the coach lost their phone. Their authenticator devices stop working, and they set up a new one the next time they sign in.' })
      : Promise.resolve(false));
    if (!ok) return;
    try {
      const r = await llamarFuncion('coach-mfa-reset', { coach_id: c.id });
      if (!r.ok) { toast(textoError(r.datos), true); return; }
      toast('Two-step verification reset');
      cargar();
    } catch (e) {
      toast('Could not reach the server. Please try again.', true);
    }
  }

  /* ─── Asignar escalera o torneo ──────────────────────────── */
  async function cargarAsignar() {
    const tipo = $('cch-as-tipo');
    const evento = $('cch-as-evento');
    const quien = $('cch-as-coach');
    if (!tipo || !evento || !quien) return;
    quien.innerHTML = '<option value="">FEROCIA (no coach)</option>' +
      coaches.map((c) => `<option value="${c.id}">${esc(c.full_name)}</option>`).join('');
    const tabla = tipo.value === 'tournament' ? 'tournaments' : 'ladders';
    try {
      const filas = await api(`${tabla}?select=id,name,coach_id,status&order=id.desc`);
      evento.innerHTML = filas.map((f) => {
        const duenio = coaches.find((c) => c.id === f.coach_id);
        return `<option value="${f.id}">${esc(f.name)} — ${duenio ? esc(duenio.full_name) : 'FEROCIA'}</option>`;
      }).join('');
    } catch (e) {
      evento.innerHTML = '<option value="">Could not load</option>';
    }
  }

  async function asignar() {
    const tipo = $('cch-as-tipo').value;
    const id = Number($('cch-as-evento').value);
    const coachId = $('cch-as-coach').value ? Number($('cch-as-coach').value) : null;
    const msg = $('cch-as-msg');
    msg.hidden = true;
    if (!id) return;
    try {
      const r = await rpc('admin_coach_asignar', { p_kind: tipo, p_id: id, p_coach_id: coachId });
      if (!r || !r.ok) { mostrarError('cch-as-msg', textoError(r)); return; }
      msg.textContent = 'Saved.';
      msg.classList.add('coach-msg-ok');
      msg.hidden = false;
      cargar();
    } catch (e) {
      mostrarError('cch-as-msg', 'Could not save. Please try again.');
    }
  }

  Object.assign(window.CLICK_HANDLERS, {
    cchNuevo: () => abrir(null),
    cchEditar: (b) => { const c = coaches.find((x) => x.id === Number(b.dataset.id)); if (c) abrir(c); },
    cchInvitar: (b) => { const c = coaches.find((x) => x.id === Number(b.dataset.id)); if (c) abrirInvitar(c); },
    cchCerrar: () => $('cch-modal').classList.remove('open'),
    cchCerrarInv: () => $('cch-inv-modal').classList.remove('open'),
    cchAsignar: asignar,
    cchReset2fa: (b) => { const c = coaches.find((x) => x.id === Number(b.dataset.id)); if (c) reset2fa(c); },
    cchCobroRevisar: (b) => { const c = coaches.find((x) => x.id === Number(b.dataset.id)); if (c) return revisarCobro(c); },
    cchPagoManual: (b) => { const c = coaches.find((x) => x.id === Number(b.dataset.id)); if (c) abrirPago(c); },   // 169
    cchCerrarPago: () => $('cch-pago-modal').classList.remove('open'),
  });

  window.AdminPageLoaders.coaches = cargar;

  document.addEventListener('DOMContentLoaded', () => {
    $('cch-form') && $('cch-form').addEventListener('submit', guardar);
    $('cch-cobro') && $('cch-cobro').addEventListener('change', pintarPrecio);   // 168
    $('cch-pago-form') && $('cch-pago-form').addEventListener('submit', marcarPago);   // 169
    $('cch-inv-form') && $('cch-inv-form').addEventListener('submit', invitar);
    $('cch-as-tipo') && $('cch-as-tipo').addEventListener('change', cargarAsignar);
  });
})();
