/* PontoPe Coach — UI. Pulls live state from background.js, combines it with the
 * existing ow_data.json (pick engine + matchup + leak profile) and renders
 * coaching. Runs in a harmless DEMO mode when opened outside Overwolf so the
 * layout can be previewed in a browser. */
"use strict";

let DATA = null, STATE = null;
let EBY = {}, MAP_IX = {}, ENEMY_IX = {}, MY_IX = {};
const GRADE = { A: 1, B: 0.7, C: 0.4, D: 0.2 }, BR = { GOOD: 2, OK: 1, AVOID: 0 };
const MY_ALIAS = { WIDOWMAKER: "Widow", SOLDIER76: "Soldier (boring)" }; // GEP name -> your pool

const $ = id => document.getElementById(id);
const norm = s => (s == null ? "" : String(s)).normalize("NFD")
  .replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* ---------- engine (ported from ow_pick_helper.html) ---------- */
function axisScore(h, m) { let s = 0; for (const a of DATA.axes) s += 1 - Math.abs(h.axis_pref[a] - m.axes[a]) / 5; return s / DATA.axes.length; }
function composite(h, m) { return axisScore(h, m) * 0.7 + GRADE[h.fit] * 0.3; }
function bucket(c) { return c >= 0.62 ? "GOOD" : c >= 0.45 ? "OK" : "AVOID"; }
function rating(h, m) {
  if (m.overrides && m.overrides[h.name]) return m.overrides[h.name];
  if (h.category === "brawl") { if (m.axes.sightlines >= 4) return "AVOID"; const b = bucket(composite(h, m)); return b === "GOOD" ? "OK" : b; }
  if (m.ratings && m.ratings[h.category]) return m.ratings[h.category];
  return bucket(composite(h, m));
}
function enemyMatch(h, enemyNames) {
  const CAT = DATA.matchup.categories, HO = DATA.matchup.heroOverrides || {};
  const E = enemyNames.map(n => EBY[n]).filter(Boolean);
  const ho = HO[h.name] || {};
  const weak = ho.weak || CAT[h.category].weak, strong = ho.strong || CAT[h.category].strong;
  const threats = [], counters = []; let diveN = 0;
  for (const e of E) {
    if (e.tags.includes("dive") || e.tags.includes("flank")) diveN++;
    if (e.tags.some(t => weak.includes(t))) threats.push(e.name);
    if (e.tags.some(t => strong.includes(t))) counters.push(e.name);
  }
  return { threats, counters, diveN, selfPeel: !!ho.selfPeel, active: E.length > 0 };
}
function ranked(m, enemyNames) {
  return DATA.heroes.map(h => {
    let r = rating(h, m), comp = composite(h, m); const em = enemyMatch(h, enemyNames);
    if (em.active) {
      const tW = em.selfPeel ? 0.5 : 1;
      comp += em.counters.length * 0.05 - em.threats.length * 0.07 * tW;
      if (h.category === "snipers") { const thr = em.diveN - (em.selfPeel ? 1 : 0); if (thr >= 2) { if (r === "GOOD") r = "OK"; if (thr >= 3) r = "AVOID"; } }
      if (h.category === "aimSupport" && em.diveN >= 3 && r === "GOOD") r = "OK";
    }
    comp = Math.max(0, Math.min(1, comp));
    return { h, r, comp, em, fit: Math.round(comp * 100) };
  }).sort((a, b) => (BR[b.r] - BR[a.r]) || (b.comp - a.comp));
}

/* ---------- name resolution ---------- */
function resolveEnemy(raw) { return ENEMY_IX[norm(raw)] || null; }
function resolveMyHero(raw) { const k = norm(raw); return MY_IX[k] || (MY_ALIAS[k] && byHero(MY_ALIAS[k])) || null; }
function byHero(name) { return DATA.heroes.find(h => h.name === name) || null; }

