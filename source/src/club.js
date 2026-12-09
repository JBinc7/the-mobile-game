/* =====================================================================
   3.0 FLOODLIGHTS · Club modes
   Manager Career and Director of Football share one club engine:
   squads, formations, styles, live matches, a full fixture list with
   playable cup ties, transfer windows, contracts, youth intake, the
   board and a manager market that moves around you.
   ===================================================================== */
let FORCED_TABLE = null, FORCED_CUPS = null;
const isClubMode = () => S && (S.mode==="manager" || aiBoss());
const FORMATIONS = {
  "4-3-3":["GK","LB","CB","CB","RB","CDM","CM","CM","LW","ST","RW"],
  "4-2-3-1":["GK","LB","CB","CB","RB","CDM","CDM","CAM","LW","RW","ST"],
  "4-4-2":["GK","LB","CB","CB","RB","LW","CM","CM","RW","ST","ST"],
  "4-1-2-1-2":["GK","LB","CB","CB","RB","CDM","CM","CM","CAM","ST","ST"],
  "3-5-2":["GK","CB","CB","CB","LB","RB","CDM","CM","CAM","ST","ST"],
  "5-3-2":["GK","LB","CB","CB","CB","RB","CDM","CM","CM","ST","ST"]
};
const STYLES = {
  possession:{n:"Possession", d:"Keep the ball, wear them down. Fewer chances both ways, control of the game.", us:1.0, them:.85, beats:"lowblock", fit:"pas"},
  gegenpress:{n:"Gegenpress", d:"Win it back high and fast. More goals both ways, tiring, injuries creep up.", us:1.18, them:1.06, beats:"possession", fit:"phy"},
  counter:{n:"Counter-attack", d:"Sit in shape and spring forward. Deadly against teams that attack you.", us:.95, them:.88, beats:"gegenpress", fit:"pac"},
  direct:{n:"Direct", d:"Get it forward early. Good for lower leagues and target men.", us:1.06, them:1.0, beats:"counter", fit:"phy"},
  lowblock:{n:"Low block", d:"Defend deep and narrow. Grind out results against better teams.", us:.78, them:.74, beats:"direct", fit:"def"}
};
const ADJ = {GK:[], CB:["CDM","LB","RB"], LB:["RB","CB","LW"], RB:["LB","CB","RW"], CDM:["CM","CB"], CM:["CDM","CAM"], CAM:["CM","ST","LW","RW"], LW:["RW","CAM","ST","LB"], RW:["LW","CAM","ST","RB"], ST:["CAM","LW","RW"]};
const EXTRA_NAMES = {
  Brazil:[["Lucas","Gabriel","Rafael","Thiago","Vinícius","Matheus","João","Felipe"],["Silva","Santos","Oliveira","Souza","Lima","Pereira","Costa","Rocha"]],
  Nigeria:[["Chidi","Emeka","Tunde","Samuel","Victor","Ademola","Femi","Kelechi"],["Okafor","Adeyemi","Eze","Balogun","Okonkwo","Nwosu","Bello","Ogun"]],
  Argentina:[["Lautaro","Julián","Enzo","Nicolás","Facundo","Thiago","Valentín"],["González","Fernández","Romero","Álvarez","Díaz","Herrera","Sosa"]],
  Ireland:[["Conor","Seán","Cian","Darragh","Liam","Oisín"],["Murphy","Kelly","O'Brien","Byrne","Ryan","Doyle"]],
  Wales:[["Rhys","Owain","Gethin","Dylan","Ioan","Cai"],["Jones","Davies","Evans","Thomas","Roberts","Lewis"]],
  Ghana:[["Kwame","Kofi","Yaw","Mohammed","Abdul","Kojo"],["Mensah","Boateng","Asante","Owusu","Ampofo","Addo"]]
};
const NAME_POOLS = {...MGR_NAMES, ...EXTRA_NAMES};
function nationMix(country){ const home = country==="England" ? "England" : country; const r = Math.random();
  if (r < .58) return NAME_POOLS[home] ? home : "England"; return pick(Object.keys(NAME_POOLS)); }
function genName(country){ const nat = nationMix(country), [f,l] = NAME_POOLS[nat]; return {n:pick(f)+" "+pick(l), nat}; }
let pidSeq = 1;
const newPid = () => "p" + Date.now().toString(36).slice(-4) + (pidSeq++).toString(36) + Math.floor(Math.random()*36).toString(36);
function valueOf(ovr, age, pos){ const af = ageF(clamp(age,16,40)) / 1.05, pf = (POS[pos]||POS.CM).pf; return roundTM(Math.max(10000, 2.2e6*Math.exp((ovr-70)/4.6)*af*pf)); }
function wageOf(val, t){ return roundWage(Math.max(TIERS[t] ? TIERS[t].floor*.6 : 300, val*.0011)); }
function makePlayer(pos, ovr, age, country, t, extra={}){
  const nm = genName(country), o = clamp(Math.round(ovr), 30, 94), pot = clamp(Math.round(o + (age<=19 ? rnd(6,20) : age<=22 ? rnd(2,12) : age<=25 ? rnd(0,5) : 0)), o, 95);
  const val = valueOf(o, age, pos);
  return {id:newPid(), n:nm.n, nat:nm.nat, pos, age, ovr:o, pot, val, wage:wageOf(val, t), yrs:1+Math.floor(Math.random()*4), morale:60+Math.round(gauss()*10), form:6.5, inj:0, apps:0, g:0, a:0, rt:0, ...extra};
}
function genSquad(club){
  const t = tierOf(club), str = strOf(club), c = TIERS[t].country;
  const shape = {GK:3, CB:4, LB:2, RB:2, CDM:2, CM:3, CAM:2, LW:2, RW:2, ST:3};
  const out = [];
  for (const [pos, n] of Object.entries(shape)) for (let i=0;i<n;i++){
    const tierRole = i===0 ? 2.5 : i===1 ? -1.5 : -6;
    const age = clamp(Math.round(19 + Math.random()*13 + (i>1 ? -3 : 0)), 17, 35);
    out.push(makePlayer(pos, str + tierRole + gauss()*2.2 - (age<21?4:0), age, c, t));
  }
  return out;
}

/* ---------- team selection & strength ---------- */
function effOvr(p, slot){ if (p.inj>0) return 0; const nat = p.pos===slot ? 0 : (ADJ[p.pos]||[]).includes(slot) ? 3 : slot==="GK"||p.pos==="GK" ? 40 : 9; return p.ovr - nat + (p.morale-60)*.04 + (p.form-6.5)*.8; }
function pickXI(squad, form, pins){
  const slots = FORMATIONS[form] || FORMATIONS["4-3-3"], used = new Set(), xi = [];
  const order = slots.map((s,i)=>({s,i})).sort((a,b)=>(a.s==="GK"?-1:0)-(b.s==="GK"?-1:0));
  const res = new Array(slots.length);
  // pinned players take their best slot first
  (pins||[]).forEach(id=>{ const p = squad.find(x=>x.id===id && x.inj<=0); if (!p) return; let best = null; order.forEach(o=>{ if (res[o.i]) return; const v = effOvr(p, o.s); if (!best || v > best.v) best = {o, v}; }); if (best && best.v > 30){ res[best.o.i] = p; used.add(p.id); } });
  order.forEach(o=>{ if (res[o.i]) return; let best = null; squad.forEach(p=>{ if (used.has(p.id) || p.inj>0 || (S.dropped||[]).includes(p.id)) return; const v = effOvr(p, o.s); if (!best || v > best.v) best = {p, v}; });
    if (!best) squad.forEach(p=>{ if (used.has(p.id) || p.inj>0) return; const v = effOvr(p, o.s); if (!best || v > best.v) best = {p, v}; });
    if (best){ res[o.i] = best.p; used.add(best.p.id); } });
  return slots.map((s,i)=>({slot:s, p:res[i]||null}));
}
function teamStrength(){
  const xi = pickXI(S.squad, S.tactics.form, S.pins), vals = xi.map(x=>x.p ? effOvr(x.p, x.slot) : 30);
  let s = vals.reduce((a,b)=>a+b,0)/vals.length;
  if (aiBoss() && S.coach) s += (S.coach.rating - 3)*1.1;
  if (S.mode==="manager") s += (S.boss.rep - 50)*.02;
  return +s.toFixed(2);
}
function syncStrength(){ if (!S.world) return; S.world.str[S.club] = teamStrength(); }
function styleOf(club){ if (club===S.club) return aiBoss() && S.coach ? S.coach.style : S.tactics.style; const m = (S.mm||{})[club]; return m ? m.style : "possession"; }
function styleEdge(a, b){ return STYLES[a] && STYLES[a].beats===b ? 1.6 : STYLES[b] && STYLES[b].beats===a ? -1.6 : 0; }

/* ---------- manager market: every club has a boss ---------- */
function ensureMarket(){
  S.mm ||= {};
  for (const k of LEAGUES) (S.world.tiers[k]||[]).forEach(n=>{ if (!S.mm[n] && n!==S.club){ const c = TIERS[k].country, [f,l] = MGR_NAMES[c] || MGR_NAMES.England; S.mm[n] = {name:pick(f)+" "+pick(l), style:pick(Object.keys(STYLES)), seasons:Math.floor(Math.random()*5), rating:clamp(Math.round(2+Math.random()*3),1,5)}; } });
}

/* ---------- calendar: league fixtures, cup ties and windows ---------- */
const CUP_RULES = {
  fa:{name:"FA Cup", rounds:["4th Qualifying Round","1st Round","2nd Round","3rd Round","4th Round","5th Round","Quarter-final","Semi-final","Final"]},
  lc:{name:"League Cup", rounds:["1st Round","2nd Round","3rd Round","4th Round","Quarter-final","Semi-final","Final"]},
  eflt:{name:"EFL Trophy", rounds:["Group stage","Round of 32","Round of 16","Quarter-final","Semi-final","Final"]},
  fat:{name:"FA Trophy", rounds:["3rd Round","4th Round","5th Round","Quarter-final","Semi-final","Final"]}
};
function roundRobin(teams){
  const list = teams.slice(); if (list.length % 2) list.push(null);
  const n = list.length, rounds = [];
  for (let r=0;r<n-1;r++){ const pairs = []; for (let i=0;i<n/2;i++){ const a = list[i], b = list[n-1-i]; if (a && b) pairs.push(r%2 ? [b,a] : [a,b]); } rounds.push(pairs); list.splice(1, 0, list.pop()); }
  return rounds.concat(rounds.map(r=>r.map(([a,b])=>[b,a])));
}
function buildCalendar(){
  const our = S.club, t = tierOf(our), T = TIERS[t];
  const rr2 = roundRobin(shuffle(S.world.tiers[t]));
  S.rounds = rr2;                         // every league matchweek, all fixtures
  const cal = rr2.map((r,i)=>({type:"league", wk:i}));
  // cup ties slotted through the season
  const plan = compPlan(our), cups = [];
  plan.forEach(p=>{
    if (p.code==="league") return;
    const eu = ["UCL","UEL","UECL"].includes(p.code);
    let rounds, entry = p.entry || 0, name = p.name;
    if (eu){ const E = EURO[p.code]; rounds = [...Array(E.phase).fill(0).map((_,i)=>"League phase "+(i+1)), ...KO_EU]; entry = 0; }
    else if (CUP_RULES[p.code]) rounds = CUP_RULES[p.code].rounds;
    else if (T.cup && T.cup.code===p.code) rounds = T.cup.rounds;
    else return;
    const n = rounds.length - entry;
    for (let i=0;i<n;i++){ const frac = eu ? .08 + i/(n)*.84 : .1 + i/Math.max(1,n)*.82; cups.push({type:"cup", code:p.code, name, round:rounds[entry+i], ri:entry+i, frac, eu}); }
  });
  // merge by position in the season
  const L = cal.length, merged = [];
  cal.forEach((c,i)=>{ merged.push(c); cups.filter(x=>Math.floor(x.frac*L)===i).forEach(x=>merged.push(x)); });
  // windows
  const half = merged.findIndex(c=>c.type==="league" && c.wk===Math.floor(L/2));
  merged.splice(half, 0, {type:"window", n:"January transfer window"});
  merged.splice(Math.floor(merged.length*.76), 0, {type:"youth", n:"Youth intake"});
  S.cal = merged; S.ci = 0;
  S.tbl = Object.fromEntries(S.world.tiers[t].map(n=>[n, {p:0,w:0,d:0,l:0,gf:0,ga:0,pts:0, form:[]}]));
  S.cups = {}; plan.forEach(p=>{ if (p.code!=="league") S.cups[p.code] = {name:p.name, alive:true, games:0, beaten:[], reached:null, won:false, eu:["UCL","UEL","UECL"].includes(p.code), pts:0, played:0}; });
  S.results = [];
  euroLegs();
}

