/* ============================================================
   FEROCIA — Panel del coach (paquete 160, Coaches etapa 2)

   El coach entra por el mismo admin.html. auth.js dice quién es
   (window.auth.esCoach / soloLectura / coach) y app.js llama a
   CoachMode.montar() en lugar de cargar el Dashboard.

   La protección de verdad está en la base (SQL 155/157): aquí sólo se
   evita enseñar o pedir lo que no es suyo.

     · pagina(n)       qué página puede abrir (lo usa showPage).
     · filtro(path)    db.js: las lecturas de escaleras y torneos, sólo
                       las suyas (la lectura pública trae todas).
     · jugadores()     la lista de jugadores para escaleras y torneos:
                       la administradora lee la tabla; el coach usa
                       coach_jugadores() (sólo campos permitidos).
     · Inicio del coach, "My players" (formulario básico, nivel y
       rating visibles y bloqueados), alta, código de jugador, pedidos.

   Estilos: admin-coach.css (coach-*). Depende de: auth.js, db.js
   (window.supabase, api), app.js (window.app, showPage, CLICK_HANDLERS),
   country-codes.js (FerociaPhone), location-fields.js (FerociaLocation).
   ============================================================ */
(() => {
  'use strict';

  const PAGINAS = new Set(['coach-home', 'coach-players', 'ladder', 'sessions', 'entry',
    'ladders', 't-tournaments', 'tournament-view', 'share',
    'communications']);   // 163: sólo para "Notify Players" (no sale en su menú)
  const SIN_MENU = new Set(['communications']);
  const EQUIVALE = { home: 'coach-home', players: 'coach-players', 'add-player': 'coach-players',
    'player-profile': 'coach-players' };
  const NAV_LIBRE = new Set(['sbGoHome', 'sbShowLadder', 'sbShowTournament', 'signOut',
    'sbToggleMore', 'sbToggleSidebar', 'abrirSeguridad']);   // 161: verificación en dos pasos

  const esCoach = () => !!(window.auth && window.auth.esCoach && window.auth.esCoach());
  const soloLectura = () => !!(window.auth && window.auth.soloLectura && window.auth.soloLectura());
  const yo = () => (window.auth && window.auth.coach && window.auth.coach()) || null;
  const esc = (s) => (window.app && window.app.esc ? window.app.esc(s) : String(s == null ? '' : s));
  const toast = (m, err) => (window.app && window.app.toast ? window.app.toast(m, err) : null);
  const api = (...a) => (window.app && window.app.api ? window.app.api(...a) : window.api(...a));
  const $ = (id) => document.getElementById(id);

  async function rpc(nombre, args) {
    const { data, error } = await window.supabase.rpc(nombre, args || {});
    if (error) throw error;
    return data;
  }

  /* ─── 1. Qué puede abrir ─────────────────────────────────── */
  function pagina(nombre) {
    if (!esCoach()) return nombre;
    const n = EQUIVALE[nombre] || nombre;
    return PAGINAS.has(n) ? n : 'coach-home';
  }

  /* ─── 2. Lecturas de escaleras y torneos: sólo las suyas ─── */
  function filtro(path, method) {
    if (!esCoach() || (method || 'GET').toUpperCase() !== 'GET' || typeof path !== 'string') return path;
    const m = /^(ladders|tournaments)(\?|$)/.exec(path);
    const c = yo();
    if (!m || !c) return path;
    return path + (m[2] === '?' ? '&' : '?') + 'coach_id=eq.' + encodeURIComponent(String(c.coach_id));
  }

  /* ─── 3. Jugadores para escaleras y torneos ──────────────── */
  async function jugadores(orden) {
    if (!esCoach()) return api(`players?select=*&order=${orden === 'id' ? 'id' : 'first_name'}`);
    const lista = await rpc('coach_jugadores');
    const arr = Array.isArray(lista) ? lista.slice() : [];
    if (orden === 'id') arr.sort((a, b) => a.id - b.id);
    else arr.sort((a, b) => String(a.first_name || '').localeCompare(String(b.first_name || '')));
    return arr;
  }

  /* La tabla de jugadores sólo la lee la administradora: para el coach,
     las lecturas que traen "players(...)" pegado llegan sin nombre. Se
     completan con SUS jugadores (coach_jugadores incluye a todos los de
     sus escaleras y torneos). Para la administradora no cambia nada. */
  async function conJugadores(filas) {
    if (!esCoach() || !Array.isArray(filas) || !filas.length) return filas;
    const lista = await jugadores('id');
    const mapa = new Map(lista.map((p) => [p.id, p]));
    return filas.map((r) => (r && !r.players && mapa.has(r.player_id) ? { ...r, players: mapa.get(r.player_id) } : r));
  }

  /* ─── 4. Montar el modo coach ────────────────────────────── */
  function filtrarMenu() {
    const botones = document.querySelectorAll(
      '#sidebar [data-action], #bottom-nav [data-action], #more-drawer [data-action]');
    botones.forEach((b) => {
      const accion = b.dataset.action;
      let ok = NAV_LIBRE.has(accion);
      if (accion === 'showPage') {
        const destino = EQUIVALE[b.dataset.page] || b.dataset.page;
        ok = PAGINAS.has(destino) && !SIN_MENU.has(destino);
      }
      if (!ok) b.classList.add('coach-oculto');
    });
    // "Players" y "Add Player" llevan a la misma pantalla: se deja Players.
    ['sb-add-player'].forEach((id) => $(id) && $(id).classList.add('coach-oculto'));
    document.querySelectorAll('#sidebar .sb-section').forEach((sec) => {
      const visibles = sec.querySelectorAll('[data-action]:not(.coach-oculto)');
      if (!visibles.length) sec.classList.add('coach-oculto');
    });
    // En el cajón del móvil: títulos sin ninguna opción visible debajo.
    document.querySelectorAll('#more-drawer .more-drawer-label').forEach((lab) => {
      let n = lab.nextElementSibling;
      let alguno = false;
      while (n && !n.classList.contains('more-drawer-label')) {
        if (n.matches('[data-action]') && !n.classList.contains('coach-oculto')) alguno = true;
        n = n.nextElementSibling;
      }
      if (!alguno) lab.classList.add('coach-oculto');
    });
    document.querySelectorAll('#sb-home .sb-item-label').forEach((e) => { e.textContent = 'Home'; });
  }

  function identidad() {
    const caja = $('admin-identity');
    const c = yo();
    if (!caja || !c) return;
    caja.innerHTML = `<span class="coach-ident">${esc(c.public_name || 'Coach')}</span>` +
      '<span class="coach-insignia">Coach</span>';
  }

  function avisoSoloLectura() {
    // 167: si es Read-only porque la suscripción no está al día, otro aviso.
    const c = yo();
    const porCobro = soloLectura() && !!(c && c.motivo === 'billing');
    const aviso = $('coach-aviso-lectura');
    if (aviso) aviso.hidden = !soloLectura() || porCobro;
    const cobro = $('coach-aviso-cobro');
    if (cobro) cobro.hidden = !porCobro;
  }

  function montar() {
    if (!esCoach()) return;
    document.body.classList.add('modo-coach');
    if (soloLectura()) document.body.classList.add('coach-solo-lectura');
    filtrarMenu();
    identidad();
    avisoSoloLectura();
    window.showPage('coach-home');
  }

  /* ─── 5. Inicio del coach ────────────────────────────────── */
  const fecha = (d) => (d && window.app && window.app.fmtDate ? window.app.fmtDate(d) : (d || ''));

  async function cargarInicio() {
    const c = yo();
    if ($('coach-home-hola')) $('coach-home-hola').textContent = c ? `Welcome, ${c.public_name}` : 'Welcome';
    const [esc1, tor, ped] = await Promise.allSettled([
      api('ladders?select=id,name,status,start_date,end_date,location&order=id.desc'),
      api('tournaments?select=id,name,status,date,location&order=date.desc'),
      rpc('coach_pedidos'),
    ]);
    pintarEscaleras(esc1.status === 'fulfilled' ? esc1.value : null);
    pintarTorneos(tor.status === 'fulfilled' ? tor.value : null);
    pintarPedidos($('coach-home-pedidos'), ped.status === 'fulfilled' ? ped.value : null);
    window.CoachAvisos?.inicio?.();   // 163: sus correos del mes
    window.CoachCobro?.inicio?.();    // 167: su suscripción
  }

  function pintarEscaleras(lista) {
    const caja = $('coach-home-escaleras');
    if (!caja) return;
    if (!lista) { caja.innerHTML = '<div class="coach-vacio">Could not load your ladders. Try again in a moment.</div>'; return; }
    if (!lista.length) { caja.innerHTML = '<div class="coach-vacio">No ladders yet. Create one in <strong>Ladders</strong>.</div>'; return; }
    caja.innerHTML = lista.map((l) => `
      <button type="button" class="coach-fila" data-action="coachAbrirEscalera" data-id="${l.id}">
        <span class="coach-fila-nombre">${esc(l.name)}</span>
        <span class="coach-fila-dato">${esc(l.location || '')}</span>
        <span class="coach-estado coach-estado-${esc(l.status)}">${esc(l.status || '')}</span>
      </button>`).join('');
  }

  function pintarTorneos(lista) {
    const caja = $('coach-home-torneos');
    if (!caja) return;
    if (!lista) { caja.innerHTML = '<div class="coach-vacio">Could not load your tournaments. Try again in a moment.</div>'; return; }
    if (!lista.length) { caja.innerHTML = '<div class="coach-vacio">No tournaments yet. Create one in <strong>Tournament</strong>.</div>'; return; }
    caja.innerHTML = lista.map((t) => `
      <button type="button" class="coach-fila" data-action="coachAbrirTorneo" data-id="${t.id}" data-status="${esc(t.status)}">
        <span class="coach-fila-nombre">${esc(t.name)}</span>
        <span class="coach-fila-dato">${esc(fecha(t.date))}${t.location ? ' · ' + esc(t.location) : ''}</span>
        <span class="coach-estado coach-estado-${esc(t.status)}">${esc(t.status || '')}</span>
      </button>`).join('');
  }

  function pintarPedidos(caja, lista) {
    if (!caja) return;
    if (!lista) { caja.innerHTML = '<div class="coach-vacio">Could not load your requests.</div>'; return; }
    if (!lista.length) { caja.innerHTML = '<div class="coach-vacio">No pending requests.</div>'; return; }
    caja.innerHTML = lista.map((r) => `
      <div class="coach-pedido"><span>${esc(r.name)}</span>
        <span class="coach-fila-dato">Waiting since ${esc(fecha(String(r.since || '').slice(0, 10)))}</span></div>`).join('');
  }

  async function abrirEscalera(id) {
    if (window.loadLadderSelector && !(window.AdminState.allLadders || []).length) await window.loadLadderSelector();
    const sel = $('ladder-selector');
    if (!sel) return;
    if (![...sel.options].some((o) => o.value === String(id))) {
      // Las terminadas no salen en el selector: se ven desde "Ladders".
      window.showPage('ladders', $('sb-ladders'));
      return;
    }
    sel.value = String(id);
    sel.dispatchEvent(new Event('change'));
    window.showPage('ladder', $('sb-standings'));
  }

  async function abrirTorneo(id) {
    const sel = $('tournament-selector');
    if (!sel) return;
    if (window.loadTournamentSelector) await window.loadTournamentSelector();
    if (![...sel.options].some((o) => o.value === String(id))) {
      // Sólo los activos salen en el selector: los demás, desde "Tournament".
      window.showPage('t-tournaments', $('sb-t-tournaments'));
      return;
    }
    const wrap = $('sb-tourn-select-wrap');
    if (wrap) wrap.style.display = 'block';
    sel.value = String(id);
    sel.dispatchEvent(new Event('change'));
  }

  /* ─── 6. "My players" ────────────────────────────────────── */
  let misJugadores = [];

  const ERRORES = {
    name_required: 'First and last name are required.',
    invalid_name: 'Please check the first and last name (letters only).',
    phone_required: 'A phone number is required.',
    invalid_gender: 'Please choose Male or Female.',
    invalid_email: 'Please check the email address.',
    invalid_city: 'Please check the city.',
    invalid_date: 'Please check the date of birth.',
    invalid_data: 'Some information is not valid. Please check the form.',
    player_exists: 'A FEROCIA player already uses this email. Add them with their player code instead.',
    dupr_in_use: 'Another player already uses this DUPR ID.',
    too_many_attempts: 'Too many attempts. Please wait a while and try again.',
    locked_field: 'Email and date of birth can only be changed by the player or by FEROCIA.',
    not_allowed: 'You can only edit players you created who do not have a Player Portal account.',
    code_not_found: 'No active player has that code. Ask the player to check it in the Player Portal.',
  };
  const textoError = (r) => ERRORES[r && r.error] || 'Something went wrong. Please try again.';

  async function cargarJugadoresPagina() {
    const lista = $('coach-players-lista');
    if (lista) lista.innerHTML = '<div class="coach-vacio">Loading…</div>';
    const [j, p] = await Promise.allSettled([rpc('coach_jugadores'), rpc('coach_pedidos')]);
    misJugadores = j.status === 'fulfilled' && Array.isArray(j.value) ? j.value : [];
    if (j.status !== 'fulfilled' && lista) {
      lista.innerHTML = '<div class="coach-vacio">Could not load your players. Try again in a moment.</div>';
    } else {
      pintarJugadores();
    }
    pintarPedidos($('coach-players-pedidos'), p.status === 'fulfilled' ? p.value : null);
  }

  const COMO = { created: 'Created by you', code: 'Added with code', linked: 'Linked by FEROCIA' };

  function pintarJugadores() {
    const lista = $('coach-players-lista');
    if (!lista) return;
    const q = ($('coach-players-buscar') && $('coach-players-buscar').value || '').trim().toLowerCase();
    const filas = misJugadores.filter((p) => !q ||
      `${p.first_name} ${p.last_name}`.toLowerCase().includes(q));
    if ($('coach-players-total')) $('coach-players-total').textContent = String(misJugadores.length);
    if (!filas.length) {
      lista.innerHTML = `<div class="coach-vacio">${misJugadores.length ? 'No player matches your search.' : 'No players yet. Add your first player.'}</div>`;
      return;
    }
    lista.innerHTML = filas.map((p) => `
      <button type="button" class="coach-fila" data-action="coachVerJugador" data-id="${p.id}">
        <span class="coach-fila-nombre">${esc(p.first_name)} ${esc(p.last_name)}</span>
        <span class="coach-fila-dato">${esc(p.skill_level || '')}${p.coach_rating != null ? ' · ' + Number(p.coach_rating).toFixed(3) : ''}</span>
        <span class="coach-fila-dato">${esc(COMO[p.how] || (p.how ? '' : 'In your events'))}</span>
      </button>`).join('');
  }

  /* El formulario básico: el mismo para crear, ver y editar. */
  function abrirFicha(p) {
    const nuevo = !p;
    const puede = !soloLectura() && (nuevo || p.editable === true);
    $('coach-pf-titulo').textContent = nuevo ? 'Add player' : `${p.first_name} ${p.last_name}`;
    $('coach-pf-id').value = nuevo ? '' : String(p.id);
    $('coach-pf-first').value = nuevo ? '' : (p.first_name || '');
    $('coach-pf-last').value = nuevo ? '' : (p.last_name || '');
    $('coach-pf-email').value = nuevo ? '' : (p.email || '');
    $('coach-pf-dob').value = nuevo ? '' : (p.date_of_birth || '');
    $('coach-pf-gender').value = nuevo ? '' : (p.gender || '');
    $('coach-pf-city').value = nuevo ? '' : (p.city || '');
    $('coach-pf-state').innerHTML = window.FerociaLocation
      ? window.FerociaLocation.stateOptions(nuevo ? '' : (p.state || '')) : '';
    $('coach-pf-whatsapp').value = nuevo ? 'unknown' : (p.whatsapp || 'unknown');
    $('coach-pf-dupr').value = nuevo ? '' : (p.dupr_id || '');
    // Nivel y rating: visibles y bloqueados (sólo FEROCIA los pone).
    $('coach-pf-level').value = nuevo ? '' : (p.skill_level || '—');
    $('coach-pf-rating').value = nuevo || p.coach_rating == null ? '—' : Number(p.coach_rating).toFixed(3);
    if (window.FerociaPhone) {
      window.FerociaPhone.mount({ container: 'coach-pf-phone', required: true,
        value: nuevo ? {} : { country_code: p.country_code, phone: p.phone } });
    }
    const campos = ['coach-pf-first', 'coach-pf-last', 'coach-pf-email', 'coach-pf-dob', 'coach-pf-gender',
      'coach-pf-city', 'coach-pf-state', 'coach-pf-whatsapp', 'coach-pf-dupr'];
    campos.forEach((id) => { $(id).disabled = !puede; });
    $('coach-pf-phone').querySelectorAll('input, select').forEach((e) => { e.disabled = !puede; });
    // Correo y fecha, una vez guardados, sólo los cambia el jugador o FEROCIA.
    if (!nuevo && puede) {
      if (p.email) $('coach-pf-email').disabled = true;
      if (p.date_of_birth) $('coach-pf-dob').disabled = true;
    }
    $('coach-pf-candado').hidden = nuevo || puede || soloLectura();
    $('coach-pf-guardar').hidden = !puede;
    $('coach-pf-quitar').hidden = nuevo || soloLectura() || !p.how;
    $('coach-pf-error').hidden = true;
    $('coach-player-modal').classList.add('open');
    if (puede) $('coach-pf-first').focus();
  }

  function cerrarFicha() { $('coach-player-modal').classList.remove('open'); }

  function leerFicha() {
    const v = (id) => $(id).value.trim();
    const datos = {
      first_name: v('coach-pf-first'), last_name: v('coach-pf-last'),
      gender: v('coach-pf-gender'), city: v('coach-pf-city'), state: v('coach-pf-state'),
      whatsapp: v('coach-pf-whatsapp'), dupr_id: v('coach-pf-dupr'),
    };
    if (!$('coach-pf-email').disabled) datos.email = v('coach-pf-email');
    if (!$('coach-pf-dob').disabled) datos.date_of_birth = v('coach-pf-dob');
    if (window.FerociaPhone) {
      const t = window.FerociaPhone.getValue('coach-pf-phone') || {};
      datos.phone = t.phone || '';
      datos.country_code = t.country_code || '+1';
    }
    return datos;
  }

  function errorFicha(texto) {
    const e = $('coach-pf-error');
    e.textContent = texto;
    e.hidden = false;
  }

  async function guardarFicha(ev) {
    ev.preventDefault();
    if (soloLectura()) return;
    if (window.FerociaPhone) {
      const chk = window.FerociaPhone.validate('coach-pf-phone', { required: true });
      if (!chk.ok) { errorFicha(chk.error); return; }
    }
    const id = $('coach-pf-id').value;
    const datos = leerFicha();
    try {
      const r = id
        ? await rpc('coach_jugador_editar', { p_player_id: Number(id), p: datos })
        : await rpc('coach_jugador_crear', { p: datos });
      if (!r || !r.ok) { errorFicha(textoError(r)); return; }
      cerrarFicha();
      toast(id ? 'Player updated' : 'Player added');
      cargarJugadoresPagina();
    } catch (e) {
      errorFicha('Could not save. Please try again.');
    }
  }

  async function quitarJugador() {
    const id = Number($('coach-pf-id').value);
    if (!id) return;
    const ok = await (window.app && window.app.confirmModal
      ? window.app.confirmModal({ title: 'Remove player?', danger: true, okLabel: 'Remove',
          message: 'They leave your list but stay in your past events. You can add them again with their player code.' })
      : Promise.resolve(false));
    if (!ok) return;
    try {
      const r = await rpc('coach_quitar_jugador', { p_player_id: id });
      if (!r || !r.ok) { errorFicha(textoError(r)); return; }
      cerrarFicha();
      toast('Player removed from your list');
      cargarJugadoresPagina();
    } catch (e) {
      errorFicha('Could not remove. Please try again.');
    }
  }

  /* Agregar por código de jugador (el del Player Portal). */
  function abrirCodigo() {
    if (soloLectura()) return;
    $('coach-code-input').value = '';
    $('coach-code-msg').hidden = true;
    $('coach-code-modal').classList.add('open');
    $('coach-code-input').focus();
  }

  function cerrarCodigo() { $('coach-code-modal').classList.remove('open'); }

  async function enviarCodigo(ev) {
    ev.preventDefault();
    const msg = $('coach-code-msg');
    const codigo = $('coach-code-input').value.trim();
    msg.hidden = true;
    msg.classList.remove('coach-msg-ok');
    if (!codigo) return;
    try {
      const r = await rpc('coach_agregar_por_codigo', { p_code: codigo });
      if (!r || !r.ok) {
        msg.textContent = textoError(r);
      } else if (r.status === 'accepted') {
        msg.textContent = 'This player is already on your list.';
        msg.classList.add('coach-msg-ok');
      } else {
        msg.textContent = 'Request sent. The player has to accept it in the Player Portal; then they will appear on your list.';
        msg.classList.add('coach-msg-ok');
        cargarJugadoresPagina();
      }
    } catch (e) {
      msg.textContent = 'Something went wrong. Please try again.';
    }
    msg.hidden = false;
  }

  /* ─── 7. Enganches ───────────────────────────────────────── */
  function alMostrar(nombreOriginal, nombre) {
    if (!esCoach()) return;
    if (nombre === 'coach-home') cargarInicio();
    if (nombre === 'coach-players') {
      cargarJugadoresPagina();
      if (nombreOriginal === 'add-player' && !soloLectura()) abrirFicha(null);
    }
  }

  Object.assign(window.CLICK_HANDLERS, {
    coachAbrirEscalera: (b) => abrirEscalera(Number(b.dataset.id)),
    coachAbrirTorneo: (b) => abrirTorneo(Number(b.dataset.id)),
    coachVerJugador: (b) => {
      const p = misJugadores.find((x) => x.id === Number(b.dataset.id));
      if (p) abrirFicha(p);
    },
    coachNuevoJugador: () => { if (!soloLectura()) abrirFicha(null); },
    coachCerrarFicha: cerrarFicha,
    coachQuitarJugador: quitarJugador,
    coachAbrirCodigo: abrirCodigo,
    coachCerrarCodigo: cerrarCodigo,
    coachIrJugadores: () => window.showPage('coach-players', $('sb-players')),
  });

  document.addEventListener('DOMContentLoaded', () => {
    $('coach-player-form') && $('coach-player-form').addEventListener('submit', guardarFicha);
    $('coach-code-form') && $('coach-code-form').addEventListener('submit', enviarCodigo);
    $('coach-players-buscar') && $('coach-players-buscar').addEventListener('input', pintarJugadores);
  });

  window.CoachMode = { pagina, filtro, jugadores, conJugadores, montar, alMostrar, esCoach, soloLectura };
})();
