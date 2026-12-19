/* ============================================================
   FEROCIA SPORTS CENTER — AUTH MODULE
   Depends on: config.js, db.js (which loads supabase-js)
   Provides on window.auth:
     - getSession()            Returns the current session or null
     - waitForAuth()           Promise that resolves when we know if user is signed in
     - showLoginModal()        Display the email+password modal
     - hideLoginModal()        Hide it
     - signOut()               Sign out and reload
     - onAuthStateChange(fn)   Subscribe to login/logout events
     - requireAuth(onAuthed)   Show login modal if not authed; call cb when authed

   Hito 5 del Portal del Jugador (14 de octubre): al entrar se pide la
   verificación de Cloudflare (ferocia-captcha.js, que se carga antes)
   y se manda con la contraseña. Mientras el captcha esté APAGADO en
   Supabase, la verificación se ignora y todo funciona igual.
   ============================================================ */

(function () {
  'use strict';

  if (!window.supabase || !window.supabase.auth || typeof window.supabase.auth.signInWithPassword !== 'function') {
    console.error('[Ferocia auth] db.js (supabase client) must load and initialize before auth.js');
    return;
  }

  const sb = window.supabase;

  // ─── DOM: LOGIN MODAL ──────────────────────────────────────
  // Built once on first showLoginModal() call. Self-contained so we
  // don't have to add HTML to every page that imports auth.js.

  function ensureLoginModal() {
    let modal = document.getElementById('auth-login-modal');
    if (modal) return modal;

    const style = document.createElement('style');
    style.textContent = `
      #auth-login-modal {
        position: fixed; inset: 0; z-index: 10000;
        background: var(--blue, #174CCC);
        display: flex; align-items: center; justify-content: center;
        padding: 24px;
        font-family: 'Montserrat', sans-serif;
      }
      #auth-login-modal[hidden] { display: none !important; }
      #auth-login-modal .auth-card {
        background: white; border-radius: 16px; padding: 36px 32px;
        width: 100%; max-width: 380px;
        box-shadow: 0 20px 60px rgba(0,0,0,0.3);
      }
      #auth-login-modal h2 {
        font-size: 18px; font-weight: 800; color: #0d1f4a;
        margin: 0 0 4px 0; text-align: center;
      }
      #auth-login-modal .auth-sub {
        font-size: 11px; font-weight: 800; letter-spacing: 2px;
        text-transform: uppercase; color: #6b7a99;
        text-align: center; margin-bottom: 24px;
      }
      #auth-login-modal label {
        display: block; font-size: 10px; font-weight: 800;
        letter-spacing: 0.8px; text-transform: uppercase;
        color: #6b7a99; margin-bottom: 5px;
      }
      #auth-login-modal input {
        width: 100%; padding: 11px 14px; border: 1px solid #d6dff5;
        border-radius: 8px; font-size: 14px;
        font-family: 'Montserrat', sans-serif; outline: none;
        margin-bottom: 14px; box-sizing: border-box;
      }
      #auth-login-modal input:focus {
        border-color: #174CCC;
        box-shadow: 0 0 0 2px rgba(23,76,204,0.15);
      }
      #auth-login-modal .auth-error {
        display: none; font-size: 12px; color: #F26024;
        font-weight: 700; margin-bottom: 12px; text-align: center;
        padding: 10px; background: #fde8d8; border-radius: 6px;
      }
      #auth-login-modal button {
        width: 100%; padding: 12px;
        background: #174CCC; color: white; border: none;
        border-radius: 8px; font-size: 13px; font-weight: 800;
        letter-spacing: 1px; text-transform: uppercase;
        cursor: pointer; font-family: 'Montserrat', sans-serif;
        transition: opacity .15s;
      }
      #auth-login-modal button:hover { opacity: .88; }
      #auth-login-modal button:disabled { opacity: .5; cursor: not-allowed; }
      /* Hito 5 del portal: la caja del captcha (vacía casi siempre). */
      #auth-login-modal .auth-captcha { display: flex; justify-content: center; }
      #auth-login-modal .auth-captcha:not(.is-visible) { height: 0; overflow: hidden; }
      #auth-login-modal .auth-captcha.is-visible { min-height: 65px; margin-bottom: 14px; }
      /* 160: "Forgot password?" y su aviso (coaches y administradora). */
      #auth-login-modal button.auth-link {
        width: auto; padding: 4px 0; margin: 14px auto 0; display: block;
        background: none; color: #174CCC; font-size: 12px; font-weight: 700;
        letter-spacing: 0; text-transform: none; text-decoration: underline;
      }
      #auth-login-modal .auth-note {
        display: none; font-size: 12px; color: #0d1f4a; font-weight: 600;
        margin-top: 12px; text-align: center; padding: 10px;
        background: #eef3ff; border-radius: 6px; line-height: 1.45;
      }
    `;
    document.head.appendChild(style);

    modal = document.createElement('div');
    modal.id = 'auth-login-modal';
    modal.hidden = true;
    modal.innerHTML = `
      <div class="auth-card">
        <h2>Ferocia Sports Center</h2>
        <div class="auth-sub">Sign In</div>
        <form id="auth-login-form" novalidate>
          <label for="auth-email">Email</label>
          <input type="email" id="auth-email" autocomplete="username" required>
          <label for="auth-password">Password</label>
          <input type="password" id="auth-password" autocomplete="current-password" required>
          <div class="auth-captcha" id="auth-captcha"></div>
          <div class="auth-error" id="auth-error"></div>
          <button type="submit" id="auth-submit-btn">Sign in</button>
        </form>
        <button type="button" class="auth-link" id="auth-forgot-btn">Forgot password?</button>
        <div class="auth-note" id="auth-note" role="status"></div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.querySelector('#auth-login-form').addEventListener('submit', window.FerociaBoton ? window.FerociaBoton.formulario(handleLogin) : handleLogin);
    modal.querySelector('#auth-forgot-btn').addEventListener('click', handleForgot);
    return modal;
  }

  // Hides the plain-markup boot overlay from admin.html (present before
  // any JS runs, to avoid a dashboard flash). Safe to call even if it
  // was already hidden or never existed on a page that doesn't have it.
  function hideBootOverlay() {
    const el = document.getElementById('auth-boot-overlay');
    if (el) el.style.display = 'none';
  }

  function showLoginModal() {
    hideBootOverlay();
    const modal = ensureLoginModal();
    modal.hidden = false;
    setTimeout(() => {
      const emailInput = modal.querySelector('#auth-email');
      if (emailInput && !emailInput.value) emailInput.focus();
    }, 50);
  }

  function hideLoginModal() {
    const modal = document.getElementById('auth-login-modal');
    if (modal) modal.hidden = true;
  }

  // ─── DOM: UNAUTHORIZED SCREEN ──────────────────────────────
  // Shown when someone has a genuinely valid Supabase Auth session
  // but is NOT an active FEROCIA administrator. Deliberately separate
  // from the login modal — this person did sign in successfully, so
  // "wrong password" messaging would be misleading. This is an
  // authorization failure, not an authentication failure.

  function ensureUnauthorizedScreen() {
    let el = document.getElementById('auth-unauthorized-screen');
    if (el) return el;

    el = document.createElement('div');
    el.id = 'auth-unauthorized-screen';
    el.hidden = true;
    el.style.cssText = `
      position: fixed; inset: 0; z-index: 10000;
      background: var(--blue, #174CCC);
      display: flex; align-items: center; justify-content: center;
      padding: 24px; font-family: 'Montserrat', sans-serif;
    `;
    el.innerHTML = `
      <div style="background:white;border-radius:16px;padding:36px 32px;width:100%;max-width:380px;box-shadow:0 20px 60px rgba(0,0,0,0.3);text-align:center;">
        <h2 style="font-size:18px;font-weight:800;color:#0d1f4a;margin:0 0 4px 0;">Ferocia Sports Center</h2>
        <div style="font-size:11px;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:#6b7a99;margin-bottom:20px;">Admin Portal</div>
        <div style="font-size:13px;font-weight:600;color:#0d1f4a;line-height:1.5;margin-bottom:20px;">
          This account is not authorized to access the FEROCIA Admin Portal.
        </div>
        <button id="auth-unauthorized-signout-btn" style="width:100%;padding:12px;background:#174CCC;color:white;border:none;border-radius:8px;font-size:13px;font-weight:800;letter-spacing:1px;text-transform:uppercase;cursor:pointer;font-family:'Montserrat',sans-serif;">Sign Out</button>
      </div>
    `;
    document.body.appendChild(el);
    el.querySelector('#auth-unauthorized-signout-btn').addEventListener('click', signOut);
    return el;
  }

  function showUnauthorizedScreen() {
    hideBootOverlay();
    hideLoginModal();
    hideCheckFailedScreen();
    hideCoachScreen();
    ensureUnauthorizedScreen().hidden = false;
  }

  function hideUnauthorizedScreen() {
    const el = document.getElementById('auth-unauthorized-screen');
    if (el) el.hidden = true;
  }

  // ─── DOM: AUTHORIZATION CHECK FAILED SCREEN ─────────────────
  // Distinct from the unauthorized screen above. That one means "we
  // confirmed you are not an active admin." This one means "we
  // couldn't confirm either way" (network error, service issue) —
  // per the plan, this must NOT default to granting access, but it
  // should offer a retry rather than a flat rejection, since the
  // person may genuinely be an authorized admin and this may just be
  // a transient failure.
  function ensureCheckFailedScreen(onRetry) {
    let el = document.getElementById('auth-checkfailed-screen');
    if (el) {
      const btn = el.querySelector('#auth-checkfailed-retry-btn');
      if (btn) btn.onclick = onRetry;
      return el;
    }

    el = document.createElement('div');
    el.id = 'auth-checkfailed-screen';
    el.hidden = true;
    el.style.cssText = `
      position: fixed; inset: 0; z-index: 10000;
      background: var(--blue, #174CCC);
      display: flex; align-items: center; justify-content: center;
      padding: 24px; font-family: 'Montserrat', sans-serif;
    `;
    el.innerHTML = `
      <div style="background:white;border-radius:16px;padding:36px 32px;width:100%;max-width:380px;box-shadow:0 20px 60px rgba(0,0,0,0.3);text-align:center;">
        <h2 style="font-size:18px;font-weight:800;color:#0d1f4a;margin:0 0 4px 0;">Ferocia Sports Center</h2>
        <div style="font-size:11px;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:#6b7a99;margin-bottom:20px;">Admin Portal</div>
        <div style="font-size:13px;font-weight:600;color:#0d1f4a;line-height:1.5;margin-bottom:20px;">
          We couldn't verify your administrator access right now. This may be a temporary connection issue.
        </div>
        <button id="auth-checkfailed-retry-btn" style="width:100%;padding:12px;background:#174CCC;color:white;border:none;border-radius:8px;font-size:13px;font-weight:800;letter-spacing:1px;text-transform:uppercase;cursor:pointer;font-family:'Montserrat',sans-serif;margin-bottom:10px;">Retry</button>
        <button id="auth-checkfailed-signout-btn" style="width:100%;padding:12px;background:white;color:#6b7a99;border:1px solid #d6dff5;border-radius:8px;font-size:13px;font-weight:800;letter-spacing:1px;text-transform:uppercase;cursor:pointer;font-family:'Montserrat',sans-serif;">Sign Out</button>
      </div>
    `;
    document.body.appendChild(el);
    el.querySelector('#auth-checkfailed-retry-btn').onclick = onRetry;
    el.querySelector('#auth-checkfailed-signout-btn').addEventListener('click', signOut);
    return el;
  }

  function showCheckFailedScreen(onRetry) {
    hideBootOverlay();
    hideLoginModal();
    hideUnauthorizedScreen();
    hideCoachScreen();
    ensureCheckFailedScreen(onRetry).hidden = false;
  }

  function hideCheckFailedScreen() {
    const el = document.getElementById('auth-checkfailed-screen');
    if (el) el.hidden = true;
  }

  async function handleLogin(e) {
    e.preventDefault();
    const emailEl = document.getElementById('auth-email');
    const passEl = document.getElementById('auth-password');
    const errEl = document.getElementById('auth-error');
    const btn = document.getElementById('auth-submit-btn');

    const email = emailEl.value.trim();
    const password = passEl.value;

    errEl.style.display = 'none';
    btn.disabled = true;
    btn.textContent = 'Signing in...';

    /* Hito 5 del portal: la verificación de Cloudflare (ferocia-captcha.js).
       Cuando el captcha está encendido en Supabase, sin ella no se entra.
       Vale una sola vez: después de cada intento se pide otra. */
    const C = window.FerociaCaptcha;
    const caja = document.getElementById('auth-captcha');
    try {
      const captchaToken = C && caja ? await C.token(caja) : null;
      const { error } = await sb.auth.signInWithPassword(
        captchaToken ? { email, password, options: { captchaToken } } : { email, password });
      if (error) throw error;
      // onAuthStateChange in app.js will hide the modal and boot the app
    } catch (err) {
      const msg = (err && err.message) || 'Sign in failed.';
      // Friendlier error for the most common failure
      errEl.textContent =
        /invalid login credentials/i.test(msg)
          ? 'Incorrect email or password.'
          : /captcha/i.test(msg)
            ? 'We could not check that you are a person. If you use an ad blocker, pause it for this page, then try again.'
            : msg;
      errEl.style.display = 'block';
      passEl.value = '';
      passEl.focus();
    } finally {
      if (C && caja) C.usado(caja);
      btn.disabled = false;
      btn.textContent = 'Sign in';
    }
  }

  /* 160: "Forgot password?". Manda el enlace para elegir otra contraseña.
     La respuesta es siempre la misma, exista o no la cuenta (no se revela
     qué correos tienen acceso). El enlace vuelve a esta misma página. */
  async function handleForgot() {
    const emailEl = document.getElementById('auth-email');
    const errEl = document.getElementById('auth-error');
    const note = document.getElementById('auth-note');
    const btn = document.getElementById('auth-forgot-btn');
    const email = (emailEl.value || '').trim();
    errEl.style.display = 'none';
    note.style.display = 'none';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errEl.textContent = 'Type your email above first, then press "Forgot password?".';
      errEl.style.display = 'block';
      emailEl.focus();
      return;
    }
    const C = window.FerociaCaptcha;
    const caja = document.getElementById('auth-captcha');
    btn.disabled = true;
    try {
      const captchaToken = C && caja ? await C.token(caja) : null;
      const opciones = { redirectTo: window.location.origin + window.location.pathname };
      if (captchaToken) opciones.captchaToken = captchaToken;
      const { error } = await sb.auth.resetPasswordForEmail(email, opciones);
      if (error && /captcha/i.test(error.message || '')) throw error;
      if (error) console.warn('[Ferocia auth] reset:', error.message);
      note.textContent = 'If this email has access, we just sent it a link to choose a new password. Check your inbox (and spam).';
      note.style.display = 'block';
    } catch (err) {
      errEl.textContent = 'We could not check that you are a person. If you use an ad blocker, pause it for this page, then try again.';
      errEl.style.display = 'block';
    } finally {
      if (C && caja) C.usado(caja);
      btn.disabled = false;
    }
  }

  // ─── 160: PANTALLAS DEL COACH Y DE "ELEGIR CONTRASEÑA" ─────
  /* Estilos en admin-coach.css (clases auth-scr-*). Una sola capa que
     cambia de contenido: cuenta en pausa, o elegir contraseña después
     de una invitación o de "Forgot password?". */
  function capaCoach() {
    let el = document.getElementById('auth-coach-screen');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'auth-coach-screen';
    el.className = 'auth-scr';
    el.hidden = true;
    document.body.appendChild(el);
    return el;
  }

  function hideCoachScreen() {
    const el = document.getElementById('auth-coach-screen');
    if (el) el.hidden = true;
  }

  function showPausedScreen() {
    hideBootOverlay();
    hideLoginModal();
    hideUnauthorizedScreen();
    hideCheckFailedScreen();
    const el = capaCoach();
    el.innerHTML = `
      <div class="auth-scr-card">
        <h2 class="auth-scr-title">Ferocia Sports Center</h2>
        <div class="auth-scr-sub">Coach Portal</div>
        <p class="auth-scr-text">Your FEROCIA coach account is paused. Please contact FEROCIA to reactivate it.</p>
        <button type="button" class="auth-scr-btn" id="auth-paused-signout">Sign Out</button>
      </div>`;
    el.querySelector('#auth-paused-signout').addEventListener('click', signOut);
    el.hidden = false;
  }

  /* 160: mientras no se elija la contraseña, recargar la página vuelve a
     pedirla (la sesión del enlace ya quedó guardada). */
  const CLAVE_PENDIENTE = 'ferocia-clave-pendiente';
  const marcaClave = {
    leer() { try { return window.sessionStorage.getItem(CLAVE_PENDIENTE); } catch (_) { return null; } },
    poner(t) { try { window.sessionStorage.setItem(CLAVE_PENDIENTE, t); } catch (_) { /* sin almacenamiento */ } },
    quitar() { try { window.sessionStorage.removeItem(CLAVE_PENDIENTE); } catch (_) { /* sin almacenamiento */ } },
  };
  const escTexto = (t) => String(t == null ? '' : t).replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* Pide la contraseña nueva. Resuelve cuando quedó guardada. Enseña la
     cuenta del enlace: si alguien mandara su propio enlace, se ve que no
     es la cuenta de uno. */
  function pedirContrasena(tipo, email) {
    hideBootOverlay();
    hideLoginModal();
    const el = capaCoach();
    const titulo = tipo === 'invite' ? 'Welcome! Choose your password' : 'Choose a new password';
    el.innerHTML = `
      <div class="auth-scr-card">
        <h2 class="auth-scr-title">Ferocia Sports Center</h2>
        <div class="auth-scr-sub">${titulo}</div>
        <p class="auth-scr-text auth-scr-cuenta">Account: <strong>${escTexto(email || 'unknown')}</strong></p>
        <form id="auth-newpass-form" novalidate>
          <label class="auth-scr-label" for="auth-newpass">New password</label>
          <input class="auth-scr-input" type="password" id="auth-newpass" autocomplete="new-password" minlength="8" required>
          <label class="auth-scr-label" for="auth-newpass2">Repeat it</label>
          <input class="auth-scr-input" type="password" id="auth-newpass2" autocomplete="new-password" minlength="8" required>
          <p class="auth-scr-hint">At least 8 characters.</p>
          <div class="auth-scr-error" id="auth-newpass-error" hidden></div>
          <button type="submit" class="auth-scr-btn" id="auth-newpass-btn">Save password</button>
        </form>
        <button type="button" class="auth-scr-link" id="auth-newpass-salir">Not your account? Sign out</button>
      </div>`;
    el.hidden = false;
    el.querySelector('#auth-newpass-salir').addEventListener('click', () => { marcaClave.quitar(); signOut(); });
    return new Promise((resolve) => {
      const form = el.querySelector('#auth-newpass-form');
      const err = el.querySelector('#auth-newpass-error');
      const btn = el.querySelector('#auth-newpass-btn');
      el.querySelector('#auth-newpass').focus();
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const a = el.querySelector('#auth-newpass').value;
        const b = el.querySelector('#auth-newpass2').value;
        err.hidden = true;
        if (a.length < 8) { err.textContent = 'Use at least 8 characters.'; err.hidden = false; return; }
        if (a !== b) { err.textContent = 'The two passwords do not match.'; err.hidden = false; return; }
        btn.disabled = true;
        btn.textContent = 'Saving…';
        const { error } = await sb.auth.updateUser({ password: a });
        btn.disabled = false;
        btn.textContent = 'Save password';
        if (error) {
          err.textContent = /weak|short|characters/i.test(error.message || '')
            ? 'That password is too easy to guess. Please choose a stronger one.'
            : 'We could not save your password. Please try again.';
          err.hidden = false;
          return;
        }
        marcaClave.quitar();
        hideCoachScreen();
        resolve();
      });
    });
  }

  // ─── 161: VERIFICACIÓN EN DOS PASOS (2FA) ─────────────────
  /* Al entrar, la administradora y los coaches ponen el código de 6
     números de su app de autenticación (si ya la configuraron) o la
     configuran (obligatorio desde el SQL 161b; antes se puede dejar
     para luego). La protección de verdad está en la base (SQL 161:
     sin el código no da nada); estas pantallas sólo lo piden. */
  const LUEGO_2FA = 'ferocia-2fa-luego';
  const luego2fa = {
    leer() { try { return window.sessionStorage.getItem(LUEGO_2FA) === '1'; } catch (_) { return false; } },
    poner() { try { window.sessionStorage.setItem(LUEGO_2FA, '1'); } catch (_) { /* sin almacenamiento */ } },
  };

  const CODIGO_HTML = `
          <label class="auth-scr-label" for="auth-2fa-codigo">6-digit code</label>
          <input class="auth-scr-input auth-scr-codigo" type="text" id="auth-2fa-codigo" inputmode="numeric"
                 autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
          <div class="auth-scr-error" id="auth-2fa-error" hidden></div>`;

  /* Lee el código de 6 números, lo verifica con verificar(codigo) y
     resuelve cuando es correcto. */
  function esperarCodigo(el, verificar) {
    return new Promise((resolve) => {
      const form = el.querySelector('#auth-2fa-form');
      const campo = el.querySelector('#auth-2fa-codigo');
      const err = el.querySelector('#auth-2fa-error');
      const btn = el.querySelector('#auth-2fa-btn');
      campo.focus();
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const codigo = campo.value.replace(/\s+/g, '');
        err.hidden = true;
        if (!/^[0-9]{6}$/.test(codigo)) { err.textContent = 'Type the 6 numbers your app shows.'; err.hidden = false; return; }
        btn.disabled = true;
        const ok = await verificar(codigo);
        btn.disabled = false;
        if (typeof ok === 'string') { err.textContent = ok; err.hidden = false; return; }
        if (!ok) {
          err.textContent = "That code didn't work. Codes change every 30 seconds: type the current one. If it keeps failing, check that your phone's time is set automatically.";
          err.hidden = false;
          campo.select();
          return;
        }
        resolve();
      });
    });
  }

  /* Ya tiene la app configurada: pide el código. */
  async function pedirCodigo() {
    hideBootOverlay();
    hideLoginModal();
    const el = capaCoach();
    el.innerHTML = `
      <div class="auth-scr-card">
        <h2 class="auth-scr-title">Ferocia Sports Center</h2>
        <div class="auth-scr-sub">Two-step verification</div>
        <p class="auth-scr-text">Open your authenticator app and type the 6-digit code for FEROCIA.</p>
        <form id="auth-2fa-form" novalidate>${CODIGO_HTML}
          <button type="submit" class="auth-scr-btn" id="auth-2fa-btn">Verify</button>
        </form>
        <p class="auth-scr-hint auth-scr-centro">Lost your phone? Use your other device, or contact FEROCIA.</p>
        <button type="button" class="auth-scr-link" id="auth-2fa-salir">Sign out</button>
      </div>`;
    el.querySelector('#auth-2fa-salir').addEventListener('click', signOut);
    el.hidden = false;
    await esperarCodigo(el, async (codigo) => {
      const { data: lf, error: e1 } = await sb.auth.mfa.listFactors();
      const lista = (!e1 && lf && lf.totp) || [];
      if (!lista.length) return 'We could not check your devices. Please try again in a moment.';
      // Cada dispositivo (teléfono, iPad) tiene su propia clave: se prueba
      // el código con cada uno hasta que uno lo acepte.
      for (const factor of lista) {
        const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code: codigo });
        if (!error) return true;
      }
      return false;
    });
    hideCoachScreen();
  }

  /* El código QR que da Supabase, como imagen (sólo SVG). */
  function srcQr(qr) {
    const t = String(qr || '');
    if (t.startsWith('data:image/svg+xml')) return t;
    if (t.trim().startsWith('<svg')) return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(t);
    return '';
  }

  /* Configurar un dispositivo. opciones: { obligatorio, cancelable, titulo }.
     Resuelve true si quedó configurado, false si eligió "Not now" o "Cancel". */
  async function configurarDosPasos(opciones) {
    const o = opciones || {};
    hideBootOverlay();
    hideLoginModal();
    const el = capaCoach();
    el.innerHTML = '<div class="auth-scr-card"><p class="auth-scr-text">Preparing…</p></div>';
    el.hidden = false;
    // Restos de un intento anterior sin terminar: se quitan.
    try {
      const { data: lf } = await sb.auth.mfa.listFactors();
      for (const f of ((lf && lf.all) || [])) {
        if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
      }
    } catch (_) { /* sigue */ }
    // Supabase no admite dos dispositivos con el mismo nombre.
    const nombre = 'FEROCIA ' + new Date().toISOString().slice(0, 19).replace('T', ' ') + ' ' + Math.random().toString(36).slice(2, 6);
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: nombre });
    const qr = data && data.totp ? srcQr(data.totp.qr_code) : '';
    if (error || !qr) {
      el.innerHTML = `
        <div class="auth-scr-card">
          <h2 class="auth-scr-title">Ferocia Sports Center</h2>
          <p class="auth-scr-text">We couldn't start the setup. Please try again in a minute.</p>
          <button type="button" class="auth-scr-btn" id="auth-2fa-otra">Try again</button>
          ${o.cancelable ? '<button type="button" class="auth-scr-link" id="auth-2fa-no">Cancel</button>'
                         : '<button type="button" class="auth-scr-link" id="auth-2fa-salir">Sign out</button>'}
        </div>`;
      if (!o.cancelable) el.querySelector('#auth-2fa-salir').addEventListener('click', signOut);
      const otra = await new Promise((r) => {
        el.querySelector('#auth-2fa-otra').addEventListener('click', () => r(true));
        const no = el.querySelector('#auth-2fa-no');
        if (no) no.addEventListener('click', () => r(false));
      });
      if (!otra) { hideCoachScreen(); return false; }
      return configurarDosPasos(o);
    }
    const clave = String(data.totp.secret || '').replace(/(.{4})/g, '$1 ').trim();
    const salida = o.cancelable
      ? '<button type="button" class="auth-scr-link" id="auth-2fa-no">Cancel</button>'
      : (o.obligatorio ? '' : '<button type="button" class="auth-scr-link" id="auth-2fa-no">Not now</button>');
    el.innerHTML = `
      <div class="auth-scr-card auth-scr-ancha">
        <h2 class="auth-scr-title">Ferocia Sports Center</h2>
        <div class="auth-scr-sub">${escTexto(o.titulo || 'Set up two-step verification')}</div>
        <ol class="auth-scr-pasos">
          <li>Install an authenticator app on your phone (Google Authenticator, Microsoft Authenticator or 1Password).</li>
          <li>In the app, add an account and scan this code:</li>
        </ol>
        <img class="auth-scr-qr" id="auth-2fa-qr" alt="QR code to scan with your authenticator app">
        <p class="auth-scr-hint auth-scr-centro">Can't scan it? Type this key instead:<br><code class="auth-scr-clave">${escTexto(clave)}</code></p>
        <ol class="auth-scr-pasos" start="3"><li>Type the 6-digit code the app shows.</li></ol>
        <form id="auth-2fa-form" novalidate>
          <label class="auth-scr-label" for="auth-2fa-nombre">Name this device (optional)</label>
          <input type="text" id="auth-2fa-nombre" class="auth-scr-input" maxlength="30" autocomplete="off" placeholder="e.g. iPhone, iPad, PC">
          ${CODIGO_HTML}
          <button type="submit" class="auth-scr-btn" id="auth-2fa-btn">Verify and turn on</button>
        </form>
        ${salida}
        ${o.cancelable ? '' : '<button type="button" class="auth-scr-link" id="auth-2fa-salir">Sign out</button>'}
      </div>`;
    el.querySelector('#auth-2fa-qr').src = qr;
    if (!o.cancelable) el.querySelector('#auth-2fa-salir').addEventListener('click', signOut);
    const factorId = data.id;
    const resultado = await new Promise((resolve) => {
      const no = el.querySelector('#auth-2fa-no');
      if (no) no.addEventListener('click', async () => {
        try { await sb.auth.mfa.unenroll({ factorId }); } catch (_) { /* queda sin confirmar: se limpia la próxima vez */ }
        resolve(false);
      });
      esperarCodigo(el, async (codigo) => {
        const { error: e2 } = await sb.auth.mfa.challengeAndVerify({ factorId, code: codigo });
        return !e2;
      }).then(() => resolve(true));
    });
    // 164: el nombre que se le puso ("iPhone", "iPad"…). Si no se puede
    // guardar (o el SQL 164 no está), sale como "Device N" y se puede
    // poner después con "Rename".
    const nombreVisible = resultado ? String(el.querySelector('#auth-2fa-nombre')?.value || '').trim() : '';
    if (nombreVisible) {
      // Como mucho 3 segundos: el dispositivo ya funciona; el nombre se
      // puede poner después con "Rename".
      const guardar = (async () => {
        try {
          const { error: e3 } = await sb.rpc('dispositivo_nombrar', { p_factor_id: factorId, p_nombre: nombreVisible });
          if (e3 && e3.code !== 'PGRST202') console.error('[Ferocia auth] device name not saved:', e3);
        } catch (e) { console.error('[Ferocia auth] device name not saved:', e); }
      })();
      await Promise.race([guardar, new Promise((r) => setTimeout(r, 3000))]);
    }
    hideCoachScreen();
    return resultado;
  }

  /* Al entrar: ¿qué es esta cuenta y qué le falta? (mi_acceso, SQL 161).
     Sin el SQL 161 instalado, se entra como antes. */
  async function accesoDosPasos() {
    try {
      const { data, error } = await sb.rpc('mi_acceso');
      if (error) {
        if (error.code === 'PGRST202') return { sin161: true };
        console.error('[Ferocia auth] 2FA check error:', error);
        return { checkFailed: true };
      }
      return { acc: data };
    } catch (err) {
      console.error('[Ferocia auth] 2FA check threw:', err);
      return { checkFailed: true };
    }
  }

  /* Con la 2FA puesta, Supabase sólo deja cambiar la contraseña después
     del código: el enlace de "Forgot password?" lo pide primero. */
  async function codigoAntesDeClave() {
    const m = await accesoDosPasos();
    if (m.acc && m.acc.rol && m.acc.tiene_2fa && !m.acc.con_codigo) await pedirCodigo();
  }

  async function asegurarDosPasos(acc) {
    if (!acc || !acc.rol || acc.con_codigo) return;
    if (acc.tiene_2fa) { await pedirCodigo(); return; }
    if (acc.obligatorio) { await configurarDosPasos({ obligatorio: true }); return; }
    if (luego2fa.leer()) return;
    const hecho = await configurarDosPasos({ obligatorio: false });
    if (!hecho) luego2fa.poner();
  }

  /* El enlace del correo (invitación o "Forgot password?") vuelve con
     la sesión en el "#" de la dirección. Se lee una vez, se borra de la
     barra de direcciones y se devuelve qué hacer. */
  function leerEnlace() {
    const h = (window.location.hash || '').replace(/^#/, '');
    if (!h || !/(access_token|error)=/.test(h)) return null;
    const q = new URLSearchParams(h);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    if (q.get('error') || q.get('error_code')) {
      return { error: q.get('error_code') === 'otp_expired'
        ? 'This link has expired or was already used. Ask FEROCIA for a new invite, or use "Forgot password?".'
        : 'This link is not valid anymore. Use "Forgot password?" to get a new one.' };
    }
    const tipo = q.get('type');
    const access_token = q.get('access_token');
    const refresh_token = q.get('refresh_token');
    if (!access_token || !refresh_token || !['invite', 'recovery'].includes(tipo)) return null;
    return { tipo, access_token, refresh_token };
  }

  function avisoEnLogin(texto) {
    showLoginModal();
    const errEl = document.getElementById('auth-error');
    if (errEl) { errEl.textContent = texto; errEl.style.display = 'block'; }
  }

  // ─── SESSION HELPERS ───────────────────────────────────────

  async function getSession() {
    const { data, error } = await sb.auth.getSession();
    if (error) {
      console.error('[Ferocia auth] getSession error:', error);
      return null;
    }
    return data.session;
  }

  // Wait until we know whether a session exists. Resolves with session-or-null.
  // Use this on page boot before deciding to show login or app.
  let _readyPromise = null;
  function waitForAuth() {
    if (_readyPromise) return _readyPromise;
    _readyPromise = (async () => {
      // getSession() reads from localStorage synchronously via the lib —
      // returns the persisted session if any. No network call here.
      return await getSession();
    })();
    return _readyPromise;
  }

  // Subscribe to login/logout events. Returns an unsubscribe function.
  function onAuthStateChange(fn) {
    const { data } = sb.auth.onAuthStateChange((_event, session) => {
      fn(session, _event);
    });
    return () => data?.subscription?.unsubscribe?.();
  }

  async function signOut() {
    try {
      await sb.auth.signOut();
    } catch (err) {
      console.error('[Ferocia auth] signOut error:', err);
    }
    // Force reload so all in-memory state is cleared.
    window.location.reload();
  }

  // ─── ADMIN AUTHORIZATION ────────────────────────────────────
  // Authentication (a valid Supabase session) is NOT the same thing
  // as authorization (being an active FEROCIA administrator). This
  // checks the latter against the admins table's is_active column.
  //
  // Returns { isAdmin, checkFailed }. Fails closed in both senses —
  // isAdmin is false whenever we can't positively confirm active-admin
  // status — but checkFailed distinguishes "we confirmed you're not
  // an admin" (checkFailed: false) from "we couldn't tell" (checkFailed:
  // true, e.g. a network/service error), since the plan calls for
  // different messaging (and a retry option) for the latter.
  async function checkIsActiveAdmin(session) {
    if (!session || !session.user) return { isAdmin: false, checkFailed: false };
    try {
      const { data, error } = await sb
        .from('admins')
        .select('is_active')
        .eq('user_id', session.user.id)
        .maybeSingle();
      if (error) {
        console.error('[Ferocia auth] admin check error:', error);
        return { isAdmin: false, checkFailed: true };
      }
      return { isAdmin: data?.is_active === true, checkFailed: false };
    } catch (err) {
      console.error('[Ferocia auth] admin check threw:', err);
      return { isAdmin: false, checkFailed: true };
    }
  }

  /* 160: ¿quién entra? Primero la administradora (igual que siempre);
     si no, un coach (coach_yo, SQL 155). Nunca da acceso por defecto:
     cualquier error es "no se pudo comprobar". */
  const estado = { rol: null, coach: null };
  async function checkRol(session) {
    const a = await checkIsActiveAdmin(session);
    if (a.isAdmin) return { rol: 'admin' };
    if (a.checkFailed) return { checkFailed: true };
    try {
      const { data, error } = await sb.rpc('coach_acceso');
      if (error) {
        console.error('[Ferocia auth] coach check error:', error);
        return { checkFailed: true };
      }
      if (data && data.coach_id && ['active', 'read_only', 'paused'].includes(data.status)) {
        return { rol: 'coach', coach: data };
      }
      return { rol: null };
    } catch (err) {
      console.error('[Ferocia auth] coach check threw:', err);
      return { checkFailed: true };
    }
  }

  // High-level helper used by app.js / tournament.js.
  // Calls onAuthed() only once a session AND active-admin status are
  // both confirmed. A valid session with no active admin record shows
  // the unauthorized screen instead — not the login modal, since this
  // person did authenticate successfully; they're just not authorized
  // for this app. A session where the check itself failed (network,
  // service error) shows a separate retry-able screen instead, since
  // that's not a confirmed rejection.
  async function requireAuth(onAuthed) {
    let pidiendoClave = false;   // pantalla de contraseña o de 2FA abierta
    /* 160: lo que decide qué ve cada uno. onAuthed(session, { rol, coach }). */
    const decidir = (session, r, retry) => {
      if (r.rol === 'admin') {
        estado.rol = 'admin';
        hideBootOverlay();
        return onAuthed(session, { rol: 'admin' });
      }
      if (r.rol === 'coach' && r.coach.status === 'paused') { showPausedScreen(); return false; }
      if (r.rol === 'coach') {
        estado.rol = 'coach';
        estado.coach = r.coach;
        hideBootOverlay();
        return onAuthed(session, { rol: 'coach', coach: r.coach });
      }
      if (r.checkFailed) showCheckFailedScreen(retry);
      else showUnauthorizedScreen();
      return false;
    };
    const runCheck = async (session) => {
      /* 161: antes de nada, la verificación en dos pasos (si es del
         equipo). Un coach en pausa ve su pantalla sin pedir código. */
      const m = await accesoDosPasos();
      if (m.checkFailed) { showCheckFailedScreen(() => runCheck(session)); return false; }
      if (m.acc && m.acc.rol) {
        if (m.acc.rol === 'coach') {
          const { data: ca, error: eCa } = await sb.rpc('coach_acceso');
          if (eCa) { showCheckFailedScreen(() => runCheck(session)); return false; }
          if (ca && ca.status === 'paused') { showPausedScreen(); return false; }
        }
        pidiendoClave = true;
        await asegurarDosPasos(m.acc);
        pidiendoClave = false;
        const { data: s2 } = await sb.auth.getSession();
        if (s2 && s2.session) session = s2.session;
      }
      const r = await checkRol(session);
      const ok = decidir(session, r, () => runCheck(session));
      return ok !== false;
    };

    /* 160: vuelta desde el enlace de un correo (invitación del coach o
       "Forgot password?"): se entra con esa sesión, se elige la
       contraseña y sólo entonces se sigue. */
    const enlace = leerEnlace();
    if (enlace && enlace.error) {
      avisoEnLogin(enlace.error);
    } else if (enlace) {
      pidiendoClave = true;
      const { data: nueva, error } = await sb.auth.setSession({
        access_token: enlace.access_token, refresh_token: enlace.refresh_token });
      if (error) {
        pidiendoClave = false;
        avisoEnLogin('This link is not valid anymore. Use "Forgot password?" to get a new one.');
      } else {
        marcaClave.poner(enlace.tipo);
        await codigoAntesDeClave();
        await pedirContrasena(enlace.tipo, nueva && nueva.user ? nueva.user.email : '');
        pidiendoClave = false;
      }
    } else if (marcaClave.leer()) {
      // Se recargó la página antes de guardar la contraseña: se vuelve a pedir.
      const s0 = await waitForAuth();
      if (s0) {
        pidiendoClave = true;
        await codigoAntesDeClave();
        await pedirContrasena(marcaClave.leer(), s0.user ? s0.user.email : '');
        pidiendoClave = false;
      } else {
        marcaClave.quitar();
      }
    }

    const session = enlace && enlace.error ? null : await waitForAuth();
    let booted = false;
    if (session) {
      booted = await runCheck(session);
    } else if (!(enlace && enlace.error)) {
      showLoginModal();
    }

    // Subscribe to future auth events — but only fire onAuthed for a genuine
    // new sign-in, NOT for token refresh events (TOKEN_REFRESHED) which
    // Supabase fires when the user returns to the tab after a period away.
    // Firing onAuthed on every token refresh resets app state (e.g. the
    // ladder dropdown) which is the bug we are fixing here.
    //
    // TOKEN_REFRESHED is still checked, though — separately, and only for
    // authorization, not to re-boot the app. This is what catches an admin
    // (or, since 160, a coach) losing access while their tab stays open.
    onAuthStateChange(async (newSession, event) => {
      if (event === 'SIGNED_IN' && newSession && !booted && !pidiendoClave) {
        hideLoginModal();
        booted = await runCheck(newSession);
      } else if (event === 'TOKEN_REFRESHED' && newSession && booted) {
        const r = await checkRol(newSession);
        if (r.checkFailed) return;
        if (r.rol !== estado.rol || (r.rol === 'coach' && r.coach.status === 'paused')) {
          // Access was revoked while this tab was open. Fail closed —
          // sign out rather than let a stale "authorized" state persist.
          await signOut();
        } else if (r.rol === 'coach' && estado.coach && r.coach.status !== estado.coach.status) {
          window.location.reload();   // active <-> read_only: se vuelve a montar
        }
      } else if (event === 'SIGNED_OUT') {
        window.location.reload();
      }
    });
  }

  // ─── EXPORT ────────────────────────────────────────────────

  window.auth = {
    getSession,
    waitForAuth,
    showLoginModal,
    hideLoginModal,
    signOut,
    onAuthStateChange,
    requireAuth,
    checkIsActiveAdmin,
    hideUnauthorizedScreen,
    hideCheckFailedScreen,
    /* 160 */
    rol: () => estado.rol,
    coach: () => (estado.coach ? { ...estado.coach } : null),
    esCoach: () => estado.rol === 'coach',
    soloLectura: () => estado.rol === 'coach' && !!estado.coach && estado.coach.status === 'read_only',
    /* 161: "Add another device" desde la ventana de seguridad. */
    anadirDispositivo: () => configurarDosPasos({ cancelable: true, titulo: 'Add another device' }),
  };
})();