/* ---------- start a club career ---------- */
let clubDraft = null;
function clubStartNew(m){ S = null; clubDraft = {mode:m, name:m==="dof"?"Alex Rowe":"Sam Carter", nation:"England", age:38, club:"Wrexham", style:"possession", form:"4-3-3", philosophy:"balanced"}; }
function clubBegin(){
  const d = clubDraft; if (!d.name.trim()){ $("#clubErr").textContent = "Give yourself a name."; return; }
  const world = buildWorld(null);
  const t0 = LEAGUES.find(k=>TIER_LISTS[k].includes(d.club)) ?? 2;
  S = {v:3, mode:d.mode, id:(d.mode==="dof"?"d":"m")+Date.now().toString(36), season:2026, club:d.club, world, records:{}, history:[], trophies:[], news:[], notes:[],
    boss:{name:d.name.trim(), nation:d.nation, age:+d.age||38, rep:40 + (TIERS[t0].level===1?10:0), yrs:3, wins:0, games:0},
    tactics:{form:d.form, style:d.style}, pins:[], dropped:[], phase:"preseason", board:{conf:65}, philosophy:d.philosophy};
  S.squad = genSquad(S.club);
  ensureMarket();
  if (aiBoss()){ const c = TIERS[tierOf(S.club)].country, [f,l] = MGR_NAMES[c] || MGR_NAMES.England; S.coach = {name:pick(f)+" "+pick(l), style:d.style, form:d.form, rating:3, wage:roundWage(TIERS[tierOf(S.club)].floor*3), yrs:2, trust:60}; S.fac = {academy:2, scouting:2, medical:2}; S.tactics = {form:S.coach.form, style:S.coach.style}; }
  if (S.mode==="owner"){ ownerInit(); }
  newSeasonSetup(true);
  if (S.mode==="owner") S.balance = roundTM(TIERS[tierOf(S.club)].ceil*.45);
  clubDraft = null; save(); render(); window.scrollTo({top:0});
}
function seasonBudgets(){
  const t = tierOf(S.club), T = TIERS[t], r = meta(S.club).r || .7;
  const fin = S.lastFinish, bonus = fin ? clamp(1.2 - fin.pos/fin.n*.5, .7, 1.25) : 1;
  S.budget = {transfer: roundTM(T.ceil*.55*(.6 + r*.6)*bonus*(aiBoss()?1.15:1)), wageCap: Math.round(S.squad.reduce((s,p)=>s+p.wage,0)*1.12)};
  if (aiBoss()) S.balance = (S.balance ?? 0) + S.budget.transfer;
}
function boardTarget(){ const ex = expectedFinish(S.club); const T = TIERS[tierOf(S.club)];
  const tgt = T.level>1 && ex.rank <= (T.po ? T.po[1] : T.up) ? Math.max(1, ex.rank) : Math.min(ex.n - (T.down||3) , ex.rank + 2);
  return {pos:clamp(tgt, 1, ex.n), n:ex.n, exp:ex.rank}; }
function newSeasonSetup(first){
  syncStrength(); ensureMarket(); buildCalendar(); seasonBudgets();
  S.obj = boardTarget(); S.phase = "preseason"; S.market = genMarket(true); S.offers = []; S.listed = S.listed || [];
  S.squad.forEach(p=>{ p.apps = 0; p.g = 0; p.a = 0; p.rt = 0; p.form = 6.5; });
  const T = TIERS[tierOf(S.club)];
  if (!first) worldTransfers("Summer");
  news("club", first ? `Welcome to ${S.club}` : `${seasonLabel(S.season)} begins`, `The board expect a finish of ${ord(S.obj.pos)} or better in the ${T.name}. Transfer budget: ${money(S.budget.transfer)}.${aiBoss()?` Head coach: ${S.coach.name}.`:""}`);
}
function news(kind, title, text){ (S.news ||= []).push({s:seasonLabel(S.season), kind, title, text}); if (S.news.length > 120) S.news.shift(); }

/* ---------- match simulation ---------- */
function lambdas(home, away){
  const sh = strOf(home), sa = strOf(away), d = (sh - sa + 1.8 + styleEdge(styleOf(home), styleOf(away))*0)/13;
  let lh = clamp(1.42*Math.exp(d*.6), .2, 4.2), la = clamp(1.12*Math.exp(-d*.6), .15, 3.8);
  const st = (club, own, opp) => { const s = STYLES[styleOf(club)] || STYLES.possession; return [s.us, s.them]; };
  const [hu, ht] = st(home), [au, at] = st(away);
  lh *= hu * at; la *= au * ht;
  const e = styleEdge(styleOf(home), styleOf(away)); lh *= 1 + e*.05; la *= 1 - e*.05;
  return {lh, la};
}
function quickResult(home, away){ const {lh, la} = lambdas(home, away); return [poisson(lh), poisson(la)]; }
function applyTable(home, away, hg, ag){
  const H = S.tbl[home], A = S.tbl[away]; if (!H || !A) return;
  H.p++; A.p++; H.gf += hg; H.ga += ag; A.gf += ag; A.ga += hg;
  if (hg>ag){ H.w++; A.l++; H.pts += 3; H.form.push("W"); A.form.push("L"); } else if (hg<ag){ A.w++; H.l++; A.pts += 3; H.form.push("L"); A.form.push("W"); } else { H.d++; A.d++; H.pts++; A.pts++; H.form.push("D"); A.form.push("D"); }
  if (H.form.length>5) H.form.shift(); if (A.form.length>5) A.form.shift();
}
function tableRows(){ return Object.entries(S.tbl).map(([n,r])=>({n, ...r, gd:r.gf-r.ga})).sort((a,b)=>b.pts-a.pts || b.gd-a.gd || b.gf-a.gf || a.n.localeCompare(b.n)).map((r,i)=>({...r, pos:i+1})); }
function myPos(){ if (!S.tbl[S.club] || !S.tbl[S.club].p) return 0; return tableRows().find(r=>r.n===S.club)?.pos || 0; }
// a full match for our club: minute-by-minute with events; decisions handled by the live UI
function scorerFor(xi, kind){
  const w = {ST:5, LW:3.2, RW:3.2, CAM:2.6, CM:1.4, CDM:.7, LB:.5, RB:.5, CB:.7, GK:0}, wa = {ST:1.6, LW:2.6, RW:2.6, CAM:3.2, CM:2.2, CDM:1, LB:1.6, RB:1.6, CB:.4, GK:.1};
  const pool = xi.filter(x=>x.p).map(x=>({p:x.p, w:(kind==="a"?wa:w)[x.slot]*Math.exp((x.p.ovr-70)/15)}));
  const tot = pool.reduce((s,x)=>s+x.w,0); let r = Math.random()*tot; for (const x of pool){ r -= x.w; if (r<=0) return x.p; } return pool[0] && pool[0].p;
}
function oppScorerName(club){ const c = TIERS[tierOf(club)]?.country || "England"; return genName(c).n.split(" ").pop(); }
function newLive(fx){
  const home = fx.home ? S.club : fx.opp, away = fx.home ? fx.opp : S.club;
  const xi = pickXI(S.squad, S.tactics.form, S.pins);
  return {fx, home, away, min:0, hg:0, ag:0, ev:[], xi, stance:"normal", subs:0, done:false, ht:false, d70:false, talk:null};
}
function liveStep(L){
  L.min++;
  const {lh, la} = lambdas(L.home, L.away), weHome = L.home===S.club;
  let us = (weHome?lh:la)/90, them = (weHome?la:lh)/90;
  if (L.stance==="attack"){ us *= 1.32; them *= 1.25; } if (L.stance==="defend"){ us *= .7; them *= .66; }
  if (L.talk==="fire"){ us *= 1.06; } if (L.talk==="calm"){ them *= .94; }
  if (S.mode==="manager" && S.setp) us += .0011*setPieceFit();
  if (S.mode==="manager" && !L.sim && (L.calls||0) < 2 && Math.random() < .0042){ L.pending = Math.random() < .5 ? "pen" : "chance"; L.calls = (L.calls||0) + 1; }
  const r = Math.random();
  const add = (mine, text, kind) => L.ev.push({m:L.min, mine, text, kind});
  if (r < us){ const sc = scorerFor(L.xi, "g"), as = Math.random() < .72 ? scorerFor(L.xi.filter(x=>x.p!==sc), "a") : null;
    if (weHome) L.hg++; else L.ag++; if (sc){ sc.g++; sc._mg = (sc._mg||0)+1; } if (as){ as.a++; as._ma = (as._ma||0)+1; }
    add(true, `GOAL! ${sc ? sc.n : "Own goal"}${as ? ` (assist ${as.n.split(" ").pop()})` : ""}`, "goal"); }
  else if (r < us + them){ if (weHome) L.ag++; else L.hg++; add(false, `Goal for ${L.fx.opp}. ${oppScorerName(L.fx.opp)} scores.`, "against"); }
  else if (r < us + them + .012){ const p = pick(L.xi.filter(x=>x.p)).p; add(true, `${p.n} is booked.`, "card"); }
  else if (r < us + them + .0145 && L.subs < 5){ const p = pick(L.xi.filter(x=>x.p && x.slot!=="GK")).p; p.inj = 1 + Math.floor(Math.random()*5) + (S.tactics.style==="gegenpress"?1:0) - ((S.fac?.medical||2)-2); if (S.plans && S.plans[p.id]==="fitness") p.inj = Math.max(0, p.inj - 2); if (p.inj>0){ add(true, `${p.n} goes off injured (${p.inj} game${p.inj>1?"s":""}).`, "inj"); liveAutoSub(L, p); } }
  else if (r < us + them + .06){ add(Math.random()<us/(us+them), Math.random()<.5 ? "Big chance! Over the bar." : "Great save!", "chance"); }
  if (L.min >= 90 + (L.stoppage ??= 2 + Math.floor(Math.random()*5))) L.done = true;
}
function liveAutoSub(L, out){
  const idx = L.xi.findIndex(x=>x.p===out); if (idx<0) return; const slot = L.xi[idx].slot, used = new Set(L.xi.map(x=>x.p && x.p.id));
  let best = null; S.squad.forEach(p=>{ if (used.has(p.id) || p.inj>0) return; const v = effOvr(p, slot); if (!best || v > best.v) best = {p, v}; });
  if (best){ L.xi[idx] = {slot, p:best.p}; L.subs++; L.ev.push({m:L.min, mine:true, text:`Sub: ${best.p.n} on for ${out.n}.`, kind:"sub"}); }
}
function liveFreshSubs(L, n){ // bring on the freshest legs for tired or poor players
  for (let i=0;i<n && L.subs<5;i++){ const cand = L.xi.filter(x=>x.p && x.slot!=="GK").sort((a,b)=>(a.p.form)-(b.p.form))[0]; if (cand) liveAutoSub(L, cand.p); }
}
function finishLive(L){
  const weHome = L.home===S.club, gf = weHome?L.hg:L.ag, ga = weHome?L.ag:L.hg, fx = L.fx;
  const res = gf>ga ? "W" : gf===ga ? "D" : "L";
  // player ratings, form, morale, apps
  const inXI = new Set(L.xi.filter(x=>x.p).map(x=>x.p.id));
  S.squad.forEach(p=>{
    if (inXI.has(p.id) || p._mg || p._ma){ p.apps++; const rt = clamp(6.3 + (p._mg||0)*1 + (p._ma||0)*.6 + (res==="W"?.35:res==="L"?-.35:0) + (["GK","CB","LB","RB"].includes(p.pos) && ga===0 ? .5 : 0) - ga*.08*(["GK","CB"].includes(p.pos)?1:0) + gauss()*.45, 4, 10);
      p.rt += rt; p.form = p.form*.6 + rt*.4; p.morale = clamp(p.morale + (res==="W"?3:res==="L"?-2:0), 5, 99); }
    else p.morale = clamp(p.morale - .6, 5, 99);
    delete p._mg; delete p._ma;
  });
  S.squad.forEach(p=>{ if (p.inj>0 && !L.ev.some(e=>e.kind==="inj" && e.text.startsWith(p.n))) p.inj--; });
  S.boss.games++; if (res==="W") S.boss.wins++;
  // board confidence: results against expectation
  const exp = strOf(S.club) - (fx.ostr ?? strOf(fx.opp));
  const delta = res==="W" ? (exp < -3 ? 4 : 2) : res==="D" ? (exp > 4 ? -1.5 : .5) : (exp > 4 ? -4 : -2);
  S.board.conf = clamp(S.board.conf + delta*(fx.type==="cup"?.6:1), 0, 100);
  const rec = {s:seasonLabel(S.season), comp:fx.type==="cup" ? fx.name + " · " + fx.round : TIERS[tierOf(S.club)].name, opp:fx.opp, home:weHome, gf, ga, res, ev:L.ev.filter(e=>e.kind==="goal"||e.kind==="against").map(e=>({m:e.m, mine:e.mine, t:e.text}))};
  S.results.push(rec); if (S.results.length > 80) S.results.shift();
  if (!L.sim || Math.random() < .3){ if (res==="W" && exp < -3) maybePresser("win", `after ${fx.opp}`); else if (res==="L" && exp > 3) maybePresser("loss", `after ${fx.opp}`); }
  if (Math.random() < .5) feedPush(res==="W" ? pick([`Get in! ${gf}–${ga}.`,`Great shift from the lads today.`,`${S.boss.name} knows exactly what he's doing.`]) : res==="L" ? pick([`${gf}–${ga}. Embarrassing.`,`Something has to change.`,`${S.boss.name} out? Asking for a friend.`]) : pick([`A point's a point.`,`Should have won that.`]), res==="W"?1:res==="L"?-1:0);
  S.fans = clamp((S.fans ?? 55) + (res==="W"?1:res==="L"?-1:0), 0, 100);
  ownerAfterMatch(fx, {res});
  return {gf, ga, res, rec};
}
function simOurMatch(fx){ const L = newLive(fx); L.sim = true; while (!L.done) liveStep(L); return finishLive(L); }

