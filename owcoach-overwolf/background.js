/* PontoPe Coach — background controller.
 * Subscribes to the Overwatch 2 Game Events Provider (GEP), builds a live
 * match model, and pushes it to the coach window.
 *
 * IMPORTANT: exact GEP payload field names vary by game/version. This parser is
 * defensive (tries several key names, keeps raw samples). On first run, open the
 * coach window's "GEP debug" panel, read the real field names from the raw dump,
 * and tighten readHero()/readTeam() below if anything is blank.
 */
"use strict";

// Overwatch 2 Overwolf game id. VERIFY against the classId we log on game start;
// if it differs, put the logged value here (and in manifest.json game_ids).
const OW2_IDS = [21626];

const FEATURES = ["game_info", "match_info", "match", "kill", "death", "assist", "roster"];
const DEATH_BASELINE_PER10 = 8.4; // PontoPe's documented leak

function freshMatch() {
  return {
    schema: 1,
    game: { running: false, classId: null },
    match: { inProgress: false, map: null, mode: null, matchId: null,
             startedAt: 0, endedAt: 0, result: null },
    me: { hero: null, team: null, kills: 0, deaths: 0, assists: 0,
          deathTimes: [], lastKillAt: 0 },
    enemy: { heroes: [], source: "killfeed", rosterAvailable: false },
    roster: [],
    debug: { featuresSet: false, classIdSeen: null, rawRoster: null, lastEvents: [] }
  };
}
let S = freshMatch();

/* ---------- helpers ---------- */
const now = () => Date.now();
function parse(d) { if (d == null) return d; if (typeof d !== "string") return d;
  try { return JSON.parse(d); } catch (e) { return d; } }
function readHero(o) { return o && (o.hero_name || o.heroName || o.hero || o.character || null); }
function readTeam(o) { return o && (o.team || o.team_id || o.teamId || o.side || null); }
function isMe(o) { return !!(o && (o.is_local || o.isLocal || o.is_me || o.local || o.me)); }
function clean(name) { return name == null ? null : String(name).trim(); }

function pushState() {
  S.me.deaths_per10 = livePer10();
  overwolf.windows.sendMessage("coach", "state", S, () => {});
}
function livePer10() {
  if (!S.match.startedAt) return null;
  const end = S.match.endedAt || now();
  const min = Math.max(0.5, (end - S.match.startedAt) / 60000);
  return Math.round((S.me.deaths * 10 / min) * 10) / 10;
}

/* ---------- GEP wiring ---------- */
function setFeatures(tries) {
  tries = tries || 0;
  overwolf.games.events.setRequiredFeatures(FEATURES, info => {
    if (info && info.success) { S.debug.featuresSet = true; console.log("[coach] GEP features set", info); pushState(); }
    else if (tries < 12) { setTimeout(() => setFeatures(tries + 1), 2000); }
    else console.warn("[coach] could not set GEP features", info);
  });
}

function onInfo(info) {
  if (!info) return;
  // match_info: map / mode / id
  const mi = info.match_info || info.matchInfo;
  if (mi) {
    if (mi.map || mi.map_name) S.match.map = clean(mi.map || mi.map_name);
    if (mi.game_mode || mi.mode) S.match.mode = clean(mi.game_mode || mi.mode);
    if (mi.pseudo_match_id || mi.match_id) S.match.matchId = mi.pseudo_match_id || mi.match_id;
    // some builds report match state here
    const st = mi.game_status || mi.match_status || mi.state;
    if (st) onState(String(st));
  }
  // local player hero
  const me = info.me || info.local_player;
  if (me) { const h = readHero(me); if (h) S.me.hero = clean(h); const t = readTeam(me); if (t) S.me.team = t; }

  // roster: may arrive as info.roster (array/string) OR as roster_0..roster_n keys
  let rosterRaw = info.roster || info.rosters;
  const indexed = Object.keys(info).filter(k => /^roster[_\d]/i.test(k));
  if (!rosterRaw && indexed.length) rosterRaw = indexed.map(k => info[k]);
  if (rosterRaw) ingestRoster(rosterRaw);

  pushState();
}

function ingestRoster(raw) {
  let arr = parse(raw);
  if (!Array.isArray(arr)) arr = [arr];
  arr = arr.map(parse).filter(x => x && typeof x === "object");
  if (!arr.length) return;
  S.debug.rawRoster = arr;
  S.roster = arr;
  // local team
  const meRow = arr.find(isMe);
  if (meRow) { S.me.team = readTeam(meRow) || S.me.team; const h = readHero(meRow); if (h) S.me.hero = clean(h); }
  const myTeam = S.me.team;
  // enemy heroes straight from roster, IF the other team's hero_name is populated
  const enemyRows = myTeam ? arr.filter(r => readTeam(r) && readTeam(r) !== myTeam) : [];
  const enemyHeroes = enemyRows.map(readHero).filter(Boolean).map(clean);
  S.enemy.rosterAvailable = enemyHeroes.length > 0;   // <-- answers "did the update ship?"
  if (S.enemy.rosterAvailable) {
    S.enemy.heroes = uniq(enemyHeroes);
    S.enemy.source = "roster";
  }
}

