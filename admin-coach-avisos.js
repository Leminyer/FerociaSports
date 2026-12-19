/* ============================================================
   FEROCIA — ADMIN: AVISOS DEL COACH (paquete 163)
   Depende de: db.js (window.supabase), admin-coach.js (CoachMode),
               app.js (window.app.esc / fmtDate)

   El coach manda ANUNCIOS a los jugadores de SUS escaleras y torneos
   desde el mismo formulario del Hub ("Notify Players"), con un tope de
   correos al mes que pone FEROCIA. Este archivo sólo enseña:
     · en el Hub, cuántos correos le quedan este mes;
     · en su inicio, el tope y sus últimos envíos.
   Lo que se puede mandar lo decide el servidor (comms-send + SQL 163).

   Si sus avisos están apagados (o el SQL 163 no está), los botones
   "Notify Players" no se le enseñan (clase coach-sin-avisos).
   ============================================================ */

(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esCoach = () => !!(window.CoachMode && window.CoachMode.esCoach && window.CoachMode.esCoach());
  const esc = (s) => (window.app && window.app.esc ? window.app.esc(s) : String(s == null ? '' : s)
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const fecha = (d) => {
    try {
      return new Date(d).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' });
    } catch (_) { return ''; }
  };

  /* Lo que dice la base de SU cuenta: { status, enabled, cap, used, left },
     o null si no es coach. Sin el SQL 163 (PGRST202), como apagado. */
  async function leerEstado() {
    const { data, error } = await window.supabase.rpc('coach_aviso_estado');
    if (error) {
      if (error.code === 'PGRST202') return null;
      throw error;
    }
    return data || null;
  }

  function marcar(est) {
    const puede = !!(est && est.enabled && est.status === 'active');
    document.body.classList.toggle('coach-sin-avisos', !puede);
  }

  function textoTope(est) {
    if (!est) return '';
    if (!est.enabled) return 'Emails are turned off for your account. Contact FEROCIA.';
    return `${est.left} of ${est.cap} emails left this month`;
  }

  /* En el Hub: "240 of 300 emails left this month". */
  async function pintarTope() {
    if (!esCoach()) return;
    const caja = $('hub-coach-tope');
    let est = null;
    try { est = await leerEstado(); } catch (e) { console.error('[coach-avisos] estado:', e); }
    marcar(est);
    if (!caja) return;
    caja.hidden = !est;
    caja.textContent = textoTope(est);
    caja.classList.toggle('hub-coach-tope-bajo', !!(est && (!est.enabled || est.left < 20)));
  }

  const ESTADOS = { sent: 'Sent', partial: 'Partly sent', failed: 'Failed', sending: 'Sending…' };

  /* En su inicio: el tope y sus últimos envíos (sin direcciones). */
  async function inicio() {
    if (!esCoach()) return;
    const caja = $('coach-home-correos');
    let est = null;
    let envios = null;
    try { est = await leerEstado(); } catch (e) { console.error('[coach-avisos] estado:', e); }
    marcar(est);
    if (!caja) return;
    if (!est) {
      caja.innerHTML = '<div class="coach-vacio">Emails to your players are not available yet.</div>';
      return;
    }
    try {
      const { data, error } = await window.supabase.rpc('coach_mis_avisos', { p_limite: 5 });
      if (error) throw error;
      envios = data || [];
    } catch (e) { console.error('[coach-avisos] envíos:', e); }

    const cabeza = `<p class="coach-correos-tope${!est.enabled || est.left < 20 ? ' coach-correos-bajo' : ''}">${esc(textoTope(est))}</p>`
      + (est.enabled && est.status === 'active'
        ? '<p class="coach-nota">To email your players, open one of your ladders or tournaments and press <strong>Notify Players</strong>.</p>'
        : '');
    let lista;
    if (envios === null) lista = '<div class="coach-vacio">Could not load your emails. Try again in a moment.</div>';
    else if (!envios.length) lista = '<div class="coach-vacio">No emails sent yet.</div>';
    else {
      lista = '<ul class="coach-correos">' + envios.map((x) => `
        <li class="coach-correo">
          <span class="coach-correo-fecha">${esc(fecha(x.created_at))}</span>
          <span class="coach-correo-asunto">${esc(x.subject || '')}${x.test ? ' <span class="coach-correo-prueba">Test</span>' : ''}</span>
          <span class="coach-correo-dato">${esc(x.audience_label || '')}${x.test ? '' : ` · ${Number(x.emails) || 0} email${Number(x.emails) === 1 ? '' : 's'}`}</span>
          <span class="coach-correo-estado coach-correo-${esc(x.status)}">${esc(ESTADOS[x.status] || x.status || '')}</span>
        </li>`).join('') + '</ul>';
    }
    caja.innerHTML = cabeza + lista;
  }

  window.CoachAvisos = { pintarTope, inicio };
})();