/* ---------- advancing the calendar ---------- */
function curEvent(){ return S.cal && S.cal[S.ci]; }
function ourLeagueFixture(wk){ const r = S.rounds[wk]; const pr = r.find(([a,b])=>a===S.club||b===S.club); if (!pr) return null; return {type:"league", wk, opp: pr[0]===S.club ? pr[1] : pr[0], home: pr[0]===S.club}; }
function drawCupOpp(ev){
  const our = S.club, t = tierOf(our), c = TIERS[t].country;
  if (ev.eu){ const f = euroField(ev.code, our); const o = pick(f) || {n:"Opponents", str:70}; return {n:o.n, str:o.str}; }
  const tiers = ALLKEYS.filter(k=>TIERS[k].country===c && TIERS[k].level <= Math.max(TIERS[t].level+2, 2 + ev.ri));
  const pool = tiers.flatMap(k=>S.world.tiers[k]||[]).filter(n=>n!==our && !S.cups[ev.code].beaten.includes(n));
  const late = ev.ri >= ((CUP_RULES[ev.code]||{rounds:[]}).rounds.length || 6) - 3;
  const draws = shuffle(pool).slice(0, late ? 3 : 1).map(n=>({n, str:strOf(n)})).sort((a,b)=>b.str-a.str);
  return draws[0] || {n:"Opponents", str:60};
}
function nextFixture(){
  // skip dead cup rounds, return the next event the UI needs
  while (S.ci < S.cal.length){
    const ev = S.cal[S.ci];
    if (ev.type==="cup" && !S.cups[ev.code]?.alive){ S.ci++; continue; }
    if (ev.type==="league"){ const f = ourLeagueFixture(ev.wk); if (!f){ simLeagueWeek(ev.wk, null); S.ci++; continue; } return {...ev, ...f}; }
    if (ev.type==="cup"){ const Cx = S.cups[ev.code]; if (ev.leg===2 && Cx && Cx.agg){ ev.opp = Cx.agg.opp; ev.ostr = Cx.agg.ostr; ev.home = !Cx.agg.home; } ev.opp ||= drawCupOpp(ev).n; ev.ostr ??= ev.eu ? (euroField(ev.code, S.club).find(x=>x.n===ev.opp)?.str ?? 70) : strOf(ev.opp); ev.home ??= Math.random()<.5; if (ev.round==="Final") ev.home = false; return ev; }
    return ev;
  }
  return null;
}
function simLeagueWeek(wk, ourResult){
  S.rounds[wk].forEach(([h,a])=>{ if (h===S.club || a===S.club){ if (ourResult) applyTable(h, a, ourResult[0], ourResult[1]); return; } const [hg,ag] = quickResult(h, a); applyTable(h, a, hg, ag); });
}
function recordCupResult(ev, gf, ga){
  const C = S.cups[ev.code]; C.games++;
  if (ev.leg===1){ C.agg = {opp:ev.opp, ostr:ev.ostr, home:ev.home, gf, ga}; C.reached = ev.round; return; }
  if (ev.leg===2 && C.agg){ gf += C.agg.gf; ga += C.agg.ga; C.agg = null; }
  if (ev.eu && /League phase/.test(ev.round)){ C.played++; C.pts += gf>ga?3:gf===ga?1:0; C.reached = "League phase";
    const E = EURO[ev.code];
    if (C.played === E.phase){ if (C.pts < E.po){ C.alive = false; C.out = `Out in the league phase with ${C.pts} points`; news("bad", `${C.name}: out`, C.out+"."); } else if (C.pts >= E.top8){ // straight to the last 16: skip the play-off round
        S.cal.forEach(x=>{ if (x.type==="cup" && x.code===ev.code && x.round==="Knockout play-off") x.skip = true; }); news("good", `${C.name}: top eight`, `${C.pts} points. Straight into the round of 16.`); } }
    return; }
  let won = gf > ga, pens = null;
  if (gf===ga){ won = Math.random() < .5 + (strOf(S.club) - (ev.ostr ?? 60))/80; pens = won ? "won on penalties" : "lost on penalties"; }
  ev.pens = pens; C.reached = ev.round;
  if (won){ C.beaten.push(ev.opp); if (ev.round==="Final"){ C.won = true; C.alive = false; C.out = `Winners, beat ${ev.opp} in the final`; S.trophies.push({season:seasonLabel(S.season), name:C.name, kind:ev.eu?"europe":"cup"}); news("good", `${C.name} winners!`, `You beat ${ev.opp} in the final${pens?" on penalties":""}.`); S.board.conf = clamp(S.board.conf + 15, 0, 100); S.boss.rep = clamp(S.boss.rep + 6, 0, 100); } }
  else { C.alive = false; C.out = ev.round==="Final" ? `Runners-up, lost the final to ${ev.opp}` : `Reached the ${ev.round}, knocked out by ${ev.opp}`; }
}
// play (or sim) the current event; returns a summary for the UI
function resolveEvent(liveResult){
  const ev = nextFixture(); if (!ev) return null;
  if (ev.type==="league"){ const r = liveResult || simOurMatch(ev); simLeagueWeek(ev.wk, ev.home ? [r.gf, r.ga] : [r.ga, r.gf]); S.ci++; return r; }
  if (ev.type==="cup"){ if (ev.skip){ S.ci++; return null; } const r = liveResult || simOurMatch(ev); recordCupResult(ev, r.gf, r.ga); S.ci++; return r; }
  if (ev.type==="window"){ S.phase = "window"; return {window:true}; }
  if (ev.type==="youth"){ youthIntake(); S.ci++; return {youth:true}; }
  S.ci++; return null;
}
function afterMatchChecks(){
  syncStrength();
  // the board's patience
  if (S.mode==="dof" && S.balance < -TIERS[tierOf(S.club)].ceil*.5){ S.board.conf = clamp(S.board.conf - 1.5, 0, 100); if (!S.debtWarned){ S.debtWarned = true; news("bad", "The board are worried about money", `The club is ${money(-Math.round(S.balance))} in the red. Sell before they act.`); } }
  if (S.board.conf < 12 && !S.sacked && S.mode!=="owner"){ S.sacked = true; S.phase = "sacked"; news("bad", "Sacked", `The board have lost faith. ${S.club} have relieved you of your duties.`); S.jobs = genJobs(true); }
  // DoF mode: your head coach can be sacked if you say so; the board pressure shows up in news
  if (aiBoss() && S.coach){ S.coach.trust = clamp(S.coach.trust + (S.results.length && S.results[S.results.length-1].res==="W" ? 2 : S.results[S.results.length-1]?.res==="L" ? -3 : 0), 0, 100); }
  // incoming bids for your players during windows
  if (S.phase==="preseason" || S.phase==="window") incomingBids();
}
function simToNext(stopAtWindow=true){
  let guard = 0, last = null;
  while (guard++ < 400){
    const ev = nextFixture(); if (!ev){ endOfSeason(); return; }
    if (ev.type==="window"){ if (S.phase!=="window"){ S.phase = "window"; S.market = genMarket(false); worldTransfers("January"); news("club", "January window open", "The market is open until you advance."); } return; }
    last = resolveEvent(); afterMatchChecks(); if (S.sacked) return;
    if (!stopAtWindow) continue;
    return last;
  }
}

/* ---------- youth, development, contracts ---------- */
function youthIntake(){
  const t = tierOf(S.club), str = strOf(S.club), lvl = S.fac ? S.fac.academy : 2, n = 3 + Math.floor(Math.random()*2) + (lvl>=4?1:0);
  const kids = []; for (let i=0;i<n;i++){ const pos = pick(Object.keys(ADJ)); const p = makePlayer(pos, str - 16 + lvl*1.6 + gauss()*3, 16 + Math.floor(Math.random()*2), TIERS[t].country, t, {yth:true, yrs:3}); p.pot = clamp(p.pot + lvl*2 + Math.round(gauss()*4), p.ovr+4, 94); p.wage = roundWage(Math.max(150, p.wage*.4)); kids.push(p); }
  S.squad.push(...kids);
  const star = kids.sort((a,b)=>b.pot-a.pot)[0];
  news("good", "Youth intake", `${n} academy players promoted. The pick of them: ${star.n} (${star.pos}, 16–17, potential ${star.pot >= 85 ? "world class" : star.pot >= 78 ? "excellent" : star.pot >= 70 ? "good" : "decent"}).`);
}
function developSquad(){
  S.squad.forEach(p=>{
    const a = p.age, gap = p.pot - p.ovr, play = clamp(p.apps/30, 0, 1);
    let g = a<=21 ? gap*.32*(.6+play*.6) : a<=24 ? gap*.25*(.6+play*.5) : a<=28 ? gap*.15 : a<=30 ? -.6 : a<=32 ? -2 : -3.4;
    if (p.yth && S.fac) g *= 1 + (S.fac.academy-2)*.08;
    const plan = (S.plans||{})[p.id] || ""; if (plan==="develop" && a <= 23 && g > 0) g *= 1.3; if (plan.startsWith("retrain:")){ p.pos = plan.slice(8); g -= 1; delete S.plans[p.id]; }
    p.ovr = clamp(Math.round(p.ovr + g + gauss()*1.2), 30, 95); p.pot = Math.max(p.pot, p.ovr); p.age++;
    p.val = valueOf(p.ovr, p.age, p.pos); p.yrs--;
  });
}
function retireAndExpire(){
  const gone = [];
  S.squad = S.squad.filter(p=>{
    if (p.age >= 35 && Math.random() < .55 || p.age >= 38){ gone.push(`${p.n} retires`); return false; }
    if (p.yrs <= 0){ gone.push(`${p.n} leaves on a free`); return false; }
    return true;
  });
  if (gone.length) news("club", "Departures", gone.join(". ") + ".");
}
function renewPlayer(id){
  const p = S.squad.find(x=>x.id===id); if (!p) return;
  const want = roundWage(wageOf(p.val, tierOf(S.club)) * (1.1 + Math.max(0, p.ovr - strOf(S.club))*.02));
  if (p.morale < 30 && Math.random() < .6){ flash = `${p.n} won't discuss a new deal while he's this unhappy.`; return; }
  p.wage = Math.max(p.wage, want); p.yrs = p.age < 29 ? 4 : p.age < 32 ? 2 : 1; p.morale = clamp(p.morale + 8, 0, 99);
  flash = `${p.n} signs a ${p.yrs}-year deal on ${wageTxt(p.wage)}.`;
}