function myTeamHeroNames() {
  const t = S.me.team; if (!t || !S.roster.length) return [];
  return S.roster.filter(r => readTeam(r) === t).map(readHero).filter(Boolean).map(clean);
}

function onEvents(events) {
  (events || []).forEach(e => {
    S.debug.lastEvents.unshift({ t: new Date().toLocaleTimeString(), name: e.name, data: parse(e.data) });
    S.debug.lastEvents = S.debug.lastEvents.slice(0, 25);
    const d = parse(e.data) || {};
    switch (e.name) {
      case "matchStart": case "match_start": case "match_in_progress":
        onState("match_in_progress"); break;
      case "matchEnd": case "match_end": case "match_ended":
        S.match.result = clean(d.result || d.victory || d.match_outcome) || S.match.result;
        onState("match_ended"); break;
      case "kill": onKill(d); break;
      case "death": onDeath(d); break;
      case "assist": S.me.assists++; break;
    }
  });
  pushState();
}

function onKill(d) {
  const aHero = clean(readHero({ hero_name: d.attacker_hero_name || d.attackerHero || d.attacker })) ;
  const vHero = clean(readHero({ hero_name: d.victim_hero_name || d.victimHero || d.victim })) ;
  const aTeam = d.attacker_team || d.attackerTeam, vTeam = d.victim_team || d.victimTeam;
  // my kill?  attacker is the local player
  if (d.is_local || d.local || (S.me.hero && aHero === S.me.hero && (aTeam === S.me.team || !aTeam))) {
    S.me.kills++; S.me.lastKillAt = now();
  }
  // collect enemy heroes from the feed unless roster already gives them
  if (S.enemy.source !== "roster") {
    const mine = new Set([S.me.hero, ...myTeamHeroNames()].filter(Boolean));
    [ [aHero, aTeam], [vHero, vTeam] ].forEach(([hero, team]) => {
      if (!hero) return;
      const enemy = (S.me.team && team) ? team !== S.me.team : !mine.has(hero);
      if (enemy) S.enemy.heroes = uniq([...S.enemy.heroes, hero]);
    });
  }
}

function onDeath(d) {
  // GEP fires "death" for the local player. (Confirm via debug panel.)
  S.me.deaths++;
  const t = now();
  S.me.deathTimes.push(t);
  if (S.match.startedAt && !S.me.firstDeathAt) S.me.firstDeathAt = t - S.match.startedAt;
}

function onState(st) {
  if (st.indexOf("match_in_progress") >= 0 || st === "in_progress") {
    if (!S.match.inProgress) {
      const keepMap = S.match.map, keepMode = S.match.mode, keepId = S.match.matchId, cls = S.game.classId, dbg = S.debug;
      S = freshMatch();
      S.game.running = true; S.game.classId = cls; S.debug = dbg;
      S.match.map = keepMap; S.match.mode = keepMode; S.match.matchId = keepId;
      S.match.inProgress = true; S.match.startedAt = now();
      console.log("[coach] match started");
    }
  } else if (st.indexOf("match_ended") >= 0 || st === "ended") {
    S.match.inProgress = false; S.match.endedAt = now();
    console.log("[coach] match ended", { deaths: S.me.deaths, kills: S.me.kills, per10: livePer10() });
  }
}

function uniq(a) { return Array.from(new Set(a)); }

/* ---------- game detection ---------- */
function gidOf(info) { return info && (info.classId || (info.id ? Math.floor(info.id / 10) : null)); }
function isOW2(info) { return info && info.isRunning && OW2_IDS.includes(gidOf(info)); }

let listenersOn = false;
function attachListeners() {
  if (listenersOn) return; listenersOn = true;
  overwolf.games.events.onInfoUpdates2.addListener(d => onInfo(d && d.info));
  overwolf.games.events.onNewEvents.addListener(d => onEvents(d && d.events));
  overwolf.games.events.onError && overwolf.games.events.onError.addListener(e => console.warn("[coach] GEP error", e));
}

function onGameInfo(info) {
  const gid = gidOf(info);
  if (info && info.isRunning) { S.debug.classIdSeen = gid; console.log("[coach] game running, classId=", gid); }
  if (isOW2(info)) {
    S.game.running = true; S.game.classId = gid;
    attachListeners(); setFeatures(); pushState();
  } else if (info && !info.isRunning) {
    S.game.running = false; pushState();
  }
}

/* ---------- window ---------- */
function openCoach() {
  overwolf.windows.obtainDeclaredWindow("coach", res => {
    if (res && res.success) overwolf.windows.restore(res.window.id, () => {});
  });
}

// expose state for the coach window to pull on load
window.OWCoach = { getState: () => S };

/* ---------- boot ---------- */
openCoach();
overwolf.games.getRunningGameInfo(onGameInfo);
overwolf.games.onGameInfoUpdated.addListener(e => onGameInfo(e && (e.gameInfo || e)));
overwolf.games.onGameLaunched && overwolf.games.onGameLaunched.addListener(onGameInfo);
console.log("[coach] background up");