/* ---------- render ---------- */
function render() {
  const S = STATE; if (!DATA || !S) return;
  const inGame = S.game && S.game.running;
  $("sub").textContent = inGame ? "Overwatch running" + (S.match.inProgress ? " · in match" : "") : "waiting for Overwatch…";

  // match line
  const enemyNames = (S.enemy.heroes || []).map(resolveEnemy).filter(Boolean);
  const ml = [];
  if (S.match.map) ml.push(`<span class="pill">Map <b>${esc(S.match.map)}</b></span>`);
  if (S.match.mode) ml.push(`<span class="pill">${esc(S.match.mode)}</span>`);
  if (S.me.hero) ml.push(`<span class="pill">You <b>${esc(S.me.hero)}</b></span>`);
  if (S.match.result) ml.push(`<span class="pill">${esc(S.match.result)}</span>`);
  $("matchLine").innerHTML = ml.length ? ml.join(" ") : '<span class="muted">no match yet</span>';

  // live metrics
  $("mDeaths").textContent = S.me.deaths || 0;
  $("mKills").textContent = S.me.kills || 0;
  const per10 = S.me.deaths_per10;
  $("mPer10").textContent = per10 == null ? "–" : per10;
  const meter = $("deathMeter"), pct = per10 == null ? 0 : Math.min(100, per10 / 12 * 100);
  meter.firstElementChild.style.width = pct + "%";
  meter.classList.toggle("over", per10 != null && per10 > 8.4);
  $("alerts").innerHTML = coachAlerts(S, per10).join("");

  // your hero
  $("heroTips").innerHTML = heroTips(S);

  // enemy
  $("enSrc").textContent = (S.enemy.heroes && S.enemy.heroes.length) ? `(${S.enemy.source})` : "";
  $("enemyChips").innerHTML = (S.enemy.heroes && S.enemy.heroes.length)
    ? S.enemy.heroes.map(raw => { const n = resolveEnemy(raw); return `<span class="chip">${esc(n || raw)}</span>`; }).join("")
    : '<span class="muted">none seen yet</span>';
  $("enemyAnalysis").innerHTML = enemyAnalysis(S, enemyNames);

  // picks for this map
  $("picks").innerHTML = pickList(S, enemyNames);

  // debug
  const avail = !!(S.enemy && S.enemy.rosterAvailable);
  const dr = $("dbgRoster"); dr.textContent = avail ? "YES — roster exposes enemy heroes" : "NO — using kill feed";
  dr.className = avail ? "yes" : "no";
  $("dbgFeat").textContent = S.debug && S.debug.featuresSet ? "yes" : "no";
  $("dbgClass").textContent = (S.debug && S.debug.classIdSeen) || "–";
  $("dbgRosterRaw").textContent = S.debug && S.debug.rawRoster ? JSON.stringify(S.debug.rawRoster, null, 1) : "–";
  $("dbgEvents").textContent = S.debug && S.debug.lastEvents && S.debug.lastEvents.length
    ? JSON.stringify(S.debug.lastEvents, null, 1) : "–";
}

function coachAlerts(S, per10) {
  const out = [];
  if (!S.match.inProgress && !S.match.endedAt) {
    DATA.universalRules.forEach(r => out.push(`<div class="alert">${esc(r)}</div>`));
    return out;
  }
  if (per10 != null && S.me.deaths >= 3 && per10 > 8.4)
    out.push(`<div class="alert bad">Dying too fast: <b>${per10}</b>/10 vs your 8.4 baseline. Use cooldowns EARLY, keep an exit, stop overextending.</div>`);
  if (S.me.firstDeathAt && S.me.firstDeathAt < 12000)
    out.push(`<div class="alert bad">First death ${Math.round(S.me.firstDeathAt / 1000)}s in — that's the overextend. Respect first contact, don't feed the opener.</div>`);
  if (S.me.lastKillAt && (Date.now() - S.me.lastKillAt) < 6000)
    out.push(`<div class="alert good">Got a pick — RESET now. Keep the escape, leave before the team turns.</div>`);
  if (S.match.endedAt) {
    const verdict = per10 != null ? (per10 > 8.4 ? "over" : "under") : "?";
    out.push(`<div class="alert ${per10 > 8.4 ? "bad" : "good"}">Match end — ${S.me.kills} elims / ${S.me.deaths} deaths (${per10}/10, ${verdict} your 8.4 baseline).</div>`);
  }
  if (!out.length) out.push(`<div class="alert">${esc(DATA.player.identity)}</div>`);
  return out;
}