/* ---------- the transfer market ---------- */
function genMarket(summer){
  const t = tierOf(S.club), str = strOf(S.club), c = TIERS[t].country, lvl = S.fac ? S.fac.scouting : 2;
  const n = 26 + lvl*6, list = [];
  const tiersNear = ALLKEYS.filter(k=>Math.abs(TIERS[k].pr - TIERS[t].pr) < .5 || TIERS[k].country===c);
  for (let i=0;i<n;i++){
    const k = pick(tiersNear), from = pick(S.world.tiers[k]||[]) || "Free agent", pos = pick(Object.keys(ADJ));
    const age = clamp(Math.round(17 + Math.random()*16), 17, 34);
    const o = strOf(from === "Free agent" ? S.club : from) + gauss()*4 + (Math.random()<.18 ? 5 : 0) - (age<20?5:0);
    const p = makePlayer(pos, o, age, TIERS[k].country, t);
    const free = summer && Math.random() < .12;
    p.from = free ? "Free agent" : from; p.ask = free ? 0 : roundTM(p.val * (1.05 + Math.random()*.5) * (TIERS[k].pr > TIERS[t].pr ? 1.25 : 1));
    p.interest = clamp(.75 + (TIERS[t].pr - TIERS[k].pr)*.8 + (S.boss.rep-50)/200 + (S.world.europe[S.club] ? .15 : 0), .05, .98);
    p.scoutErr = Math.max(0, 5 - lvl);
    list.push(p);
  }
  return list.sort((a,b)=>b.ovr-a.ovr);
}
function parseMoney(s){ s = String(s||"").trim().toLowerCase().replace(/[€£,\s]/g,""); if (!s) return NaN; const m = s.match(/^([\d.]+)(k|m|bn)?$/); if (!m) return NaN; const v = +m[1]; return v * (m[2]==="k"?1e3:m[2]==="m"?1e6:m[2]==="bn"?1e9:1); }
function wageBill(){ return S.squad.reduce((s,p)=>s+p.wage,0); }
function bid(id, raw){
  const p = S.market.find(x=>x.id===id); if (!p) return;
  const fee = p.ask===0 ? 0 : parseMoney(raw);
  if (p.ask>0 && !(fee > 0)){ flash = "Enter a fee like 5m or 750k."; return; }
  const funds = aiBoss() ? S.balance : S.budget.transfer;
  if (fee > funds){ flash = `You've only ${money(Math.max(0,funds))} to spend.`; return; }
  if (S.squad.length >= 32){ flash = "Your squad is full (32). Sell or release someone first."; return; }
  const wage = roundWage(wageOf(p.val, tierOf(S.club)) * (1 + (1-p.interest)*.5));
  if (wageBill() + wage > S.budget.wageCap*1.04){ flash = `${p.n} wants ${wageTxt(wage)}. That breaks your wage budget (${wageTxt(S.budget.wageCap)} a week).`; return; }
  if (Math.random() > p.interest){ p.refused = true; flash = `${p.n} isn't interested in joining ${S.club}.`; return; }
  if (p.ask > 0 && fee < p.ask*.88){ if (fee >= p.ask*.7){ p.counter = roundTM(p.ask*(.95 + Math.random()*.1)); flash = `${p.from} reject ${money(fee)} and come back asking ${money(p.counter)}.`; } else flash = `${p.from} laugh off ${money(fee)} for ${p.n}.`; return; }
  // done deal
  if (aiBoss()) S.balance -= fee; else S.budget.transfer -= fee;
  const signed = {...p, wage, yrs:p.age < 30 ? 4 : 2, morale:72, from:undefined, ask:undefined, interest:undefined, counter:undefined, scoutErr:undefined, refused:undefined, apps:0, g:0, a:0, rt:0};
  S.squad.push(signed); S.market = S.market.filter(x=>x.id!==id);
  S.spent = (S.spent||0) + fee;
  news("good", `Signed: ${p.n}`, `${p.pos}, ${p.age}, OVR ${p.ovr}, from ${p.from} for ${fee ? money(fee) : "free"} on ${wageTxt(wage)}.`);
  flash = `Here we go! ${p.n} joins for ${fee ? money(fee) : "free"}.`;
  syncStrength();
}
function incomingBids(){
  if (Math.random() > .5) return;
  const stars = S.squad.filter(p=>!p.yth || p.ovr>60).sort((a,b)=>b.ovr-a.ovr), listed = S.squad.filter(p=>(S.listed||[]).includes(p.id));
  const p = listed.length && Math.random()<.7 ? pick(listed) : pick(stars.slice(0, 6)); if (!p) return;
  if ((S.offers||[]).some(o=>o.pid===p.id)) return;
  const higher = ALLKEYS.filter(k=>TIERS[k].pr >= TIERS[tierOf(S.club)].pr - .1); const club = pick(S.world.tiers[pick(higher)] || []); if (!club || club===S.club) return;
  const fee = roundTM(p.val * (listed.includes(p) ? .8 + Math.random()*.35 : 1.05 + Math.random()*.6));
  (S.offers ||= []).push({id:newPid(), pid:p.id, club, fee});
  news("club", `Bid for ${p.n}`, `${club} offer ${money(fee)}. Accept or reject on the Transfers tab.`);
}
function acceptOffer(oid, yes){
  const o = (S.offers||[]).find(x=>x.id===oid); if (!o) return;
  S.offers = S.offers.filter(x=>x.id!==oid);
  const p = S.squad.find(x=>x.id===o.pid); if (!p) return;
  if (!yes){ p.morale = clamp(p.morale - (p.ovr > strOf(S.club) ? 10 : 2), 0, 99); flash = `You turn down ${o.club}. ${p.morale < 40 ? `${p.n} is unhappy about it.` : ""}`; return; }
  S.squad = S.squad.filter(x=>x.id!==p.id); S.listed = (S.listed||[]).filter(x=>x!==p.id);
  if (aiBoss()) S.balance += o.fee; else S.budget.transfer += Math.round(o.fee*.75);
  S.sold = (S.sold||0) + o.fee;
  news("club", `Sold: ${p.n}`, `${p.n} joins ${o.club} for ${money(o.fee)}.`); flash = `${p.n} sold to ${o.club} for ${money(o.fee)}.`;
  syncStrength();
}

/* ---------- end of season ---------- */
function endOfSeason(){
  const t = tierOf(S.club), rows = tableRows();
  FORCED_TABLE = {t, rows:rows.map(r=>({n:r.n, pts:r.pts, gd:r.gd, pos:r.pos}))};
  FORCED_CUPS = {};
  Object.entries(S.cups).forEach(([code, C])=>{ FORCED_CUPS[code] = {code, name:C.name, games:C.games, won:C.won, reached:C.won ? "Winners" : C.reached || "First round", out:C.out || (C.alive ? "Still in it" : "Out early"), stage:0, beaten:C.beaten}; });
  let sim;
  try{ sim = simSeason({}); } finally { FORCED_TABLE = null; FORCED_CUPS = null; }
  const me = rows.find(r=>r.n===S.club);
  const league = sim.comps.find(c=>c.code==="league");
  if (league.won) { S.trophies.push({season:sim.season, name:TIERS[t].title, kind:"league"}); }
  if (sim.moved==="up" && !league.won) S.trophies.push({season:sim.season, name:`Promotion from the ${TIERS[t].name}`, kind:"promo"});
  // board verdict
  const beat = S.obj.pos - me.pos;
  S.board.conf = clamp(S.board.conf + beat*4 + (sim.moved==="up"?18:0) - (sim.moved==="down"?30:0) + (league.won?15:0), 0, 100);
  S.boss.rep = clamp(S.boss.rep + beat*1.5 + (sim.moved==="up"?8:0) - (sim.moved==="down"?10:0) + (league.won?10:0), 0, 100);
  const verdict = beat >= 3 ? "Outstanding. The board are thrilled." : beat >= 0 ? "Target met. The board are satisfied." : beat >= -3 ? "Short of the target. The board want improvement." : "Well short of the target. Your job is at risk.";
  // awards
  const scorers = S.squad.slice().sort((a,b)=>b.g-a.g), best = S.squad.filter(p=>p.apps>=10).sort((a,b)=>b.rt/b.apps - a.rt/a.apps)[0];
  S.history.push({season:sim.season, club:S.club, tier:t, pos:me.pos, n:rows.length, pts:me.pts, w:me.w, d:me.d, l:me.l, gf:me.gf, ga:me.ga, outcome:league.outcome,
    cups:Object.values(S.cups).map(C=>({name:C.name, res:C.won?"Winners":C.reached||"—"})), top:scorers[0] ? {n:scorers[0].n, g:scorers[0].g} : null, poty:best ? best.n : null, conf:Math.round(S.board.conf), target:S.obj.pos});
  S.lastFinish = {pos:me.pos, n:rows.length};
  ownerSeasonEnd();
  S.review = {sim, me, verdict, rows, moved:sim.moved, scorer:scorers[0], poty:best};
  // manager market: sackings elsewhere, your contract, job offers
  managerMarketTurn(sim);
  S.phase = "review";
  if (S.board.conf < 15 && S.mode!=="owner"){ S.sacked = true; news("bad", "Sacked", "The board have decided to make a change."); }
  S.jobs = genJobs(S.sacked);
}
function managerMarketTurn(sim){
  const moves = [];
  for (const k of LEAGUES){ const tb = sim.tables[k]; if (!tb) continue; const n = tb.length;
    tb.forEach((r,i)=>{ const m = S.mm[r.n]; if (!m || r.n===S.club) return; m.seasons++;
      const bad = i >= n - (TIERS[k].down||3) - 1, longStay = m.seasons > 5 && Math.random() < .2;
      if ((bad && Math.random() < .55) || longStay){ const c = TIERS[k].country, [f,l] = MGR_NAMES[c] || MGR_NAMES.England; const old = m.name; S.mm[r.n] = {name:pick(f)+" "+pick(l), style:pick(Object.keys(STYLES)), seasons:0, rating:clamp(Math.round(2+Math.random()*3),1,5)}; moves.push({club:r.n, out:old, in:S.mm[r.n].name, vac:true}); } }); }
  S.mmMoves = moves.slice(0, 40);
  if (moves.length) news("club", "Manager merry-go-round", moves.slice(0,6).map(m=>`${m.club}: ${m.out} out, ${m.in} in`).join(". ") + (moves.length>6 ? `, and ${moves.length-6} more.` : "."));
}
function genJobs(sacked){
  const rep = S.boss.rep, t = tierOf(S.club), my = TIERS[t].pr;
  const pool = ALLKEYS.filter(k=>LEAGUES.includes(k)).flatMap(k=>S.world.tiers[k].map(n=>({n, k})));
  const fit = pool.filter(x=>x.n!==S.club && Math.abs(TIERS[x.k].pr - (sacked ? my*.6 : my + rep/400)) < (sacked ? .2 : .25));
  const count = sacked ? 3 : rep >= 60 ? 2 : Math.random() < .35 ? 1 : 0;
  return shuffle(fit).slice(0, count).map(x=>({club:x.n, tier:x.k, yrs:2+Math.floor(Math.random()*2)}));
}
function takeJob(club){
  const old = S.club;
  S.mm[old] = {name:"(vacant)", style:pick(Object.keys(STYLES)), seasons:0, rating:3}; delete S.mm[club];
  S.club = club; S.squad = genSquad(club); S.pins = []; S.dropped = []; S.listed = []; S.sacked = false; S.board.conf = 62; S.boss.yrs = 3;
  S.spent = 0; S.sold = 0;
  if (aiBoss()){ const c = TIERS[tierOf(club)].country, [f,l] = MGR_NAMES[c] || MGR_NAMES.England; S.coach = {name:pick(f)+" "+pick(l), style:pick(Object.keys(STYLES)), form:pick(Object.keys(FORMATIONS)), rating:3, wage:roundWage(TIERS[tierOf(club)].floor*3), yrs:2, trust:60}; S.tactics = {form:S.coach.form, style:S.coach.style}; S.balance = 0; }
  news("club", `New job: ${club}`, `You leave ${old} and take charge at ${club}.`);
}
function nextSeason(){
  if (S.sacked && !S.jobOk){ return; }
  developSquad(); retireAndExpire();
  S.season++; S.boss.age++; S.boss.yrs--;
  if (aiBoss() && S.coach){ S.coach.yrs--; if (S.coach.yrs<=0){ news("club", "Coach's contract", `${S.coach.name}'s deal has run out. He stays on a rolling deal until you decide.`); S.coach.yrs = 1; } }
  // revenue and prize money for the director
  if (S.mode==="dof"){ const T = TIERS[tierOf(S.club)]; const prize = roundTM(T.ceil*.15*(1 - (S.lastFinish.pos-1)/S.lastFinish.n)); S.balance += prize - wageBill()*52*.15; news("club", "Season accounts", `Prize money and TV: ${money(prize)}. Balance after wages: ${money(Math.round(S.balance))}.`); }
  S.review = null; S.jobs = null; S.jobOk = false; S.phase = "preseason";
  newSeasonSetup(false);
}

