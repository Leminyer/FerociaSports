/* ============================================================
   FEROCIA SPORTS CENTER — ADMIN: LADDER MANAGEMENT & LADDER PLAYERS MODAL
   Depends on: config.js, db.js, admin-state.js, admin-ladder-selector.js
   Load order: admin-state.js -> admin-ladder-selector.js ->
               admin-ladder-management.js -> app.js

   Extracted from app.js's LADDER MANAGEMENT PAGE + LADDER PLAYERS MODAL
   sections — the ladders list/create/edit/delete admin page, and the
   modal for managing which players belong to a given ladder.

   lopTab / lpRowClick / lpToggleAllNew / lpSegClick were already
   window-scoped in the original code (called from inline HTML built by
   this same file) — kept as-is.
   ============================================================ */

(function () {
  'use strict';

  const AdminState = window.AdminState;

  /* ─── LADDER MANAGEMENT PAGE ───────────────────────────── */

  // ── Ladder ops page state ─────────────────────────────────────────────

  const LIBRARY_DAYS = 30;
  const isLibraryEligible = (l) => {
    if (l.status !== 'completed' || !l.completed_at) return false;
    const daysSince = (Date.now() - new Date(l.completed_at).getTime()) / 86400000;
    return daysSince >= LIBRARY_DAYS;
  };

  // Shared across the active-ladders view and the Library — moved out of
  // _renderLadderCards so both can reuse the exact same card layout.
  const _weekProgress = (l) => {
    if (!l.start_date || !l.end_date) return null;
    const start = new Date(l.start_date + 'T00:00:00');
    const end   = new Date(l.end_date   + 'T00:00:00');
    const now   = new Date();
    const total = Math.round((end - start) / 604800000);
    const done  = Math.max(0, Math.round((now - start) / 604800000));
    const pct   = Math.min(100, Math.round((done / (total || 1)) * 100));
    return { done: Math.min(done, total), total: total || 1, pct };
  };
  const _nextSessionStr = (l) => {
    if (!l.start_date) return null;
    const d = new Date(l.start_date + 'T00:00:00');
    const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    return `Next: ${days[d.getDay()]} session`;
  };
  const _calSVG  = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
  const _clkSVG  = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
  const _plrsSVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`;
  const _editSVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;
  const _closSVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="9" x2="15" y2="15"/><line x1="15" y1="9" x2="9" y2="15"/></svg>`;
  const _reopSVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`;
  const _trshSVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`;
  const _boltSVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--orange)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
  const _crwnSVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#4a5e00" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4a2 2 0 0 1-2-2V5h4"/><path d="M18 9h2a2 2 0 0 0 2-2V5h-4"/><path d="M12 17v4"/><path d="M8 21h8"/><path d="M6 9a6 6 0 0 0 12 0V3H6v6z"/></svg>`;
  const _trendSVG= `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>`;
  const _ovSVG   = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
  const _plrSVG  = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>`;
  const _sessSVG = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
  const _stndSVG = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="5"/><path d="M8.56 13.9l-1.56 6.1 5-3 5 3-1.56-6.1"/></svg>`;

  // The exact same rich card used for active ladders — with the same
  // tabs/stats/intelligence section — reused for Library too. Only the
  // Actions column differs: full management actions, or just "View
  // Details" when readOnly is true.
  const buildLadderCardHTML = (l, matchStats, playersByLadder, readOnly) => {
    const isActive  = l.status === 'active';
    const isClosed  = !isActive;
    const stats     = matchStats[l.id] || { games: 0, sessions: new Set(), pts: {}, names: {} };
    const players   = playersByLadder[l.id] ? playersByLadder[l.id].size : 0;
    const sessions  = stats.sessions.size;
    const games     = stats.games;
    const prog      = _weekProgress(l);
    const dateStr   = [
      l.start_date ? fmtDate(l.start_date) : null,
      l.end_date   ? fmtDate(l.end_date)   : null,
    ].filter(Boolean).join(' → ');

    const topPid = Object.keys(stats.pts).sort((a,b) => stats.pts[b] - stats.pts[a])[0];
    const topPts = topPid ? stats.pts[topPid] : 0;

    const monthAgo = new Date(); monthAgo.setDate(monthAgo.getDate() - 30);
    const recentSessions = [...stats.sessions].filter(d => new Date(d) >= monthAgo).length;

    const dis = readOnly ? '' : (isClosed ? 'disabled' : '');

    const actionsHTML = readOnly
      ? `<button type="button" data-action="viewLadderLibraryDetails" data-lid="${l.id}" style="width:100%;padding:9px 14px;border:1px solid var(--blue);border-radius:8px;background:white;color:var(--blue);font-size:12px;font-weight:700;cursor:pointer;font-family:'Inter',sans-serif;">${_ovSVG} View Details</button>`
      : `
        <button class="lop-btn" data-action="openLadderPlayers" data-lid="${l.id}" data-lname="${esc(l.name)}" ${dis}>${_plrsSVG} Manage Players</button>
        <button class="lop-btn" data-action="openEditLadder" data-lid="${l.id}" ${dis}>${_editSVG} Edit Ladder</button>
        <button class="lop-btn warn" data-action="toggleLadderStatus" data-lid="${l.id}" data-lstatus="${esc(l.status)}">${isActive ? _closSVG + ' Complete Ladder' : _reopSVG + ' Reopen Ladder'}</button>
        <button class="lop-btn danger" data-action="deleteLadder" data-lid="${l.id}" data-lname="${esc(l.name)}">${_trshSVG} Delete</button>`;

    return `<div class="lop-card" id="lop-card-${l.id}">
      <!-- Tabs at top -->
      <div class="lop-tabs">
        <button class="lop-tab active" onclick="lopTab(event,'${l.id}','overview')">${_ovSVG} Overview</button>
        ${readOnly ? '' : l.ladder_type === 'rotating_partner' ? `
          <button class="lop-tab" onclick="lopTab(event,'${l.id}','players')">${_plrSVG} Players</button>
          <button class="lop-tab" onclick="lopTab(event,'${l.id}','sessions')">${_sessSVG} Sessions</button>
          <button class="lop-tab" onclick="lopTab(event,'${l.id}','standings')">${_stndSVG} Standings</button>
        ` : ''}
      </div>
      <!-- Card body -->
      <div class="lop-body">
        <!-- LEFT -->
        <div class="lop-left">
          <div class="lop-name">${esc(l.name)}</div>
          <div style="margin-bottom:4px;">
            <span style="font-size:9px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;background:#e8f0ff;color:var(--blue);border:0.5px solid #c5d6f5;padding:2px 8px;border-radius:99px;">🔄 Rotating Partner</span>
          </div>
          <div class="lop-status-row">
            <span class="${isActive ? 'lop-active-pill' : 'lop-closed-pill'}">${isActive ? 'Season Active' : 'Completed'}</span>
            ${isActive && l.start_date ? `<span class="lop-next">${_clkSVG} ${_nextSessionStr(l) || 'Active'}</span>` : ''}
          </div>
          ${dateStr ? `<div class="lop-dates">${_calSVG} ${esc(dateStr)}</div>` : ''}
          <div class="lop-stats-row">
            <div><div class="lop-stat-val">${players}</div><div class="lop-stat-lbl">Players</div></div>
            <div><div class="lop-stat-val">${games}</div><div class="lop-stat-lbl">Games</div></div>
            <div><div class="lop-stat-val">${sessions}</div><div class="lop-stat-lbl">Sessions</div></div>
          </div>
          <div style="margin-top:8px;">
            <div class="lop-progress-lbl">
              <span>Season Progress</span>
              <span class="wk">${prog ? `Week ${prog.done} of ${prog.total}` : 'No dates set'}</span>
            </div>
            <div class="lop-bar"><div class="lop-fill" style="width:${prog ? prog.pct : 0}%;"></div></div>
          </div>
        </div>
        <!-- CENTER: Intelligence -->
        <div class="lop-center">
          <div class="lop-intel-title">Competitive Intelligence</div>
          <div class="lop-intel-item">
            <div class="lop-intel-icon" style="background:var(--orange-light);">${_boltSVG}</div>
            <div>
              <div class="lop-intel-text">${recentSessions} session${recentSessions !== 1 ? 's' : ''} this month</div>
              <div class="lop-intel-sub">${recentSessions > 0 ? 'Ladder is active' : 'No recent activity'}</div>
            </div>
          </div>
          <div class="lop-intel-item">
            <div class="lop-intel-icon" style="background:rgba(198,242,33,0.2);">${_crwnSVG}</div>
            <div>
              <div class="lop-intel-text">${topPts > 0 ? esc(stats.names[topPid] || 'Unknown') : 'No scores yet'}</div>
              <div class="lop-intel-sub">${topPts > 0 ? `+${topPts} pts · Season leader` : 'Record first session'}</div>
            </div>
          </div>
          <div class="lop-intel-item">
            <div class="lop-intel-icon" style="background:#d4f5ed;">${_trendSVG}</div>
            <div>
              <div class="lop-intel-text">${players} player${players !== 1 ? 's' : ''} enrolled</div>
              <div class="lop-intel-sub">${games} total games played</div>
            </div>
          </div>
        </div>
        <!-- RIGHT: Actions -->
        <div class="lop-right">
          <div class="lop-action-title">${readOnly ? 'Ladder Completed' : 'Actions'}</div>
          ${actionsHTML}
        </div>
      </div>
    </div>`;
  };

  // Fetches matches/ladder_players once for a given set of ladder ids,
  // returning the same matchStats/playersByLadder shape buildLadderCardHTML
  // expects. Shared by both the active view and the Library.
  const _fetchLadderCardStats = async (ladderIds) => {
    const matchStats = {}, playersByLadder = {};
    if (!ladderIds.length) return { matchStats, playersByLadder };
    const idList = ladderIds.join(',');
    try {
      const [matches, lp] = await Promise.all([
        api(`matches?ladder_id=in.(${idList})&select=id,ladder_id,player_id,score_for,session_date,points_earned,court_group,game_number,players(first_name,last_name)&order=session_date.desc`)
          .then((window.CoachMode ? window.CoachMode.conJugadores.bind(window.CoachMode) : (x) => x)).catch(() => []),   // 160: nombres para el coach
        api(`ladder_players?ladder_id=in.(${idList})&select=ladder_id,player_id`).catch(() => []),
      ]);
      window.dedupeMatches(matches).forEach(m => {
        if (!matchStats[m.ladder_id]) matchStats[m.ladder_id] = { games: 0, sessions: new Set(), pts: {}, names: {} };
        const s = matchStats[m.ladder_id];
        s.games++;
        if (m.session_date) s.sessions.add(m.session_date);
        if (m.score_for !== null && m.points_earned) s.pts[m.player_id] = (s.pts[m.player_id] || 0) + m.points_earned;
        if (m.players && m.player_id) s.names[m.player_id] = `${m.players.first_name} ${m.players.last_name}`;
      });
      lp.forEach(row => {
        playersByLadder[row.ladder_id] = (playersByLadder[row.ladder_id] || new Set()).add(row.player_id);
      });
    } catch (_) {}
    return { matchStats, playersByLadder };
  };

  const _renderLadderCards = async () => {
    const el = document.getElementById('ladders-list');
    if (!el) return;

    // Main view: active + recently-completed ladders. Anything that's
    // aged into the Library (completed 30+ days ago) is hidden here —
    // it only shows in the Library tab now.
    let filtered = AdminState.allLadders.filter(l => !isLibraryEligible(l));

    if (!filtered.length) {
      el.innerHTML = `<div class="empty" style="padding:20px;text-align:center;background:white;border-radius:10px;">No ladders found.</div>`;
      return;
    }

    let pendingAll = [];
    const { matchStats, playersByLadder } = await _fetchLadderCardStats(filtered.map(l => l.id));
    try {
      pendingAll = await api('matches?score_for=is.null&default_no_show=is.false&select=ladder_id').catch(() => []);
    } catch (_) {}

    // Compute pending per ladder
    const pendingByLadder = {};
    pendingAll.forEach(m => {
      pendingByLadder[m.ladder_id] = (pendingByLadder[m.ladder_id] || 0) + 1;
    });

    el.innerHTML = filtered.map(l => buildLadderCardHTML(l, matchStats, playersByLadder, false)).join('');
  };


  // Quick access tab handler
  window.lopTab = async (e, ladderId, tab) => {
    // Update tab styles for this card
    const card = document.getElementById(`lop-card-${ladderId}`);
    if (!card) return;
    card.querySelectorAll('.lop-tab').forEach(t => t.classList.remove('active'));
    e.currentTarget.classList.add('active');

    if (tab === 'overview') return; // already showing overview inline

    // Set this ladder as the current one and select it in the sidebar dropdown
    const ladder = AdminState.allLadders.find(l => String(l.id) === String(ladderId));
    if (!ladder) return;
    AdminState.currentLadder = ladder;
    const sel = document.getElementById('ladder-selector');
    if (sel) sel.value = ladderId;
    window.updateLadderBanner();
    await window.loadLadderPlayers(); // ensure AdminState.ladderPlayers is populated

    // Rotating Partner tabs
    if (tab === 'players') {
      window.showPage('ladder', document.getElementById('sb-standings'));
      await window.loadLadder();
    } else if (tab === 'sessions') {
      window.showPage('sessions', document.getElementById('sb-sessions'));
    } else if (tab === 'standings') {
      window.showPage('ladder', document.getElementById('sb-standings'));
      await window.loadLadder();
    }
  };

  const loadLaddersPage = async () => {
    // Always reset to the main "Ladders" tab on page entry — otherwise
    // navigating away (e.g. Library's "View Details" → Standings) and
    // back leaves the page stuck showing Library.
    document.getElementById('lop-tab-active')?.classList.add('pp-tab-on');
    document.getElementById('lop-tab-library')?.classList.remove('pp-tab-on');
    const activeContent = document.getElementById('lop-tab-content-active');
    const libraryContent = document.getElementById('lop-tab-content-library');
    if (activeContent) activeContent.style.display = '';
    if (libraryContent) libraryContent.style.display = 'none';

    try {
      const [ladders, _llpRows, pending] = await Promise.all([
        api('ladders?select=*&order=id.desc'),
        api('ladder_players?select=ladder_id,player_id').catch(() => []),
        api('matches?score_for=is.null&default_no_show=is.false&select=ladder_id').catch(() => []),
      ]);
      AdminState.allLadders = ladders;

      // Stat cards — "Completed Ladders" is every ladder with
      // status='completed', regardless of how long ago (no date
      // filtering here, per the founder — that's only for the
      // Library visibility rule, not this count).
      const active    = ladders.filter(l => l.status === 'active').length;
      const completed = ladders.filter(l => l.status === 'completed').length;
      // Unique players in active ladders
      const activeLadderIds = new Set(ladders.filter(l => l.status === 'active').map(l => l.id));
      const activePlayers   = new Set(_llpRows.filter(lp => activeLadderIds.has(lp.ladder_id)).map(lp => lp.player_id)).size;
      const pendingCount    = pending.length;

      const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
      setEl('lop-active',  active);
      setEl('lop-closed',  completed);
      setEl('lop-players', activePlayers);
      setEl('lop-pending', pendingCount || '—');

    } catch (e) {
      document.getElementById('ladders-list').innerHTML =
        `<div class="empty">Error: ${esc(e.message)}</div>`;
      return;
    }

    await _renderLadderCards();
  };

  const createLadder = async (e) => {
    e.preventDefault();
    const name       = document.getElementById('new-ladder-name').value.trim();
    const start      = document.getElementById('new-ladder-start').value || null;
    const end        = document.getElementById('new-ladder-end').value   || null;
    const ladderType = document.getElementById('new-ladder-type')?.value || 'rotating_partner';
    if (!name) {
      toast('Please enter a ladder name.', true);
      return;
    }
    try {
      await api('ladders', 'POST', { name, status: 'active', start_date: start, end_date: end, ladder_type: ladderType });
      toast(`Ladder "${name}" created!`);
      document.getElementById('create-ladder-form').reset();
      await window.loadLadderSelector();
      await loadLaddersPage();
    } catch (err) {
      toast(`Error: ${err.message}`, true);
    }
  };

  const toggleLadderStatus = async (id, current) => {
    const newStatus = current === 'active' ? 'completed' : 'active';
    const body = { status: newStatus, completed_at: newStatus === 'completed' ? new Date().toISOString() : null };
    try {
      await api(`ladders?id=eq.${id}`, 'PATCH', body);
      toast(`Ladder ${newStatus === 'completed' ? 'marked completed' : 'reopened'}!`);
      await window.loadLadderSelector();
      loadLaddersPage();
    } catch (e) {
      toast(`Error: ${e.message}`, true);
    }
  };

  const openEditLadder = (id) => {
    const l = AdminState.allLadders.find((x) => x.id === id);
    if (!l) return;
    document.getElementById('edit-ladder-id').value    = l.id;
    document.getElementById('edit-ladder-name').value  = l.name;
    document.getElementById('edit-ladder-start').value = l.start_date || '';
    document.getElementById('edit-ladder-end').value   = l.end_date   || '';
    // Show ladder type as read-only badge
    const typeEl  = document.getElementById('edit-ladder-type');
    const badgeEl = document.getElementById('edit-ladder-type-badge');
    const typeLabel = '🔄 Rotating Partner Ladder';
    if (typeEl)  typeEl.value       = l.ladder_type || 'rotating_partner';
    if (badgeEl) badgeEl.textContent = typeLabel;
    const modal = document.getElementById('edit-ladder-modal');
    if (modal) { modal.style.display = 'flex'; document.body.style.overflow = 'hidden'; }
  };

  const closeEditLadderModal = () => {
    const modal = document.getElementById('edit-ladder-modal');
    if (modal) { modal.style.display = 'none'; document.body.style.overflow = ''; }
  };

  const saveEditLadder = async (e) => {
    e.preventDefault();
    const id = document.getElementById('edit-ladder-id').value;
    const body = {
      name:       document.getElementById('edit-ladder-name').value.trim(),
      start_date: document.getElementById('edit-ladder-start').value || null,
      end_date:   document.getElementById('edit-ladder-end').value   || null,
    };
    try {
      await api(`ladders?id=eq.${id}`, 'PATCH', body);
      toast('Ladder updated successfully!');
      closeEditLadderModal();
      await window.loadLadderSelector();
      loadLaddersPage();
    } catch (err) {
      toast(`Error: ${err.message}`, true);
    }
  };

  const deleteLadder = async (id, name) => {
    const ok = await confirmModal({
      title: 'Delete ladder?',
      message: `Delete ladder "${name}"? This will also delete all sessions and match records linked to it. This cannot be undone.`,
      okLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      // Bulk deletes — one call each table instead of N per ID
      await api(`matches?ladder_id=eq.${id}`, 'DELETE');
      await api(`ladder_players?ladder_id=eq.${id}`, 'DELETE');
      await api(`ladders?id=eq.${id}`, 'DELETE');
      if (AdminState.currentLadder && AdminState.currentLadder.id === id) {
        AdminState.currentLadder = null;
      }
      toast(`Ladder "${name}" deleted.`);
      await window.loadLadderSelector();
      loadLaddersPage();
      window.updateLadderBanner();
    } catch (e) {
      toast(`Error: ${e.message}`, true);
    }
  };

  /* ─── LADDER PLAYERS MODAL ─────────────────────────────── */

  const openLadderPlayers = async (ladderId, ladderName) => {
    AdminState.modalLadderId = ladderId;
    const modal = document.getElementById('lp-modal');
    if (modal) { modal.style.display = 'flex'; document.body.style.overflow = 'hidden'; }
    const searchEl = document.getElementById('lp-search');
    // Reset gender filter to 'all' on open
    AdminState.lpGenderFilter = 'all';
    pintarFiltroGenero('all');
    /* 165: la búsqueda la atiende app.js (evento "input" → lpApplyFilters),
       que tiene en cuenta también el filtro por género. */
    if (searchEl) searchEl.value = '';
    /* 166: nunca mostrar (ni guardar) la lista de la escalera anterior.
       Se vacía, Save queda bloqueado y sólo vale la carga de ESTA apertura. */
    const turno = ++lpTurno;
    lpListaLista(false);
    const listEl = document.getElementById('lp-enrolled');
    if (listEl) {
      listEl.innerHTML = '<div class="loading">Loading...</div>';
      delete listEl.dataset.enrolledIds;
      delete listEl.dataset.ladderId;
    }
    const summaryEl = document.getElementById('lp-summary-text');
    if (summaryEl) summaryEl.textContent = 'Loading...';
    try {
      await refreshLadderPlayersModal(turno);
    } catch (e) {
      if (turno !== lpTurno) return;
      if (listEl) listEl.innerHTML = '<div class="empty">Could not load the players. Close and try again.</div>';
      if (summaryEl) summaryEl.textContent = '—';
      toast(`Error: ${e.message}`, true);
    }
  };

  /* 166: turno de carga y botón Save. */
  let lpTurno = 0;
  const lpListaLista = (lista) => {
    const btn = document.getElementById('lp-save-btn');
    if (!btn) return;
    btn.disabled = !lista;
    btn.style.opacity = lista ? '' : '0.5';
    btn.style.cursor  = lista ? '' : 'not-allowed';
  };

  /* ─── 165: FILTRO POR GÉNERO (All / Male / Female) ─────────────────
     Vivía sólo en admin-ftc-teams.js, que el panel no cargaba: los
     botones daban error. Ahora el filtro y la búsqueda van juntos:
     se ven las filas que coinciden con el nombre Y con el género. */
  const pintarFiltroGenero = (gender) => {
    ['all', 'male', 'female'].forEach((g) => {
      const btn = document.getElementById(`lp-filter-${g}`);
      if (!btn) return;
      const active = g === gender;
      btn.style.background  = active ? 'var(--blue)' : 'white';
      btn.style.borderColor = active ? 'var(--blue)' : 'var(--divider-color)';
      btn.style.color       = active ? 'white' : 'var(--text-muted)';
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };

  /* 165: "Select All" sólo toca las filas que se ven. Con el filtro en
     "Female", quitar la marca a todos no debe sacar de la escalera a los
     hombres que están escondidos. Sin filtro se ven todas: igual que antes. */
  const filasVisibles = () => [...document.querySelectorAll('#lp-enrolled .lp-player-row-new')]
    .filter((row) => row.style.display !== 'none');

  const CHECK_SVG = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

  window.lpApplyFilters = () => {
    const q = (document.getElementById('lp-search')?.value || '').trim().toLowerCase();
    const g = AdminState.lpGenderFilter || 'all';
    document.querySelectorAll('#lp-enrolled .lp-player-row-new').forEach((row) => {
      const nameMatch   = (row.dataset.name || '').includes(q);
      const genderMatch = g === 'all' || row.dataset.gender === g;
      row.style.display = (nameMatch && genderMatch) ? '' : 'none';
    });
    // La casilla "Select All" refleja sólo a los que se ven
    const box = document.getElementById('lp-cb-all-box');
    if (box) {
      const vis = filasVisibles();
      const todos = vis.length > 0 && vis.every((r) => r.classList.contains('lp-selected'));
      box.classList.toggle('lp-cb-checked', todos);
      box.innerHTML = todos ? CHECK_SVG : '';
    }
  };

  window.lpGenderFilter = (gender) => {
    AdminState.lpGenderFilter = ['male', 'female'].includes(gender) ? gender : 'all';
    pintarFiltroGenero(AdminState.lpGenderFilter);
    window.lpApplyFilters();
  };

  // Avatar color from name
  const _lpAvColor = (name) => {
    const colors = ['var(--blue)','var(--teal)','var(--orange)','#7c3aed','#0891b2','#d97706','#16a34a','#db2777'];
    let h = 0;
    for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
    return colors[Math.abs(h) % colors.length];
  };

  const refreshLadderPlayersModal = async (turno = lpTurno) => {
    const ladderId = AdminState.modalLadderId;
    const [allP, enrolled] = await Promise.all([
      (window.CoachMode ? window.CoachMode.jugadores('first_name') : api('players?select=*&order=first_name')),   // 160: el coach, sólo los suyos
      api(`ladder_players?select=ladder_id,player_id,status&ladder_id=eq.${ladderId}`),
    ]);
    AdminState.allPlayers = allP;
    const enrolledIds  = enrolled.map((r) => Number(r.player_id));
    /* Inactive players are hidden so they can't be ADDED, but anyone already
       enrolled is always listed, even if inactive. Hiding them made Save read
       them as unticked and silently remove them from the ladder. */
    const listedPlayers = AdminState.allPlayers.filter((p) =>
      p.status !== 'inactive' || enrolledIds.includes(Number(p.id)));
    const subCount     = enrolled.filter(r => r.status === 'sub').length;

    // Bulk-fetch which of these players have negative notes (warning/
    // incident/suspension) — one call for the whole list, not one per
    // row, so we can show a warning icon proactively next to the name.
    let flaggedIds = new Set();
    // 160: las notas internas son sólo de la administradora (el coach no las pide).
    if (!(window.CoachMode && window.CoachMode.esCoach())) try {
      const { data } = await supabase.rpc('get_players_note_alerts', { p_player_ids: listedPlayers.map((p) => p.id) });
      flaggedIds = new Set((data || []).filter((r) => r.has_any_flag).map((r) => r.player_id));
    } catch (e) { console.warn('[note alerts] bulk fetch failed:', e.message); }

    // 166: si mientras cargaba se abrió otra escalera, esta respuesta ya no vale
    if (turno !== lpTurno || ladderId !== AdminState.modalLadderId) return;
    const listEl = document.getElementById('lp-enrolled');
    listEl.dataset.enrolledIds = enrolledIds.join(',');
    listEl.dataset.ladderId = String(ladderId);

    // Update summary pill
    const summaryEl = document.getElementById('lp-summary-text');
    if (summaryEl) summaryEl.textContent = `${enrolledIds.length} enrolled • ${subCount} subs`;

    // Select-all row
    const allChecked = listedPlayers.every((p) => enrolledIds.includes(Number(p.id)));
    const checkSVG = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

    const headerHtml = `<div class="lp-select-all-row">
      <div class="lp-cb-box ${allChecked ? 'lp-cb-checked' : ''}" id="lp-cb-all-box" onclick="lpToggleAllNew(this)" style="cursor:pointer;">
        ${allChecked ? checkSVG : ''}
      </div>
      <span style="font-size:10px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;color:var(--blue);cursor:pointer;flex:1;" onclick="lpToggleAllNew(document.getElementById('lp-cb-all-box'))">Select All</span>
      <span style="font-size:11px;font-weight:700;color:var(--text-muted);">${enrolledIds.length} of ${listedPlayers.length} enrolled</span>
    </div>`;

    const rowsHtml = listedPlayers.map((p) => {
      const isEnrolled   = enrolledIds.includes(Number(p.id));
      const enrolledRow  = enrolled.find((r) => Number(r.player_id) === Number(p.id));
      const ladderStatus = enrolledRow?.status || 'active';
      const fullName     = `${p.first_name} ${p.last_name}`;
      const initials     = `${p.first_name?.[0] || ''}${p.last_name?.[0] || ''}`.toUpperCase();
      const avColor      = _lpAvColor(fullName);
      const checkSVG     = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

      const segToggle = isEnrolled ? `
        <div class="lp-seg" data-pid="${p.id}">
          <button type="button" class="lp-seg-btn ${ladderStatus === 'active' ? 'lp-seg-active' : ''}"
            onclick="lpSegClick(this,'active',${p.id})">Active</button>
          <button type="button" class="lp-seg-btn ${ladderStatus === 'sub' ? 'lp-seg-sub' : ''}"
            onclick="lpSegClick(this,'sub',${p.id})">Sub</button>
        </div>` : '';

      const gender = (p.gender || '').toLowerCase(); // 'male' or 'female'
      const flagIcon = flaggedIds.has(p.id)
        ? `<span title="This player has warning/incident/suspension notes on file" style="display:inline-flex;margin-left:6px;flex-shrink:0;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--orange)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></span>`
        : '';
      const inactiveTag = p.status === 'inactive'
        ? '<span class="pill pill-inactive lp-inactive-tag">Inactive</span>'
        : '';
      return `<div class="lp-player-row-new ${isEnrolled ? 'lp-selected' : ''}"
          data-name="${esc(fullName.toLowerCase())}" data-pid="${p.id}" data-gender="${esc(gender)}"
          onclick="lpRowClick(event,${p.id})">
        <div class="lp-cb-box ${isEnrolled ? 'lp-cb-checked' : ''}" data-pid="${p.id}" style="pointer-events:none;">
          ${isEnrolled ? checkSVG : ''}
        </div>
        <div class="lp-av" style="background:${avColor};">${esc(initials)}</div>
        <div class="lp-pname ${isEnrolled ? '' : 'lp-unenrolled'}" style="display:flex;align-items:center;flex:1;">${esc(fullName)}${inactiveTag}${flagIcon}</div>
        ${segToggle}
      </div>`;
    }).join('');

    listEl.innerHTML = headerHtml + rowsHtml;
    window.lpApplyFilters();   // 165: la búsqueda y el género siguen puestos al redibujar
    lpListaLista(true);        // 166: ya se puede guardar
  };

  // Toggle single row on click (but not if clicking seg button)
  window.lpRowClick = async (e, pid) => {
    if (e.target.closest('.lp-seg')) return; // ignore seg clicks
    const row = e.currentTarget;
    const cb  = row.querySelector('.lp-cb-box');
    const isChecked = cb.classList.contains('lp-cb-checked');
    const checkSVG  = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    if (isChecked) {
      cb.classList.remove('lp-cb-checked');
      cb.innerHTML = '';
      row.classList.remove('lp-selected');
      // Remove seg toggle
      const seg = row.querySelector('.lp-seg');
      if (seg) seg.remove();
    } else {
      cb.classList.add('lp-cb-checked');
      cb.innerHTML = checkSVG;
      row.classList.add('lp-selected');
      // Add seg toggle (default active)
      const pname = row.querySelector('.lp-pname');
      if (pname) pname.classList.remove('lp-unenrolled');
      const seg = document.createElement('div');
      seg.className = 'lp-seg';
      seg.dataset.pid = pid;
      seg.innerHTML = `<button type="button" class="lp-seg-btn lp-seg-active" onclick="lpSegClick(this,'active',${pid})">Active</button><button type="button" class="lp-seg-btn" onclick="lpSegClick(this,'sub',${pid})">Sub</button>`;
      row.appendChild(seg);

      // Warn if this player has negative internal notes (warning/incident/
      // suspension) — uses the same lightweight RPC built for exactly
      // this purpose when we did the Admin tab's Internal Notes work.
      if (!(window.CoachMode && window.CoachMode.esCoach())) try {   // 160: sólo la administradora
        const { data } = await supabase.rpc('get_player_note_alerts', { p_player_id: pid });
        const alert = data?.[0];
        if (alert?.has_any_flag) {
          const name = row.querySelector('.lp-pname')?.textContent || 'This player';
          const parts = [];
          if (alert.suspension_count > 0) parts.push(`${alert.suspension_count} suspension${alert.suspension_count > 1 ? 's' : ''}`);
          if (alert.incident_count > 0) parts.push(`${alert.incident_count} incident${alert.incident_count > 1 ? 's' : ''}`);
          if (alert.warning_count > 0) parts.push(`${alert.warning_count} warning${alert.warning_count > 1 ? 's' : ''}`);
          toast(`⚠️ ${name} has ${parts.join(', ')} on file — check their Admin tab before proceeding.`, true, 8000);
        }
      } catch (err) { /* best-effort — never block enrollment over a notes-check failure */ }
    }
  };

  // Toggle All
  window.lpToggleAllNew = (boxEl) => {
    const isChecked = boxEl.classList.contains('lp-cb-checked');
    const checkSVG  = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    if (isChecked) {
      // Deselect all
      boxEl.classList.remove('lp-cb-checked');
      boxEl.innerHTML = '';
      filasVisibles().forEach(row => {
        row.classList.remove('lp-selected');
        const cb = row.querySelector('.lp-cb-box');
        if (cb) { cb.classList.remove('lp-cb-checked'); cb.innerHTML = ''; }
        const seg = row.querySelector('.lp-seg');
        if (seg) seg.remove();
        const pname = row.querySelector('.lp-pname');
        if (pname) pname.classList.add('lp-unenrolled');
      });
    } else {
      // Select all
      boxEl.classList.add('lp-cb-checked');
      boxEl.innerHTML = checkSVG;
      filasVisibles().forEach(row => {
        const pid = row.dataset.pid;
        if (!row.classList.contains('lp-selected')) {
          row.classList.add('lp-selected');
          const cb = row.querySelector('.lp-cb-box');
          if (cb) { cb.classList.add('lp-cb-checked'); cb.innerHTML = checkSVG; }
          const pname = row.querySelector('.lp-pname');
          if (pname) pname.classList.remove('lp-unenrolled');
          if (!row.querySelector('.lp-seg')) {
            const seg = document.createElement('div');
            seg.className = 'lp-seg';
            seg.dataset.pid = pid;
            seg.innerHTML = `<button type="button" class="lp-seg-btn lp-seg-active" onclick="lpSegClick(this,'active',${pid})">Active</button><button type="button" class="lp-seg-btn" onclick="lpSegClick(this,'sub',${pid})">Sub</button>`;
            row.appendChild(seg);
          }
        }
      });
    }
  };

  // Segmented status pill click
  window.lpSegClick = (btn, newStatus, pid) => {
    // UI only — no DB save. Status is saved when Update Participants is clicked.
    const seg = btn.closest('.lp-seg');
    if (!seg) return;
    seg.querySelectorAll('.lp-seg-btn').forEach(b => {
      b.classList.remove('lp-seg-active', 'lp-seg-sub');
    });
    btn.classList.add(newStatus === 'active' ? 'lp-seg-active' : 'lp-seg-sub');
  };;

  const lpChangeStatus = async (sel) => { /* now handled by lpSegClick */ };

  const lpSaveChanges = async () => {
    const listEl = document.getElementById('lp-enrolled');
    // 166: sólo se guarda la lista que es de ESTA escalera y ya terminó de cargar
    if (!listEl || listEl.dataset.ladderId !== String(AdminState.modalLadderId)) {
      toast('The player list is still loading. Try again in a moment.', true);
      return;
    }
    const lid = parseInt(AdminState.modalLadderId, 10);   // 166: la misma escalera hasta el final
    const turnoSave = lpTurno;                              // 166: para saber si se abrió otra vez
    const prevEnrolledIds = (listEl.dataset.enrolledIds || '')
      .split(',').filter(Boolean).map(Number);

    // Read currently selected rows (new UI — use lp-selected class)
    const rows = [...document.querySelectorAll('.lp-player-row-new')];
    const listedIds = rows.map(row => parseInt(row.dataset.pid, 10)).filter(Boolean);
    const nowCheckedIds = rows.filter(row => row.classList.contains('lp-selected'))
      .map(row => parseInt(row.dataset.pid, 10)).filter(Boolean);

    const toAdd    = nowCheckedIds.filter(id => !prevEnrolledIds.includes(id));
    // Only someone whose row was on screen and got unticked is removed.
    // An enrolled player with no row is never touched, whatever the reason.
    const toRemove = prevEnrolledIds.filter(id => listedIds.includes(id) && !nowCheckedIds.includes(id));

    // Still proceed even if only status changed (no enrollment changes)
    // Only bail if nothing at all is selected
    if (!nowCheckedIds.length && !prevEnrolledIds.length) {
      toast('No participants selected.');
      return;
    }
    const saveBtn = document.getElementById('lp-save-btn');
    const origHTML = saveBtn?.innerHTML;
    if (saveBtn) { saveBtn.disabled = true; saveBtn.innerHTML = 'Saving...'; }

    // Helper: read seg pill status from row
    const leerSeg = (pid) => {
      const row = document.querySelector(`.lp-player-row-new[data-pid="${pid}"]`);
      if (!row) return 'active';
      return row.querySelector('.lp-seg-btn.lp-seg-sub') ? 'sub' : 'active';
    };
    /* 166: Active/Sub se leen TODOS ahora, antes de esperar a la base. Si
       mientras guarda se cierra y se abre otra vez la ventana, la pantalla
       cambia; lo que se guarda no. */
    const estadoDe = new Map(nowCheckedIds.map((pid) => [pid, leerSeg(pid)]));
    const getSegStatus = (pid) => estadoDe.get(pid) || 'active';

    try {
      // 1. Add newly enrolled players with their chosen status
      if (toAdd.length) {
        await api('ladder_players', 'POST',
          toAdd.map(pid => ({
            ladder_id: lid,
            player_id: pid,
            status:    getSegStatus(pid),
          }))
        );
      }

      // 2. Remove de-enrolled players
      if (toRemove.length) {
        await api(
          `ladder_players?ladder_id=eq.${lid}&player_id=in.(${toRemove.join(',')})`,
          'DELETE'
        );
      }

      // 3. Update status for players that stayed enrolled but changed status
      const stayedIds = nowCheckedIds.filter(id => prevEnrolledIds.includes(id));
      const statusUpdates = stayedIds.map(pid => ({
        pid,
        status: getSegStatus(pid),
      }));
      for (const { pid, status } of statusUpdates) {
        await api(
          `ladder_players?ladder_id=eq.${lid}&player_id=eq.${pid}`,
          'PATCH',
          { status }
        );
      }

      const changes = toAdd.length + toRemove.length;
      toast(changes > 0
        ? `Participants updated! ${toAdd.length} added, ${toRemove.length} removed.`
        : 'Participant statuses saved successfully.'
      );
      await window.loadLadderPlayers();
      // 166: si mientras guardaba se abrió la ventana otra vez, no cerrarla
      if (turnoSave === lpTurno) closeLpModal();
    } catch (e) {
      toast(`Error: ${e.message}`, true);
    } finally {
      if (saveBtn) {
        saveBtn.innerHTML = origHTML;
        // 166: si la ventana se volvió a abrir, el botón lo maneja esa carga
        if (turnoSave === lpTurno) saveBtn.disabled = false;
      }
    }
  };

  const lpToggleAll = (btn) => { /* replaced by lpToggleAllNew */ };

  const closeLpModal = () => {
    const modal = document.getElementById('lp-modal');
    if (modal) { modal.style.display = 'none'; document.body.style.overflow = ''; }
  };


  // Own these two forms' submit listeners directly (DOM is already parsed
  // by the time this script runs, same as every other listener).
  document.getElementById('create-ladder-form')?.addEventListener('submit', window.FerociaBoton ? window.FerociaBoton.formulario(createLadder) : createLadder);
  document.querySelector('#edit-ladder-modal form')?.addEventListener('submit', window.FerociaBoton ? window.FerociaBoton.formulario(saveEditLadder) : saveEditLadder);

  // ── Ladder Library ───────────────────────────────────────────────────
  // Read-only historical view — ladders completed 30+ days ago. Reuses
  // AdminState.allLadders (already fetched by loadLaddersPage) rather
  // than a separate query.
  let _lopLibPage = 1;
  const LIB_PAGE_SIZE = 20;

  const lopShowTab = (btn) => {
    const tab = btn.dataset.loptab;
    document.getElementById('lop-tab-active').classList.toggle('pp-tab-on', tab === 'active');
    document.getElementById('lop-tab-library').classList.toggle('pp-tab-on', tab === 'library');
    document.getElementById('lop-tab-content-active').style.display = tab === 'active' ? '' : 'none';
    document.getElementById('lop-tab-content-library').style.display = tab === 'library' ? '' : 'none';
    if (tab === 'library') renderLadderLibrary();
  };

  const renderLadderLibrary = async () => {
    const libLadders = (AdminState.allLadders || []).filter(isLibraryEligible);

    // Year filter options (derived from start_date, the season's year)
    const yearSel = document.getElementById('lop-lib-year');
    if (yearSel && yearSel.options.length <= 1) {
      const years = [...new Set(libLadders.map((l) => (l.start_date || l.completed_at || '').slice(0, 4)).filter(Boolean))].sort().reverse();
      years.forEach((y) => { const opt = document.createElement('option'); opt.value = y; opt.textContent = y; yearSel.appendChild(opt); });
      yearSel.addEventListener('change', () => { _lopLibPage = 1; renderLadderLibrary(); });
    }
    const searchEl = document.getElementById('lop-lib-search');
    if (searchEl && !searchEl._wired) {
      searchEl._wired = true;
      searchEl.addEventListener('input', () => { _lopLibPage = 1; renderLadderLibrary(); });
    }

    const query = (searchEl?.value || '').trim().toLowerCase();
    const yearFilter = yearSel?.value || 'all';
    let filtered = libLadders.filter((l) => {
      if (query && !l.name.toLowerCase().includes(query)) return false;
      if (yearFilter !== 'all' && (l.start_date || l.completed_at || '').slice(0, 4) !== yearFilter) return false;
      return true;
    });
    filtered.sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at));

    const listEl = document.getElementById('lop-library-list');
    const pagEl = document.getElementById('lop-library-pagination');
    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty" style="padding:20px;text-align:center;background:white;border-radius:10px;">No completed ladders found.</div>';
      pagEl.innerHTML = '';
      return;
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / LIB_PAGE_SIZE));
    _lopLibPage = Math.min(_lopLibPage, totalPages);
    const pageItems = filtered.slice((_lopLibPage - 1) * LIB_PAGE_SIZE, _lopLibPage * LIB_PAGE_SIZE);

    listEl.innerHTML = '<div class="loading">Loading...</div>';
    // Only fetch stats for the ladders actually shown on this page —
    // no need to pull data for all 187 library ladders at once.
    const { matchStats, playersByLadder } = await _fetchLadderCardStats(pageItems.map((l) => l.id));

    // Group the current page by year
    const byYear = {};
    pageItems.forEach((l) => {
      const y = (l.start_date || l.completed_at || '').slice(0, 4) || 'Unknown';
      (byYear[y] = byYear[y] || []).push(l);
    });
    listEl.innerHTML = Object.keys(byYear).sort().reverse().map((y) => `
      <div style="font-size:11px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;color:var(--text-muted);margin:16px 0 8px;">${y}</div>
      ${byYear[y].map((l) => buildLadderCardHTML(l, matchStats, playersByLadder, true)).join('')}
    `).join('');

    const from = (_lopLibPage - 1) * LIB_PAGE_SIZE + 1;
    const to = Math.min(_lopLibPage * LIB_PAGE_SIZE, filtered.length);
    pagEl.innerHTML = `
      <span>Showing ${from}–${to} of ${filtered.length}</span>
      <div style="display:flex;gap:8px;">
        <button type="button" data-action="lopLibPrevPage" ${_lopLibPage <= 1 ? 'disabled' : ''} style="padding:6px 14px;border:1px solid var(--divider-color);border-radius:99px;background:white;color:${_lopLibPage <= 1 ? '#c5d0e8' : 'var(--text)'};font-size:11px;font-weight:700;cursor:${_lopLibPage <= 1 ? 'default' : 'pointer'};">Previous</button>
        <button type="button" data-action="lopLibNextPage" ${_lopLibPage >= totalPages ? 'disabled' : ''} style="padding:6px 14px;border:1px solid var(--divider-color);border-radius:99px;background:white;color:${_lopLibPage >= totalPages ? '#c5d0e8' : 'var(--text)'};font-size:11px;font-weight:700;cursor:${_lopLibPage >= totalPages ? 'default' : 'pointer'};">Next</button>
      </div>`;
  };

  // View Details = the same read-only Standings view used everywhere
  // else — it has no edit/player-management/session actions on it, so
  // it satisfies "read-only" without needing a separate screen.
  const viewLadderLibraryDetails = async (btn) => {
    const id = parseInt(btn.dataset.lid, 10);
    const ladder = AdminState.allLadders.find((l) => l.id === id);
    if (!ladder) return;
    AdminState.currentLadder = ladder;
    if (window.loadLadderPlayers) await window.loadLadderPlayers();
    window.showPage('ladder', document.getElementById('sb-standings'));
  };


  // ── Expose / register with the shared infrastructure ──────────────────
  window.loadLaddersPage = loadLaddersPage; // called from the page router
  window.lpChangeStatus  = lpChangeStatus;  // legacy stub, called from app.js's generic click listener

  Object.assign(window.CLICK_HANDLERS, {
    openLadderPlayers:   (btn) => openLadderPlayers(parseInt(btn.dataset.lid, 10), btn.dataset.lname),
    openEditLadder:       (btn) => openEditLadder(parseInt(btn.dataset.lid, 10)),
    toggleLadderStatus:   (btn) => toggleLadderStatus(parseInt(btn.dataset.lid, 10), btn.dataset.lstatus),
    deleteLadder:         (btn) => deleteLadder(parseInt(btn.dataset.lid, 10), btn.dataset.lname),
    closeEditLadderModal: () => closeEditLadderModal(),
    lpToggleAll:          (btn) => lpToggleAll(btn),
    lpSaveChanges:        () => lpSaveChanges(),
    closeLpModal:         () => closeLpModal(),
    lopShowTab:           (btn) => lopShowTab(btn),
    viewLadderLibraryDetails: (btn) => viewLadderLibraryDetails(btn),
    lopLibPrevPage:       () => { _lopLibPage--; renderLadderLibrary(); },
    lopLibNextPage:       () => { _lopLibPage++; renderLadderLibrary(); },
  });
})();