function heroTips(S) {
  const h = S.me.hero && resolveMyHero(S.me.hero);
  if (!h) return S.me.hero
    ? `<span class="muted">${esc(S.me.hero)} isn't in your tracked pool — stick to the 3 rules: pick, keep the escape, use utility early.</span>`
    : '<span class="muted">pick a hero…</span>';
  return `<div class="alert">${esc(h.think)}</div>
    <ul>${h.improve.slice(0, 4).map(x => `<li>${esc(x)}</li>`).join("")}</ul>
    <div class="muted" style="margin-top:4px">Countered by: ${h.countered_by.map(c => esc(c)).join(", ")}</div>`;
}

function enemyAnalysis(S, enemyNames) {
  const h = S.me.hero && resolveMyHero(S.me.hero);
  if (!h || !enemyNames.length) return "";
  const em = enemyMatch(h, enemyNames);
  let s = "";
  if (em.threats.length) s += `<div style="margin-top:6px">${em.threats.map(t => `<span class="chip t">⚠ ${esc(t)}</span>`).join("")}</div>`;
  if (em.counters.length) s += `<div>${em.counters.map(t => `<span class="chip c">✓ ${esc(t)}</span>`).join("")}</div>`;
  if (h.category === "snipers" && (em.diveN - (em.selfPeel ? 1 : 0)) >= 2)
    s += `<div class="alert bad">${esc(h.name)}: ${em.diveN} dive/flank up — risky for YOU. Swap to Ashe (self-peel) or Sojourn (mobility).</div>`;
  return s;
}

function pickList(S, enemyNames) {
  if (!S.match.map) return '<span class="muted">map not detected yet</span>';
  const m = MAP_IX[norm(S.match.map)];
  if (!m) return `<span class="muted">map "${esc(S.match.map)}" not in your table — add it to ow_data.json</span>`;
  const top = ranked(m, enemyNames).slice(0, 4);
  return `<div class="muted" style="margin-bottom:4px">${esc(m.note || "")} · ${esc(DATA.modeGuidance[m.mode] || "")}</div>` +
    top.map(o => `<div class="pickrow"><span class="badge ${o.r}">${o.r}</span>
      <span class="pname">${esc(o.h.name)}</span>
      <span class="pwhy">${esc(o.h.good_where)}</span><span class="muted">${o.fit}%</span></div>`).join("");
}

/* ---------- data + state plumbing ---------- */
function buildIndexes() {
  EBY = Object.fromEntries((DATA.enemyRoster || []).map(e => [e.name, e]));
  ENEMY_IX = Object.fromEntries((DATA.enemyRoster || []).map(e => [norm(e.name), e.name]));
  MAP_IX = Object.fromEntries((DATA.maps || []).map(m => [norm(m.name), m]));
  MY_IX = Object.fromEntries((DATA.heroes || []).map(h => [norm(h.name), h]));
}

async function loadData() {
  const res = await fetch("data/ow_data.json", { cache: "no-store" });
  DATA = await res.json();
  buildIndexes();
}

function demoState() {
  return {
    schema: 1, game: { running: true, classId: 21626 },
    match: { inProgress: true, map: "King's Row", mode: "hybrid", matchId: "demo", startedAt: Date.now() - 240000, endedAt: 0, result: null },
    me: { hero: "Widowmaker", team: "team1", kills: 9, deaths: 7, assists: 4, deathTimes: [], firstDeathAt: 9000, lastKillAt: Date.now() - 3000, deaths_per10: 17.5 },
    enemy: { heroes: ["GENJI", "TRACER", "WINSTON", "KIRIKO", "ANA"], source: "killfeed", rosterAvailable: false },
    roster: [], debug: { featuresSet: true, classIdSeen: 21626, rawRoster: null, lastEvents: [{ t: "—", name: "kill", data: { attacker_hero_name: "GENJI", victim_hero_name: "WIDOWMAKER" } }] }
  };
}

async function boot() {
  await loadData();
  const hasOW = typeof overwolf !== "undefined" && overwolf.windows;
  if (hasOW) {
    try { STATE = overwolf.windows.getMainWindow().OWCoach.getState(); } catch (e) { STATE = freshClient(); }
    overwolf.windows.onMessageReceived.addListener(m => { if (m.id === "state") { STATE = m.content; render(); } });
  } else {
    STATE = demoState(); // browser preview
    $("sub").textContent = "DEMO (not in Overwolf) — sample data";
  }
  render();
}
function freshClient() { return { game: { running: false }, match: {}, me: { deaths: 0, kills: 0 }, enemy: { heroes: [] }, debug: {} }; }

boot();