/* =====================================================================
   UI
   ===================================================================== */
let ctab = "home", live = null, mkFilter = {pos:"all", sort:"ovr", q:""};
function renderClub(){
  if (!S) return renderClubCreate();
  const m = meta(S.club), t = tierOf(S.club), T = TIERS[t];
  $("#bandRight").innerHTML = `<span class="season-tag">${seasonLabel(S.season)}</span><button class="btn ghost" data-act="hub">Modes</button>`;
  const mgrMode = S.mode==="manager", own = S.mode==="owner";
  const tabs = own ? [["home","Matchday"],["biz","Business"],["staff","Staff"],["squad","Squad"],["market","Transfers"],["league","League"],["club","Club"]] : [["home","Matchday"],["squad","Squad"],[mgrMode?"tactics":"staff", mgrMode?"Tactics":"Staff"],["market","Transfers"],["league","League"],["club","Club"]];
  if (!tabs.some(x=>x[0]===ctab)) ctab = "home";
  const body = ctab==="home" ? clubHome() : ctab==="squad" ? squadPanel() : ctab==="tactics" ? tacticsPanel() : ctab==="staff" ? staffPanel() : ctab==="biz" ? businessPanel() : ctab==="market" ? marketPanel() : ctab==="league" ? leaguePanel() : clubHistPanel();
  const conf = Math.round(S.board.conf), offersN = (S.offers||[]).length;
  $("#app").innerHTML = `${flash?`<p class="ref" role="status" style="margin:0 0 18px">${esc(flash)}</p>`:""}
  <div class="board">
    <div class="col">
      <section class="panel card clubcard">
        <div class="cc-top" style="--c1:${m.c1};--c2:${m.c2}">${crest(m)}<div><div class="cc-role">${mgrMode?"Manager":own?"Owner":"Director of Football"}</div><div class="cc-name">${esc(S.boss.name)}</div></div></div>
        <div class="card-body">
          <p class="pname" style="font-size:28px">${esc(S.club)}</p>
          <div class="label">${esc(T.name)} · ${esc(T.country)}</div>
          <div class="loyal"><span class="label">${S.mode==="owner"?"Supporters' trust":"Board confidence"} · ${conf>=75?"Delighted":conf>=55?"Content":conf>=35?"Uneasy":conf>=20?"Concerned":"On the brink"}</span><div class="meter ${conf<30?"bad":""}"><span style="width:${conf}%"></span></div></div>
          <div class="facts">
            <div class="fact"><div class="label">Team OVR</div><div class="v">${Math.round(strOf(S.club))}</div></div>
            <div class="fact"><div class="label">Position</div><div class="v">${S.phase==="review"&&S.review?ord(S.review.me.pos):myPos()?ord(myPos()):"—"}</div></div>
            <div class="fact"><div class="label">Target</div><div class="v">${ord(S.obj.pos)}</div></div>
          </div>
          <div class="facts">
            <div class="fact"><div class="label">${mgrMode?"Budget":"Balance"}</div><div class="v" style="font-size:17px">${money(Math.max(0, Math.round(mgrMode?S.budget.transfer:S.balance)))}</div></div>
            <div class="fact"><div class="label">Wages</div><div class="v" style="font-size:15px">${wageTxt(wageBill())}</div></div>
            <div class="fact"><div class="label">Record</div><div class="v" style="font-size:17px">${S.boss.games?Math.round(S.boss.wins/S.boss.games*100)+"%":"—"}</div></div>
          </div>
          ${aiBoss()&&S.coach?`<div class="label">Head coach · ${esc(S.coach.name)} · ${"★".repeat(S.coach.rating)}${"☆".repeat(5-S.coach.rating)} · ${STYLES[S.coach.style].n}</div>`:""}
          <div class="label">${S.tactics.form} · ${STYLES[S.tactics.style].n}</div>
        </div>
      </section>
      <section class="panel"><h3>Recent form</h3>${formStrip()}</section>
    </div>
    <div class="col">
      <div class="tabs" role="tablist">${tabs.map(([k,l])=>`<button class="tab" role="tab" aria-selected="${ctab===k}" data-act="ctab" data-k="${k}"><span class="t-l">${l}</span><span class="t-s">${l}</span>${k==="market"&&offersN?`<span class="count">${offersN}</span>`:""}</button>`).join("")}</div>
      <div id="tabBody" class="col">${body}</div>
    </div>
  </div>`;
  flash = "";
}
function formStrip(){ const r = (S.results||[]).slice(-8); if (!r.length) return `<p class="empty">No games yet.</p>`;
  return `<div class="fstrip">${r.map(x=>`<span class="fres r-${x.res}" title="${esc(x.comp)} · ${x.home?"v":"at"} ${esc(x.opp)} ${x.gf}–${x.ga}">${x.res}</span>`).join("")}</div>`; }

/* ---------- create screen ---------- */
function renderClubCreate(){
  const d = clubDraft || (clubStartNew(MODE), clubDraft);
  $("#bandRight").innerHTML = `<button class="btn ghost" data-act="hub">Modes</button>`;
  const m = meta(d.club), t = (()=>{ for (const k of LEAGUES) if (TIER_LISTS[k].includes(d.club)) return k; return 2; })();
  const dof = d.mode!=="manager", own = d.mode==="owner";
  $("#app").innerHTML = `<div class="board">
    <div class="col"><section class="panel card clubcard"><div class="cc-top" style="--c1:${m.c1};--c2:${m.c2}">${crest(m)}<div><div class="cc-role">${own?"Owner":dof?"Director of Football":"Manager"}</div><div class="cc-name">${esc(d.name||"You")}</div></div></div>
      <div class="card-body"><p class="pname" style="font-size:28px">${esc(d.club)}</p><div class="label">${esc(TIERS[t].name)} · ${esc(m.nick||"")}</div><p class="hint">${esc(m.bio||"")}</p></div></section></div>
    <div class="col"><section class="panel">
      <h2>${own?"Buy a football club":dof?"Take the director's chair":"Take the dugout"}</h2>
      <p class="hint">${own?"You own the club. Set ticket prices, build the stadium, take on investors, choose the manager and how much he can spend. Go bust and you lose it.":dof?"You run football operations: hire the head coach, buy and sell players, fund the academy and answer to the board. The coach picks the team.":"You pick the team, the shape and the style, make the calls during matches and handle transfers. Results decide how long you last."}</p>
      <form id="clubForm" class="col" style="gap:14px;margin-top:10px">
        <div class="grid-form">
          <div class="field"><label for="cd-name">Your name</label><input id="cd-name" data-ck="name" value="${esc(d.name)}" maxlength="28" autocomplete="off"></div>
          <div class="field"><label for="cd-nat">Nationality</label><input id="cd-nat" data-ck="nation" value="${esc(d.nation)}" maxlength="28"></div>
          <div class="field"><label for="cd-age">Age</label><input id="cd-age" data-ck="age" type="number" min="28" max="70" value="${d.age}"></div>
        </div>
        <div class="field"><label for="cd-club">Club</label><select id="cd-club" data-ck="club">${clubOptions(d.club)}</select></div>
        <div class="grid-form">
          <div class="field"><label for="cd-form">${dof?"Coach's formation":"Formation"}</label><select id="cd-form" data-ck="form">${Object.keys(FORMATIONS).map(f=>`<option ${f===d.form?"selected":""}>${f}</option>`).join("")}</select></div>
          <div class="field"><label for="cd-style">${dof?"Coach's style":"Playing style"}</label><select id="cd-style" data-ck="style">${Object.entries(STYLES).map(([k,s])=>`<option value="${k}" ${k===d.style?"selected":""}>${s.n}</option>`).join("")}</select></div>
          ${dof&&!own?`<div class="field"><label for="cd-phil">Club philosophy</label><select id="cd-phil" data-ck="philosophy">${[["balanced","Balanced"],["youth","Youth first"],["winnow","Win now"],["moneyball","Moneyball"]].map(([k,l])=>`<option value="${k}" ${k===d.philosophy?"selected":""}>${l}</option>`).join("")}</select></div>`:""}
        </div>
        <p class="hint">${esc(STYLES[d.style].d)}</p>
        <div class="row"><button class="btn primary" type="submit">Start ${own?"as owner":dof?"as director":"as manager"}</button><button class="btn" type="button" data-act="cd-rand">Random club</button><span class="err" id="clubErr" role="alert"></span></div>
      </form>
    </section></div></div>`;
}
document.addEventListener("input", e=>{ const k = e.target.dataset?.ck; if (!k || !clubDraft) return; clubDraft[k] = e.target.value; if (e.target.tagName==="SELECT"){ const id = e.target.id; renderClubCreate(); document.getElementById(id)?.focus(); } });
document.addEventListener("submit", e=>{ if (e.target.id==="clubForm"){ e.preventDefault(); clubBegin(); } if (e.target.id==="bidForm"){ e.preventDefault(); } });

