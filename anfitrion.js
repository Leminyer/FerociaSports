/* ============================================================
   FEROCIA — "Hosted by Coach X" (paquete 160, Coaches etapa 2)

   En las páginas públicas de una escalera, un torneo y la TV: si el
   evento es de un coach, se enseña "FEROCIA · Hosted by Coach X · Sede".
   Sólo pide el nombre público del coach (public_anfitrion, SQL 160);
   la sede ya viene en la fila del evento. Si algo falla, no se enseña
   nada (la página sigue igual que siempre).

   Uso: FerociaAnfitrion.pintar('id-del-elemento', filaDelEvento)
   Depende de: db.js (window.supabase). Estilos: anfitrion.css.
   ============================================================ */
(() => {
  'use strict';
  async function pintar(id, fila) {
    const el = document.getElementById(id);
    if (!el || !fila || !fila.coach_id || !window.supabase) return;
    try {
      const { data, error } = await window.supabase.rpc('public_anfitrion', { p_coach_id: Number(fila.coach_id) });
      if (error || !data) return;
      const partes = ['FEROCIA', `Hosted by ${String(data)}`];
      if (fila.location) partes.push(String(fila.location));
      el.textContent = partes.join(' · ');
      el.hidden = false;
    } catch (_) { /* sin anfitrión: la página sigue igual */ }
  }
  window.FerociaAnfitrion = { pintar };
})();
