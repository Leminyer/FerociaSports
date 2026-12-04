/* ============================================================
   FEROCIA SPORTS CENTER — ADMIN: RESULTADOS DE UNA ENCUESTA
   Depende de: db.js (api, toast, confirmModal, supabase),
               admin-communications.js (la ventana de detalle de un envío:
               llama a commPollMostrar / commPollOcultar).

   Entregable 6 (decidido el 10 de octubre). En el detalle de un envío
   que es una encuesta, arriba de todo:
     · cuántos eligieron cada respuesta y cuántos no contestaron; al
       pulsar un grupo, los nombres con la hora de su respuesta;
     · al pulsar un nombre, su historial de cambios;
     · cambiar tú la respuesta de alguien (o quitársela), también con la
       encuesta cerrada; queda apuntado que fuiste tú;
     · "Close poll": cerrarla a mano. Es definitivo;
     · "Send reminder to non-responders" (entregable 7): el mismo correo,
       sólo a quien no ha contestado, como mucho uno cada hora. A quién
       lo decide el servidor (comms-remind → sql/78), nunca esta
       pantalla; aquí sólo se cuenta para la pregunta de antes;
     · en la disponibilidad semanal, "Use responses for roster": los
       grupos (Confirmed, Not playing, No response; y Maybe en las
       enviadas antes del 11 de octubre, que tenían tres respuestas) para
       verlos, copiarlos o imprimirlos. No arma el roster: es la lista
       para que lo prepares tú.

   Todo se LEE con las reglas de la base (sólo una administradora activa
   ve algo) y lo único que se ESCRIBE pasa por dos funciones de la base
   (sql/77) que vuelven a comprobar que eres administradora activa.

   "No response" sale de la foto de las personas del envío
   (communication_people), no de quién está hoy en la escalera.
   ============================================================ */
