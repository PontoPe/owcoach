/* ow_stats.js — shared OverFast data + trend/goal engine.
 * Used by ow_pick_helper.html (sync + leak board) and performance.html (trends/goals).
 * Pure client-side. State lives in localStorage:
 *   owph_stats_v1   - latest trimmed per-hero stats (pick helper reads this)
 *   owph_history_v1 - dated snapshots of the full OverFast summary (one per day)
 *   owph_goals_v1   - user-defined goals
 *
 * Trends work by DIFFERENCING cumulative career totals between two snapshots, so a
 * "this week" rate = (totals_now - totals_then) / (time_now - time_then). OverFast
 * has no per-match history, so this is the only way to isolate a time window.
 */
(function (global) {
  "use strict";
  const OVERFAST = "https://overfast-api.tekrop.fr";
  const STATS_KEY = "owph_stats_v1", HIST_KEY = "owph_history_v1", GOALS_KEY = "owph_goals_v1", MATCHES_KEY = "owph_matches_v1";
  const DEATH_BASE = 8.4;
  const DAY = 864e5;

  // player's pool: app display name -> OverFast hero key
  const APP_TO_OVERFAST = {
    Sojourn: "sojourn", Widow: "widowmaker", Ashe: "ashe", Hanzo: "hanzo", Emre: "emre", Shion: "shion",
    Genji: "genji", Tracer: "tracer", Sombra: "sombra", Echo: "echo", Cassidy: "cassidy",
    Ana: "ana", Baptiste: "baptiste", Illari: "illari", Zenyatta: "zenyatta"
  };
  const ROLE = {
    Sojourn: "dps", Widow: "dps", Ashe: "dps", Hanzo: "dps", Emre: "dps", Shion: "dps",
    Genji: "dps", Tracer: "dps", Sombra: "dps", Echo: "dps", Cassidy: "dps",
    Ana: "support", Baptiste: "support", Illari: "support", Zenyatta: "support"
  };
  const KEY_TO_APP = Object.fromEntries(Object.entries(APP_TO_OVERFAST).map(([a, k]) => [k, a]));
  const HIGHER_BETTER = { winrate: true, elims10: true, kda: true, games: true, deaths10: false };
  const METRIC_LABEL = { deaths10: "Deaths/10", winrate: "Winrate", elims10: "Elims/10", kda: "KDA", games: "Games" };

  function jget(k, def) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } }
  function jset(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  const getHistory = () => jget(HIST_KEY, []);
  const getGoals = () => jget(GOALS_KEY, []);
  const saveGoals = g => jset(GOALS_KEY, g);
  const dayOf = ts => new Date(ts).toISOString().slice(0, 10);

  // manual match log: real per-match rows {id, ts, hero, result:'W'|'L'|'D', map, mode, e, a, d, dur(sec)}
  const getMatches = () => jget(MATCHES_KEY, []);
  const saveMatches = m => jset(MATCHES_KEY, m);
  function addMatch(m) { const a = getMatches(); a.push(Object.assign({ id: "m" + Date.now() }, m)); saveMatches(a); return a; }
  function deleteMatch(id) { const a = getMatches().filter(x => x.id !== id); saveMatches(a); return a; }
  function aggregate(sel) {
    let w = 0, d = 0, e = 0, a = 0, dur = 0;
    for (const m of sel) { if (m.result === "W") w++; d += +m.d || 0; e += +m.e || 0; a += +m.a || 0; dur += +m.dur || 0; }
    const g = sel.length, per10 = x => dur > 0 ? x / (dur / 600) : null;
    return { games: g, wins: w, winrate: g ? w / g * 100 : null, deaths10: per10(d), elims10: per10(e), kda: d > 0 ? (e + a) / d : (g ? e + a : null) };
  }
  function matchAgg(matches, scope, startTs, endTs) {
    return aggregate(matches.filter(m => (scope === "overall" || m.hero === scope)
      && (startTs == null || m.ts >= startTs) && (endTs == null || m.ts <= endTs)));
  }
  // rolling average over the most recent n matches for a scope; skip the first `skip` most-recent (for "previous N")
  function matchAggLastN(matches, scope, n, skip) {
    skip = skip || 0;
    const sel = matches.filter(m => scope === "overall" || m.hero === scope).sort((x, y) => y.ts - x.ts).slice(skip, skip + n);
    return aggregate(sel);
  }

  function recordSnapshot(tag, summary) {
    const h = getHistory().filter(s => dayOf(s.ts) !== dayOf(Date.now())); // keep newest per day
    h.push({ ts: Date.now(), tag, summary });
    const trimmed = h.slice(-150);
    jset(HIST_KEY, trimmed);
    return trimmed;
  }

  function trim(summary) {
    const H = (summary && summary.heroes) || {}, heroes = {};
    for (const k in H) {
      const x = H[k] || {}, a = x.average || {};
      heroes[k] = { winrate: x.winrate, deaths10: a.deaths, elims10: a.eliminations, kda: x.kda, games: x.games_played };
    }
    return heroes;
  }

  async function sync(opts) {
    const tag = (opts.tag || "").trim();
    if (!tag) throw new Error("no battletag");
    const pid = tag.replace(/#/g, "-");
    const qs = [];
    if (opts.platform) qs.push("platform=" + opts.platform);
    if (opts.gamemode) qs.push("gamemode=" + opts.gamemode);
    const url = `${OVERFAST}/players/${encodeURIComponent(pid)}/stats/summary` + (qs.length ? `?${qs.join("&")}` : "");
    const r = await fetch(url, { headers: { Accept: "application/json" } });
    if (r.status === 404) throw new Error("Profile not found — check BattleTag/platform and that it's PUBLIC");
    if (!r.ok) throw new Error("OverFast error " + r.status);
    const summary = await r.json();
    jset(STATS_KEY, { battletag: tag, fetchedAt: Date.now(), heroes: trim(summary) });
    recordSnapshot(tag, summary);
    return summary;
  }

  /* ---- richer career detail (OverFast /stats) ---- */
  const CAREER_KEY = "owph_career_v1";
  const CAREER_FIELDS = {
    fb10: "final_blows_avg_per_10_min", solo10: "solo_kills_avg_per_10_min",
    heroDmg10: "hero_damage_done_avg_per_10_min", deaths10: "deaths_avg_per_10_min",
    elims10: "eliminations_avg_per_10_min", onFire10: "time_spent_on_fire_avg_per_10_min",
    objTime10: "objective_time_avg_per_10_min"
  };
  const getCareer = () => jget(CAREER_KEY, null);
  function parseCareer(json) {
    const out = {};
    for (const hk in json) {
      const flat = {};
      for (const cat of (json[hk] || [])) for (const s of (cat.stats || [])) flat[s.key] = s.value;
      const rec = {};
      for (const k in CAREER_FIELDS) { const v = flat[CAREER_FIELDS[k]]; if (v != null) rec[k] = v; }
      if (flat.games_played != null) { rec.games = flat.games_played; rec.winrate = flat.games_won != null ? flat.games_won / flat.games_played * 100 : null; }
      out[hk] = rec;
    }
    return out;
  }
  async function fetchCareer(opts) {
    const tag = (opts.tag || "").trim(); if (!tag) throw new Error("no battletag");
    const gm = opts.gamemode || "competitive"; // /stats requires a specific gamemode
    const qs = ["gamemode=" + gm]; if (opts.platform) qs.push("platform=" + opts.platform);
    const url = `${OVERFAST}/players/${encodeURIComponent(tag.replace(/#/g, "-"))}/stats?${qs.join("&")}`;
    const r = await fetch(url, { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error("OverFast /stats " + r.status);
    const heroes = parseCareer(await r.json());
    jset(CAREER_KEY, { battletag: tag, gamemode: gm, fetchedAt: Date.now(), heroes });
    return heroes;
  }

  /* ---- home-server history (cron-pulled on Debian, accurate timing) ---- */
  const SERVER_KEY = "owph_server_v1";
  const getServer = () => jget(SERVER_KEY, "");
  const setServer = u => jset(SERVER_KEY, u);
  function mergeServerHistory(arr) {
    if (!Array.isArray(arr)) return 0;
    const cur = getHistory(), seen = new Set(cur.map(s => s.ts));
    let added = 0;
    for (const s of arr) if (s && typeof s.ts === "number" && !seen.has(s.ts)) { cur.push(s); seen.add(s.ts); added++; }
    cur.sort((a, b) => a.ts - b.ts);
    jset(HIST_KEY, cur.slice(-400));
    const latest = snapLatest(getHistory());           // keep the leak board (latest summary) fresh too
    if (latest) jset(STATS_KEY, { battletag: latest.tag, fetchedAt: latest.ts, heroes: trim(latest.summary) });
    return added;
  }
  async function pullServer(url) {
    url = (url || getServer() || "").trim().replace(/\/+$/, "");
    if (!url) throw new Error("no server url");
    const r = await fetch(url + "/history.json", { cache: "no-store" });
    if (!r.ok) throw new Error("server " + r.status);
    const arr = await r.json();
    setServer(url);
    return mergeServerHistory(arr);
  }

  /* ---- trend math ---- */
  function snapBefore(history, ts) { let best = null; for (const s of history) if (s.ts <= ts && (!best || s.ts > best.ts)) best = s; return best; }
  function snapLatest(history) { return history.length ? history.reduce((a, b) => b.ts > a.ts ? b : a) : null; }
  function entryFor(snap, scope) {
    if (!snap || !snap.summary) return null;
    if (scope === "overall") return snap.summary.general;
    const key = APP_TO_OVERFAST[scope];
    return key && snap.summary.heroes ? snap.summary.heroes[key] : null;
  }
  function diffRates(a, b) {
    if (!b) return null;
    const g = (b.games_played || 0) - ((a && a.games_played) || 0);
    const won = (b.games_won || 0) - ((a && a.games_won) || 0);
    const t = (b.time_played || 0) - ((a && a.time_played) || 0);
    const bt = b.total || {}, at = (a && a.total) || {};
    const d = (bt.deaths || 0) - (at.deaths || 0), e = (bt.eliminations || 0) - (at.eliminations || 0);
    const per10 = x => t > 0 ? x / (t / 600) : null;
    return { games: g, time: t, winrate: g > 0 ? won / g * 100 : null, deaths10: per10(d), elims10: per10(e) };
  }
  // rates over [startTs, endTs] for a scope. ok=false if no usable bounding snapshots.
  function windowRates(history, scope, startTs, endTs) {
    const cur = endTs >= Date.now() ? snapLatest(history) : snapBefore(history, endTs);
    const base = snapBefore(history, startTs);
    if (!cur) return { ok: false, reason: "no data" };
    if (!base) return { ok: false, reason: "need an earlier snapshot" };
    if (base.ts === cur.ts) return { ok: false, reason: "only one snapshot in range" };
    const r = diffRates(entryFor(base, scope), entryFor(cur, scope));
    return r ? Object.assign({ ok: true, baseTs: base.ts, curTs: cur.ts }, r) : { ok: false, reason: "no data" };
  }

  // per-day deltas for a scope: groups snapshots by calendar day (last snapshot wins),
  // then diffs consecutive played days. Newest first.
  function dailyBreakdown(history, scope, maxDays) {
    const byDay = {};
    for (const s of history) { const d = dayOf(s.ts); if (!byDay[d] || s.ts > byDay[d].ts) byDay[d] = s; }
    const days = Object.keys(byDay).sort();
    const out = [];
    for (let i = 1; i < days.length; i++) {
      const base = byDay[days[i - 1]], cur = byDay[days[i]];
      const r = diffRates(entryFor(base, scope), entryFor(cur, scope));
      if (r && r.games > 0) out.push(Object.assign({ date: days[i], ts: cur.ts, spanDays: Math.max(1, Math.round((cur.ts - base.ts) / DAY)) }, r));
    }
    out.reverse();
    return maxDays ? out.slice(0, maxDays) : out;
  }

  function careerValue(history, scope, metric) {
    const e = entryFor(snapLatest(history), scope);
    if (!e) return null;
    if (metric === "winrate") return e.winrate;
    if (metric === "games") return e.games_played;
    if (metric === "kda") return e.kda;
    const a = e.average || {};
    if (metric === "deaths10") return a.deaths;
    if (metric === "elims10") return a.eliminations;
    return null;
  }
  function windowValue(history, scope, metric, days) {
    const end = Date.now(), start = end - days * DAY;
    const w = windowRates(history, scope, start, end);
    if (!w.ok) return { ok: false, reason: w.reason };
    const m = { winrate: w.winrate, deaths10: w.deaths10, elims10: w.elims10, games: w.games };
    return { ok: true, value: m[metric], games: w.games };
  }

  function evalGoal(history, goal) {
    let current;
    if (goal.window === "career") current = careerValue(history, goal.scope, goal.metric);
    else if (typeof goal.window === "string" && goal.window.endsWith("m")) {
      const agg = matchAggLastN(getMatches(), goal.scope, parseInt(goal.window, 10) || 30, 0);
      current = agg.games ? ({ winrate: agg.winrate, deaths10: agg.deaths10, elims10: agg.elims10, kda: agg.kda, games: agg.games })[goal.metric] : null;
    }
    else { const w = windowValue(history, goal.scope, goal.metric, goal.window === "7d" ? 7 : 30); current = w.ok ? w.value : null; }
    const target = Number(goal.target);
    let met = null, progress = null;
    if (current != null) {
      met = goal.op === ">=" ? current >= target : current <= target;
      progress = goal.op === ">=" ? (target > 0 ? Math.min(1, current / target) : (met ? 1 : 0))
                                  : (current <= target ? 1 : Math.max(0, Math.min(1, target / current)));
    }
    return { current, met, progress };
  }

  global.OWStats = {
    OVERFAST, STATS_KEY, HIST_KEY, GOALS_KEY, DEATH_BASE, DAY,
    APP_TO_OVERFAST, ROLE, KEY_TO_APP, HIGHER_BETTER, METRIC_LABEL,
    getHistory, getGoals, saveGoals, recordSnapshot, trim, sync,
    getMatches, saveMatches, addMatch, deleteMatch, matchAgg, matchAggLastN,
    fetchCareer, getCareer, parseCareer, CAREER_KEY,
    getServer, setServer, pullServer, mergeServerHistory, SERVER_KEY,
    snapBefore, snapLatest, entryFor, diffRates, windowRates, dailyBreakdown, careerValue, windowValue, evalGoal, dayOf
  };
})(window);