/* ---------- home / matchday ---------- */
function clubHome(){
  if (S.phase==="review" && S.review) return reviewPanelClub();
  if (S.sacked) return sackedPanel();
  const ev = nextFixture();
  if (!ev){ return `<section class="panel"><h2>Season over</h2><button class="btn primary" type="button" data-act="c-end">See the final table</button></section>`; }
  let main = "";
  if (S.phase==="preseason"){
    main = `<section class="panel"><h2>Pre-season</h2><p class="hint">The summer window is open. Strengthen the squad on the Transfers tab${S.mode==="manager"?", set your shape on Tactics":", check your coach on Staff"}, then start the season.</p>
      <div class="row"><button class="btn primary" type="button" data-act="c-start">Start the season</button><button class="btn" type="button" data-act="ctab" data-k="market">Go to transfers</button></div></section>`;
  } else if (ev.type==="window"){
    main = `<section class="panel"><h2>January window</h2><p class="hint">The market is open. Sign, sell, then carry on.</p><div class="row"><button class="btn primary" type="button" data-act="c-window-close">Close the window and play on</button><button class="btn" type="button" data-act="ctab" data-k="market">Transfers</button></div></section>`;
  } else {
    const opp = ev.opp, om = meta(opp), ostr = ev.ostr ?? strOf(opp), comp = ev.type==="cup" ? `${ev.name} · ${ev.round}` : `${TIERS[tierOf(S.club)].name} · matchweek ${ev.wk+1} of ${S.rounds.length}`;
    const om2 = S.mm[opp];
    main = `<section class="panel nextmatch">
      <div class="md-kick">${esc(comp)}</div>
      <div class="nm-row"><div class="nm-team">${crest(meta(ev.home?S.club:opp))}<b>${esc(ev.home?S.club:opp)}</b></div><div class="nm-v">v</div><div class="nm-team">${crest(meta(ev.home?opp:S.club))}<b>${esc(ev.home?opp:S.club)}</b></div></div>
      <div class="nm-info"><span>Them: OVR ${Math.round(ostr)}${om2?` · ${esc(om2.name)} · ${STYLES[om2.style].n}`:""}</span><span>Us: OVR ${Math.round(strOf(S.club))} · ${STYLES[styleOf(S.club)].n}</span>${S.tbl[opp]?`<span>Their form: ${S.tbl[opp].form.join(" ")||"—"}</span>`:""}</div>
      ${styleEdge(styleOf(S.club), styleOf(opp))>0?`<p class="hint up-t">Your ${STYLES[styleOf(S.club)].n.toLowerCase()} suits this game.</p>`:styleEdge(styleOf(S.club), styleOf(opp))<0?`<p class="hint down-t">Their ${STYLES[styleOf(opp)].n.toLowerCase()} could cause you problems.</p>`:""}
      <div class="row">${S.mode==="manager"?`<button class="btn primary" type="button" data-act="c-live">Play the match</button><button class="btn" type="button" data-act="c-sim">Quick sim</button>`:`<button class="btn primary" type="button" data-act="c-live">Watch the match</button><button class="btn" type="button" data-act="c-sim">Sim</button>`}<button class="btn small" type="button" data-act="c-simwin">Sim to ${S.ci < S.cal.findIndex(x=>x.type==="window") ? "January" : "season end"}</button></div>
    </section>`;
  }
  const lastR = (S.results||[]).slice(-1)[0];
  return `${presserPanel()}${live?livePanel():main}
    ${lastR && !live ? lastResultPanel(lastR) : ""}
    ${feedPanel()}
    <section class="panel"><h2>News</h2><div class="inbox">${(S.news||[]).slice(-8).reverse().map(n=>`<div class="msg-item k-${n.kind==="good"?"good":n.kind==="bad"?"bad":"club"}"><span class="msg-ic">${n.kind==="good"?"✓":n.kind==="bad"?"!":"i"}</span><div><div class="msg-t">${esc(n.title)}</div><p>${esc(n.text)}</p></div></div>`).join("")}</div></section>`;
}
function lastResultPanel(r){
  return `<section class="panel lastres"><div class="md-kick">Last result · ${esc(r.comp)}</div><h2 style="margin:4px 0 8px">${r.home?`${esc(S.club)} ${r.gf}–${r.ga} ${esc(r.opp)}`:`${esc(r.opp)} ${r.ga}–${r.gf} ${esc(S.club)}`}</h2>
    <div class="evlist">${(r.ev||[]).map(e=>`<span class="${e.mine?"up-t":"down-t"}">${e.m}' ${esc(e.t)}</span>`).join("")}</div>
    ${(r.ev||[]).length?`<div class="row" style="margin-top:10px"><button class="btn small" type="button" data-act="c-reel">▶ Watch goals in 3D</button></div>`:""}</section>`;
}
/* ---------- live match ---------- */
let liveTimer = 0;
function startLive(){
  const ev = nextFixture(); if (!ev || (ev.type!=="league" && ev.type!=="cup")) return;
  live = newLive(ev); live.paused = false; live.speed = 1;
  if (S.mode==="manager"){ live.pre = true; }
  render(); runLive();
}
function runLive(){
  clearInterval(liveTimer);
  liveTimer = setInterval(()=>{
    if (!live || live.paused || live.pre) return;
    for (let i=0;i<live.speed;i++){ liveStep(live); if (live.pending){ const k = live.pending; live.pending = null; managerMoment(live, k); break; } if (live.done) break;
      if (S.mode==="manager" && live.min===45 && !live.ht){ live.ht = true; live.paused = true; live.prompt = "ht"; break; }
      if (S.mode==="manager" && live.min===70 && !live.d70){ live.d70 = true; live.paused = true; live.prompt = "70"; break; } }
    if (live.done){ clearInterval(liveTimer); live.prompt = "ft"; live.paused = true; }
    paintLive();
  }, 110);
}
function paintLive(){ const el = document.getElementById("livePanel"); if (el) el.outerHTML = livePanel(); else render(); }
function livePanel(){
  const L = live, weHome = L.home===S.club;
  const ev = L.ev.slice(-7).reverse();
  let ctrl = "";
  if (L.pre) ctrl = `<div class="ltalk"><b>Team talk</b><div class="chips">${[["calm","Calm: stick to the plan"],["fire","Fire them up"],["praise","Show faith"]].map(([k,l])=>`<button class="chip" type="button" data-act="lt-talk" data-k="${k}">${l}</button>`).join("")}</div></div>`;
  else if (L.prompt==="ht" || L.prompt==="70") ctrl = `<div class="ltalk"><b>${L.prompt==="ht"?"Half-time":"70 minutes"}: your call</b><div class="chips">
      <button class="chip" type="button" data-act="lt-st" data-k="attack">Go for it</button><button class="chip" type="button" data-act="lt-st" data-k="normal">Keep shape</button><button class="chip" type="button" data-act="lt-st" data-k="defend">Shut up shop</button>
      <button class="chip" type="button" data-act="lt-sub">Fresh legs (2 subs)</button></div></div>`;
  else if (L.prompt==="ft") ctrl = `<div class="row"><button class="btn primary" type="button" data-act="lt-done">Continue</button><button class="btn" type="button" data-act="lt-reel">▶ Goals in 3D</button></div>`;
  else ctrl = `<div class="row"><button class="btn small" type="button" data-act="lt-speed">Speed ×${L.speed}</button>${S.mode==="manager"?`<button class="btn small" type="button" data-act="lt-st" data-k="attack">Attack</button><button class="btn small" type="button" data-act="lt-st" data-k="defend">Defend</button>`:""}</div>`;
  return `<section class="panel live" id="livePanel">
    <div class="md-kick">${esc(L.fx.type==="cup" ? L.fx.name + " · " + L.fx.round : TIERS[tierOf(S.club)].name)} · ${L.stance==="attack"?"attacking":L.stance==="defend"?"defending deep":"balanced"}</div>
    <div class="sb"><span class="sb-t" style="--c1:${meta(L.home).c1}">${esc(L.home)}</span><span class="sb-s">${L.hg}–${L.ag}</span><span class="sb-t r" style="--c1:${meta(L.away).c1}">${esc(L.away)}</span></div>
    <div class="clock"><span style="width:${Math.min(100, L.min/90*100)}%"></span><em>${L.pre?"Pre-match":L.done?"Full time":L.min+"'"}</em></div>
    <ol class="ticker">${ev.map(e=>`<li class="${e.kind} ${e.mine?"mine":"theirs"}"><b>${e.m}'</b> ${esc(e.text)}</li>`).join("") || `<li class="empty">Kick-off…</li>`}</ol>
    ${ctrl}
  </section>`;
}
function liveDone(){
  clearInterval(liveTimer);
  const L = live; live = null;
  const r = finishLive(L);
  resolveEvent(r); afterMatchChecks();
  render();
}
function reelFromResult(r){
  const home = r.home ? S.club : r.opp, away = r.home ? r.opp : S.club;
  const hm = meta(home), am = meta(away);
  const goals = (r.ev||[]).map(e=>({min:e.m, home: r.home ? e.mine : !e.mine, scorer:(e.t.match(/GOAL! ([^(]+)/)||[])[1] || e.t.replace(/^Goal for .*?\. /,"").replace(" scores.",""), kind:pick(["shot","shot","header","curler"])}));
  const away1 = colourClash(hm.c1, am.c1) ? (am.c2 || "#eee") : am.c1;
  return {home:{n:home, c1:hm.c1, c2:hm.c2}, away:{n:away, c1:away1, c2:am.c2}, goals};
}
async function watchReel(r){ if (!r || !(r.ev||[]).length){ flash = "No goals to show."; render(); return; } await G3.playReel(reelFromResult(r)); G3.close(); }

/* ---------- squad ---------- */
function squadPanel(){
  const xi = pickXI(S.squad, S.tactics.form, S.pins), inXI = new Set(xi.filter(x=>x.p).map(x=>x.p.id));
  const order = Object.keys(ADJ); const sorted = S.squad.slice().sort((a,b)=>order.indexOf(a.pos)-order.indexOf(b.pos) || b.ovr-a.ovr);
  const mgr = S.mode==="manager";
  return `<section class="panel"><h2>Squad · ${S.squad.length}</h2>
    <p class="hint">${mgr?"Tap Start to lock a player into the XI, Drop to leave him out. Everyone else is picked on form and fitness.":"Your head coach picks the team. You decide who stays, who's sold and who gets a new deal."} Contracts at 1 year will leave on a free at the end of the season unless renewed.</p>
    <div class="tablewrap"><table class="sq stack"><thead><tr><th>Player</th><th>Pos</th><th class="n">Age</th><th class="n">OVR</th><th class="n">Pot</th><th class="n">Value</th><th class="n">Wage</th><th class="n">Yrs</th><th class="n">Apps</th><th class="n">G</th><th class="n">A</th><th class="n">Avg</th><th>Status</th><th></th></tr></thead><tbody>
    ${sorted.map(p=>{ const pin = (S.pins||[]).includes(p.id), drop = (S.dropped||[]).includes(p.id), listed = (S.listed||[]).includes(p.id);
      return `<tr class="${inXI.has(p.id)?"xi":""}"><td><b>${esc(p.n)}</b>${p.yth?` <span class="pill">Academy</span>`:""}</td><td>${p.pos}</td><td class="n">${p.age}</td><td class="n"><span class="ovr ${p.ovr>=80?"hi":p.ovr>=70?"mid":""}">${p.ovr}</span></td><td class="n">${p.pot}</td><td class="n">${money(p.val)}</td><td class="n">${wageTxt(p.wage)}</td><td class="n ${p.yrs<=1?"down-t":""}">${p.yrs}</td><td class="n">${p.apps}</td><td class="n">${p.g}</td><td class="n">${p.a}</td><td class="n">${p.apps?(p.rt/p.apps).toFixed(1):"—"}</td>
        <td>${p.inj>0?`<span class="pill down">Injured ${p.inj}</span>`:inXI.has(p.id)?`<span class="pill up">XI</span>`:""}${p.morale<35?` <span class="pill down">Unhappy</span>`:""}${listed?` <span class="pill gold">Listed</span>`:""}</td>
        <td class="acts">${mgr?`<button class="btn small ${pin?"primary":""}" type="button" data-act="sq-pin" data-k="${p.id}">${pin?"Starting":"Start"}</button><button class="btn small ${drop?"primary":""}" type="button" data-act="sq-drop" data-k="${p.id}">${drop?"Dropped":"Drop"}</button>`:""}
          ${p.yrs<=1?`<button class="btn small" type="button" data-act="sq-renew" data-k="${p.id}">Renew</button>`:""}<button class="btn small" type="button" data-act="sq-list" data-k="${p.id}">${listed?"Unlist":"List"}</button><button class="btn small" type="button" data-act="sq-release" data-k="${p.id}">Release</button></td></tr>`; }).join("")}
    </tbody></table></div></section>`;
}
/* ---------- tactics (manager) ---------- */
function plansPanelWrap(h){ return h + plansPanel(); }
function tacticsPanel(){
  const xi = pickXI(S.squad, S.tactics.form, S.pins);
  return plansPanelWrap(`<section class="panel"><h2>Tactics</h2>
    <h3>Formation</h3><div class="chips">${Object.keys(FORMATIONS).map(f=>`<button class="chip ${S.tactics.form===f?"on":""}" type="button" data-act="tc-form" data-k="${f}">${f}</button>`).join("")}</div>
    <h3>Style</h3><div class="styles">${Object.entries(STYLES).map(([k,s])=>`<button class="stylecard ${S.tactics.style===k?"on":""}" type="button" data-act="tc-style" data-k="${k}"><b>${s.n}</b><span>${s.d}</span><i>Beats ${STYLES[s.beats].n.toLowerCase()}</i></button>`).join("")}</div>
    <h3>Your XI · team OVR ${Math.round(teamStrength())}</h3>${pitchSVG(xi)}
  </section>`);
}
const SLOT_XY = {
  "4-3-3":[[50,92],[15,72],[38,76],[62,76],[85,72],[50,58],[32,46],[68,46],[18,22],[50,14],[82,22]],
  "4-2-3-1":[[50,92],[15,72],[38,76],[62,76],[85,72],[38,58],[62,58],[50,36],[18,30],[82,30],[50,14]],
  "4-4-2":[[50,92],[15,72],[38,76],[62,76],[85,72],[14,44],[38,50],[62,50],[86,44],[38,16],[62,16]],
  "4-1-2-1-2":[[50,92],[15,72],[38,76],[62,76],[85,72],[50,60],[30,48],[70,48],[50,34],[38,16],[62,16]],
  "3-5-2":[[50,92],[28,76],[50,78],[72,76],[10,48],[90,48],[50,60],[32,44],[68,40],[38,16],[62,16]],
  "5-3-2":[[50,92],[10,66],[30,76],[50,78],[70,76],[90,66],[50,58],[30,46],[70,46],[38,16],[62,16]]
};
function pitchSVG(xi){
  const xy = SLOT_XY[S.tactics.form] || SLOT_XY["4-3-3"], m = meta(S.club);
  return `<svg class="xi-pitch" viewBox="0 0 100 100" role="img" aria-label="Starting eleven on the pitch"><rect width="100" height="100" rx="3" fill="#13512b"/>${[0,1,2,3,4].map(i=>`<rect y="${i*20}" width="100" height="10" fill="#fff" opacity=".035"/>`).join("")}
    <g fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".5"><rect x="2" y="2" width="96" height="96"/><path d="M2 50h96"/><circle cx="50" cy="50" r="9"/><rect x="25" y="2" width="50" height="16"/><rect x="25" y="82" width="50" height="16"/></g>
    ${xi.map((x,i)=>{ const [px,py] = xy[i]||[50,50]; const p = x.p; const off = p && p.pos!==x.slot; return `<g transform="translate(${px} ${py})"><circle r="5.2" fill="${m.c1}" stroke="${off?"#FB923C":m.c2}" stroke-width="${off?1.2:.8}"/><text y="1.6" text-anchor="middle" font-size="4.2" font-weight="700" fill="${isLight(m.c1)?"#111":"#fff"}">${p?p.ovr:"—"}</text><text y="9.4" text-anchor="middle" font-size="3.3" fill="#fff">${p?esc(p.n.split(" ").pop().slice(0,11)):"Empty"}</text></g>`; }).join("")}</svg>`;
}
/* ---------- staff (director) ---------- */
function coachCandidates(){
  if (S.cands && S.cands.s===S.season+":"+S.ci) return S.cands.list;
  const t = tierOf(S.club), c = TIERS[t].country, list = [];
  for (let i=0;i<4;i++){ const [f,l] = MGR_NAMES[pick(Object.keys(MGR_NAMES))]; const rating = clamp(Math.round(1.5 + Math.random()*3.5 + (S.boss.rep-50)/40), 1, 5); list.push({name:pick(f)+" "+pick(l), style:pick(Object.keys(STYLES)), form:pick(Object.keys(FORMATIONS)), rating, wage:roundWage(TIERS[t].floor*(1.6 + rating*.9)), yrs:2, trust:60}); }
  S.cands = {s:S.season+":"+S.ci, list}; return list;
}
function staffPanel(){
  const c = S.coach, fac = S.fac, cost = lvl => roundTM(TIERS[tierOf(S.club)].ceil*.04*lvl);
  return `<section class="panel"><h2>Head coach</h2>
    <div class="coach"><div><b>${esc(c.name)}</b> <span class="stars">${"★".repeat(c.rating)}${"☆".repeat(5-c.rating)}</span><div class="hint">${c.form} · ${STYLES[c.style].n} · ${wageTxt(c.wage)} · trust ${Math.round(c.trust)}</div></div></div>
    <p class="hint">A better coach adds to every match. Sacking costs a year of his wages.</p>
    <h3>Candidates</h3><div class="cands">${coachCandidates().map((x,i)=>`<div class="cand"><b>${esc(x.name)}</b><span class="stars">${"★".repeat(x.rating)}${"☆".repeat(5-x.rating)}</span><span class="hint">${x.form} · ${STYLES[x.style].n} · ${wageTxt(x.wage)}</span><button class="btn small" type="button" data-act="st-hire" data-k="${i}">Hire</button></div>`).join("")}</div>
  </section>
  <section class="panel"><h2>Facilities</h2><p class="hint">Balance: ${money(Math.round(S.balance))}. Upgrades are paid from the balance.</p>
    <div class="facs">${[["academy","Academy","Better youth intakes and faster development for academy graduates."],["scouting","Scouting","More players on the market and more accurate reports."],["medical","Medical","Fewer and shorter injuries."]].map(([k,l,d])=>`<div class="fac"><b>${l}</b><div class="lvl">${[1,2,3,4,5].map(i=>`<i class="${i<=fac[k]?"on":""}"></i>`).join("")}</div><span class="hint">${d}</span>${fac[k]<5?`<button class="btn small" type="button" data-act="st-up" data-k="${k}">Upgrade · ${money(cost(fac[k]+1))}</button>`:`<span class="pill gold">Max</span>`}</div>`).join("")}</div>
    <h3>Philosophy</h3><div class="chips">${[["balanced","Balanced"],["youth","Youth first"],["winnow","Win now"],["moneyball","Moneyball"]].map(([k,l])=>`<button class="chip ${S.philosophy===k?"on":""}" type="button" data-act="st-phil" data-k="${k}">${l}</button>`).join("")}</div>
  </section>`;
}
/* ---------- transfers ---------- */
function marketPanel(){
  const open = S.phase==="preseason" || S.phase==="window";
  const offers = (S.offers||[]).map(o=>{ const p = S.squad.find(x=>x.id===o.pid); if (!p) return ""; return `<div class="offerrow"><span><b>${esc(o.club)}</b> bid <b>${money(o.fee)}</b> for ${esc(p.n)} (${p.pos}, ${p.ovr}, value ${money(p.val)})</span><span class="row"><button class="btn small primary" type="button" data-act="of-yes" data-k="${o.id}">Accept</button><button class="btn small" type="button" data-act="of-no" data-k="${o.id}">Reject</button></span></div>`; }).join("");
  let list = (S.market||[]).slice(); if (mkFilter.pos!=="all") list = list.filter(p=>p.pos===mkFilter.pos); if (mkFilter.q) list = list.filter(p=>p.n.toLowerCase().includes(mkFilter.q.toLowerCase()));
  list.sort((a,b)=> mkFilter.sort==="age" ? a.age-b.age : mkFilter.sort==="price" ? a.ask-b.ask : mkFilter.sort==="pot" ? b.pot-a.pot : b.ovr-a.ovr);
  const funds = aiBoss() ? S.balance : S.budget.transfer;
  return `${offers?`<section class="panel"><h2>Bids for your players</h2><div class="col" style="gap:8px">${offers}</div></section>`:""}
  <section class="panel"><h2>Transfer market</h2>
    <p class="hint">${open?`Window open. ${aiBoss()?"Balance":"Budget"}: <b>${money(Math.max(0,Math.round(funds)))}</b>. Wage bill ${wageTxt(wageBill())} of ${wageTxt(S.budget.wageCap)}. Type a fee (like 4.5m or 600k) and bid.`:"The window is shut. It opens in pre-season and in January."}</p>
    <div class="row" style="margin-bottom:10px"><select id="mk-pos" aria-label="Position">${["all",...Object.keys(ADJ)].map(p=>`<option ${mkFilter.pos===p?"selected":""} value="${p}">${p==="all"?"All positions":p}</option>`).join("")}</select>
      <select id="mk-sort" aria-label="Sort by">${[["ovr","Best now"],["pot","Best potential"],["age","Youngest"],["price","Cheapest"]].map(([k,l])=>`<option value="${k}" ${mkFilter.sort===k?"selected":""}>${l}</option>`).join("")}</select>
      <input id="mk-q" placeholder="Search names" value="${esc(mkFilter.q)}" style="max-width:200px"></div>
    <div class="tablewrap"><table class="mk stack"><thead><tr><th>Player</th><th>Pos</th><th class="n">Age</th><th class="n">OVR</th><th class="n">Pot</th><th>Club</th><th class="n">Asking</th><th>Bid</th></tr></thead><tbody>
    ${list.slice(0, 60).map(p=>{ const e = p.scoutErr||0; const ovrTxt = e ? `${p.ovr-Math.ceil(e/2)}–${p.ovr+Math.floor(e/2)}` : p.ovr;
      return `<tr><td><b>${esc(p.n)}</b>${p.refused?` <span class="pill down">Not interested</span>`:""}</td><td>${p.pos}</td><td class="n">${p.age}</td><td class="n">${ovrTxt}</td><td class="n">${e?"?":p.pot}</td><td>${esc(p.from)}</td><td class="n">${p.ask?money(p.ask):"Free"}${p.counter?`<br><small class="gold-t">wants ${money(p.counter)}</small>`:""}</td>
      <td>${open && !p.refused ? (p.ask ? `<form class="bidf" data-k="${p.id}"><input aria-label="Bid for ${esc(p.n)}" name="fee" placeholder="${money(p.counter||p.ask).replace("€","")}" inputmode="decimal"><button class="btn small primary" type="submit">Bid</button></form>` : `<button class="btn small primary" type="button" data-act="mk-free" data-k="${p.id}">Sign</button>`) : ""}</td></tr>`; }).join("")}
    </tbody></table></div></section>`;
}
document.addEventListener("submit", e=>{ const f = e.target.closest && e.target.closest(".bidf"); if (!f) return; e.preventDefault(); bid(f.dataset.k, f.fee.value); save(); render(); });
document.addEventListener("change", e=>{ if (!isClubMode()) return; if (e.target.id==="mk-pos"){ mkFilter.pos = e.target.value; render(); } if (e.target.id==="mk-sort"){ mkFilter.sort = e.target.value; render(); } });
document.addEventListener("input", e=>{ if (e.target.id==="mk-q" && isClubMode()){ mkFilter.q = e.target.value; clearTimeout(window._mkq); window._mkq = setTimeout(()=>{ const pos = e.target.selectionStart; render(); const el = document.getElementById("mk-q"); if (el){ el.focus(); el.setSelectionRange(pos,pos); } }, 300); } });
/* ---------- league & club ---------- */
function leaguePanel(){
  const rows = S.phase==="review" && S.review ? S.review.rows : tableRows(), T = TIERS[tierOf(S.club)], n = rows.length;
  const zone = pos => T.level===1 && T.eu ? (pos<=T.eu[0]?"z-ucl":pos<=T.eu[0]+T.eu[1]?"z-uel":pos<=T.eu[0]+T.eu[1]+T.eu[2]?"z-uecl":pos>n-T.down?"z-rel":"") : (pos<=T.up?"z-up":T.po&&pos>=T.po[0]&&pos<=T.po[1]?"z-po":pos>n-(T.down||0)?"z-rel":"");
  const upcoming = []; for (let i=S.ci;i<S.cal.length && upcoming.length<8;i++){ const ev = S.cal[i]; if (ev.type==="league"){ const f = ourLeagueFixture(ev.wk); if (f) upcoming.push(`<li><span class="label">MW ${ev.wk+1}</span><span>${f.home?"v":"at"} ${esc(f.opp)}</span></li>`); } else if (ev.type==="cup" && S.cups[ev.code]?.alive && !ev.skip) upcoming.push(`<li><span class="label">${esc(ev.name)}</span><span>${esc(ev.round)}${ev.opp?` · ${esc(ev.opp)}`:""}</span></li>`); }
  return `<section class="panel"><h2>${esc(T.name)}</h2><div class="tablewrap"><table class="lt"><thead><tr><th></th><th>#</th><th>Club</th><th class="n">P</th><th class="n">W</th><th class="n">D</th><th class="n">L</th><th class="n">GD</th><th class="n">Pts</th><th>Form</th></tr></thead><tbody>
    ${rows.map(r=>`<tr class="${r.n===S.club?"me":""}"><td class="z ${zone(r.pos)}"></td><td>${r.pos}</td><td>${esc(r.n)}</td><td class="n">${r.p}</td><td class="n">${r.w}</td><td class="n">${r.d}</td><td class="n">${r.l}</td><td class="n">${r.gd>0?"+":""}${r.gd}</td><td class="n"><b>${r.pts}</b></td><td>${(r.form||[]).join(" ")}</td></tr>`).join("")}
  </tbody></table></div></section>
  <section class="panel"><h2>Cups</h2><div class="comps">${Object.entries(S.cups).map(([k,C])=>`<div class="comp ${C.won?"win":C.alive?"good":""}"><div class="nm">${esc(C.name)}</div><div class="res">${C.won?"🏆 Winners":C.alive?(C.eu&&C.played?`${C.pts} pts`:"Still in"):esc(C.reached||"Out")}</div>${C.out?`<div class="sub">${esc(C.out)}</div>`:""}</div>`).join("") || `<p class="empty">No cups this season.</p>`}</div></section>
  <section class="panel"><h2>Coming up</h2><ol class="tl-list">${upcoming.join("") || `<li>Season complete</li>`}</ol></section>`;
}
function clubHistPanel(){
  return `<section class="panel"><h2>Trophy cabinet</h2>${S.trophies.length?`<div class="cabinet">${S.trophies.map(t=>`<div class="tro"><div class="tc">🏆</div><div class="tn">${esc(t.name)}</div><div class="ts">${esc(t.season)}</div></div>`).join("")}</div>`:`<p class="empty">Nothing yet. Go and win something.</p>`}</section>
  <section class="panel"><h2>Season by season</h2>${S.history.length?`<div class="tablewrap"><table class="stack"><thead><tr><th>Season</th><th>Club</th><th>League</th><th class="n">Pos</th><th class="n">Pts</th><th>Cups</th><th>Top scorer</th></tr></thead><tbody>${S.history.slice().reverse().map(h=>`<tr><td>${h.season}</td><td>${esc(h.club)}</td><td>${esc(TIERS[h.tier].short)}</td><td class="n">${ord(h.pos)}</td><td class="n">${h.pts}</td><td>${esc(h.cups.map(c=>c.name+": "+c.res).join(" · "))}</td><td>${h.top?esc(h.top.n)+" ("+h.top.g+")":"—"}</td></tr>`).join("")}</tbody></table></div>`:`<p class="empty">Your first season is under way.</p>`}</section>
  <section class="panel"><h2>Your record</h2><div class="kv"><div><span class="label">Games</span><div class="v">${S.boss.games}</div></div><div><span class="label">Wins</span><div class="v">${S.boss.wins}</div></div><div><span class="label">Reputation</span><div class="v">${Math.round(S.boss.rep)}</div></div><div><span class="label">Spent / sold</span><div class="v">${money(S.spent||0)} / ${money(S.sold||0)}</div></div></div></section>`;
}
function reviewPanelClub(){
  const R = S.review, me = R.me, jobs = S.jobs || [];
  return `<section class="panel"><div class="md-kick">Season review · ${esc(R.sim.season)}</div><h2>${ord(me.pos)} with ${me.pts} points</h2>
    <p>${esc(R.sim.comps[0].outcome)}. ${esc(R.verdict)}</p>
    <div class="pills">${R.moved==="up"?`<span class="pill up">Promoted</span>`:R.moved==="down"?`<span class="pill down">Relegated</span>`:""}${R.sim.nextEurope?`<span class="pill eu">${EURO[R.sim.nextEurope].name} next season</span>`:""}</div>
    <div class="kv" style="margin-top:12px"><div><span class="label">Top scorer</span><div class="v">${R.scorer?esc(R.scorer.n)+" · "+R.scorer.g:"—"}</div></div><div><span class="label">Player of the season</span><div class="v">${R.poty?esc(R.poty.n):"—"}</div></div><div><span class="label">Board confidence</span><div class="v">${Math.round(S.board.conf)}</div></div></div>
    <div class="comps" style="margin-top:12px">${R.sim.comps.map(c=>compBlock(c, R.sim.tier)).join("")}</div>
  </section>
  ${jobs.length?`<section class="panel"><h2>${S.sacked?"Job offers":"Other clubs want you"}</h2><p class="hint">${S.sacked?"You've been sacked. These clubs will take you.":"You can stay, or take a new challenge."}</p><div class="col" style="gap:8px">${jobs.map(j=>`<div class="offerrow"><span>${crestMini(j.club)} <b>${esc(j.club)}</b> · ${esc(TIERS[tierOf(j.club)].name)} · ${j.yrs}-year deal</span><button class="btn small primary" type="button" data-act="job" data-k="${esc(j.club)}">Take the job</button></div>`).join("")}</div></section>`:""}
  <section class="panel"><div class="row">${S.sacked && !jobs.length ? `<p class="hint">No one is calling yet. Wait for offers.</p><button class="btn primary" type="button" data-act="c-wait">Wait for offers</button>` : S.sacked ? "" : `<button class="btn primary" type="button" data-act="c-next">Start ${seasonLabel(S.season+1)}</button>`}</div></section>`;
}
function crestMini(n){ const m = meta(n); return `<span class="swatch" style="--c1:${m.c1};--c2:${m.c2}"></span>`; }
function sackedPanel(){ const jobs = S.jobs || [];
  return `<section class="panel"><h2>Out of work</h2><p class="hint">${esc(S.club)} have let you go. Pick your next club.</p><div class="col" style="gap:8px">${jobs.map(j=>`<div class="offerrow"><span>${crestMini(j.club)} <b>${esc(j.club)}</b> · ${esc(TIERS[tierOf(j.club)].name)}</span><button class="btn small primary" type="button" data-act="job" data-k="${esc(j.club)}">Take the job</button></div>`).join("") || `<p class="empty">No offers yet.</p>`}</div><div class="row" style="margin-top:10px"><button class="btn" type="button" data-act="c-wait">Wait for more offers</button></div></section>`; }

/* ---------- club events ---------- */
document.addEventListener("click", e=>{
  if (!isClubMode() && !clubDraft) return;
  const b = e.target.closest("[data-act]"); if (!b) return; const a = b.dataset.act, k = b.dataset.k;
  const done = () => { save(); render(); };
  if (a==="cd-rand"){ clubDraft.club = randomClub(clubDraft.club); renderClubCreate(); return; }
  if (!S) return;
  if (a==="ctab"){ ctab = k; render(); }
  else if (a==="c-start"){ ownerAutoTransfers(); S.phase = "season"; S.market = []; S.offers = []; news("club", "The season is under way", "The summer window has closed."); done(); }
  else if (a==="c-window-close"){ ownerAutoTransfers(); S.phase = "season"; S.market = []; S.offers = []; S.ci++; done(); }
  else if (a==="c-sim"){ simToNext(); done(); }
  else if (a==="c-simwin"){ let g = 0; while (g++ < 200){ const ev = nextFixture(); if (!ev){ endOfSeason(); break; } if (ev.type==="window"){ simToNext(); break; } resolveEvent(); afterMatchChecks(); if (S.sacked) break; } done(); }
  else if (a==="c-end"){ endOfSeason(); done(); }
  else if (a==="c-live") startLive();
  else if (a==="lt-talk"){ live.talk = k; live.pre = false; S.squad.forEach(p=>p.morale = clamp(p.morale + (k==="praise"?3:k==="fire"?1:0), 0, 99)); paintLive(); }
  else if (a==="lt-st"){ live.stance = k; if (live.prompt){ live.prompt = null; live.paused = false; } paintLive(); }
  else if (a==="lt-sub"){ liveFreshSubs(live, 2); live.prompt = null; live.paused = false; paintLive(); }
  else if (a==="lt-speed"){ live.speed = live.speed===1 ? 3 : live.speed===3 ? 8 : 1; paintLive(); }
  else if (a==="lt-done"){ liveDone(); }
  else if (a==="lt-reel"){ const L = live; const weHome = L.home===S.club; watchReel({home:weHome, opp:L.fx.opp, gf:weHome?L.hg:L.ag, ga:weHome?L.ag:L.hg, ev:L.ev.filter(x=>x.kind==="goal"||x.kind==="against").map(x=>({m:x.m, mine:x.mine, t:x.text}))}); }
  else if (a==="c-reel"){ watchReel((S.results||[]).slice(-1)[0]); }
  else if (a==="c-next"){ nextSeason(); ctab = "home"; done(); window.scrollTo({top:0}); }
  else if (a==="c-wait"){ S.boss.rep = clamp(S.boss.rep - 2, 0, 100); S.jobs = genJobs(true); done(); }
  else if (a==="job"){ takeJob(k); if (S.phase==="review"){ S.sacked = false; nextSeason(); } else { S.sacked = false; newSeasonSetup(false); } ctab = "home"; done(); window.scrollTo({top:0}); }
  else if (a==="sq-pin"){ S.pins = (S.pins||[]).includes(k) ? S.pins.filter(x=>x!==k) : [...(S.pins||[]), k]; S.dropped = (S.dropped||[]).filter(x=>x!==k); syncStrength(); done(); }
  else if (a==="sq-drop"){ S.dropped = (S.dropped||[]).includes(k) ? S.dropped.filter(x=>x!==k) : [...(S.dropped||[]), k]; S.pins = (S.pins||[]).filter(x=>x!==k); syncStrength(); done(); }
  else if (a==="sq-renew"){ renewPlayer(k); done(); }
  else if (a==="sq-list"){ S.listed = (S.listed||[]).includes(k) ? S.listed.filter(x=>x!==k) : [...(S.listed||[]), k]; done(); }
  else if (a==="sq-release"){ if (b.dataset.sure!=="1"){ b.dataset.sure = "1"; b.textContent = "Sure?"; return; } const p = S.squad.find(x=>x.id===k); if (S.squad.length <= 16){ flash = "You need at least 16 players."; done(); return; } S.squad = S.squad.filter(x=>x.id!==k); const pay = p.wage*52*Math.max(0,p.yrs)*.5; if (aiBoss()) S.balance -= pay; else S.budget.transfer = Math.max(0, S.budget.transfer - pay); flash = `${p.n} released. Pay-off: ${money(pay)}.`; syncStrength(); done(); }
  else if (a==="tc-form"){ S.tactics.form = k; syncStrength(); done(); }
  else if (a==="tc-style"){ S.tactics.style = k; syncStrength(); done(); }
  else if (a==="mk-free"){ bid(k, "0"); done(); }
  else if (a==="of-yes" || a==="of-no"){ acceptOffer(k, a==="of-yes"); done(); }
  else if (a==="st-hire"){ const c = coachCandidates()[+k]; if (!c) return; const comp = S.coach.wage*52; S.balance -= comp; news("club", `New head coach: ${c.name}`, `${S.coach.name} leaves (compensation ${money(comp)}). ${c.name} arrives: ${c.form}, ${STYLES[c.style].n}.`); S.coach = {...c}; S.tactics = {form:c.form, style:c.style}; S.cands = null; syncStrength(); flash = `${c.name} is your new head coach.`; done(); }
  else if (a==="st-up"){ const lvl = S.fac[k]+1, cost = roundTM(TIERS[tierOf(S.club)].ceil*.04*lvl); if (S.balance < cost){ flash = `That costs ${money(cost)}. You have ${money(Math.round(S.balance))}.`; done(); return; } S.balance -= cost; S.fac[k] = lvl; flash = `${k[0].toUpperCase()+k.slice(1)} upgraded to level ${lvl}.`; done(); }
  else if (a==="st-phil"){ S.philosophy = k; done(); }
});