(function () {
  'use strict';

  const ZONA = 'America/New_York';
  const $ = (id) => document.getElementById(id);

  /* Los grupos del roster: la disponibilidad tiene sus respuestas fijas,
     en este orden (comms-send, RESPUESTAS_DISPONIBILIDAD). Desde el 11 de
     octubre son dos (sin "Maybe"); las enviadas antes tienen una tercera,
     "Maybe", y su grupo sólo sale en ellas. */
  const ROSTER = [
    { titulo: 'Confirmed',   posicion: 1 },
    { titulo: 'Maybe',       posicion: 3 },
    { titulo: 'Not playing', posicion: 2 },
    { titulo: 'No response', posicion: null },
  ];

  let _vez = 0;          // lo que llegue tarde de otra encuesta no se pinta
  let _envio = null;     // el envío abierto
  let _datos = null;     // { poll, opciones, personas }
  let _abiertos = new Set();   // grupos desplegados ('o<id>' o 'none')
  let _yo = null;        // tu id, para decir "by you"
  let _recordando = false;     // un recordatorio en camino
  let _reloj = null;           // vuelve a encender "Send reminder" pasada la hora

  /* Un recordatorio cada hora como mucho (decidido el 10 de octubre). La
     regla de verdad está en la base (sql/78); aquí sólo se apaga el botón
     para no ofrecer lo que el servidor va a rechazar. */
  const HORA_MS = 3600 * 1000;

  /* ── FECHAS, EN HORA DE FLORIDA ─────────────────────────── */
  const fmt = (ms, op) => new Intl.DateTimeFormat('en-US', { timeZone: ZONA, ...op }).format(new Date(ms));
  const textoPlazo = (iso) => `${fmt(Date.parse(iso), { weekday: 'long', month: 'long', day: 'numeric' })}`
    + ` at ${fmt(Date.parse(iso), { hour: 'numeric', minute: '2-digit' })}`;
  const textoHora = (iso) => `${fmt(Date.parse(iso), { month: 'short', day: 'numeric' })}`
    + ` · ${fmt(Date.parse(iso), { hour: 'numeric', minute: '2-digit' })}`;
  const textoSesion = (f) => (/^\d{4}-\d{2}-\d{2}$/.test(String(f || ''))
    ? new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' })
      .format(new Date(`${f}T12:00:00Z`))
    : '');

  const nombre = (p) => [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || 'Player';
  const porNombre = (a, b) => (a.last_name || '').localeCompare(b.last_name || '')
    || (a.first_name || '').localeCompare(b.first_name || '');

  function el(etiqueta, clase, texto) {
    const e = document.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  /* ── ABRIR Y CERRAR (los llama admin-communications.js) ─── */
  function ocultar() {
    _vez++;
    clearTimeout(_reloj);
    _envio = null;
    _datos = null;
    $('co-det-poll').hidden = true;
    $('co-poll-roster').hidden = true;
  }

  async function mostrar(envio) {
    ocultar();
    /* Sólo los envíos con encuesta; un ensayo sólo tiene la copia de
       muestra, así que no hay resultados que enseñar. */
    if (!envio || !envio.meta || !envio.meta.poll || envio.meta.solo_admin) return;
    _envio = envio;
    _abiertos = new Set();
    $('co-det-poll').hidden = false;
    $('co-poll-question').textContent = envio.meta.poll.question || '';
    $('co-poll-status').textContent = 'Loading results…';
    $('co-poll-groups').replaceChildren();
    $('co-poll-close-btn').hidden = true;
    $('co-poll-roster-btn').hidden = true;
    $('co-poll-remind-btn').hidden = true;
    $('co-poll-reminder').hidden = true;
    if (!_yo) {
      try { _yo = (await window.supabase.auth.getUser()).data?.user?.id || null; } catch (e) { _yo = null; }
      if (_envio !== envio) return;   // se cerró, o se abrió otro, mientras tanto
    }
    await cargar();
  }

  /* Una tabla entera, por tramos de 1.000: el servidor no devuelve más
     de 1.000 filas por consulta y no avisa. Con ~460 jugadores no pasa,
     pero una cuenta que se queda corta pondría gente en "No response". */
  async function leerTodas(ruta) {
    const todas = [];
    for (;;) {
      const tramo = await window.api(`${ruta}&limit=1000&offset=${todas.length}`);
      todas.push(...tramo);
      if (tramo.length < 1000) return todas;
    }
  }

  /* ── LEER ───────────────────────────────────────────────── */
  async function cargar() {
    const mia = ++_vez;
    const envio = _envio;
    try {
      const [poll] = await window.api(`comm_polls?select=id,kind,question,session_date,deadline,closed_at`
        + `&communication_id=eq.${encodeURIComponent(envio.id)}&limit=1`);
      if (mia !== _vez) return;
      if (!poll) {
        /* El envío se cortó antes de guardar su encuesta: no salió a nadie. */
        $('co-poll-status').textContent = 'This poll was not created: the send stopped before it went out.';
        return;
      }
      const [opciones, enlaces, gente, respuestas, recordatorios] = await Promise.all([
        window.api(`comm_poll_options?select=id,position,label&poll_id=eq.${poll.id}&order=position`),
        leerTodas(`comm_poll_links?select=id,person_id&poll_id=eq.${poll.id}&is_sample=eq.false&revoked_at=is.null&order=id`),
        leerTodas(`communication_people?select=id,first_name,last_name&communication_id=eq.${encodeURIComponent(envio.id)}`
          + '&included=eq.true&order=id'),
        leerTodas(`comm_poll_responses?select=link_id,option_id,answered_at,by_admin,set_by&poll_id=eq.${poll.id}&order=link_id`),
        /* Los recordatorios, el último primero, con el estado de su envío
           (sql/78). Si no se pueden leer, los resultados se enseñan igual
           y el botón del recordatorio no sale: sin saber cuál fue el
           último, no se sabría si retomarlo o mandar otro. */
        window.api('comm_reminders?select=id,created_at,people,communication_id,communication:communications(idempotency_key,status)'
          + `&poll_id=eq.${poll.id}&order=created_at.desc`)
          .then(async (lista) => { await marcarTerminable(lista[0]); return lista; })
          .catch((err) => {
            console.error('[comms-results] no se pudieron leer los recordatorios:', err);
            return null;
          }),
      ]);
      if (mia !== _vez) return;
      const persona = new Map(gente.map((g) => [g.id, g]));
      const respuesta = new Map(respuestas.map((r) => [r.link_id, r]));
      const personas = enlaces.filter((l) => persona.has(l.person_id)).map((l) => ({
        ...persona.get(l.person_id), link_id: l.id, resp: respuesta.get(l.id) || null,
      })).sort(porNombre);
      _datos = { poll, opciones, personas, recordatorios: recordatorios || [], recordatoriosOk: !!recordatorios };
      pintar();
    } catch (err) {
      if (mia !== _vez) return;
      console.error('[comms-results] no se pudieron leer los resultados:', err);
      $('co-poll-status').textContent = 'Could not load the results. Close this window and open it again.';
    }
  }

  const abierta = (poll) => !poll.closed_at && Date.parse(poll.deadline) > Date.now();

  /* Quién la puso, cuando fue a mano: "by you" o "by an admin". */
  const aMano = (r) => (r.by_admin ? `set ${r.set_by && r.set_by === _yo ? 'by you' : 'by an admin'}` : '');

  /* ── PINTAR ─────────────────────────────────────────────── */
  /* Se repinta entero, pero el cursor del teclado vuelve a donde estaba
     (la cabecera de un grupo o la fila de una persona), y los historiales
     abiertos siguen abiertos. */
  function pintar() {
    const activo = document.activeElement;
    const dentro = activo && $('co-poll-groups').contains(activo);
    const volverA = dentro ? (activo.dataset.clave ? `[data-clave="${activo.dataset.clave}"]`
      : activo.dataset.link ? `.${activo.classList[0]}[data-link="${activo.dataset.link}"]` : null) : null;
    const historiales = [...document.querySelectorAll('#co-poll-groups .co-poll-person-name[aria-expanded="true"]')]
      .map((b) => b.dataset.link);
    dibujar();
    if (volverA) $('co-poll-groups').querySelector(volverA)?.focus();
    historiales.forEach((l) => {
      const b = $('co-poll-groups').querySelector(`.co-poll-person-name[data-link="${l}"]`);
      if (b) verHistorial(b);
    });
  }

  function dibujar() {
    const { poll, opciones, personas } = _datos;
    $('co-poll-question').textContent = poll.question;
    const sesion = poll.kind === 'availability' ? textoSesion(poll.session_date) : '';
    $('co-poll-status').textContent = [
      sesion,
      poll.closed_at ? `Closed by hand · ${textoHora(poll.closed_at)}`
        : abierta(poll) ? `Open · players can answer until ${textoPlazo(poll.deadline)}`
          : `Closed · the deadline was ${textoPlazo(poll.deadline)}`,
    ].filter(Boolean).join(' · ');
    $('co-poll-close-btn').hidden = !abierta(poll);
    $('co-poll-roster-btn').hidden = poll.kind !== 'availability';

    const grupos = [
      ...opciones.map((o) => ({ clave: `o${o.id}`, titulo: o.label, gente: personas.filter((p) => p.resp?.option_id === o.id) })),
      { clave: 'none', titulo: 'No response', gente: personas.filter((p) => !p.resp), sin: true },
    ];
    const total = personas.length || 1;
    $('co-poll-groups').replaceChildren(...grupos.map((g) => {
      const caja = el('div', `co-poll-group${g.sin ? ' co-poll-group-none' : ''}`);
      const cab = el('button', 'co-poll-group-head');
      cab.type = 'button';
      cab.dataset.action = 'commPollGroup';
      cab.dataset.clave = g.clave;
      cab.setAttribute('aria-expanded', _abiertos.has(g.clave) ? 'true' : 'false');
      const barra = el('span', 'co-poll-bar');
      const lleno = el('span', 'co-poll-bar-fill');
      lleno.style.width = `${Math.round((g.gente.length / total) * 100)}%`;
      barra.append(lleno);
      cab.append(el('span', 'co-poll-group-name', g.titulo), barra, el('span', 'co-poll-group-count', String(g.gente.length)));
      caja.append(cab);
      if (_abiertos.has(g.clave)) caja.append(listaDe(g.gente));
      return caja;
    }));
    pintarRecordatorio();
    pintarRoster();
  }

  /* El último recordatorio no terminó de salir (se cortó, o falló el
     correo): entonces el botón lo TERMINA, con su misma llave, en vez de
     mandar otro. Si no, quedaría a medias para siempre: uno nuevo no se
     deja mandar durante la hora. */
  const aMedias = (ultimo) => !!ultimo && !!ultimo.terminable;

  /* ¿Le queda algo por mandar al último recordatorio? 'sending' y
     'partial', sí. 'failed' puede ser las dos cosas: que no saliera nada
     y se pueda retomar, o que todas sus direcciones gastaran ya sus tres
     intentos (send-email no lo volverá a intentar). Sin mirarlo, el
     botón se quedaría en "Finish" para siempre sin mandar nada. */
  const MAX_INTENTOS = 3;   // el mismo tope que el motor de envío
  async function marcarTerminable(ultimo) {
    const c = ultimo && ultimo.communication;
    if (!c || c.status === 'sent') return;
    if (c.status !== 'failed') { ultimo.terminable = true; return; }
    const filas = await window.api(`communication_recipients?select=attempts&communication_id=eq.${ultimo.communication_id}`
      + '&status=neq.sent&limit=1000');
    /* Sin ninguna fila: se cortó antes de apuntar a nadie, y retomarlo
       las crea. */
    ultimo.terminable = !filas.length || filas.some((f) => (f.attempts || 0) < MAX_INTENTOS);
  }

  /* "Send reminder to non-responders": sólo con la encuesta abierta y
     alguien sin contestar. Debajo, cuándo salió el último (especificación
     §23: "Last reminder sent"), y si está dentro de la hora, desde cuándo
     se puede mandar otro; al llegar esa hora el botón se enciende solo. */
  function pintarRecordatorio() {
    const { poll, personas, recordatorios, recordatoriosOk } = _datos;
    const faltan = personas.filter((p) => !p.resp).length;
    const ultimo = recordatorios[0] || null;
    const terminar = aMedias(ultimo);
    const proximo = ultimo ? Date.parse(ultimo.created_at) + HORA_MS : 0;
    const espera = abierta(poll) && faltan > 0 && !terminar && proximo > Date.now();
    const btn = $('co-poll-remind-btn');
    /* Si ya contestaron todos, nada: tampoco se termina uno a medias (le
       llegaría a gente que ya contestó). */
    btn.hidden = !recordatoriosOk || !abierta(poll) || !faltan;
    btn.disabled = espera || _recordando;
    if (!_recordando) btn.textContent = terminar ? 'Finish the last reminder' : 'Send reminder to non-responders';

    const partes = [];
    if (ultimo) {
      partes.push(`Last reminder sent: ${textoHora(ultimo.created_at)} · to ${ultimo.people} player${ultimo.people === 1 ? '' : 's'}`
        + (recordatorios.length > 1 ? ` · ${recordatorios.length} reminders so far` : ''));
    }
    if (terminar) partes.push('It did not finish sending.');
    if (espera) partes.push(`You can send another reminder after ${fmt(proximo, { hour: 'numeric', minute: '2-digit' })}.`);
    $('co-poll-reminder').textContent = partes.join('. ');
    $('co-poll-reminder').hidden = !partes.length;

    clearTimeout(_reloj);
    if (espera) {
      const envio = _envio;
      _reloj = setTimeout(() => { if (_datos && _envio === envio) pintarRecordatorio(); }, proximo - Date.now() + 500);
    }
  }

  /* Los nombres de un grupo, cada uno con su hora, quién lo puso, su
     historial (al pulsar el nombre) y el desplegable para cambiarlo. */
  function listaDe(gente) {
    const lista = el('div', 'co-poll-people');
    if (!gente.length) { lista.append(el('div', 'co-poll-empty', 'Nobody.')); return lista; }
    const { opciones } = _datos;
    gente.forEach((p) => {
      const fila = el('div', 'co-poll-person');
      const quien = el('button', 'co-poll-person-name', nombre(p));
      quien.type = 'button';
      quien.dataset.action = 'commPollHistory';
      quien.dataset.link = String(p.link_id);
      quien.setAttribute('aria-expanded', 'false');
      const cuando = el('span', 'co-poll-person-when', p.resp
        ? [textoHora(p.resp.answered_at), aMano(p.resp)].filter(Boolean).join(' · ')
        : '');
      /* Elegir y luego "Save": así las flechas del teclado recorren la
         lista sin disparar nada (en Windows, cada flecha es un cambio). */
      const cambiar = el('select', 'co-poll-change');
      cambiar.dataset.link = String(p.link_id);
      cambiar.setAttribute('aria-label', `New answer for ${nombre(p)}`);
      cambiar.append(new Option('Change…', ''));
      opciones.forEach((o) => { if (o.id !== p.resp?.option_id) cambiar.append(new Option(o.label, String(o.id))); });
      if (p.resp) cambiar.append(new Option('No response', 'none'));
      const guardar = el('button', 'co-poll-save', 'Save');
      guardar.type = 'button';
      guardar.dataset.action = 'commPollSave';
      guardar.dataset.link = String(p.link_id);
      guardar.disabled = true;
      guardar.setAttribute('aria-label', `Save the new answer for ${nombre(p)}`);
      const historial = el('div', 'co-poll-history');
      historial.hidden = true;
      fila.append(quien, cuando, cambiar, guardar, historial);
      lista.append(fila);
    });
    return lista;
  }

  function desplegar(btn) {
    const clave = btn.dataset.clave;
    if (_abiertos.has(clave)) _abiertos.delete(clave); else _abiertos.add(clave);
    pintar();
  }

  /* El historial de cambios de una persona (sql/76 lo guarda desde el
     entregable 5; sql/77 añade quién lo puso). */
  async function verHistorial(btn) {
    const caja = btn.parentElement.querySelector('.co-poll-history');
    if (!caja.hidden) { caja.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; }
    caja.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    caja.replaceChildren(el('div', 'co-poll-empty', 'Loading…'));
    const mia = _vez;
    let filas;
    try {
      filas = await window.api(`comm_poll_response_log?select=option_id,answered_at,by_admin,set_by`
        + `&link_id=eq.${encodeURIComponent(btn.dataset.link)}&order=id`);
    } catch (err) {
      if (mia !== _vez) return;
      caja.replaceChildren(el('div', 'co-poll-empty', 'Could not load the changes.'));
      return;
    }
    if (mia !== _vez) return;
    const etiqueta = new Map(_datos.opciones.map((o) => [o.id, o.label]));
    caja.replaceChildren(...(filas.length ? filas.map((f) => el('div', 'co-poll-history-row',
      `${textoHora(f.answered_at)} — ${f.option_id ? etiqueta.get(f.option_id) || '?' : 'No response'}`
      + (f.by_admin ? ` (${aMano(f)})` : ''))) : [el('div', 'co-poll-empty', 'No answers yet.')]));
  }

  /* ── CAMBIAR TÚ UNA RESPUESTA ───────────────────────────── */
  async function cambiar(btn) {
    const sel = btn.parentElement.querySelector('select.co-poll-change');
    const valor = sel ? sel.value : '';
    if (!valor || !_datos) return;
    const p = _datos.personas.find((x) => String(x.link_id) === sel.dataset.link);
    if (!p) return;
    const opcion = valor === 'none' ? null : _datos.opciones.find((o) => String(o.id) === valor);
    const destino = opcion ? opcion.label : 'No response';
    const ok = await window.confirmModal({
      title: `Mark ${nombre(p)} as "${destino}"?`,
      message: (opcion
        ? `${nombre(p)}'s answer will be "${destino}". It will show that you set it.`
        : `${nombre(p)}'s answer will be removed, and they will show as "No response".`)
        + (abierta(_datos.poll) ? ' They can still change it from their email until the deadline.' : ''),
      okLabel: 'Save',
      cancelLabel: 'Cancel',
      focusCancel: true,
    });
    if (!ok) { sel.value = ''; btn.disabled = true; return; }
    const { error } = await window.supabase.rpc('comm_poll_admin_set', {
      p_link_id: p.link_id, p_option_id: opcion ? opcion.id : null,
    });
    if (error) {
      console.error('[comms-results] no se pudo cambiar la respuesta:', error.message);
      window.toast('Could not save the answer. Try again in a moment.', true);
      return;
    }
    window.toast(`Saved: ${nombre(p)} → ${destino}.`);
    await cargar();
    window.commPollCambio?.();
  }

  /* ── CERRAR LA ENCUESTA ─────────────────────────────────── */
  async function cerrarEncuesta() {
    if (!_datos || !abierta(_datos.poll)) return;
    const ok = await window.confirmModal({
      title: 'Close this poll?',
      message: 'Players will no longer be able to answer or change their answer. '
             + 'You can still set answers yourself. This cannot be undone.',
      okLabel: 'Close poll',
      cancelLabel: 'Cancel',
      danger: true,
      focusCancel: true,
    });
    if (!ok) return;
    const { error } = await window.supabase.rpc('comm_poll_close', { p_poll_id: _datos.poll.id });
    if (error) {
      console.error('[comms-results] no se pudo cerrar la encuesta:', error.message);
      window.toast('Could not close the poll. Try again in a moment.', true);
      return;
    }
    window.toast('Poll closed. Players can no longer answer.');
    await cargar();
  }

  /* ── EL RECORDATORIO ────────────────────────────────────── */
  /* La llave de un recordatorio nuevo va atada al ÚLTIMO que existe
     ("después del recordatorio 12"), no a una cuenta: si otra
     administradora ya lo mandó, o si se pulsa dos veces, el servidor ve la
     misma llave y no manda otro. Para terminar uno a medias se usa SU
     llave guardada. */
  async function recordar() {
    if (!_datos || _recordando || !abierta(_datos.poll) || !_datos.recordatoriosOk) return;
    if (window.envioEnCurso?.()) return;
    const envio = _envio;
    const { poll, personas, recordatorios } = _datos;
    const faltan = personas.filter((p) => !p.resp).length;
    const ultimo = recordatorios[0] || null;
    const terminar = aMedias(ultimo);
    if (!faltan) return;
    const btn = $('co-poll-remind-btn');
    /* Apagado ANTES de preguntar: un segundo clic no abre otra pregunta. */
    _recordando = true;
    btn.disabled = true;
    const ok = await window.confirmModal(terminar ? {
      title: 'Finish the last reminder?',
      message: 'The last reminder did not reach everyone it was meant for. It will be sent only to those '
             + 'who did not get it — nobody receives it twice.',
      okLabel: 'Finish reminder',
      cancelLabel: 'Cancel',
      focusCancel: true,
    } : {
      title: 'Send reminder?',
      message: `This reminder will be emailed only to the ${faltan} player${faltan === 1 ? '' : 's'} `
             + `who ${faltan === 1 ? 'has' : 'have'} not responded. `
             + 'Players who already responded will not receive another email.',
      okLabel: 'Send reminder',
      cancelLabel: 'Cancel',
      focusCancel: true,
    });
    if (!ok || _envio !== envio) {
      _recordando = false;
      if (_envio === envio && _datos) pintarRecordatorio();
      return;
    }

    btn.textContent = terminar ? 'Finishing reminder…' : 'Sending reminder…';
    window.AdminState.emailInFlight = true;
    let r;
    try {
      r = await window.sendEmailServer({
        poll_id: poll.id,
        idempotency_key: terminar ? ultimo.communication.idempotency_key
          : `poll-reminder-${poll.id}-after-${ultimo ? ultimo.id : 0}`,
      }, 'comms-remind');
    } finally {
      window.AdminState.emailInFlight = false;
      _recordando = false;
      /* El texto y el estado del botón vuelven a ser los de lo que hay;
         cargar(), más abajo, los pone al día con el recordatorio nuevo. */
      if (_envio === envio && _datos) pintarRecordatorio();
    }

    if (!r.ok) {
      console.error('[comms-results] el recordatorio no salió:', r);
      window.toast(r.message, true);
      /* Puede que sí se creara (se cortó la red a la vuelta): History
         tiene que enseñarlo. */
      window.commHistMarcarCambio?.();
    } else {
      const d = r.data || {};
      const n = Number(d.reminded) || 0;
      if (!d.sent && !d.already_sent) {
        window.toast(`The reminder did not reach anyone: ${window.resumenEnvio(d)}.`
          + window.loQueFalto(d) + ' Open it in History to see why.', true);
      } else if (window.envioTerminado(d) && !d.unconfirmed) {
        window.toast(!d.sent && d.already_sent
          ? 'That reminder had already gone out. The results are now up to date.'
          : `${window.huboPerdidas(d) ? '' : '✅ '}Reminder sent to ${n} player${n === 1 ? '' : 's'} who had not answered.`
            + window.loQueFalto(d), window.huboPerdidas(d));
      } else {
        window.toast(window.motivoDelCorte(d)
          || `Reminder: ${window.resumenEnvio(d)}. Press "Finish the last reminder" to send the rest.`, true);
      }
      /* La lista de History se pone al día al cerrar esta ventana: el
         recordatorio sale allí como un envío más. */
      window.commHistMarcarCambio?.();
    }
    if (_envio === envio) await cargar();
  }

  /* ── EL ROSTER ──────────────────────────────────────────── */
  function gruposRoster() {
    const { opciones, personas } = _datos;
    const idDe = new Map(opciones.map((o) => [o.position, o.id]));
    return ROSTER.filter((g) => g.posicion === null || idDe.has(g.posicion)).map((g) => ({
      titulo: g.titulo,
      gente: g.posicion === null ? personas.filter((p) => !p.resp)
        : personas.filter((p) => p.resp && p.resp.option_id === idDe.get(g.posicion)),
    }));
  }

  function verRoster() {
    if (!_datos || _datos.poll.kind !== 'availability') return;
    $('co-poll-roster').hidden = !$('co-poll-roster').hidden;
    pintarRoster();
    if (!$('co-poll-roster').hidden) $('co-poll-roster').scrollIntoView({ block: 'nearest' });
  }

  function pintarRoster() {
    if (!_datos || $('co-poll-roster').hidden) return;
    const { poll } = _datos;
    $('co-roster-title').textContent = [_envio.meta.audience?.label, textoSesion(poll.session_date)]
      .filter(Boolean).join(' · ');
    const grupos = gruposRoster();
    /* Tres columnas en las nuevas (sin "Maybe"), cuatro en las antiguas. */
    $('co-roster-cols').classList.toggle('co-roster-cols-3', grupos.length === 3);
    $('co-roster-cols').replaceChildren(...grupos.map((g, i) => {
      const col = el('div', 'co-roster-col');
      const cab = el('div', 'co-roster-col-head');
      cab.append(el('span', 'co-roster-col-title', `${g.titulo} (${g.gente.length})`));
      const copiar = el('button', 'co-roster-copy', 'Copy');
      copiar.type = 'button';
      copiar.dataset.action = 'commPollCopy';
      copiar.dataset.i = String(i);
      copiar.setAttribute('aria-label', `Copy the ${g.titulo} names`);
      cab.append(copiar);
      const lista = el('ol', 'co-roster-list');
      g.gente.forEach((p) => lista.append(el('li', '', nombre(p))));
      if (!g.gente.length) lista.append(el('li', 'co-roster-none', '—'));
      col.append(cab, lista);
      return col;
    }));
  }

  async function copiar(btn) {
    const g = gruposRoster()[Number(btn.dataset.i)];
    if (!g) return;
    const texto = [`${g.titulo.toUpperCase()} (${g.gente.length})`, ...g.gente.map(nombre)].join('\n');
    try {
      await navigator.clipboard.writeText(texto);
      window.toast(`Copied ${g.gente.length} name${g.gente.length === 1 ? '' : 's'} (${g.titulo}).`);
    } catch (e) {
      window.toast('Could not copy. Select the names and copy them by hand.', true);
    }
  }

  /* El roster en PDF (§133, 4 dic). Antes "Print" usaba la impresión del
     navegador y Safari del iPad la frenaba ("blocked from automatically
     printing"). Ahora se baja un PDF —con el estilo de Export Standings—
     que se imprime igual desde la computadora o el iPad. */
  function pdfRoster() {
    if (!_datos || $('co-poll-roster').hidden) return;
    const jspdf = window.jspdf;
    if (!jspdf || !jspdf.jsPDF) { window.toast('Could not create the PDF. Reload the page and try again.', true); return; }
    try {
      const doc = new jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
      const PW = 215.9, PH = 279.4, ML = 20, CW = PW - 40;
      const AZUL = [23, 76, 204], LIMA = [198, 242, 33], OSCURO = [13, 31, 74], GRIS = [107, 122, 153], BLANCO = [255, 255, 255];
      const titulo = _envio.meta.audience?.label || 'Ladder';
      const sesion = textoSesion(_datos.poll.session_date);
      const hoy = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
      const ajustar = (texto, ancho, base) => {
        let t = base; doc.setFontSize(t);
        while (t > 6 && doc.getTextWidth(texto) > ancho) { t -= 0.25; doc.setFontSize(t); }
      };
      const pie = () => {
        doc.setFillColor(...AZUL); doc.rect(0, PH - 10, PW, 10, 'F');
        doc.setFillColor(...LIMA); doc.rect(0, PH - 10, PW, 0.8, 'F');
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...BLANCO);
        doc.text('Ferocia Sports Center  —  ferociasports.com', PW / 2, PH - 4, { align: 'center' });
      };
      const cabeza = (primera) => {
        const alto = primera ? 22 : 14;
        doc.setFillColor(...AZUL); doc.rect(0, 0, PW, alto, 'F');
        doc.setFillColor(...LIMA); doc.rect(0, alto, PW, primera ? 1.2 : 1, 'F');
        doc.setFont('helvetica', 'bold'); doc.setTextColor(...BLANCO);
        if (primera) {
          ajustar(titulo, CW, 11); doc.text(titulo, ML, 11);
          doc.setFontSize(8); doc.setTextColor(...LIMA);
          doc.text(`AVAILABILITY ROSTER${sesion ? ` · ${sesion.toUpperCase()}` : ''}`, ML, 18);
          doc.setFont('helvetica', 'normal'); doc.text(`Printed ${hoy}`, PW - ML, 18, { align: 'right' });
          return 30;
        }
        ajustar(titulo, CW * 0.7, 9); doc.text(titulo, ML, 9);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...LIMA);
        doc.text('(continued)', PW - ML, 9, { align: 'right' });
        return 20;
      };
      const FONDO = PH - 14, FILA = 6.2, COLS = 3, ANCHO = CW / COLS;
      let y = cabeza(true);
      gruposRoster().forEach((g) => {
        /* Cabecera del grupo + al menos una fila en la misma hoja. */
        if (y + 9 + FILA > FONDO) { pie(); doc.addPage(); y = cabeza(false); }
        const barra = (sigue) => {
          doc.setFillColor(...(g.titulo === 'Confirmed' ? AZUL : GRIS));
          doc.rect(ML, y, CW, 7, 'F');
          doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...BLANCO);
          doc.text(`${g.titulo.toUpperCase()} (${g.gente.length})${sigue ? ' — continued' : ''}`, ML + 3, y + 4.9);
          y += 9;
        };
        barra(false);
        if (!g.gente.length) {
          doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GRIS);
          doc.text('—', ML + 3, y + 4); y += FILA + 3; return;
        }
        /* Los nombres en 3 columnas, en orden de arriba abajo dentro de cada hoja. */
        let i = 0;
        while (i < g.gente.length) {
          const filas = Math.max(1, Math.floor((FONDO - y) / FILA));
          const tramo = g.gente.slice(i, i + filas * COLS);
          const alto = Math.ceil(tramo.length / COLS);
          tramo.forEach((p, k) => {
            const col = Math.floor(k / alto), fila = k % alto;
            const x = ML + col * ANCHO, yy = y + fila * FILA + 4;
            const n = `${i + k + 1}.`;
            doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...GRIS);
            doc.text(n, x + 7, yy, { align: 'right' });
            doc.setFont('helvetica', 'normal'); doc.setTextColor(...OSCURO);
            ajustar(nombre(p), ANCHO - 11, 9);
            doc.text(nombre(p), x + 9, yy);
          });
          i += tramo.length;
          y += alto * FILA + 3;
          if (i < g.gente.length) { pie(); doc.addPage(); y = cabeza(false); barra(true); }
        }
      });
      pie();
      const archivo = `${titulo}_Roster_${sesion || hoy}`.replace(/[\\/:*?"<>|]+/g, '').replace(/,?\s+/g, '_') + '.pdf';
      doc.save(archivo);
      window.toast(`Roster downloaded: ${archivo}`);
    } catch (e) {
      window.toast(`Could not create the PDF: ${e.message}`, true);
    }
  }

  window.commPollMostrar = mostrar;
  window.commPollOcultar = ocultar;

  /* Elegir otra respuesta sólo enciende su "Save". */
  document.getElementById('co-poll-groups')?.addEventListener('change', (e) => {
    const sel = e.target.closest('select.co-poll-change');
    if (sel) sel.parentElement.querySelector('.co-poll-save').disabled = !sel.value;
  });

  Object.assign(window.CLICK_HANDLERS, {
    commPollGroup:   (btn) => desplegar(btn),
    commPollSave:    (btn) => cambiar(btn),
    commPollHistory: (btn) => verHistorial(btn),
    commPollClose:   () => cerrarEncuesta(),
    commPollRemind:  () => recordar(),
    commPollRoster:  () => verRoster(),
    commPollCopy:    (btn) => copiar(btn),
    commPollPrint:   () => pdfRoster(),
  });
})();
