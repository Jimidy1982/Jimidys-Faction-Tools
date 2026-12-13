/**
 * Recruitment Tool: find potential recruits from recent ranked wars.
 * Uses v2 faction/warfareranked (game-wide), Torn's daily faction snapshot (rank, leader, respect), and v2 ranked war reports for player lists.
 */
(function () {
    'use strict';

    const SNAPSHOT_CACHE_KEY = 'recruitment_faction_snapshot_v1';
    const SNAPSHOT_CACHE_HOURS = 6;

    const STORAGE_KEYS = {
        warCount: 'recruitment_war_count',
        winnerFilter: 'recruitment_winner_filter',
        minScore: 'recruitment_min_score',
        rankSelection: 'recruitment_rank_selection',
        filterLeaderHitsBelow: 'recruitment_filter_leader_hits_below',
        leaderHitsBelowValue: 'recruitment_leader_hits_below_value',
        filterFactionRespect: 'recruitment_filter_faction_respect',
        factionRespectBelow: 'recruitment_faction_respect_below',
        filterMinWarHitsCb: 'recruitment_filter_min_war_hits_cb',
        filterMinWarHits: 'recruitment_filter_min_war_hits',
        filterMinScoreCb: 'recruitment_filter_min_score_cb',
        filterMinScore: 'recruitment_filter_min_score',
        filterIgnoreContacted: 'recruitment_filter_ignore_contacted',
        excludeLeader: 'recruitment_exclude_leader',
        excludeCoLeader: 'recruitment_exclude_coleader',
        sortKey: 'recruitment_sort_key',
        sortDir: 'recruitment_sort_dir',
        clickedPlayers: 'recruitment_clicked_players',
        battleStatsCache: 'recruitment_battle_stats_cache',
        buildCache: 'recruitment_build_cache_v2'
    };

    const BATTLE_STATS_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

    function getBattleStatsFromCache(playerIds) {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.battleStatsCache);
            const cache = raw ? JSON.parse(raw) : {};
            if (typeof cache !== 'object') return { ff: {}, bs: {}, idsToFetch: playerIds.filter(Boolean) };
            const now = Date.now();
            const ff = {};
            const bs = {};
            const idsToFetch = [];
            playerIds.forEach(id => {
                const sid = String(id);
                const entry = cache[sid];
                if (entry && (now - (entry.cachedAt || 0)) < BATTLE_STATS_CACHE_TTL_MS) {
                    if (entry.ff != null) ff[sid] = entry.ff;
                    if (entry.bs != null) bs[sid] = entry.bs;
                } else if (sid && /^\d+$/.test(sid)) idsToFetch.push(sid);
            });
            return { ff, bs, idsToFetch };
        } catch (e) { return { ff: {}, bs: {}, idsToFetch: playerIds.filter(id => id != null && /^\d+$/.test(String(id))) }; }
    }

    function setBattleStatsCache(ff, bs) {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.battleStatsCache);
            const cache = raw ? JSON.parse(raw) : {};
            if (typeof cache !== 'object') cache = {};
            const now = Date.now();
            const ids = new Set([...(Object.keys(ff || {})), ...(Object.keys(bs || {}))]);
            ids.forEach(sid => {
                cache[sid] = {
                    ff: (ff && ff[sid]) != null ? ff[sid] : (cache[sid] && cache[sid].ff),
                    bs: (bs && bs[sid]) != null ? bs[sid] : (cache[sid] && cache[sid].bs),
                    cachedAt: now
                };
            });
            localStorage.setItem(STORAGE_KEYS.battleStatsCache, JSON.stringify(cache));
        } catch (e) { /* ignore */ }
    }

    let battleStatsMemoryLoaded = false;
    const battleStatsMemFf = {};
    const battleStatsMemBs = {};
    let battleStatsFlight = null;
    let battleStatsQueued = false;
    let battleStatsTimer = null;
    let recruitmentDetailsRunning = false;

    function statFor(map, id) {
        if (!map || id == null) return undefined;
        if (map[id] != null) return map[id];
        const sid = String(id);
        if (map[sid] != null) return map[sid];
        const n = Number(id);
        if (Number.isFinite(n) && map[n] != null) return map[n];
        return undefined;
    }

    function loadBattleStatsMemory() {
        if (battleStatsMemoryLoaded) return;
        battleStatsMemoryLoaded = true;
        const ids = playerList.map(p => p.id);
        const got = getBattleStatsFromCache(ids);
        Object.assign(battleStatsMemFf, got.ff || {});
        Object.assign(battleStatsMemBs, got.bs || {});
    }

    function applyMemoryBattleStats(list) {
        loadBattleStatsMemory();
        (list || playerList).forEach(p => {
            const ff = statFor(battleStatsMemFf, p.id);
            const bs = statFor(battleStatsMemBs, p.id);
            if (ff != null) p.ff = ff;
            if (bs != null) p.bs = bs;
        });
    }

    function rememberBattleStats(ff, bs) {
        Object.assign(battleStatsMemFf, ff || {});
        Object.assign(battleStatsMemBs, bs || {});
        setBattleStatsCache(ff, bs);
    }

    function refreshDetailedEstStats() {
        const tbody = document.getElementById('recruitment-detailed-table')?.querySelector('tbody');
        if (!tbody) return;
        const byId = {};
        playerList.forEach(p => { byId[String(p.id)] = p; });
        tbody.querySelectorAll('tr[data-player-id]').forEach(tr => {
            const p = byId[tr.getAttribute('data-player-id')];
            const cell = tr.querySelector('[data-est-stats]');
            if (!cell) return;
            cell.textContent = p && p.bs != null ? Number(p.bs).toLocaleString() : '—';
        });
    }

    /** FFScouter for the players on screen, top of the table first. Each chunk redraws as it returns. */
    function scheduleBattleStats() {
        if (battleStatsTimer) clearTimeout(battleStatsTimer);
        battleStatsTimer = setTimeout(() => {
            battleStatsTimer = null;
            if (battleStatsFlight) {
                battleStatsQueued = true;
                return;
            }
            battleStatsFlight = runBattleStats().finally(() => {
                battleStatsFlight = null;
                if (battleStatsQueued) {
                    battleStatsQueued = false;
                    scheduleBattleStats();
                }
            });
        }, 400);
    }

    async function runBattleStats() {
        const apiKey = getApiKey();
        if (!apiKey || !playerList.length) return;
        applyMemoryBattleStats(playerList);
        const ids = getDisplayList()
            .map(p => String(p.id))
            .filter(id => /^\d+$/.test(id));
        const idsToFetch = ids.filter(id => statFor(battleStatsMemBs, id) == null && statFor(battleStatsMemFf, id) == null);
        if (typeof renderTable === 'function') renderTable();
        refreshDetailedEstStats();
        if (!idsToFetch.length) return;
        const fn = window.getFFAndBattleStatsForMembers;
        if (typeof fn !== 'function') return;
        const ownProgress = !recruitmentBuildRunning && !recruitmentDetailsRunning;
        const chunkSize = 200;
        for (let i = 0; i < idsToFetch.length; i += chunkSize) {
            const chunk = idsToFetch.slice(i, i + chunkSize);
            if (ownProgress) {
                setProgress(true, 'Fetching battle stats (FF Scouter)…', `${i} / ${idsToFetch.length}`);
            }
            try {
                const result = await fn(apiKey, chunk);
                rememberBattleStats(result && result.ff, result && result.bs);
                applyMemoryBattleStats(playerList);
                if (typeof renderTable === 'function') renderTable();
                refreshDetailedEstStats();
            } catch (e) {
                setError((e.message || 'FF Scouter failed.') + ' Open API Settings from the Welcome panel to add a FFScouter key.');
                break;
            }
        }
        if (ownProgress) setProgress(false);
    }

    function ensureBattleStatsFetched() {
        scheduleBattleStats();
    }

    /** Contacted storage: { playerId: timestamp }. Migrate from old array format. */
    function getContactedTimestamps() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.clickedPlayers);
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                const obj = {};
                const now = Date.now();
                parsed.forEach(id => { obj[String(id)] = now; });
                try { localStorage.setItem(STORAGE_KEYS.clickedPlayers, JSON.stringify(obj)); } catch (e) { /* ignore */ }
                return obj;
            }
            if (parsed && typeof parsed === 'object') return parsed;
            return {};
        } catch (e) { return {}; }
    }

    function getClickedPlayerIds() {
        return new Set(Object.keys(getContactedTimestamps()));
    }

    function saveClickedPlayerId(id) {
        const map = getContactedTimestamps();
        map[String(id)] = Date.now();
        try {
            localStorage.setItem(STORAGE_KEYS.clickedPlayers, JSON.stringify(map));
        } catch (e) { /* ignore */ }
    }

    /** Short form for "last contacted" column: e.g. 2d, 3w, 2mo */
    function formatLastContactedShort(timestamp) {
        if (timestamp == null || !Number.isFinite(Number(timestamp))) return '—';
        const days = Math.floor((Date.now() - Number(timestamp)) / (24 * 60 * 60 * 1000));
        if (days < 0) return '—';
        if (days < 7) return days + 'd';
        if (days < 28) return Math.round(days / 7) + 'w';
        return Math.round(days / 30) + 'mo';
    }

    let sortKey = 'warScore';
    let sortDir = -1; // -1 desc, 1 asc

    let rankedWarsList = []; // { warId, factions: { id: { name, score, chain } }, war: { start, end, target, winner } }
    let quickListTotal = 0;  // total wars returned by Torn rankedwars API (so we know when quick list is exhausted)
    let factionMap = {};     // factionId -> { name, rank, leader, respect }
    let playerList = [];     // { id, name, level, warHits, warScore, factionId, factionName, factionRank, respect, leader, ff, bs, isFactionLeader?, isFactionCoLeader? }
    let recruitmentBuildRunning = false;
    let recruitmentTableTimer = null;

    function getApiKey() {
        return (localStorage.getItem('tornApiKey') || '').trim();
    }

    /** Parse number from input value (strips thousand separators). */
    function parseNumInput(val) {
        const s = String(val || '').replace(/,/g, '').trim();
        return s === '' ? NaN : parseFloat(s, 10);
    }

    /** Format number for display in input (thousand separators). */
    function formatNumInput(val) {
        const n = parseNumInput(val);
        if (!Number.isFinite(n)) return '';
        return n.toLocaleString(undefined, { maximumFractionDigits: 10 });
    }

    function escapeHtml(str) {
        if (str == null) return '';
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    /** Simple CSV parse: first line = headers, map rows to objects. Handles quoted fields. */
    function parseCsv(text) {
        const lines = text.trim().split(/\r?\n/);
        if (lines.length < 2) return [];
        const headers = parseCsvLine(lines[0]);
        const rows = [];
        for (let i = 1; i < lines.length; i++) {
            const values = parseCsvLine(lines[i]);
            const row = {};
            headers.forEach((h, j) => { row[h] = values[j] != null ? values[j] : ''; });
            rows.push(row);
        }
        return rows;
    }

    function parseCsvLine(line) {
        const out = [];
        let i = 0;
        while (i < line.length) {
            if (line[i] === '"') {
                let end = line.indexOf('"', i + 1);
                while (end !== -1 && line[end + 1] === '"') end = line.indexOf('"', end + 2);
                out.push(end === -1 ? line.slice(i + 1) : line.slice(i + 1, end).replace(/""/g, '"'));
                i = end === -1 ? line.length : end + 2;
            } else {
                const comma = line.indexOf(',', i);
                const val = comma === -1 ? line.slice(i) : line.slice(i, comma);
                out.push(val.trim());
                i = comma === -1 ? line.length : comma + 1;
            }
        }
        return out;
    }

    const SNAPSHOT_RANK_NAMES = {
        unranked: 'Unranked',
        bronze: 'Bronze',
        silver: 'Silver',
        gold: 'Gold',
        platinum: 'Platinum',
        diamond: 'Diamond'
    };

    /** "Gold III", "gold", or {before, after} from a war report. "0" from the snapshot is not a rank. */
    function normalizeRankName(raw) {
        if (raw && typeof raw === 'object') {
            return normalizeRankName(raw.before || raw.name || raw.after || '');
        }
        const text = String(raw == null ? '' : raw).trim();
        if (!text || text === '0' || text === 'null' || text === '—') return '';
        const lower = text.toLowerCase();
        const head = lower.split(/[\s/_-]+/)[0];
        const tier = SNAPSHOT_RANK_NAMES[lower] || SNAPSHOT_RANK_NAMES[head];
        if (!tier) return '';
        return tier + text.slice(head.length);
    }

    /** Torn's daily faction snapshot. Leader names are filled later from war rosters. */
    function factionMapFromSnapshotCsv(text) {
        const rows = parseCsv(text);
        const map = {};
        if (!rows.length) return map;
        const headers = Object.keys(rows[0]);
        const idHeader = csvColumn(headers, 'id');
        const nameHeader = csvColumn(headers, 'name');
        const respectHeader = csvColumn(headers, 'respect');
        const rankHeader = csvColumn(headers, 'rank');
        const leaderIdHeader = csvColumn(headers, 'leader_id');
        const coLeaderIdHeader = csvColumn(headers, 'co_leader_id');
        if (!idHeader) return map;
        rows.forEach(row => {
            const id = cellText(row, idHeader);
            if (!id || id === '0') return;
            const rankRaw = cellText(row, rankHeader);
            map[id] = {
                name: cellText(row, nameHeader),
                rank: SNAPSHOT_RANK_NAMES[rankRaw.toLowerCase()] || rankRaw,
                leader: '',
                leaderId: factionPersonId(cellText(row, leaderIdHeader)),
                coLeader: '',
                coLeaderId: factionPersonId(cellText(row, coLeaderIdHeader)),
                respect: cellText(row, respectHeader)
            };
        });
        return map;
    }

    /**
     * Daily faction list from Torn (leader id, co-leader id, respect, rank).
     * torndown.eu/facList.csv stopped updating on 30 Sep 2026.
     */
    async function fetchFactionSnapshot(apiKey) {
        try {
            const cached = localStorage.getItem(SNAPSHOT_CACHE_KEY);
            if (cached) {
                const { data, at } = JSON.parse(cached);
                if (data && Date.now() - at < SNAPSHOT_CACHE_HOURS * 60 * 60 * 1000) return data;
            }
        } catch (e) { /* ignore */ }

        const url = `https://api.torn.com/v2/faction/snapshot?key=${encodeURIComponent(apiKey)}`;
        const fetchUrl = typeof window.getTornApiFetchUrl === 'function' ? window.getTornApiFetchUrl(url) : url;
        const res = await fetch(fetchUrl);
        const text = await res.text();
        const trimmed = text.replace(/^\uFEFF/, '').trim();
        if (!trimmed || trimmed.startsWith('{') || trimmed.startsWith('[')) {
            let data = null;
            try { data = JSON.parse(trimmed); } catch (e) { /* not JSON */ }
            const err = tornErrorMessage(data);
            if (err) throw new Error(err);
            throw new Error(res.ok ? 'Faction snapshot was not a CSV.' : 'Faction snapshot failed: ' + res.status);
        }
        if (!res.ok) throw new Error('Faction snapshot failed: ' + res.status);
        const map = factionMapFromSnapshotCsv(trimmed);
        if (!Object.keys(map).length) throw new Error('Faction snapshot was empty.');
        try {
            localStorage.setItem(SNAPSHOT_CACHE_KEY, JSON.stringify({ data: map, at: Date.now() }));
        } catch (e) { /* ignore */ }
        return map;
    }

    /** Copy current snapshot labels onto player rows. Leader name is filled once a war roster includes them. */
    function applyFactionLabels(players) {
        players.forEach(p => {
            const info = factionMap[String(p.factionId)];
            if (!info) return;
            if (info.name) p.factionName = info.name;
            const snapRank = normalizeRankName(info.rank);
            if (snapRank && !normalizeRankName(p.factionRank)) p.factionRank = snapRank;
            if (info.respect != null && info.respect !== '') p.respect = String(info.respect);
            p.leader = info.leader || info.leaderId || '—';
        });
    }

    function tornErrorMessage(data) {
        if (!data || !data.error) return '';
        const err = data.error;
        if (typeof err === 'string') return err;
        return err.error || err.message || 'Torn API error';
    }

    /** v2 returns factions as an array. The rest of this tool keys them by faction id. */
    function factionsToIdMap(factions) {
        if (!factions) return {};
        if (!Array.isArray(factions)) return factions;
        const map = {};
        factions.forEach(fac => {
            if (!fac || typeof fac !== 'object') return;
            const id = fac.id != null ? fac.id : fac.faction_id;
            if (id == null || String(id).trim() === '') return;
            map[String(id)] = fac;
        });
        return map;
    }

    function listedWarId(w, fallbackId) {
        if (!w || typeof w !== 'object') return '';
        const raw = w.id != null ? w.id : (w.war_id != null ? w.war_id : fallbackId);
        const warId = String(raw != null ? raw : '').trim();
        if (!warId || warId === 'undefined') return '';
        return warId;
    }

    function listedWarTimes(w) {
        const nested = w && w.war && typeof w.war === 'object' ? w.war : null;
        const start = Number(nested && nested.start != null ? nested.start : w && w.start);
        const end = Number(nested && nested.end != null ? nested.end : w && w.end);
        const winner = nested && nested.winner != null ? nested.winner : (w && w.winner != null ? w.winner : null);
        return {
            start: Number.isFinite(start) ? start : 0,
            end: Number.isFinite(end) ? end : 0,
            winner
        };
    }

    function isFinishedListedWar(times) {
        const now = Math.floor(Date.now() / 1000);
        if (times.end > 0 && times.end <= now) return true;
        const winner = Number(times.winner);
        if (Number.isFinite(winner) && winner > 0) return true;
        const text = times.winner == null ? '' : String(times.winner).trim();
        return text !== '' && text !== '0' && text !== 'null';
    }

    function normalizeListedWar(w, fallbackId) {
        if (!w || typeof w !== 'object') return null;
        const warId = listedWarId(w, fallbackId);
        if (!warId) return null;
        const times = listedWarTimes(w);
        if (!isFinishedListedWar(times)) return null;
        return {
            warId,
            factions: factionsToIdMap(w.factions),
            war: { start: times.start, end: times.end, winner: times.winner }
        };
    }

    /** v2 rankedwarreport is flat (end/winner on the report, factions as an array). */
    function normalizeRankedWarReport(data) {
        if (!data || data.error) return null;
        const report = data.rankedwarreport || (data.factions ? data : null);
        if (!report || !report.factions) return null;
        const factions = factionsToIdMap(report.factions);
        if (!Object.keys(factions).length) return null;
        const nested = report.war && typeof report.war === 'object' ? report.war : null;
        const war = {
            start: nested && nested.start != null ? nested.start : (report.start || 0),
            end: nested && nested.end != null ? nested.end : (report.end || 0),
            winner: nested && nested.winner != null ? nested.winner : (report.winner != null ? report.winner : null)
        };
        return { factions, war, start: report.start, end: report.end, winner: report.winner, id: report.id };
    }

    let lastRankedWarFetchNote = '';
    let lastRankedWarFetchStats = { skippedOngoing: 0, pages: 0, hasMore: false };

    /** Oldest known timestamp on a listed war, used to ask Torn for the next older page. */
    function listedWarPageTime(w) {
        const times = listedWarTimes(w);
        const vals = [times.start, times.end].filter(t => t > 0);
        return vals.length ? Math.min.apply(null, vals) : 0;
    }

    /**
     * Torn's ranked-war list is newest first and mixes in wars that have not ended.
     * Each call returns at most 100. Walk backward until `limit` finished wars are kept.
     */
    async function fetchTornRankedWars(apiKey, limit) {
        const want = Math.max(1, Math.min(500, parseInt(limit, 10) || 100));
        const pageSize = 100;
        const maxPages = 15;
        const out = [];
        const seen = new Set();
        let to = null;
        let pages = 0;
        let skippedOngoing = 0;
        let hasMore = false;
        let listEnded = false;
        const fn = window.fetchWithRateLimit;
        lastRankedWarFetchNote = '';

        while (out.length < want && pages < maxPages) {
            pages++;
            let url = `https://api.torn.com/v2/faction/warfareranked?limit=${pageSize}&sort=DESC&key=${encodeURIComponent(apiKey)}`;
            if (to != null) url += `&to=${encodeURIComponent(to)}`;
            setProgress(true, 'Fetching wars…', `Page ${pages}: ${out.length} finished, ${skippedOngoing} still in progress`);
            const data = fn ? await fn(url) : await fetch(url).then(r => r.json());
            const err = tornErrorMessage(data);
            if (err) throw new Error(err);
            const raw = (data && (data.warfareranked || data.rankedwars)) || [];
            const rawList = Array.isArray(raw)
                ? raw
                : Object.entries(raw).map(([id, w]) => Object.assign({}, w || {}, { id: w && w.id != null ? w.id : id }));
            if (!rawList.length) break;

            let newIds = 0;
            rawList.forEach(w => {
                const id = listedWarId(w);
                if (id && seen.has(id)) return;
                if (id) {
                    seen.add(id);
                    newIds++;
                }
                const parsed = normalizeListedWar(w);
                if (!parsed) {
                    skippedOngoing++;
                    return;
                }
                if (out.length >= want) {
                    hasMore = true;
                    return;
                }
                out.push(parsed);
            });

            if (rawList.length < pageSize) {
                listEnded = true;
                break;
            }
            const stamps = rawList.map(listedWarPageTime).filter(t => t > 0);
            if (!stamps.length || newIds === 0) break;
            const oldestTs = Math.min.apply(null, stamps);
            let nextTo = oldestTs;
            if (to != null && nextTo >= to) nextTo = oldestTs - 1;
            if (to != null && nextTo >= to) break;
            to = nextTo;
        }

        if (!listEnded && out.length >= want) hasMore = true;
        lastRankedWarFetchStats = { skippedOngoing, pages, hasMore };
        if (!out.length && skippedOngoing) {
            lastRankedWarFetchNote = `Read ${pages} page${pages === 1 ? '' : 's'} (${skippedOngoing} wars still in progress) and found no finished wars.`;
        }
        out.sort((a, b) => (b.war.end || b.war.start || 0) - (a.war.end || a.war.start || 0));
        return out;
    }

    /** Normalise members to array (API may return object keyed by player id). Preserve id from key when object. */
    function getMembersList(fac) {
        const m = fac.members;
        if (!m) return [];
        if (Array.isArray(m)) return m;
        return Object.entries(m).map(([pid, member]) => {
            const obj = typeof member === 'object' && member !== null ? { ...member } : { name: String(member) };
            if (obj.id == null) obj.id = pid;
            if (obj.user_id == null) obj.user_id = pid;
            return obj;
        });
    }

    /** Exact CSV header (case-insensitive). Avoids /leader/ also matching leader_name and co_leader. */
    function csvColumn(headers, name) {
        const want = String(name).trim().toLowerCase();
        return headers.find(h => String(h).trim().toLowerCase() === want) || null;
    }

    function cellText(row, header) {
        if (!header || !row) return '';
        return String(row[header] != null ? row[header] : '').trim();
    }

    /** Torn user id from a facList cell. Blank and 0 mean "no one". */
    function factionPersonId(raw) {
        const s = String(raw != null ? raw : '').trim();
        if (!/^\d+$/.test(s) || s === '0') return '';
        return s;
    }

    function samePlayerName(a, b) {
        const left = String(a || '').trim().toLowerCase();
        const right = String(b || '').trim().toLowerCase();
        return left.length > 0 && left === right;
    }

    /**
     * War-report members have no position. Leader / co-leader ids come from Torn's
     * daily snapshot. A position label is only a fallback if a report ever includes one.
     */
    function getRankedWarMemberPosition(m) {
        if (!m || typeof m !== 'object') return '';
        const raw = m.position ?? m.Position ?? '';
        return String(raw).trim();
    }

    function leadershipRoleFromPosition(pos) {
        const p = String(pos || '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (p === 'leader') return 'leader';
        if (p === 'co-leader' || p === 'co leader' || p === 'coleader') return 'coleader';
        return '';
    }

    function memberLeadership(pid, name, rolePos, facInfo) {
        const fromPos = leadershipRoleFromPosition(rolePos);
        const info = facInfo || {};
        const isLeader = fromPos === 'leader'
            || (!!info.leaderId && pid === String(info.leaderId))
            || samePlayerName(name, info.leader);
        const isCoLeader = fromPos === 'coleader'
            || (!!info.coLeaderId && pid === String(info.coLeaderId))
            || samePlayerName(name, info.coLeader);
        return { isLeader, isCoLeader };
    }

    /** Fetch one ranked war report. v2 path is faction/{warId}/rankedwarreport. */
    async function fetchWarReport(apiKey, warId, progressOpts) {
        const url = `https://api.torn.com/v2/faction/${encodeURIComponent(warId)}/rankedwarreport?key=${encodeURIComponent(apiKey)}`;
        const fn = window.fetchWithRateLimit;
        const data = fn
            ? await fn(url, progressOpts)
            : await fetch(url).then(r => r.json());
        const err = tornErrorMessage(data);
        if (err) throw new Error(err);
        return normalizeRankedWarReport(data);
    }

    const FETCH_MORE_INCREMENT = 50;
    /** When fetching older wars by probing war IDs, stop after this many added or this many consecutive invalid IDs. */
    const OLDER_WARS_BATCH = 30;
    const OLDER_WARS_MAX_CONSECUTIVE_FAILS = 50;

    /** Fetch older wars by probing torn/{warId}?selections=rankedwarreport one-by-one (slower, rate-limited). Returns number added. batchSize = how many to try to add (from "Number of recent wars to fetch" input). */
    async function fetchOlderWarsByWarId(apiKey, opts, progressOpts, batchSize) {
        const maxToAdd = Math.max(1, Math.min(500, parseInt(batchSize, 10) || OLDER_WARS_BATCH));
        if (!rankedWarsList.length) return 0;
        const loadedIds = rankedWarsList.map(w => parseInt(String(w.warId), 10)).filter(n => Number.isFinite(n) && n > 0);
        let nextId = (loadedIds.length ? Math.min.apply(null, loadedIds) : 0) - 1;
        if (!Number.isFinite(nextId) || nextId < 1) return 0;

        let added = 0;
        let consecutiveFails = 0;
        const existingIds = new Set(rankedWarsList.map(w => String(w.warId)));

        while (added < maxToAdd && consecutiveFails < OLDER_WARS_MAX_CONSECUTIVE_FAILS) {
            if (existingIds.has(String(nextId)) || (opts.doneWarIds && opts.doneWarIds.has(String(nextId)))) {
                nextId--;
                continue;
            }
            recruitmentProgressSmoothed(true, 'Fetching older wars by ID…', `${added} added so far · probing war ID ${nextId}`, false);
            try {
                // Do not pass progress DOM into fetchWithRateLimit — it overwrites these lines with "Fetching data…" / rate-limit text and glitches the UI.
                const report = await fetchWarReport(apiKey, nextId, {});
                if (report && report.factions && report.war && (report.war.end || 0) > 0) {
                    const entry = {
                        warId: String(nextId),
                        factions: report.factions,
                        war: report.war
                    };
                    rankedWarsList.push(entry);
                    rankedWarsList.sort((a, b) => (b.war.end || 0) - (a.war.end || 0));
                    existingIds.add(String(nextId));
                    rememberFinishedWar(report, opts, String(nextId));
                    added++;
                    consecutiveFails = 0;
                } else {
                    consecutiveFails++;
                }
            } catch (e) {
                consecutiveFails++;
            }
            nextId--;
        }
        recruitmentProgressSmoothed(true, 'Fetching older wars by ID…', `${added} older war(s) added this run.`, true);
        return added;
    }

    /** Process one war report into playerMap and leaderWarHits. Mutates both. warId used for rankreport link. */
    function processOneWarReport(report, opts, warId) {
        const { playerMap, leaderWarHits, winnerFilter, selectedRanks } = opts;
        if (!report || !report.factions) return;
        const rankId = warId != null ? String(warId) : '';
        const winnerId = report.war && report.war.winner != null ? String(report.war.winner) : null;
        const factions = report.factions;
        const fids = Object.keys(factions);
        const scoreEntries = fids.map(fid => ({
            fid,
            score: parseFloat(factions[fid].score != null ? factions[fid].score : factions[fid].chain || 0) || 0
        }));
        const winnerEntry = scoreEntries.find(s => s.fid === winnerId);
        const loserEntry = scoreEntries.find(s => s.fid !== winnerId);
        const winnerScore = winnerEntry ? winnerEntry.score : (scoreEntries.length ? Math.max(...scoreEntries.map(s => s.score)) : 0);
        const loserScore = loserEntry ? loserEntry.score : (scoreEntries.length ? Math.min(...scoreEntries.map(s => s.score)) : 0);
        const warResultText = scoreEntries.length ? `${Number(winnerScore).toLocaleString()} - ${Number(loserScore).toLocaleString()}` : '—';

        for (const fid of fids) {
            const fac = factions[fid];
            const facWarScoreRaw = fac.score != null ? fac.score : fac.chain;
            const facWarScore = facWarScoreRaw != null && String(facWarScoreRaw).trim() !== '' ? parseFloat(facWarScoreRaw) : null;
            const facWarScoreNum = Number.isFinite(facWarScore) ? facWarScore : null;
            if (winnerFilter === 'winners' && winnerId !== fid) continue;
            if (winnerFilter === 'losers' && winnerId === fid) continue;
            const facInfo = factionMap[fid];
            const rankLabel = normalizeRankName(fac && fac.rank) || normalizeRankName(facInfo && facInfo.rank);
            if (selectedRanks.length && !rankMatchesSelected(rankLabel, selectedRanks)) continue;
            const members = getMembersList(fac);
            for (const m of members) {
                const rawId = m.id ?? m.user_id;
                const pid = rawId != null ? String(rawId).trim() : '';
                if (!pid || pid === 'undefined' || !/^\d+$/.test(pid)) continue;
                const score = parseFloat(m.score || m.points || 0) || 0;
                const attacks = parseInt(m.attacks || 0, 10) || 0;
                const level = parseInt(m.level || 0, 10) || 0;
                const name = (m.name || '').trim() || pid;
                if (facInfo) {
                    if (facInfo.leaderId && pid === String(facInfo.leaderId)) facInfo.leader = name;
                    if (facInfo.coLeaderId && pid === String(facInfo.coLeaderId)) facInfo.coLeader = name;
                }
                const role = memberLeadership(pid, name, getRankedWarMemberPosition(m), facInfo);
                if (role.isLeader) {
                    leaderWarHits[fid] = (leaderWarHits[fid] || 0) + attacks;
                }
                if (score < opts.minScore) continue;
                if (!playerMap[pid]) {
                    playerMap[pid] = {
                        id: pid,
                        name,
                        level,
                        warHits: 0,
                        warScore: 0,
                        factionId: fid,
                        factionName: (facInfo && facInfo.name) || (fac.name || fid),
                        factionRank: rankLabel || '—',
                        respect: (facInfo && facInfo.respect) || '—',
                        leader: (facInfo && facInfo.leader) || '—',
                        rankId: rankId || null,
                        warResultText: warResultText,
                        isFactionLeader: false,
                        isFactionCoLeader: false
                    };
                }
                if (role.isLeader) playerMap[pid].isFactionLeader = true;
                if (role.isCoLeader) playerMap[pid].isFactionCoLeader = true;

                playerMap[pid].warHits += attacks;
                if (score > playerMap[pid].warScore) {
                    playerMap[pid].warScore = score;
                    if (rankId) playerMap[pid].rankId = rankId;
                    playerMap[pid].warResultText = warResultText;
                }
            }
        }
    }

    /** Rank, winner, and min score change who a war report contributes. A saved build is only reused when these match. */
    function recruitmentFilterKey() {
        const ranks = getSelectedRanks().slice().sort().join(',');
        const winner = document.getElementById('recruitment-winner-filter')?.value || 'both';
        const minScore = getBuildMinScore();
        return winner + '|' + String(minScore) + '|' + ranks;
    }

    function loadRecruitmentBuildCache() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.buildCache);
            if (!raw) return null;
            const data = JSON.parse(raw);
            if (!data || data.filterKey !== recruitmentFilterKey()) return null;
            if (!Array.isArray(data.players) || !Array.isArray(data.doneWarIds)) return null;
            return data;
        } catch (e) {
            return null;
        }
    }

    function saveRecruitmentBuildCache(doneWarIds, playerMap, leaderWarHits) {
        const payload = {
            at: Date.now(),
            filterKey: recruitmentFilterKey(),
            doneWarIds: Array.from(doneWarIds),
            players: Object.values(playerMap),
            leaderWarHits: leaderWarHits || {}
        };
        try {
            localStorage.setItem(STORAGE_KEYS.buildCache, JSON.stringify(payload));
        } catch (e) { /* ignore quota errors; the in-memory list is still shown */ }
    }

    function seedRecruitmentBuild() {
        const playerMap = {};
        const leaderWarHits = {};
        const doneWarIds = new Set();
        const cache = loadRecruitmentBuildCache();
        if (!cache) return { playerMap, leaderWarHits, doneWarIds, savedWars: 0 };
        cache.players.forEach(p => {
            if (p && p.id != null) playerMap[String(p.id)] = p;
        });
        const hits = cache.leaderWarHits && typeof cache.leaderWarHits === 'object' ? cache.leaderWarHits : {};
        Object.keys(hits).forEach(fid => {
            const n = Number(hits[fid]);
            if (Number.isFinite(n)) leaderWarHits[fid] = n;
        });
        cache.doneWarIds.forEach(id => doneWarIds.add(String(id)));
        return { playerMap, leaderWarHits, doneWarIds, savedWars: doneWarIds.size };
    }

    function publishRecruitmentPlayers(playerMap, leaderWarHits, statusText) {
        playerList = Object.values(playerMap).sort((a, b) => (b.warScore || 0) - (a.warScore || 0));
        playerList.forEach(p => {
            p.leaderWarHits = leaderWarHits[p.factionId] != null ? leaderWarHits[p.factionId] : null;
        });
        applyFactionLabels(playerList);
        applyMemoryBattleStats(playerList);
        scheduleBattleStats();
        const resultsSection = document.getElementById('recruitment-results-section');
        if (resultsSection) resultsSection.style.display = '';
        const step2 = document.getElementById('recruitment-step2-section');
        if (step2) step2.style.display = '';
        const detailsBtn = document.getElementById('recruitment-fetch-player-details');
        if (detailsBtn) detailsBtn.disabled = playerList.length === 0;
        if (statusText) setStatus('recruitment-step2-status', statusText);
        if (recruitmentTableTimer) return;
        recruitmentTableTimer = setTimeout(() => {
            recruitmentTableTimer = null;
            if (typeof renderTable === 'function') renderTable();
        }, 400);
    }

    function flushRecruitmentTable() {
        if (recruitmentTableTimer) {
            clearTimeout(recruitmentTableTimer);
            recruitmentTableTimer = null;
        }
        if (typeof renderTable === 'function') renderTable();
    }

    function rememberFinishedWar(report, opts, warId) {
        if (!report || !opts || !opts.doneWarIds || !opts.playerMap) return;
        processOneWarReport(report, opts, warId);
        opts.doneWarIds.add(String(warId));
        saveRecruitmentBuildCache(opts.doneWarIds, opts.playerMap, opts.leaderWarHits);
        let savedLabel = `${opts.doneWarIds.size} wars saved`;
        if (opts.warsTracked && opts.warsTracked.length) {
            let n = 0;
            opts.warsTracked.forEach(w => {
                if (opts.doneWarIds.has(String(w.warId))) n++;
            });
            savedLabel = `${n} of ${opts.warsTracked.length} wars saved`;
        }
        publishRecruitmentPlayers(
            opts.playerMap,
            opts.leaderWarHits,
            `Found ${Object.keys(opts.playerMap).length} players · ${savedLabel}.`
        );
    }

    /** Process a list of wars and merge into existing playerMap and leaderWarHits. Saves after each finished report. */
    async function processWarsIntoPlayerMap(apiKey, warsToProcess, opts, progressOpts) {
        const { playerMap, leaderWarHits, doneWarIds } = opts;
        const total = warsToProcess.length;
        if (total === 0) return;
        if (!doneWarIds) opts.doneWarIds = new Set();
        opts.warsTracked = warsToProcess;
        const pending = warsToProcess.filter(w => !opts.doneWarIds.has(String(w.warId)));
        const saved = total - pending.length;
        if (!pending.length) {
            publishRecruitmentPlayers(playerMap, leaderWarHits, `Found ${Object.keys(playerMap).length} players · ${saved} of ${total} wars saved.`);
            flushRecruitmentTable();
            return;
        }

        setProgress(true, 'Loading war reports…', saved
            ? `${saved} already saved · 0 / ${pending.length} still to fetch`
            : `0 / ${pending.length} wars`);

        const batchFn = window.batchApiCallsWithRateLimit;
        if (typeof batchFn !== 'function') {
            for (let i = 0; i < pending.length; i++) {
                const wid = pending[i].warId;
                recruitmentProgressSmoothed(true, 'Loading war reports…', `${opts.doneWarIds.size} saved · ${i + 1} / ${pending.length} still to fetch`, false);
                try {
                    const report = await fetchWarReport(apiKey, wid, {});
                    if (report) rememberFinishedWar(report, opts, wid);
                } catch (err) {
                    console.warn('Recruitment: war report failed for ' + wid, err);
                }
            }
            flushRecruitmentTable();
            recruitmentProgressSmoothed(true, 'Loading war reports…', `${opts.doneWarIds.size} of ${total} wars saved`, true);
            return;
        }

        const requests = pending.map(w => ({
            url: `https://api.torn.com/v2/faction/${encodeURIComponent(w.warId)}/rankedwarreport?key=${encodeURIComponent(apiKey)}`,
            warId: w.warId
        }));

        await batchFn(requests, {
            progressMessage: null,
            progressDetails: null,
            onProgress: (cur, tot) => {
                recruitmentProgressSmoothed(true, 'Loading war reports…', `${opts.doneWarIds.size} saved · request ${cur} / ${tot}`, false);
            },
            onSuccess: (data, request) => {
                const report = normalizeRankedWarReport(data);
                const wid = request && request.warId;
                if (report && wid != null) rememberFinishedWar(report, opts, wid);
            }
        });
        flushRecruitmentTable();
        recruitmentProgressSmoothed(true, 'Loading war reports…', `${opts.doneWarIds.size} of ${total} wars saved`, true);
    }

    function setStatus(id, text) {
        const el = document.getElementById(id);
        if (el) el.textContent = text || '';
    }

    let recruitmentProgressTimer = null;
    let recruitmentProgressPending = null;

    function setProgress(show, message, details) {
        if (!show) {
            if (recruitmentProgressTimer) {
                clearTimeout(recruitmentProgressTimer);
                recruitmentProgressTimer = null;
            }
            recruitmentProgressPending = null;
        }
        const wrap = document.getElementById('recruitment-progress');
        const msg = document.getElementById('recruitment-progress-message');
        const det = document.getElementById('recruitment-progress-details');
        if (wrap) wrap.style.display = show ? 'block' : 'none';
        if (msg) msg.textContent = message || '';
        if (det) det.textContent = details || '';
    }

    /** Coalesce rapid progress text updates so older-war / batch loops do not thrash the DOM (and avoid fighting fetchWithRateLimit messages). */
    function recruitmentProgressSmoothed(show, message, details, force) {
        recruitmentProgressPending = { show, message, details };
        const flush = () => {
            recruitmentProgressTimer = null;
            const p = recruitmentProgressPending;
            recruitmentProgressPending = null;
            if (p) setProgress(p.show, p.message, p.details);
        };
        if (force) {
            if (recruitmentProgressTimer) clearTimeout(recruitmentProgressTimer);
            recruitmentProgressTimer = null;
            flush();
            return;
        }
        if (!recruitmentProgressTimer) {
            recruitmentProgressTimer = setTimeout(flush, 260);
        }
    }

    function setError(text) {
        const el = document.getElementById('recruitment-error');
        if (el) {
            const msg = text || '';
            if (msg && String(msg).indexOf('API Settings') !== -1) {
                el.innerHTML = escapeHtml(String(msg)).replace(
                    'API Settings',
                    '<a href="#" class="api-settings-open-link" style="color:#FFD700;text-decoration:underline;">API Settings</a>'
                );
            } else {
                el.textContent = msg;
            }
            el.style.display = text ? 'block' : 'none';
        }
    }

    function getSelectedRanks() {
        const checked = document.querySelectorAll('#recruitment-rank-checkboxes input:checked');
        return Array.from(checked).map(cb => cb.value);
    }

    /** Min. score to use when building list / fetching more: from Results filter (Min. score) if checked, else 0. */
    function getBuildMinScore() {
        const cb = document.getElementById('recruitment-filter-min-score-cb');
        const input = document.getElementById('recruitment-filter-min-score');
        if (!cb?.checked || !input) return 0;
        return Math.max(0, parseFloat(parseNumInput(input.value)) || 0);
    }

    /** Parse respect string (e.g. "1,234,567" or "277640") to number. */
    function parseRespect(str) {
        if (str == null || str === '') return NaN;
        const n = parseFloat(String(str).replace(/,/g, ''), 10);
        return Number.isFinite(n) ? n : NaN;
    }

    /** Get filtered and sorted list for display. Uses result filters and current sort. */
    function getDisplayList() {
        if (!playerList.length) return [];
        let list = playerList.slice();

        const ignoreContactedOn = document.getElementById('recruitment-filter-ignore-contacted')?.checked;
        if (ignoreContactedOn) {
            const contactedIds = getClickedPlayerIds();
            list = list.filter(p => !contactedIds.has(String(p.id)));
        }

        if (document.getElementById('recruitment-exclude-leader')?.checked) {
            list = list.filter(p => !p.isFactionLeader);
        }
        if (document.getElementById('recruitment-exclude-coleader')?.checked) {
            list = list.filter(p => !p.isFactionCoLeader);
        }

        const leaderHitsBelowOn = document.getElementById('recruitment-filter-leader-hits-below')?.checked;
        const leaderHitsBelowVal = Math.floor(parseNumInput(document.getElementById('recruitment-leader-hits-below')?.value || '10') || 10);
        if (leaderHitsBelowOn && Number.isFinite(leaderHitsBelowVal) && leaderHitsBelowVal >= 0) {
            const maxLeaderHits = leaderHitsBelowVal;
            list = list.filter(p => p.leaderWarHits == null || p.leaderWarHits < maxLeaderHits);
        }

        const factionRespectOn = document.getElementById('recruitment-filter-faction-respect')?.checked;
        if (factionRespectOn) {
            const respectAboveVal = parseNumInput(document.getElementById('recruitment-faction-respect-below')?.value);
            if (Number.isFinite(respectAboveVal) && respectAboveVal >= 0) {
                list = list.filter(p => {
                    const r = parseRespect(p.respect);
                    return !Number.isFinite(r) || r <= respectAboveVal;
                });
            }
        }

        const minWarHitsOn = document.getElementById('recruitment-filter-min-war-hits-cb')?.checked;
        if (minWarHitsOn) {
            const minHits = Math.floor(parseNumInput(document.getElementById('recruitment-filter-min-war-hits')?.value) || 0);
            if (Number.isFinite(minHits) && minHits > 0) {
                list = list.filter(p => (p.warHits || 0) >= minHits);
            }
        }

        const minScoreOn = document.getElementById('recruitment-filter-min-score-cb')?.checked;
        if (minScoreOn) {
            const minScoreFilter = parseNumInput(document.getElementById('recruitment-filter-min-score')?.value);
            if (Number.isFinite(minScoreFilter) && minScoreFilter > 0) {
                list = list.filter(p => (p.warScore || 0) >= minScoreFilter);
            }
        }

        const key = sortKey || 'warScore';
        const dir = sortDir === 1 ? 1 : -1;
        const contactedMap = getContactedTimestamps();
        list.sort((a, b) => {
            let va = a[key];
            let vb = b[key];
            if (key === 'lastContacted') {
                va = contactedMap[a.id] != null ? Number(contactedMap[a.id]) : -1;
                vb = contactedMap[b.id] != null ? Number(contactedMap[b.id]) : -1;
                return dir * (va - vb);
            }
            if (key === 'respectNum') {
                va = parseRespect(a.respect);
                vb = parseRespect(b.respect);
            }
            if (key === 'name' || key === 'factionName' || key === 'factionRank' || key === 'leader') {
                va = (va ?? '').toString().toLowerCase();
                vb = (vb ?? '').toString().toLowerCase();
                return dir * (va < vb ? -1 : va > vb ? 1 : 0);
            }
            if (key === 'bs') {
                va = a.bs != null ? Number(a.bs) : -1;
                vb = b.bs != null ? Number(b.bs) : -1;
            } else {
                va = Number(va);
                vb = Number(vb);
                if (!Number.isFinite(va)) va = -Infinity;
                if (!Number.isFinite(vb)) vb = -Infinity;
            }
            return dir * (va - vb);
        });
        return list;
    }

    function loadSelections() {
        const warCountEl = document.getElementById('recruitment-war-count');
        const winnerEl = document.getElementById('recruitment-winner-filter');
        if (warCountEl) { const v = localStorage.getItem(STORAGE_KEYS.warCount); if (v !== null) warCountEl.value = v; }
        if (winnerEl) { const v = localStorage.getItem(STORAGE_KEYS.winnerFilter); if (v !== null) winnerEl.value = v; }
        const leaderHitsBelowEl = document.getElementById('recruitment-filter-leader-hits-below');
        if (leaderHitsBelowEl) { const v = localStorage.getItem(STORAGE_KEYS.filterLeaderHitsBelow); leaderHitsBelowEl.checked = v === '1'; }
        const leaderHitsBelowValEl = document.getElementById('recruitment-leader-hits-below');
        if (leaderHitsBelowValEl) { const v = localStorage.getItem(STORAGE_KEYS.leaderHitsBelowValue); if (v !== null) leaderHitsBelowValEl.value = formatNumInput(v) || v; }
        const factionRespectCb = document.getElementById('recruitment-filter-faction-respect');
        if (factionRespectCb) { const v = localStorage.getItem(STORAGE_KEYS.filterFactionRespect); factionRespectCb.checked = v === '1'; }
        const factionRespectBelowEl = document.getElementById('recruitment-faction-respect-below');
        if (factionRespectBelowEl) { const v = localStorage.getItem(STORAGE_KEYS.factionRespectBelow); if (v !== null) factionRespectBelowEl.value = formatNumInput(v) || v; }
        const minWarHitsCb = document.getElementById('recruitment-filter-min-war-hits-cb');
        if (minWarHitsCb) { const v = localStorage.getItem(STORAGE_KEYS.filterMinWarHitsCb); minWarHitsCb.checked = v === '1'; }
        const minWarHitsEl = document.getElementById('recruitment-filter-min-war-hits');
        if (minWarHitsEl) { const v = localStorage.getItem(STORAGE_KEYS.filterMinWarHits); if (v !== null) minWarHitsEl.value = formatNumInput(v) || v; }
        const minScoreCb = document.getElementById('recruitment-filter-min-score-cb');
        if (minScoreCb) { const v = localStorage.getItem(STORAGE_KEYS.filterMinScoreCb); minScoreCb.checked = v === '1'; }
        const minScoreFilterEl = document.getElementById('recruitment-filter-min-score');
        if (minScoreFilterEl) { const v = localStorage.getItem(STORAGE_KEYS.filterMinScore); if (v !== null) minScoreFilterEl.value = formatNumInput(v) || v; }
        const ignoreContactedCb = document.getElementById('recruitment-filter-ignore-contacted');
        if (ignoreContactedCb) { const v = localStorage.getItem(STORAGE_KEYS.filterIgnoreContacted); ignoreContactedCb.checked = v === '1'; }
        const exL = document.getElementById('recruitment-exclude-leader');
        if (exL) { const v = localStorage.getItem(STORAGE_KEYS.excludeLeader); exL.checked = v === '1'; }
        const exCL = document.getElementById('recruitment-exclude-coleader');
        if (exCL) { const v = localStorage.getItem(STORAGE_KEYS.excludeCoLeader); exCL.checked = v === '1'; }
        const sk = localStorage.getItem(STORAGE_KEYS.sortKey);
        const sd = localStorage.getItem(STORAGE_KEYS.sortDir);
        if (sk) sortKey = sk;
        if (sd) sortDir = parseInt(sd, 10) === 1 ? 1 : -1;
        restoreRankCheckboxes();
        updateResultFilterVisibility();
    }

    /** Show/hide conditional inputs based on checkbox state. */
    function updateResultFilterVisibility() {
        const leaderWrap = document.getElementById('recruitment-leader-hits-below-wrap');
        if (leaderWrap) leaderWrap.style.display = document.getElementById('recruitment-filter-leader-hits-below')?.checked ? 'inline' : 'none';
        const respectWrap = document.getElementById('recruitment-faction-respect-wrap');
        if (respectWrap) respectWrap.style.display = document.getElementById('recruitment-filter-faction-respect')?.checked ? 'inline' : 'none';
        const minWarHitsWrap = document.getElementById('recruitment-min-war-hits-wrap');
        if (minWarHitsWrap) minWarHitsWrap.style.display = document.getElementById('recruitment-filter-min-war-hits-cb')?.checked ? 'inline' : 'none';
        const minScoreWrap = document.getElementById('recruitment-min-score-wrap');
        if (minScoreWrap) minScoreWrap.style.display = document.getElementById('recruitment-filter-min-score-cb')?.checked ? 'inline' : 'none';
    }

    function saveSelections() {
        const warCountEl = document.getElementById('recruitment-war-count');
        const winnerEl = document.getElementById('recruitment-winner-filter');
        if (warCountEl) localStorage.setItem(STORAGE_KEYS.warCount, warCountEl.value);
        if (winnerEl) localStorage.setItem(STORAGE_KEYS.winnerFilter, winnerEl.value);
        const leaderHitsBelowEl = document.getElementById('recruitment-filter-leader-hits-below');
        if (leaderHitsBelowEl) localStorage.setItem(STORAGE_KEYS.filterLeaderHitsBelow, leaderHitsBelowEl.checked ? '1' : '0');
        const leaderHitsBelowValEl = document.getElementById('recruitment-leader-hits-below');
        if (leaderHitsBelowValEl) localStorage.setItem(STORAGE_KEYS.leaderHitsBelowValue, String(leaderHitsBelowValEl.value).replace(/,/g, ''));
        const factionRespectCb = document.getElementById('recruitment-filter-faction-respect');
        if (factionRespectCb) localStorage.setItem(STORAGE_KEYS.filterFactionRespect, factionRespectCb.checked ? '1' : '0');
        const factionRespectBelowEl = document.getElementById('recruitment-faction-respect-below');
        if (factionRespectBelowEl) localStorage.setItem(STORAGE_KEYS.factionRespectBelow, String(factionRespectBelowEl.value).replace(/,/g, ''));
        const minWarHitsCb = document.getElementById('recruitment-filter-min-war-hits-cb');
        if (minWarHitsCb) localStorage.setItem(STORAGE_KEYS.filterMinWarHitsCb, minWarHitsCb.checked ? '1' : '0');
        const minWarHitsEl = document.getElementById('recruitment-filter-min-war-hits');
        if (minWarHitsEl) localStorage.setItem(STORAGE_KEYS.filterMinWarHits, String(minWarHitsEl.value).replace(/,/g, ''));
        const minScoreCb = document.getElementById('recruitment-filter-min-score-cb');
        if (minScoreCb) localStorage.setItem(STORAGE_KEYS.filterMinScoreCb, minScoreCb.checked ? '1' : '0');
        const minScoreFilterEl = document.getElementById('recruitment-filter-min-score');
        if (minScoreFilterEl) localStorage.setItem(STORAGE_KEYS.filterMinScore, String(minScoreFilterEl.value).replace(/,/g, ''));
        const ignoreContactedCb = document.getElementById('recruitment-filter-ignore-contacted');
        if (ignoreContactedCb) localStorage.setItem(STORAGE_KEYS.filterIgnoreContacted, ignoreContactedCb.checked ? '1' : '0');
        const exL = document.getElementById('recruitment-exclude-leader');
        if (exL) localStorage.setItem(STORAGE_KEYS.excludeLeader, exL.checked ? '1' : '0');
        const exCL = document.getElementById('recruitment-exclude-coleader');
        if (exCL) localStorage.setItem(STORAGE_KEYS.excludeCoLeader, exCL.checked ? '1' : '0');
        localStorage.setItem(STORAGE_KEYS.sortKey, sortKey);
        localStorage.setItem(STORAGE_KEYS.sortDir, String(sortDir));
        try {
            localStorage.setItem(STORAGE_KEYS.rankSelection, JSON.stringify(getSelectedRanks()));
        } catch (e) { /* ignore */ }
    }

    function restoreRankCheckboxes() {
        let saved = [];
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.rankSelection);
            if (raw) saved = JSON.parse(raw);
        } catch (e) { /* ignore */ }
        if (!Array.isArray(saved)) saved = [];
        const container = document.getElementById('recruitment-rank-checkboxes');
        if (!container) return;
        container.querySelectorAll('input[type="checkbox"]').forEach(cb => {
            cb.checked = saved.includes(cb.value);
        });
    }

    const RANK_ORDER = ['Diamond', 'Platinum', 'Gold', 'Silver', 'Bronze', 'Unranked'];

    /** Return true if faction rank (e.g. "Gold 2") matches selected base rank (e.g. "Gold"). */
    function rankMatchesSelected(factionRank, selectedRanks) {
        if (!factionRank || !selectedRanks.length) return false;
        const r = String(factionRank).trim();
        return selectedRanks.some(base => r === base || r.startsWith(base + ' '));
    }

    function renderRankCheckboxes() {
        const sorted = RANK_ORDER.slice();
        const container = document.getElementById('recruitment-rank-checkboxes');
        if (!container) return;
        container.innerHTML = sorted.map(r => `<label style="margin-right: 12px;"><input type="checkbox" value="${escapeHtml(r)}"> ${escapeHtml(r)}</label>`).join('') || '<span style="color:#888;">No ranks in faction list</span>';
        restoreRankCheckboxes();
    }

    function initRecruitment() {
        (function injectRecruitmentPlayerHeaders() {
            const th1 = document.querySelector('#recruitment-table thead th[data-sort="name"]');
            if (th1 && !th1.dataset.toolsMemberHeader) {
                th1.dataset.toolsMemberHeader = '1';
                th1.innerHTML = window.toolsMemberColumnHeaderWrap('<span>Player</span>', { align: 'flex-start' });
            }
            const th2 = document.querySelector('#recruitment-detailed-table thead th:first-child');
            if (th2 && !th2.dataset.toolsMemberHeader) {
                th2.dataset.toolsMemberHeader = '1';
                th2.innerHTML = window.toolsMemberColumnHeaderWrap('<span>Player</span>', { align: 'flex-start' });
            }
        })();

        const fetchWarsBtn = document.getElementById('recruitment-fetch-wars');
        const buildListBtn = document.getElementById('recruitment-build-list');

        fetchWarsBtn?.addEventListener('click', async () => {
            const apiKey = getApiKey();
            if (!apiKey) { setError('Please enter your API key in the sidebar.'); return; }
            setError('');
            setStatus('recruitment-step1-status', 'Fetching…');
            setProgress(true, 'Fetching wars and faction list…', '');

            try {
                const count = Math.max(1, Math.min(500, parseInt(document.getElementById('recruitment-war-count')?.value || '100', 10)));
                const [wars, facList] = await Promise.all([
                    fetchTornRankedWars(apiKey, count),
                    fetchFactionSnapshot(apiKey)
                ]);
                rankedWarsList = wars.slice(0, count);
                quickListTotal = lastRankedWarFetchStats.hasMore ? wars.length + 1 : wars.length;
                factionMap = facList;
                const skippedOngoing = lastRankedWarFetchStats.skippedOngoing;
                const skippedNote = skippedOngoing ? ` Walked past ${skippedOngoing} still in progress; those are not in this list.` : '';
                if (!rankedWarsList.length) {
                    setError(lastRankedWarFetchNote || 'Torn returned no finished ranked wars.');
                    setStatus('recruitment-step1-status', `Loaded 0 finished wars.${skippedNote} ${Object.keys(factionMap).length} factions (Torn daily snapshot).`);
                } else {
                    setError('');
                    setStatus('recruitment-step1-status', `Loaded ${rankedWarsList.length} finished wars.${skippedNote} ${Object.keys(factionMap).length} factions (Torn daily snapshot).`);
                }
                setProgress(false);
                renderRankCheckboxes();
                updateFetchButtonVisibility();
                const resultsSectionEarly = document.getElementById('recruitment-results-section');
                if (resultsSectionEarly) resultsSectionEarly.style.display = '';
                renderTable();
                const detailsBtnEarly = document.getElementById('recruitment-fetch-player-details');
                if (detailsBtnEarly) detailsBtnEarly.disabled = playerList.length === 0;
                const step2Section = document.getElementById('recruitment-step2-section');
                if (step2Section) step2Section.style.display = '';
            } catch (e) {
                let msg = e.message || 'Failed to fetch.';
                if (msg === 'Failed to fetch' || (e.name && e.name === 'TypeError')) {
                    msg = 'Torn API request failed (often CORS or timeout). Try again in a few minutes; if you\'re on localhost, the browser may block cross-origin requests to api.torn.com.';
                }
                setError(msg);
                setStatus('recruitment-step1-status', '');
                setProgress(false);
            }
        });

        buildListBtn?.addEventListener('click', async () => {
            const apiKey = getApiKey();
            if (!apiKey) { setError('Please enter your API key in the sidebar.'); return; }
            if (!rankedWarsList.length) {
                setError(factionMap && Object.keys(factionMap).length
                    ? (lastRankedWarFetchNote || 'Torn returned no finished wars. Fetch wars again.')
                    : 'Run Step 1 first.');
                return;
            }

            if (recruitmentBuildRunning) {
                setError('War reports are still loading. Players already found are in the list and saved in this browser.');
                return;
            }
            setError('');
            const winnerFilter = document.getElementById('recruitment-winner-filter')?.value || 'both';
            const minScore = getBuildMinScore();
            const selectedRanks = getSelectedRanks();
            const seeded = seedRecruitmentBuild();
            const progressMsg = document.getElementById('recruitment-progress-message');
            const progressDet = document.getElementById('recruitment-progress-details');
            const progressOpts = progressMsg && progressDet ? { progressMessage: progressMsg, progressDetails: progressDet } : {};

            recruitmentBuildRunning = true;
            try {
                if (seeded.savedWars) {
                    publishRecruitmentPlayers(seeded.playerMap, seeded.leaderWarHits, `Continuing from ${seeded.savedWars} saved wars.`);
                    flushRecruitmentTable();
                }
                await processWarsIntoPlayerMap(apiKey, rankedWarsList, {
                    playerMap: seeded.playerMap,
                    leaderWarHits: seeded.leaderWarHits,
                    doneWarIds: seeded.doneWarIds,
                    winnerFilter,
                    minScore,
                    selectedRanks
                }, progressOpts);
                flushRecruitmentTable();
                saveSelections();
                setProgress(false);
            } catch (e) {
                flushRecruitmentTable();
                setProgress(false);
                setError((e && e.message) || 'War reports stopped early. Players already found are saved. Build again to continue.');
                return;
            } finally {
                recruitmentBuildRunning = false;
            }
            const resultsSection = document.getElementById('recruitment-results-section');
            if (resultsSection) resultsSection.style.display = '';
            const missed = rankedWarsList.filter(w => !seeded.doneWarIds.has(String(w.warId))).length;
            setStatus('recruitment-step2-status', missed
                ? `Found ${playerList.length} players. ${missed} wars still missing. Build again to continue.`
                : `Found ${playerList.length} players.`);
            renderTable();
            const detailsBtn = document.getElementById('recruitment-fetch-player-details');
            if (detailsBtn) detailsBtn.disabled = playerList.length === 0;
            updateFetchMoreAndOlderButtons();
            ensureBattleStatsFetched();
        });

        /** Fetch more stays on the quick list. Fetch older stays available once any wars are loaded. */
        function updateFetchButtonVisibility() {
            const fetchWarsBtnEl = document.getElementById('recruitment-fetch-wars');
            const fetchMoreBtn = document.getElementById('recruitment-fetch-more');
            const fetchOlderBtn = document.getElementById('recruitment-fetch-older');
            if (!fetchWarsBtnEl || !fetchMoreBtn || !fetchOlderBtn) return;
            const hasWars = rankedWarsList.length > 0;
            const quickListExhausted = rankedWarsList.length >= quickListTotal;
            fetchWarsBtnEl.style.display = hasWars ? 'none' : '';
            fetchMoreBtn.style.display = hasWars && !quickListExhausted ? '' : 'none';
            fetchOlderBtn.style.display = hasWars ? '' : 'none';
            fetchMoreBtn.disabled = false;
            fetchOlderBtn.disabled = !hasWars;
        }

        function updateFetchMoreAndOlderButtons() {
            updateFetchButtonVisibility();
        }

        updateFetchButtonVisibility();

        const fetchMoreBtn = document.getElementById('recruitment-fetch-more');
        fetchMoreBtn?.addEventListener('click', async () => {
            const apiKey = getApiKey();
            if (!apiKey) { setError('Please enter your API key in the sidebar.'); return; }
            if (!rankedWarsList.length) { setError('Run Step 1 first.'); return; }

            setError('');
            const winnerFilter = document.getElementById('recruitment-winner-filter')?.value || 'both';
            const minScore = getBuildMinScore();
            const selectedRanks = getSelectedRanks();

            setProgress(true, 'Fetching more wars…', '');
            let allWars;
            try {
                allWars = await fetchTornRankedWars(apiKey, Math.min(500, rankedWarsList.length + FETCH_MORE_INCREMENT));
            } catch (e) {
                setError(e.message || 'Failed to fetch wars.');
                setProgress(false);
                return;
            }
            quickListTotal = lastRankedWarFetchStats.hasMore ? allWars.length + 1 : allWars.length;
            const currentCount = rankedWarsList.length;
            const newCount = Math.min(currentCount + FETCH_MORE_INCREMENT, allWars.length);
            const warsToProcess = allWars.slice(currentCount, newCount);
            if (warsToProcess.length === 0) {
                setProgress(false);
                updateFetchMoreAndOlderButtons();
                setStatus('recruitment-step2-status', 'No more wars in quick list. Use "Fetch older wars (slower)" to load more by war ID.');
                return;
            }

            const seeded = seedRecruitmentBuild();
            const progressMsg = document.getElementById('recruitment-progress-message');
            const progressDet = document.getElementById('recruitment-progress-details');
            const progressOpts = progressMsg && progressDet ? { progressMessage: progressMsg, progressDetails: progressDet } : {};
            await processWarsIntoPlayerMap(apiKey, warsToProcess, {
                playerMap: seeded.playerMap,
                leaderWarHits: seeded.leaderWarHits,
                doneWarIds: seeded.doneWarIds,
                winnerFilter,
                minScore,
                selectedRanks
            }, progressOpts);

            rankedWarsList = allWars.slice(0, newCount);
            flushRecruitmentTable();

            saveSelections();
            setProgress(false);
            setStatus('recruitment-step1-status', `Loaded ${rankedWarsList.length} wars and ${Object.keys(factionMap).length} factions (Torn daily snapshot).`);
            updateFetchMoreAndOlderButtons();
            setStatus('recruitment-step2-status', `Found ${playerList.length} players (${rankedWarsList.length} wars).`);
            renderTable();
            const detailsBtn = document.getElementById('recruitment-fetch-player-details');
            if (detailsBtn) detailsBtn.disabled = playerList.length === 0;
            ensureBattleStatsFetched();
        });

        const fetchOlderBtn = document.getElementById('recruitment-fetch-older');
        fetchOlderBtn?.addEventListener('click', async () => {
            const apiKey = getApiKey();
            if (!apiKey) { setError('Please enter your API key in the sidebar.'); return; }
            if (!rankedWarsList.length) { setError('Run Step 1 first.'); return; }

            setError('');
            const winnerFilter = document.getElementById('recruitment-winner-filter')?.value || 'both';
            const minScore = getBuildMinScore();
            const selectedRanks = getSelectedRanks();

            const seeded = seedRecruitmentBuild();
            setProgress(true, 'Fetching older wars by ID…', 'One request per war (slower).');
            const progressMsg = document.getElementById('recruitment-progress-message');
            const progressDet = document.getElementById('recruitment-progress-details');
            const progressOpts = progressMsg && progressDet ? { progressMessage: progressMsg, progressDetails: progressDet } : {};
            const warCountInput = document.getElementById('recruitment-war-count')?.value;
            let added;
            try {
                added = await fetchOlderWarsByWarId(apiKey, {
                    playerMap: seeded.playerMap,
                    leaderWarHits: seeded.leaderWarHits,
                    doneWarIds: seeded.doneWarIds,
                    winnerFilter,
                    minScore,
                    selectedRanks
                }, progressOpts, warCountInput);
            } catch (e) {
                flushRecruitmentTable();
                setError((e && e.message) || 'Older wars stopped early. Players already found are saved.');
                setProgress(false);
                return;
            }
            flushRecruitmentTable();
            saveSelections();
            setProgress(false);
            setStatus('recruitment-step1-status', `Loaded ${rankedWarsList.length} wars and ${Object.keys(factionMap).length} factions (Torn daily snapshot).`);
            updateFetchMoreAndOlderButtons();
            setStatus('recruitment-step2-status', added > 0
                ? `Added ${added} older war(s). ${playerList.length} players (${rankedWarsList.length} wars).`
                : `No older wars found. ${playerList.length} players (${rankedWarsList.length} wars).`);
            renderTable();
            const detailsBtn = document.getElementById('recruitment-fetch-player-details');
            if (detailsBtn) detailsBtn.disabled = playerList.length === 0;
            ensureBattleStatsFetched();
        });

        document.getElementById('recruitment-war-count')?.addEventListener('change', saveSelections);
        document.getElementById('recruitment-war-count')?.addEventListener('input', saveSelections);
        document.getElementById('recruitment-winner-filter')?.addEventListener('change', saveSelections);
        document.getElementById('recruitment-rank-checkboxes')?.addEventListener('change', saveSelections);

        function applyResultFiltersAndSave() {
            renderTable();
            saveSelections();
            scheduleBattleStats();
        }
        document.getElementById('recruitment-filter-leader-hits-below')?.addEventListener('change', () => {
            updateResultFilterVisibility();
            applyResultFiltersAndSave();
        });
        function formatInputOnBlur(el) {
            if (!el) return;
            el.addEventListener('blur', () => {
                const formatted = formatNumInput(el.value);
                if (formatted !== '') el.value = formatted;
                applyResultFiltersAndSave();
            });
        }
        formatInputOnBlur(document.getElementById('recruitment-leader-hits-below'));
        formatInputOnBlur(document.getElementById('recruitment-faction-respect-below'));
        formatInputOnBlur(document.getElementById('recruitment-filter-min-war-hits'));
        formatInputOnBlur(document.getElementById('recruitment-filter-min-score'));

        document.getElementById('recruitment-leader-hits-below')?.addEventListener('input', applyResultFiltersAndSave);
        document.getElementById('recruitment-leader-hits-below')?.addEventListener('change', applyResultFiltersAndSave);
        document.getElementById('recruitment-filter-faction-respect')?.addEventListener('change', () => {
            updateResultFilterVisibility();
            applyResultFiltersAndSave();
        });
        document.getElementById('recruitment-faction-respect-below')?.addEventListener('input', applyResultFiltersAndSave);
        document.getElementById('recruitment-faction-respect-below')?.addEventListener('change', applyResultFiltersAndSave);
        document.getElementById('recruitment-filter-min-war-hits-cb')?.addEventListener('change', () => {
            updateResultFilterVisibility();
            applyResultFiltersAndSave();
        });
        document.getElementById('recruitment-filter-min-war-hits')?.addEventListener('input', applyResultFiltersAndSave);
        document.getElementById('recruitment-filter-min-war-hits')?.addEventListener('change', applyResultFiltersAndSave);
        document.getElementById('recruitment-filter-min-score-cb')?.addEventListener('change', () => {
            updateResultFilterVisibility();
            applyResultFiltersAndSave();
        });
        document.getElementById('recruitment-filter-min-score')?.addEventListener('input', applyResultFiltersAndSave);
        document.getElementById('recruitment-filter-min-score')?.addEventListener('change', applyResultFiltersAndSave);
        document.getElementById('recruitment-filter-ignore-contacted')?.addEventListener('change', applyResultFiltersAndSave);
        document.getElementById('recruitment-exclude-leader')?.addEventListener('change', applyResultFiltersAndSave);
        document.getElementById('recruitment-exclude-coleader')?.addEventListener('change', applyResultFiltersAndSave);

        document.getElementById('recruitment-table')?.addEventListener('click', (e) => {
            const th = e.target.closest('th.recruitment-sort');
            if (th) {
                const k = th.getAttribute('data-sort');
                if (!k) return;
                if (sortKey === k) sortDir = sortDir === 1 ? -1 : 1;
                else { sortKey = k; sortDir = -1; }
                saveSelections();
                renderTable();
                return;
            }
            const link = e.target.closest('a[data-player-id].recruitment-player-link');
            if (link) {
                const id = link.getAttribute('data-player-id');
                if (id) {
                    saveClickedPlayerId(id);
                    const row = link.closest('tr');
                    const cb = row?.querySelector('input.recruitment-contacted-cb');
                    if (cb) cb.checked = true;
                }
            }
        });

        document.getElementById('recruitment-detailed-table')?.addEventListener('click', (e) => {
            const link = e.target.closest('a[data-player-id].recruitment-player-link');
            if (link) {
                const id = link.getAttribute('data-player-id');
                if (id) {
                    saveClickedPlayerId(id);
                    const row = link.closest('tr');
                    const cb = row?.querySelector('input.recruitment-contacted-cb');
                    if (cb) cb.checked = true;
                    const cells = row?.querySelectorAll('td');
                    if (cells && cells.length >= 2) cells[1].textContent = '0d';
                }
            }
        });

        loadSelections();
        const savedBuild = loadRecruitmentBuildCache();
        if (savedBuild && savedBuild.players.length) {
            playerList = savedBuild.players;
            const resultsSection = document.getElementById('recruitment-results-section');
            if (resultsSection) resultsSection.style.display = '';
            const step2 = document.getElementById('recruitment-step2-section');
            if (step2) step2.style.display = '';
            setStatus('recruitment-step2-status', `Saved ${playerList.length} players from ${savedBuild.doneWarIds.length} wars. Build again to continue.`);
            applyMemoryBattleStats(playerList);
            renderTable();
            scheduleBattleStats();
            const detailsBtn = document.getElementById('recruitment-fetch-player-details');
            if (detailsBtn) detailsBtn.disabled = playerList.length === 0;
        }

        document.getElementById('recruitment-fetch-player-details')?.addEventListener('click', async () => {
            const apiKey = getApiKey();
            if (!apiKey) { setError('Please enter your API key in the sidebar.'); return; }

            const list = getDisplayList();
            const ids = list.map(p => p.id).filter(id => id != null && String(id).trim() !== '' && /^\d+$/.test(String(id)));
            if (ids.length === 0) {
                setError('No filtered players to fetch. Adjust filters or build the list first.');
                return;
            }

            setError('');
            recruitmentDetailsRunning = true;
            applyMemoryBattleStats(list);
            scheduleBattleStats();
            setProgress(true, 'Fetching player details (personalstats)…', `0 / ${ids.length}`);

            const tbody = document.getElementById('recruitment-detailed-table')?.querySelector('tbody');
            const section = document.getElementById('recruitment-detailed-section');
            const contactedMap = getContactedTimestamps();
            const listById = {};
            list.forEach(p => { listById[String(p.id)] = p; });
            if (tbody && section) {
                tbody.innerHTML = list.map(p => detailedPlayerRow(p, null, contactedMap)).join('');
                section.style.display = 'block';
            }

            const batchFn = window.batchApiCallsWithRateLimit;
            if (typeof batchFn !== 'function') {
                recruitmentDetailsRunning = false;
                setError('App batch API not available.');
                setProgress(false);
                return;
            }

            const requests = ids.map(id => ({
                url: `https://api.torn.com/user/${id}?selections=personalstats&key=${apiKey}`,
                playerId: id
            }));

            let lastDetailOk = 0;
            try {
                await batchFn(requests, {
                    progressMessage: null,
                    progressDetails: null,
                    onProgress: (cur, total, ok) => {
                        lastDetailOk = ok;
                        recruitmentProgressSmoothed(true, 'Fetching player details (personalstats)…', `${ok} ok · ${cur} / ${total}`, false);
                    },
                    onSuccess: (data, request) => {
                        const id = request && request.playerId != null ? String(request.playerId) : '';
                        const p = listById[id];
                        if (!p || !tbody) return;
                        const row = tbody.querySelector(`tr[data-player-id="${id}"]`);
                        const html = detailedPlayerRow(p, data, contactedMap);
                        if (row) row.outerHTML = html;
                        else tbody.insertAdjacentHTML('beforeend', html);
                    }
                });
            } catch (e) {
                setError(e.message || 'Failed to fetch player details.');
                recruitmentDetailsRunning = false;
                setProgress(false);
                return;
            }

            recruitmentDetailsRunning = false;
            recruitmentProgressSmoothed(true, 'Fetching player details (personalstats)…', `${lastDetailOk} ok · ${ids.length} / ${ids.length}`, true);
            setProgress(false);
        });
    }

    function detailedPlayerRow(p, data, contactedMap) {
        const ps = (data && data.personalstats) || {};
        const warHits = ps.rankedwarhits != null ? ps.rankedwarhits : (p.warHits ?? 0);
        const estStats = p.bs != null ? Number(p.bs).toLocaleString() : '—';
        const networth = (ps.networth != null) ? Number(ps.networth).toLocaleString() : '—';
        const biggestHit = (ps.bestdamage != null) ? Number(ps.bestdamage).toLocaleString() : '—';
        const contacted = contactedMap[p.id] != null;
        const lastContactedText = formatLastContactedShort(contactedMap[p.id]);
        return `<tr data-player-id="${escapeHtml(String(p.id))}">
            <td><input type="checkbox" class="recruitment-contacted-cb" data-player-id="${escapeHtml(p.id)}" disabled title="Checked when you have opened this player's profile" ${contacted ? ' checked' : ''}><a href="https://www.torn.com/profiles.php?XID=${escapeHtml(p.id)}" target="_blank" rel="noopener" class="recruitment-player-link" data-player-id="${escapeHtml(p.id)}" style="color: var(--accent-color); margin-left: 6px;"${window.toolsMemberLinkAttrs(p.name, p.id)}>${escapeHtml(window.toolsFormatMemberDisplayLabel({ name: p.name, id: p.id }, window.toolsGetShowMemberIdInBrackets()))}</a></td>
            <td>${escapeHtml(lastContactedText)}</td>
            <td>${escapeHtml(String(p.level))}</td>
            <td data-est-stats>${estStats}</td>
            <td>${Number(warHits).toLocaleString()}</td>
            <td>${(ps.energydrinkused != null) ? Number(ps.energydrinkused).toLocaleString() : '—'}</td>
            <td>${(ps.xantaken != null) ? Number(ps.xantaken).toLocaleString() : '—'}</td>
            <td>$${networth}</td>
            <td>${biggestHit}</td>
            <td>${(ps.refills != null) ? Number(ps.refills).toLocaleString() : '—'}</td>
        </tr>`;
    }

    function renderTable() {
        const tbody = document.getElementById('recruitment-table')?.querySelector('tbody');
        const summary = document.getElementById('recruitment-results-summary');
        if (!tbody) return;

        const list = getDisplayList();
        const contactedMap = getContactedTimestamps();
        tbody.innerHTML = list.map(p => {
            const bsText = p.bs != null ? Number(p.bs).toLocaleString() : '—';
            const leaderDisplay = p.leader || '—';
            const leaderText = p.leaderWarHits != null ? `${escapeHtml(leaderDisplay)} (${p.leaderWarHits})` : escapeHtml(leaderDisplay);
            const contacted = contactedMap[p.id] != null;
            const lastContactedText = formatLastContactedShort(contactedMap[p.id]);
            return `<tr>
                <td><input type="checkbox" class="recruitment-contacted-cb" data-player-id="${escapeHtml(p.id)}" disabled title="Checked when you have opened this player's profile" ${contacted ? ' checked' : ''}><a href="https://www.torn.com/profiles.php?XID=${escapeHtml(p.id)}" target="_blank" rel="noopener" class="recruitment-player-link" data-player-id="${escapeHtml(p.id)}" style="color: var(--accent-color); margin-left: 6px;"${window.toolsMemberLinkAttrs(p.name, p.id)}>${escapeHtml(window.toolsFormatMemberDisplayLabel({ name: p.name, id: p.id }, window.toolsGetShowMemberIdInBrackets()))}</a></td>
                <td>${escapeHtml(lastContactedText)}</td>
                <td>${escapeHtml(String(p.level))}</td>
                <td>${escapeHtml(String(p.warHits))}</td>
                <td>${escapeHtml(String(p.warScore))}</td>
                <td>${p.rankId ? (() => {
                    const url = 'https://www.torn.com/war.php?step=rankreport&rankID=' + escapeHtml(p.rankId);
                    const label = (p.warResultText && p.warResultText !== '—') ? p.warResultText : 'View war';
                    return `<a href="${url}" target="_blank" rel="noopener" style="color: var(--accent-color);">${escapeHtml(label)}</a>`;
                })() : '—'}</td>
                <td>${escapeHtml(p.factionName)}</td>
                <td>${escapeHtml(p.factionRank)}</td>
                <td>${(function () { const r = parseRespect(p.respect); return Number.isFinite(r) ? escapeHtml(r.toLocaleString()) : escapeHtml(p.respect || '—'); })()}</td>
                <td>${leaderText}</td>
                <td>${bsText}</td>
            </tr>`;
        }).join('');

        if (summary) {
            if (list.length === playerList.length) summary.textContent = playerList.length ? `${playerList.length} players` : '';
            else summary.textContent = `${list.length} of ${playerList.length} players`;
        }

        document.querySelectorAll('#recruitment-table thead th.recruitment-sort').forEach(th => {
            const k = th.getAttribute('data-sort');
            th.style.cursor = 'pointer';
            th.title = 'Click to sort';
            th.classList.toggle('recruitment-sort-asc', k === sortKey && sortDir === 1);
            th.classList.toggle('recruitment-sort-desc', k === sortKey && sortDir === -1);
        });
    }

    window.initRecruitment = initRecruitment;

    if (!window._recruitmentToolsMemberIdListener) {
        window._recruitmentToolsMemberIdListener = true;
        window.addEventListener('toolsMemberIdDisplayChanged', () => {
            if (typeof renderTable === 'function') renderTable();
        });
    }
})();
