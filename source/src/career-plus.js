/* =====================================================================
   3.0 FLOODLIGHTS · career layer
   Modes hub · player ratings & growth · archetypes · Matchday (play your
   season in 3D moments) · Training Ground · the Arena (skill challenges)
   ===================================================================== */
const VERSION = "3.1";
const MODES = {
  player:{key:"efp-career-v1", doc:"save", name:"Player Career", short:"Player"},
  manager:{key:"efp-manager-v1", doc:"save-manager", name:"Manager Career", short:"Manager"},
  dof:{key:"efp-dof-v1", doc:"save-dof", name:"Director of Football", short:"Director"}
};
let MODE = (()=>{ try{ return localStorage.getItem("efp-mode") || "player"; }catch(e){ return "player"; } })();
if (!MODES[MODE]) MODE = "player";
KEY = MODES[MODE].key; SAVE_DOC = MODES[MODE].doc;
let showHub = false;
function slotSummary(m){
  try{ const raw = localStorage.getItem(MODES[m].key); if (!raw) return null; const s = JSON.parse(raw); if (!s) return null;
    if (m==="player") return s.player ? {line:`${s.player.name} · ${s.club}`, sub:`${seasonLabel(s.season)} · age ${s.age}${s.phase==="retired"?" · retired":""}`} : null;
    return s.club ? {line:`${s.boss?.name || "You"} · ${s.club}`, sub:`${seasonLabel(s.season)}${s.sacked?" · out of work":""}`} : null;
  }catch(e){ return null; }
}
function setMode(m){
  if (!MODES[m]) return;
  if (S) save();
  MODE = m; try{ localStorage.setItem("efp-mode", m); }catch(e){}
  KEY = MODES[m].key; SAVE_DOC = MODES[m].doc; S = null; draft = null; tab = "season"; profileId = null; showBoard = false;
  load(); normalize(); showHub = false; cloud.recKey = null;
  if (cloud.base) cloudLoadMode();
}
// fetch this mode's save from the account, keep whichever copy is newer
async function cloudLoadMode(){
  try{
    const snap = await cloud.base.doc(SAVE_DOC).get(); const cs = snap.exists ? snap.data() : null;
    if (cs && cs.state && (cs.updated||0) > ((S && S.updated)||0)){
      const st = clean(cs.state);
      if (MODE==="player"){ const rec = await cloud.base.doc("records").get(); const r = rec.exists ? rec.data() : null; st.records = r && r.id===st.id ? clean(r.records||{}) : {}; }
      S = st; normalize(); try{ localStorage.setItem(KEY, JSON.stringify(S)); }catch(e){}
      flash = "Loaded from your Claude account."; render();
    } else if (S) cloudFlush();
    setCloudStatus("saved");
  }catch(e){ setCloudStatus("error"); }
}

/* ================= PLAYER RATINGS =================
   Six attributes per player, an overall rating, growth with age and training. */
const OUT_ATTR = [["pac","Pace"],["sho","Shooting"],["pas","Passing"],["dri","Dribbling"],["def","Defending"],["phy","Physical"]];
const GK_ATTR = [["div","Diving"],["han","Handling"],["kic","Kicking"],["ref","Reflexes"],["spd","Speed"],["pos","Positioning"]];
const ATTR_W = {
  GK:{div:.24,han:.2,kic:.06,ref:.26,spd:.06,pos:.18},
  CB:{pac:.12,sho:.02,pas:.1,dri:.06,def:.45,phy:.25}, LB:{pac:.22,sho:.03,pas:.18,dri:.14,def:.3,phy:.13}, RB:{pac:.22,sho:.03,pas:.18,dri:.14,def:.3,phy:.13},
  CDM:{pac:.08,sho:.06,pas:.24,dri:.1,def:.34,phy:.18}, CM:{pac:.08,sho:.14,pas:.32,dri:.2,def:.14,phy:.12}, CAM:{pac:.1,sho:.22,pas:.32,dri:.28,def:.02,phy:.06},
  LW:{pac:.26,sho:.22,pas:.16,dri:.3,def:.02,phy:.04}, RW:{pac:.26,sho:.22,pas:.16,dri:.3,def:.02,phy:.04}, ST:{pac:.2,sho:.42,pas:.08,dri:.16,def:.02,phy:.12}
};
const ARCHETYPES = {
  poacher:{n:"Poacher", d:"Lives in the box. Finishing grows fastest and your shots are more accurate.", boost:{sho:1.6,pac:1.1}, perk:"Tighter shooting accuracy"},
  playmaker:{n:"Playmaker", d:"Sees the pass before it's on. Passing grows fastest and through balls find runners more easily.", boost:{pas:1.6,dri:1.15}, perk:"Wider passing lanes"},
  speedster:{n:"Speedster", d:"Burns full-backs. Pace and dribbling grow fastest and skill-move windows are longer.", boost:{pac:1.5,dri:1.4}, perk:"Longer skill-move window"},
  target:{n:"Target Man", d:"Wins everything in the air. Physical and heading improve, first-time timing is kinder.", boost:{phy:1.6,sho:1.15}, perk:"Wider volley and header timing"},
  enforcer:{n:"Ball-winner", d:"Breaks up play. Defending and physical grow fastest and tackles are easier to time.", boost:{def:1.6,phy:1.3}, perk:"Wider tackle window"},
  sweeper:{n:"Sweeper Keeper", d:"Commands the box. Reflexes and diving grow fastest and saves are easier to reach.", boost:{ref:1.5,div:1.4,spd:1.2}, perk:"Longer reach"}
};
const isGK = () => S && S.player && S.player.pos==="GK";
const attrList = () => isGK() ? GK_ATTR : OUT_ATTR;
function ovrOf(attr, pos){ const w = ATTR_W[pos] || ATTR_W.CM; let s = 0, t = 0; for (const k in w){ s += (attr[k]||50)*w[k]; t += w[k]; } return Math.round(s/t); }
function initAttr(){
  if (!S || !S.player || S.attr) return;
  const pos = S.player.pos, w = ATTR_W[pos] || ATTR_W.CM, club = strOf(S.club);
  const base = clamp(Math.round(club - 6 + (S.age<20 ? -6 : S.age<23 ? -3 : 0) + (S.history||[]).length*.8), 38, 88);
  const attr = {};
  const keys = Object.keys(w);
  keys.forEach(k=>{ attr[k] = clamp(Math.round(base + (w[k]-.16)*60 + gauss()*3), 25, 95); });
  if (pos!=="GK" && S.age < 24) attr.pac = clamp(attr.pac + 3, 25, 96);
  S.attr = attr; S.xp = {}; S.attrAge = S.age; S.train = null;
  // match the overall to the starting estimate
  const diff = base - ovrOf(attr, pos); keys.forEach(k=>attr[k] = clamp(attr[k] + diff, 25, 95));
  S.ovrLog = [{s:seasonLabel(S.season), o:ovrOf(attr, pos)}];
}
function devTick(){
  if (!S || !S.player || !S.attr) return;
  while ((S.attrAge||S.age) < S.age){
    const a = (S.attrAge||S.age) + 1, arch = ARCHETYPES[S.arch] || {boost:{}};
    for (const k in S.attr){
      let g = a<=19 ? 3.4 : a<=22 ? 2.6 : a<=25 ? 1.2 : a<=28 ? .3 : a<=30 ? -.6 : a<=32 ? -1.6 : -2.8;
      if (k==="pac"||k==="spd") g -= a>=28 ? (a-27)*.5 : 0;
      if (g > 0) g *= (arch.boost[k] || 1);
      S.attr[k] = clamp(Math.round(S.attr[k] + g + gauss()*.9), 20, 99);
    }
    S.attrAge = a;
    (S.ovrLog ||= []).push({s:seasonLabel(S.season), o:ovrOf(S.attr, S.player.pos)}); if (S.ovrLog.length > 30) S.ovrLog.shift();
  }
}
function addXP(map, mult=1){
  if (!S || !S.attr) return [];
  const ups = [], arch = ARCHETYPES[S.arch] || {boost:{}};
  for (const k in map){ if (S.attr[k]==null) continue;
    S.xp[k] = (S.xp[k]||0) + map[k]*mult*(arch.boost[k] ? 1.25 : 1);
    // harder to improve near the top
    const need = 60 + Math.max(0, S.attr[k]-70)*6;
    while (S.xp[k] >= need && S.attr[k] < 99){ S.xp[k] -= need; S.attr[k]++; ups.push(k); }
  }
  return ups;
}
const attrName = k => (OUT_ATTR.concat(GK_ATTR).find(a=>a[0]===k)||[k,k])[1];
function myOvr(){ return S && S.attr ? ovrOf(S.attr, S.player.pos) : null; }
function ovrBadge(){ if (S && S.player && !S.attr) initAttr(); devTick(); const o = myOvr(); if (o==null) return ""; return `<div class="ovr-badge" title="Overall rating"><b>${o}</b><span>OVR</span></div>`; }
function skillFor(kind){
  const a = S.attr || {}; const g = isGK();
  if (g) return kind==="save" ? (a.ref*.5 + a.div*.5) : kind==="pass" ? a.kic : a.pos;
  return {shot:a.sho, volley:(a.sho*.6+a.phy*.4), header:(a.phy*.55+a.sho*.45), pass:a.pas, dribble:(a.dri*.7+a.pac*.3), tackle:(a.def*.75+a.phy*.25), freekick:(a.sho*.5+a.pas*.5), juggle:a.dri}[kind] ?? 60;
}
function myLook(){ const pl = S.player; return {skin:SKIN[pl.skin ?? 1], hair:HAIRC[pl.hairColour||"Black"], number:pl.number, surname:(String(pl.name||"").trim().split(/\s+/).pop()||"").slice(0,12), boot:S.kit&&S.kit.boot, sleeves:S.kit&&S.kit.sleeves}; }
function themeVs(opp){ const m = meta(S.club), o = opp ? (meta(opp) || {}) : {c1:"#e5e7eb", c2:"#111827"}; let a1 = o.c1 || "#e5e7eb", a2 = o.c2 || "#111827";
  if (colourClash(m.c1, a1)) { a1 = o.c2 && !colourClash(m.c1, o.c2) ? o.c2 : "#f3f4f6"; a2 = "#111827"; }
  return {c1:m.c1, c2:m.c2, awayC1:a1, awayC2:a2}; }
function colourClash(a, b){ const h = x => { const n = parseInt(String(x||"#000").slice(1),16); return [(n>>16)&255,(n>>8)&255,n&255]; }; const p = h(a), q = h(b); return Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]) < 90; }

/* ================= MOMENTS: build a mini-game for a match situation ================= */
const rr = (a,b) => a + Math.random()*(b-a);
function perkMods(kind){ const a = S && S.arch; const m = {};
  if (a==="poacher" && /shot/.test(kind)) m.skillAdd = 8;
  if (a==="playmaker" && kind==="pass") m.skillAdd = 10;
  if (a==="speedster" && kind==="dribble") m.skillAdd = 12;
  if (a==="target" && /volley|header/.test(kind)) m.skillAdd = 10;
  if (a==="enforcer" && kind==="tackle") m.skillAdd = 12;
  if (a==="sweeper" && kind==="save") m.skillAdd = 10;
  return m; }
const MOMENT_POOL = {
  ST:[["1v1",3],["header",2],["volley",2],["edge",1],["pen",.6],["tapin",1.5]],
  LW:[["dribble",3],["edge",2.5],["cutback",2],["1v1",1],["fk",.5]], RW:[["dribble",3],["edge",2.5],["cutback",2],["1v1",1],["fk",.5]],
  CAM:[["through",3],["edge",2],["dribble",1.5],["fk",1.2],["long",1]], CM:[["through",3],["long",2],["tackle",1],["fk",.8],["dribble",1]],
  CDM:[["tackle",3],["through",2],["long",1.4]], LB:[["tackle",3],["cutback",2],["dribble",1]], RB:[["tackle",3],["cutback",2],["dribble",1]],
  CB:[["tackle",3],["setheader",2],["block",1]], GK:[["save",3],["pensave",1]]
};
function wpick(list){ const tot = list.reduce((s,x)=>s+x[1],0); let r = Math.random()*tot; for (const x of list){ r -= x[1]; if (r<=0) return x[0]; } return list[0][0]; }
function momentSpec(type, ctx){
  const base = {theme:ctx.theme, diff:ctx.diff, ...myLook(), score:ctx.score, kicker:ctx.kicker, skippable:true};
  const GZ = -52.5, side = Math.random()<.5 ? -1 : 1;
  const sk = k => clamp(skillFor(k) + (perkMods(k).skillAdd||0), 20, 99);
  switch(type){
    case "1v1": return {...base, kind:"shot", oneVone:true, chipAllowed:true, ball:[rr(-6,6), GZ + rr(11,15)], timer:2.6 - ctx.diff*.6, defenders:[[rr(-3,3), GZ + 26, "run", true]], skill:sk("shot"), title:"Through on goal", intro:"You've split the centre-backs. Just the keeper to beat. Swipe to shoot, or a slow high swipe to chip him. Don't dawdle."};
    case "tapin": return {...base, kind:"shot", ball:[rr(-2.5,2.5), GZ + rr(5,8)], timer:1.6, defenders:[[side*3, GZ+4, "run", true]], skill:sk("shot"), keeperBoost:.1, title:"Six-yard box scramble", intro:"The ball breaks to you in the six-yard box. Quick feet. Swipe at goal before you're closed down."};
    case "header": return {...base, kind:"shot", header:true, ball:[rr(-3,3), GZ + rr(7,11)], cross:{from:[side*30, .2, GZ + 14], h:6.5, t:1.55}, skill:sk("header"), title:"Cross into the box", intro:"The winger's whipped it in. Swipe when the ring turns gold to head it home."};
    case "setheader": return {...base, kind:"shot", header:true, ball:[rr(-3,3), GZ + rr(6,9)], cross:{from:[side*33, .3, GZ + .5], h:7.5, t:1.7}, skill:sk("header"), title:"Corner kick", intro:"You've gone up for the corner. Time your swipe when the ring turns gold to attack the header."};
    case "volley": return {...base, kind:"shot", ball:[rr(-6,6), GZ + rr(10,15)], cross:{from:[side*26, .2, GZ + 6], h:5, t:1.45}, skill:sk("volley"), title:"On the volley", intro:"It's dropping to you at the far post. Hit it first time: swipe when the ring turns gold."};
    case "edge": return {...base, kind:"shot", ball:[side*rr(8,14), GZ + rr(17,22)], defenders:[[side*rr(5,8), GZ + 15]], foot: side>0 ? "L" : "R", skill:sk("shot"), title:"Edge of the box", intro:"Space on the edge of the area. Bend your swipe to curl it round the defender."};
    case "long": return {...base, kind:"shot", ball:[rr(-8,8), GZ + rr(25,30)], defenders:[[rr(-3,3), GZ + 20]], skill:sk("shot"), title:"Long range", intro:"Nobody's closing you down. Have a pop from distance: a fast, clean swipe."};
    case "fk": return {...base, kind:"shot", ball:[rr(-10,10), GZ + rr(19,25)], wall:4, skill:sk("freekick"), title:"Free kick", intro:"Your free kick. Bend your swipe to curl it over or round the wall."};
    case "pen": return {...base, kind:"shot", penalty:true, ball:[0, GZ + 11], skill:sk("shot"), pressure:.3, title:"Penalty!", intro:"You've won a penalty and you're taking it. Swipe to place it. The keeper will guess."};
    case "through": return {...base, kind:"pass", ball:[rr(-6,6), GZ + rr(28,34)], skill:sk("pass"), mateSkill:clamp(ctx.teamQ, .35, .85), title:"Pick the pass", intro:"Two runners are going in behind. Swipe to thread the ball into their path. If they score, it's your assist."};
    case "cutback": return {...base, kind:"pass", ball:[side*rr(22,26), GZ + rr(5,9)], runners:[[side*6, GZ + 14, -side*.2, -.4], [side*-2, GZ + 16, side*.1, -.4]], defs:[[side*12, GZ + 6], [0, GZ + 8]], skill:sk("pass"), mateSkill:clamp(ctx.teamQ + .1, .4, .9), time:3.5, title:"Cut it back", intro:"You're at the byline. Swipe to cut it back to a teammate arriving in the box."};
    case "dribble": return {...base, kind:"dribble", ball:[rr(-8,8), GZ + rr(34,40)], count:2, skill:sk("dribble"), title:"Take him on", intro:"Two defenders between you and goal. Swipe away from the way they lean when the ring turns gold."};
    case "tackle": return {...base, kind:"tackle", ball:[rr(-6,6), 30], skill:sk("tackle"), title:"Counter-attack against you", intro:"Their forward is running at you. Tap when the ring turns gold to win it cleanly."};
    case "block": return {...base, kind:"tackle", ball:[rr(-4,4), 38], skill:sk("tackle"), title:"Last line of defence", intro:"He's through on the edge of your box. Time the tackle: tap or slide when the ring is gold."};
    case "save": return {...base, kind:"save", ball:[rr(-12,12), rr(34,40)], skill:sk("save"), title:"Shot incoming", intro:"Their striker is shaping to shoot. Swipe the way you'll dive the moment he strikes it."};
    case "pensave": return {...base, kind:"save", penalty:true, skill:sk("save"), title:"Penalty against you", intro:"They've got a penalty. Read the taker's hips and swipe to dive."};
  }
  return momentSpec("edge", ctx);
}
async function runMoment(type, ctx){
  const spec = momentSpec(type, ctx);
  let r = await G3.play(spec);
  if (r && r.aborted) return r;
  if (r && r.simmed) return simMoment(type, spec);
  // a successful dribble earns a one-on-one finish
  if (spec.kind==="dribble" && r.through){
    const fin = await G3.play({...momentSpec("1v1", ctx), intro:false, title:"Through! Finish it", timer:2.4});
    if (fin && !fin.aborted) r = {...r, goal:fin.goal, success:fin.goal};
  }
  return r;
}
function simMoment(type, spec){
  const p = clamp(.25 + (spec.skill||60)/100*.55 - (spec.diff||.5)*.3, .08, .85) * .78;
  const ok = Math.random() < p;
  if (/pass|through|cutback/.test(type)) return {success:ok, assist:ok && Math.random()<.6, simmed:true};
  if (/tackle|block/.test(type)) return {success:ok, conceded:!ok && Math.random()<.35, simmed:true};
  if (/save/.test(type)) return {success:ok, save:ok, simmed:true};
  if (type==="dribble") return {success:ok, goal:ok && Math.random()<.45, simmed:true};
  return {success:ok, goal:ok, simmed:true};
}

/* ================= MATCHDAY · play your half of the season ================= */
const MD_SIZES = {quick:{n:3, l:"Quick", d:"3 featured matches"}, standard:{n:6, l:"Standard", d:"6 featured matches"}, big:{n:10, l:"Big games", d:"10 featured matches"}};
const mdKey = () => `${S.season}-${halfOf()}-${S.club}`;
function poisson(l){ let L = Math.exp(-l), k = 0, p = 1; do { k++; p *= Math.random(); } while (p > L && k < 12); return k-1; }
const GOAL_SHARE = {ST:.3,LW:.19,RW:.19,CAM:.15,CM:.08,CDM:.04,LB:.03,RB:.03,CB:.05,GK:0};
const ASSIST_SHARE = {ST:.12,LW:.18,RW:.18,CAM:.24,CM:.15,CDM:.08,LB:.12,RB:.12,CB:.03,GK:.01};
function oppStrength(o){ return o.str ?? strOf(o.n); }
function genFixtures(size){
  const plan = currentPlan(), our = S.club, t = tierOf(our), fx = [];
  const months = halfOf()===1 ? ["Aug","Sep","Oct","Nov","Dec"] : ["Jan","Feb","Mar","Apr","May"];
  plan.forEach(p=>{
    if (!p.max) return;
    const kind = p.code==="league" ? "league" : ["UCL","UEL","UECL"].includes(p.code) ? "europe" : "cup";
    let pool = [];
    if (kind==="league") pool = (S.world.tiers[t]||[]).filter(n=>n!==our).map(n=>({n}));
    else if (kind==="europe") pool = euroField(p.code, our);
    else pool = ALLKEYS.flatMap(k=>TIERS[k].country===TIERS[t].country ? (S.world.tiers[k]||[]) : []).filter(n=>n!==our).map(n=>({n}));
    const n = p.max; const sh = shuffle(pool);
    for (let i=0;i<n;i++){ const o = sh[i % Math.max(1, sh.length)] || {n:"Opposition"}; fx.push({comp:p.code, cname:p.name, kind, opp:o.n, ostr:o.str ?? null, home:Math.random()<.5, order:Math.random()*(kind==="league"?1:1)}); }
  });
  // cups and Europe spread through the half, league fills the rest
  fx.sort((a,b)=>a.order-b.order);
  fx.forEach((f,i)=>{ f.date = months[Math.min(months.length-1, Math.floor(i/fx.length*months.length))]; f.round = f.kind==="league" ? null : null; });
  // featured: the biggest games, spread out
  const N = Math.min(MD_SIZES[size].n, fx.length);
  const score = f => (f.kind==="europe"?14:f.kind==="cup"?9:0) + oppStrength({n:f.opp, str:f.ostr}) + Math.random()*10;
  const ranked = fx.map((f,i)=>({i, s:score(f)})).sort((a,b)=>b.s-a.s).slice(0, Math.ceil(N*1.6)).map(x=>x.i);
  const pickIdx = shuffle(ranked).slice(0, N).sort((a,b)=>a-b);
  pickIdx.forEach(i=>fx[i].featured = true);
  return fx;
}
function startMatchday(size){
  S.md = {key:mdKey(), size, fx:genFixtures(size), i:0, form:[], done:false, saved:false};
  save(); render();
}
function teamQ(){ return clamp((strOf(S.club) - 40)/55, .2, .95); }
function fixtureLambdas(f){
  const us = strOf(S.club), them = f.ostr ?? strOf(f.opp), d = (us - them)/14;
  return {us: clamp(1.35*Math.exp(d*.55) + (f.home?.18:0), .25, 4), them: clamp(1.15*Math.exp(-d*.55) + (f.home?0:.15), .2, 3.6)};
}
function simFixture(f){
  const L = fixtureLambdas(f), pos = S.player.pos, ovr = myOvr() || 60;
  const formAvg = S.md.form.length ? S.md.form.reduce((a,b)=>a+b,0)/S.md.form.length : .55;
  const fac = clamp(1 + (ovr - strOf(S.club))/18, .45, 1.9) * (.8 + formAvg*.5);
  f.gf = poisson(L.us); f.ga = poisson(L.them);
  // a fifth of games you start on the bench or are rested; still an appearance most of the time
  const mins = Math.random() < .12 ? 25 : 90; f.mins = mins;
  let g = 0, a = 0; for (let i=0;i<f.gf;i++){ const r = Math.random(); if (r < GOAL_SHARE[pos]*fac*mins/90) g++; else if (r < (GOAL_SHARE[pos] + ASSIST_SHARE[pos])*fac*mins/90) a++; }
  if (pos==="GK" && f.ga > 0 && Math.random() < (ovr-50)/120) f.ga--;
  f.myG = g; f.myA = a; f.cs = f.ga===0 ? 1 : 0; f.played = true; f.done = true;
  f.rating = clamp(6.2 + g*1.1 + a*.7 + (f.gf>f.ga?.3:f.gf<f.ga?-.3:0) + (["GK","CB","LB","RB"].includes(pos) && f.cs ? .6 : 0) + gauss()*.4, 4.5, 10);
}
async function playFixture(f){
  const L = fixtureLambdas(f), pos = S.player.pos;
  const th = themeVs(f.opp);
  const nM = 2 + (Math.random() < .55 ? 1 : 0);
  const mins = Array.from({length:nM}, ()=>Math.floor(rr(8, 90))).sort((a,b)=>a-b);
  // background goals not involving you
  const bgUs = poisson(L.us*.62), bgThem = poisson(L.them*.8);
  const bgTimes = [...Array(bgUs).fill(0).map(()=>({m:Math.floor(rr(1,94)), us:true})), ...Array(bgThem).fill(0).map(()=>({m:Math.floor(rr(1,94)), us:false}))].sort((a,b)=>a.m-b.m);
  let gf = 0, ga = 0, myG = 0, myA = 0, q = [], defended = 0;
  const scoreAt = m => { bgTimes.forEach(b=>{ if (!b.done && b.m <= m){ b.done = true; b.us ? gf++ : ga++; } }); };
  const diff = clamp(.5 + ((f.ostr ?? strOf(f.opp)) - strOf(S.club))/26, .08, .95);
  const homeN = f.home ? S.club : f.opp, awayN = f.home ? f.opp : S.club;
  const sc = () => f.home ? `${S.club} ${gf}–${ga} ${f.opp}` : `${f.opp} ${ga}–${gf} ${S.club}`;
  for (let i=0;i<nM;i++){
    const m = mins[i]; scoreAt(m);
    const chasing = m >= 70 && gf < ga, holding = m >= 75 && gf > ga;
    const pool = chasing && pos!=="GK" ? (MOMENT_POOL[pos]||MOMENT_POOL.CM).filter(x=>!/tackle|block/.test(x[0])) : holding && ["CB","LB","RB","CDM"].includes(pos) ? [["tackle",1],["block",1]] : (MOMENT_POOL[pos] || MOMENT_POOL.CM);
    const type = wpick(pool.length ? pool : MOMENT_POOL.CM);
    const rivalHere = S.rival && S.rival.club===f.opp;
    const r = await runMoment(type, {theme:th, diff, teamQ:teamQ(), score:sc(), kicker:`${m}' · ${f.cname} · ${f.home?"home":"away"}${chasing?" · you need a goal":holding?" · see it out":""}${rivalHere?" · rival watch":""}`});
    if (!r || r.aborted){ return false; }
    q.push(r.success ? (r.goal||r.assist||r.save ? 1 : .7) : .25);
    if (r.goal){ gf++; myG++; }
    if (r.assist){ gf++; myA++; }
    if (r.conceded || (/save/.test(type) && !r.save)) ga++;
    if ((/tackle|block/.test(type) && r.success) || r.save) defended++;
    if (r.pen && Math.random() < .75) ga++;
  }
  scoreAt(99);
  const pts = gf>ga ? "W" : gf===ga ? "D" : "L";
  f.gf = gf; f.ga = ga; f.myG = myG; f.myA = myA; f.cs = ga===0 ? 1 : 0; f.played = true; f.done = true; f.mins = 90; f.live = true;
  const avg = q.reduce((a,b)=>a+b,0)/q.length; S.md.form.push(avg);
  f.rating = clamp(5.8 + avg*2.4 + myG*.9 + myA*.6 + defended*.3 + (pts==="W"?.3:pts==="L"?-.3:0), 4, 10);
  // learning by doing
  const xpMap = isGK() ? {ref:8*avg, div:8*avg, pos:5} : {sho:myG*10, pas:myA*10 + 2, dri:3, def:defended*8, phy:3, pac:2};
  const ups = addXP(xpMap);
  const motm = f.rating >= 8.3;
  await G3.card(`<div class="g3-kick">Full time · ${esc(f.cname)}</div><h3>${esc(sc())}</h3>
    <p>${pts==="W"?"A win.":pts==="D"?"A draw.":"A defeat."} Your rating: <b>${f.rating.toFixed(1)}</b>${myG?` · ${myG} goal${myG>1?"s":""}`:""}${myA?` · ${myA} assist${myA>1?"s":""}`:""}${f.cs&&["GK","CB","LB","RB"].includes(pos)?" · clean sheet":""}.${motm?" <b>Player of the match.</b>":""}${ups.length?`<br>Improved: ${ups.map(attrName).join(", ")} +1`:""}</p>`, ["Continue"]);
  if (myG >= 2 || f.rating >= 8.4) maybePresser("win", `after ${f.opp}`); else if (f.rating < 5.6 && pts==="L") maybePresser("loss", `after ${f.opp}`);
  feedPush(pts==="W" ? (myG ? `${S.player.name.split(" ").pop()} delivers again. ${gf}–${ga}.` : `Three points. ${gf}–${ga}. Job done.`) : pts==="L" ? `${ga}–${gf} defeat to ${f.opp}. Not good enough.` : `A point against ${f.opp}. Fine.`, pts==="W"?1:pts==="L"?-1:0);
  if (myG >= 3) note("good", `Hat-trick against ${f.opp}`, `You scored ${myG} in a ${gf}–${ga} ${pts==="W"?"win":pts==="D"?"draw":"defeat"} in the ${f.cname}. The match ball is yours.`);
  else if (motm) note("good", `Player of the match v ${f.opp}`, `Rated ${f.rating.toFixed(1)} in the ${f.cname}. ${fanLine(f, pts)}`);
  return true;
}
function fanLine(f, pts){ const name = S.player.name.split(" ").pop();
  return pick(pts==="W" ? [`Fans: "${name} is different class."`,`Fans: "Give ${name} a new contract. Now."`,`Fans: "${name} again. What a player."`] : [`Fans: "${name} was the only one who turned up."`,`Fans: "At least ${name} cares."`]); }
async function mdPlayNext(){
  const md = S.md; if (!md) return;
  // sim through non-featured games until the next featured one
  while (md.i < md.fx.length && !md.fx[md.i].featured){ simFixture(md.fx[md.i]); md.i++; }
  if (md.i >= md.fx.length){ md.done = true; save(); render(); return; }
  const f = md.fx[md.i];
  const ok = await playFixture(f).catch(e=>{ console.error(e); return false; });
  G3.close();
  if (ok){ md.i++; if (!md.fx.slice(md.i).some(x=>x.featured)){ while (md.i < md.fx.length){ simFixture(md.fx[md.i]); md.i++; } md.done = true; } }
  save(); render();
  document.getElementById("mdBox")?.scrollIntoView({block:"start"});
}
function mdSimAll(){ const md = S.md; while (md.i < md.fx.length){ simFixture(md.fx[md.i]); md.i++; } md.done = true; save(); render(); }
function mdTotals(){
  const out = {}; if (!S.md) return out;
  S.md.fx.forEach(f=>{ if (!f.played) return; const o = out[f.comp] ||= {apps:0,g:0,a:0,cs:0}; o.apps++; o.g += f.myG||0; o.a += f.myA||0; o.cs += f.cs||0; });
  return out;
}
function mdv(code, field){ if (!S.md || !S.md.done || S.md.key!==mdKey()) return 0; const t = mdTotals()[code]; return t ? t[field] : 0; }
function matchdayBox(){
  if (!S || S.phase!=="stats" || !S.player) return "";
  const md = S.md && S.md.key===mdKey() ? S.md : null;
  if (!md){
    return `<section class="md" id="mdBox">
      <div class="md-head"><div><div class="md-kick">New in ${VERSION} · Matchday</div><h3>Play your ${halfOf()===1?"first":"second"} half of the season</h3>
      <p class="hint">Play the big moments in 3D: finishes, free kicks, through balls, tackles and saves. Every other game is simulated from your rating and form, and your numbers fill in the form below.</p></div>${pitchArt()}</div>
      <div class="md-sizes">${Object.entries(MD_SIZES).map(([k,v])=>`<button class="md-size" type="button" data-act="md-start" data-k="${k}"><b>${v.l}</b><span>${v.d}</span></button>`).join("")}</div>
      <p class="hint" style="margin-top:8px">Rather type them in yourself? Skip this and use the form.</p>
    </section>`;
  }
  const played = md.fx.filter(f=>f.done), feat = md.fx.filter(f=>f.featured), next = md.fx.slice(md.i).find(f=>f.featured);
  const tot = Object.values(mdTotals()).reduce((t,c)=>({apps:t.apps+c.apps,g:t.g+c.g,a:t.a+c.a,cs:t.cs+c.cs}),{apps:0,g:0,a:0,cs:0});
  const avgR = played.length ? (played.reduce((s,f)=>s+(f.rating||6.5),0)/played.length).toFixed(2) : "—";
  const res = f => f.gf>f.ga ? "W" : f.gf===f.ga ? "D" : "L";
  return `<section class="md" id="mdBox">
    <div class="md-head"><div><div class="md-kick">Matchday · ${played.length} of ${md.fx.length} played</div><h3>${md.done?"Half complete":next?`Next big game: ${esc(next.opp)}`:"Simulating"}</h3>
      ${next&&!md.done?`<p class="hint">${esc(next.cname)} · ${next.home?"home":"away"} · ${esc(next.date)}</p>`:""}</div>
      <div class="md-tot"><div><b>${tot.apps}</b><span>Apps</span></div><div><b>${tot.g}</b><span>Goals</span></div><div><b>${tot.a}</b><span>Assists</span></div><div><b>${avgR}</b><span>Avg rating</span></div></div></div>
    <div class="md-strip" role="list">${md.fx.map((f,i)=>`<div role="listitem" class="md-fx ${f.featured?"feat":""} ${f.done?"r-"+res(f):""} ${i===md.i&&!md.done?"now":""}" title="${esc(f.cname)} v ${esc(f.opp)}${f.done?` · ${f.gf}–${f.ga}`:""}">
      <span class="md-c" style="--c1:${meta(f.opp).c1||"#666"};--c2:${meta(f.opp).c2||"#fff"}"></span>${f.done?`<b>${f.gf}–${f.ga}</b>`:f.featured?"★":""}${f.done&&(f.myG||f.myA)?`<i>${f.myG?f.myG+"G":""}${f.myA?" "+f.myA+"A":""}</i>`:""}</div>`).join("")}</div>
    <div class="row" style="margin-top:12px">
      ${md.done?`<span class="pill up">Your numbers are in the form below</span><button class="btn small" type="button" data-act="md-reset">Replay this half</button>`
        :`<button class="btn primary" type="button" data-act="md-next">${next?`Play ${esc(next.opp)}`:"Finish the half"}</button><button class="btn" type="button" data-act="md-simall">Sim the rest</button><button class="btn small" type="button" data-act="md-reset">Start over</button>`}
    </div>
  </section>`;
}
function pitchArt(){ return `<svg class="md-art" viewBox="0 0 160 100" aria-hidden="true"><defs><linearGradient id="mdg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a5a31"/><stop offset="1" stop-color="#0b2a1c"/></linearGradient></defs>
  <path d="M30 20h100l25 75H5z" fill="url(#mdg)" stroke="#F5C542" stroke-opacity=".5"/><path d="M58 20h44l3 12H55z M80 20v75 M17.5 57.5h125" fill="none" stroke="#fff" stroke-opacity=".55"/>
  <circle cx="80" cy="58" r="10" fill="none" stroke="#fff" stroke-opacity=".5"/><circle cx="92" cy="40" r="2.6" fill="#fff"/><path d="M92 40 Q 86 28 80 23" stroke="#F5C542" stroke-width="1.5" stroke-dasharray="2 2" fill="none"/>
  <circle cx="20" cy="6" r="5" fill="#FFF6D6"/><circle cx="140" cy="6" r="5" fill="#FFF6D6"/></svg>`; }

/* ================= TRAINING GROUND ================= */
const DRILLS = [
  {k:"finishing", n:"Finishing", d:"Six shots at targets in the corners.", xp:{sho:1}, gk:false, spec:()=>({kind:"targets", balls:6})},
  {k:"crossbar", n:"Crossbar challenge", d:"Hit the bar from 18 yards.", xp:{sho:.6,pas:.4}, gk:false, spec:()=>({kind:"targets", crossbar:true, balls:5})},
  {k:"fk", n:"Free kicks", d:"Curl one over the wall.", xp:{sho:.6,pas:.4}, gk:false, spec:()=>momentSpec("fk", trainCtx())},
  {k:"volley", n:"Volleys and headers", d:"Attack crosses first time.", xp:{sho:.5,phy:.5}, gk:false, spec:()=>momentSpec(Math.random()<.5?"volley":"header", trainCtx())},
  {k:"passing", n:"Passing patterns", d:"Thread balls to runners.", xp:{pas:1}, gk:false, spec:()=>momentSpec("through", trainCtx())},
  {k:"skills", n:"Skill moves", d:"Beat two defenders in a row.", xp:{dri:.7,pac:.3}, gk:false, spec:()=>momentSpec("dribble", trainCtx())},
  {k:"tackling", n:"Tackling", d:"Time your challenges.", xp:{def:.8,phy:.2}, gk:false, spec:()=>momentSpec("tackle", trainCtx())},
  {k:"juggle", n:"Keepy-uppy", d:"Touch and balance.", xp:{dri:.6,pac:.2,phy:.2}, gk:false, spec:()=>({kind:"juggle"})},
  {k:"shotstop", n:"Shot-stopping", d:"Dive at full-strength shots.", xp:{ref:.6,div:.4}, gk:true, spec:()=>momentSpec("save", trainCtx())},
  {k:"pens", n:"Penalty saves", d:"Read the taker.", xp:{div:.5,pos:.5}, gk:true, spec:()=>momentSpec("pensave", trainCtx())},
  {k:"gkjuggle", n:"Footwork", d:"Keepy-uppy for keepers.", xp:{kic:.6,spd:.4}, gk:true, spec:()=>({kind:"juggle"})}
];
function trainCtx(){ return {theme:themeVs(null), diff:.45, teamQ:.6, score:"", kicker:"Training ground"}; }
const trainKey = () => `${S.season}-${halfOf()}`;
const SESSIONS = 3;
function trainUsed(){ return S.train && S.train.key===trainKey() ? S.train.used : 0; }
async function runDrill(k){
  const d = DRILLS.find(x=>x.k===k); if (!d || trainUsed() >= SESSIONS) return;
  const spec = {...d.spec(), theme:themeVs(null), ...myLook(), skill:60, title:d.n, kicker:"Training ground", intro:d.d + (d.k==="finishing"?" Inner ring 3 points, outer ring 1.":d.k==="crossbar"?" 3 points for every time you hit the woodwork.":""), skippable:false};
  if (S.attr){ const key = Object.keys(d.xp)[0]; spec.skill = S.attr[key] ?? 60; }
  const r = await G3.play(spec); G3.close();
  if (!r || r.aborted){ render(); return; }
  const qual = r.quality ?? (r.success ? 1 : .3);
  const mult = 20 + qual*70;
  const ups = addXP(Object.fromEntries(Object.entries(d.xp).map(([a,w])=>[a, w*mult])));
  S.train = {key:trainKey(), used:trainUsed()+1, last:{n:d.n, q:qual, ups}};
  arenaRecord("drill-"+d.k, r.points ?? Math.round(qual*100));
  save(); flash = `${d.n}: ${Math.round(qual*100)}% · ${ups.length?ups.map(u=>attrName(u)+" +1").join(", "):"progress banked towards your next +1"}.`; render();
}
function trainingTab(){
  if (!S.attr) initAttr();
  const list = attrList(), o = myOvr(), used = trainUsed(), gk = isGK();
  const arch = ARCHETYPES[S.arch];
  const bars = list.map(([k,l])=>{ const v = S.attr[k] ?? 50, need = 60 + Math.max(0, v-70)*6, xp = Math.min(99, Math.round((S.xp[k]||0)/need*100));
    return `<div class="attr"><span class="attr-l">${l}</span><span class="attr-v ${v>=80?"hi":v>=70?"mid":""}">${v}</span><div class="attr-bar"><span style="width:${v}%"></span></div><div class="attr-xp" title="Progress to +1"><span style="width:${xp}%"></span></div></div>`; }).join("");
  const log = (S.ovrLog||[]); const spark = log.length>1 ? sparkline(log.map(x=>x.o)) : "";
  return `<section class="panel train">
    <div class="row" style="justify-content:space-between;align-items:flex-start"><div><h2>Training ground</h2><p class="hint">${SESSIONS - used} of ${SESSIONS} sessions left this half. Every drill feeds the ratings it trains; you also learn from the moments you play on matchday.</p></div>
      <div class="ovr-big"><b>${o}</b><span>Overall</span></div></div>
    <div class="attrs">${bars}</div>
    ${spark?`<div class="ovr-trend"><span class="label">Overall by season</span>${spark}</div>`:""}
    <h3>Drills</h3>
    <div class="drills">${DRILLS.filter(d=>d.gk===gk || (!gk && !d.gk && false) || (d.gk===false && !gk)).map(d=>`<button class="drill" type="button" data-act="drill" data-k="${d.k}" ${used>=SESSIONS?"disabled":""}>
      <b>${d.n}</b><span>${d.d}</span><i>${Object.keys(d.xp).map(attrName).join(" · ")}</i></button>`).join("")}</div>
    ${used>=SESSIONS?`<p class="hint" style="margin-top:8px">Sessions refresh after you finish this half of the season. You can still play everything in the Arena for fun.</p>`:""}
  </section>
  <section class="panel">
    <h2>Playstyle</h2>
    <p class="hint">${arch?`You're a <b>${arch.n}</b>. ${arch.d}`:"Pick an archetype. It shapes how you grow and gives you a perk in matchday moments. You can change it once a season."}</p>
    <div class="archs">${Object.entries(ARCHETYPES).filter(([k])=>gk ? k==="sweeper" : k!=="sweeper").map(([k,a])=>`<button class="arch ${S.arch===k?"on":""}" type="button" data-act="arch" data-k="${k}" ${S.archSeason===S.season&&S.arch!==k?"disabled":""}><b>${a.n}</b><span>${a.perk}</span></button>`).join("")}</div>
    <h3>Goal celebration</h3>
    <div class="chips">${[["arms","Dance"],["slide","Knee slide"],["fist","Fist pump"]].map(([k,l])=>`<button class="chip ${(S.celeb||"arms")===k?"on":""}" type="button" data-act="celeb" data-k="${k}">${l}</button>`).join("")}</div>
  </section>
  ${playerExtrasPanel()}`;
}
function sparkline(vals){ const w = 260, h = 54, mn = Math.min(...vals)-2, mx = Math.max(...vals)+2, x = i => 6 + i*(w-12)/Math.max(1, vals.length-1), y = v => h-6 - (v-mn)/(mx-mn)*(h-12);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="Overall rating by season: ${vals.join(", ")}"><path d="${vals.map((v,i)=>(i?"L":"M")+x(i).toFixed(1)+" "+y(v).toFixed(1)).join("")}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>${vals.map((v,i)=>`<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3" fill="var(--accent)"/>`).join("")}<text x="${w-4}" y="12" text-anchor="end" font-size="11" fill="currentColor">${vals[vals.length-1]}</text></svg>`; }

/* ================= THE ARENA · skill challenges with stars and bests ================= */
const ARENA_KEY = "efp-arena-v1";
function arenaLoad(){ try{ return JSON.parse(localStorage.getItem(ARENA_KEY)) || {best:{}, daily:{}}; }catch(e){ return {best:{}, daily:{}}; } }
function arenaSave(a){ try{ localStorage.setItem(ARENA_KEY, JSON.stringify(a)); }catch(e){} }
function arenaRecord(id, score){ const a = arenaLoad(); if (score > (a.best[id]||0)) a.best[id] = score; arenaSave(a); }
const ARENA = [
  {id:"pens", n:"Penalty shootout", d:"Five penalties against a keeper who guesses.", unit:"scored", stars:[2,4,5], run:async th=>seq(5, i=>({kind:"shot", penalty:true, ball:[0,-41.5], diff:.6, title:`Penalty ${i+1} of 5`}), r=>r.goal)},
  {id:"fks", n:"Free-kick specialist", d:"Five free kicks over a jumping wall.", unit:"scored", stars:[1,2,3], run:async th=>seq(5, i=>({kind:"shot", wall:4, ball:[rr(-10,10), -52.5+rr(19,25)], diff:.55, title:`Free kick ${i+1} of 5`}), r=>r.goal)},
  {id:"targets", n:"Target practice", d:"Six balls, glowing targets in the corners.", unit:"points", stars:[4,8,13], run:async th=>{ const r = await G3.play({kind:"targets", balls:6, theme:th, title:"Target practice", intro:"Hit the targets. Inner ring 3 points, outer ring 1.", skippable:false}); return r.aborted ? null : r.points; }},
  {id:"crossbar", n:"Crossbar challenge", d:"Five balls from 18 yards. Hit the bar.", unit:"points", stars:[3,6,9], run:async th=>{ const r = await G3.play({kind:"targets", crossbar:true, balls:5, theme:th, title:"Crossbar challenge", intro:"Three points every time you ring the woodwork.", skippable:false}); return r.aborted ? null : r.points; }},
  {id:"juggle", n:"Keepy-uppy", d:"How many touches can you keep it up?", unit:"touches", stars:[10,25,50], run:async th=>{ const r = await G3.play({kind:"juggle", theme:th, title:"Keepy-uppy", intro:"Tap the ball as it drops. Tap its side to steer it back.", skippable:false}); return r.aborted ? null : r.points; }},
  {id:"wonder", n:"Wonder strikes", d:"Five shots from 25 yards and beyond.", unit:"scored", stars:[1,2,4], run:async th=>seq(5, i=>({kind:"shot", ball:[rr(-10,10), -52.5+rr(24,31)], defenders:[[rr(-3,3), -52.5+18]], diff:.5, title:`Strike ${i+1} of 5`}), r=>r.goal)},
  {id:"volleys", n:"Volley kings", d:"Five crosses. Hit each one first time.", unit:"scored", stars:[1,3,4], run:async th=>seq(5, i=>({kind:"shot", ball:[rr(-5,5), -52.5+rr(9,14)], cross:{from:[(i%2?1:-1)*27, .2, -46], h:5.5, t:1.5}, header:i%2===1, diff:.45, title:`Cross ${i+1} of 5`, tip:"Swipe when the ring turns <b>gold</b>"}), r=>r.goal)},
  {id:"keeper", n:"Shot-stopper", d:"Face five penalties in goal.", unit:"saved", stars:[1,2,3], run:async th=>seq(5, i=>({kind:"save", penalty:true, diff:.5, title:`Penalty ${i+1} of 5`}), r=>r.save)},
  {id:"hero", n:"Last-minute hero", d:"94th minute, 1–1, cup final. One chance.", unit:"scored", stars:[1,1,1], run:async th=>seq(1, ()=>({kind:"shot", oneVone:true, chipAllowed:true, ball:[rr(-4,4), -52.5+13], timer:2.2, defenders:[[0, -52.5+25, "run", true]], diff:.7, pressure:.5, title:"94' · 1–1 · Cup final"}), r=>r.goal)},
  {id:"skills", n:"Skill school", d:"Beat three defenders, then finish.", unit:"beaten", stars:[1,2,4], run:async th=>{ const r = await G3.play({kind:"dribble", count:3, ball:[0,-10], theme:th, diff:.5, title:"Skill school", intro:"Swipe away from the way each defender leans, when the ring is gold.", skippable:false}); if (r.aborted) return null; let s = r.beaten||0; if (r.through){ const f = await G3.play({kind:"shot", oneVone:true, chipAllowed:true, ball:[0,-52.5+13], timer:2.4, theme:th, intro:false, title:"Finish it"}); if (f.goal) s++; } return s; }}
];
async function seq(n, mk, ok){ let sc = 0; const th = ARENA_THEME();
  for (let i=0;i<n;i++){ const r = await G3.play({...mk(i), theme:th, score:`${sc} / ${i}`, intro: i===0 ? (mk(i).intro || "Swipe to shoot. Bend your swipe to curl it.") : false, skippable:false, ...(S&&S.player?myLook():{number:10, surname:"You"})}); if (!r || r.aborted) return null; if (ok(r)) sc++; }
  return sc; }
function ARENA_THEME(){ if (S && S.club && S.world) return themeVs(null); return {c1:"#1D6537", c2:"#F5C542", awayC1:"#e5e7eb", awayC2:"#111"}; }
function todayStr(){ const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function dailyChallenge(){ const d = todayStr(); let h = 0; for (const c of d) h = (h*31 + c.charCodeAt(0)) >>> 0; return ARENA[h % ARENA.length]; }
async function runArena(id, daily){
  const c = ARENA.find(x=>x.id===id); if (!c) return;
  const sc = await c.run(ARENA_THEME()).catch(e=>{ console.error(e); return null; });
  G3.close();
  if (sc==null){ render(); return; }
  const a = arenaLoad(); const prev = a.best[id]||0; if (sc > prev) a.best[id] = sc;
  lbSubmit(id, sc, daily);
  if (daily){ a.daily[todayStr()] = Math.max(a.daily[todayStr()]||0, sc); a.streak = a.lastDaily === yesterday() ? (a.streak||0)+1 : a.lastDaily===todayStr() ? (a.streak||1) : 1; a.lastDaily = todayStr(); }
  arenaSave(a);
  const st = starsFor(c, sc);
  flash = `${c.n}: ${sc} ${c.unit}. ${"★".repeat(st)}${"☆".repeat(3-st)}${sc>prev?" New best!":""}`;
  render();
}
function yesterday(){ const d = new Date(); d.setDate(d.getDate()-1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function starsFor(c, sc){ return c.stars.filter(t=>sc>=t).length; }
function arenaPanel(standalone){
  const a = arenaLoad(), dc = dailyChallenge(), doneToday = a.daily[todayStr()] != null;
  const totalStars = ARENA.reduce((s,c)=>s+starsFor(c, a.best[c.id]||0), 0);
  return `<section class="panel arena">
    <div class="row" style="justify-content:space-between;align-items:flex-start"><div><h2>The Arena</h2><p class="hint">Skill challenges in the 3D stadium. Earn up to three stars in each, beat your bests, and come back for the daily challenge.</p></div>
      <div class="ovr-big"><b>${totalStars}<small>/${ARENA.length*3}</small></b><span>Stars</span></div></div>
    <div class="daily">
      <div><div class="md-kick">Daily challenge · ${esc(todayStr())}${a.streak?` · ${a.streak}-day streak`:""}</div><b>${esc(dc.n)}</b><p class="hint" style="margin:2px 0 0">${esc(dc.d)}${doneToday?` Today's best: ${a.daily[todayStr()]} ${dc.unit}.`:""}</p></div>
      <button class="btn primary" type="button" data-act="arena" data-k="${dc.id}" data-daily="1">${doneToday?"Go again":"Play today's"}</button>
    </div>
    <div class="arena-grid">${ARENA.map(c=>{ const b = a.best[c.id]||0, st = starsFor(c, b); return `<button class="ach" type="button" data-act="arena" data-k="${c.id}">
      <span class="ach-st" aria-label="${st} of 3 stars">${"★".repeat(st)}<i>${"★".repeat(3-st)}</i></span><b>${esc(c.n)}</b><span>${esc(c.d)}</span><em>${b?`Best: ${b} ${c.unit}`:"Not played yet"}</em></button>`; }).join("")}</div>
    <h3>Two players</h3><div class="two"><div class="pnp"><h3>Pass and play</h3><p class="hint">One phone, two players. The keeper picks a dive in secret, then the shooter shoots. Five each, then sudden death.</p><button class="btn primary" type="button" data-act="pnp">Start a shootout</button></div>${duelPanel()}</div>
    ${lbPanel()}
    <p class="hint" style="margin-top:10px">Your bests are also kept on this device.</p>
  </section>`;
}

/* ================= MODES HUB ================= */
function renderHub(){
  $("#bandRight").innerHTML = S && !S.newing ? `<button class="btn ghost" data-act="hub-close">Back to ${MODES[MODE].short.toLowerCase()} career</button>` : "";
  const card = (m, title, body, art) => { const s = slotSummary(m); return `<article class="mode ${MODE===m?"cur":""}">
    <div class="mode-art">${art}</div><div class="mode-body"><div class="md-kick">${MODE===m?"Current":"Mode"}</div><h3>${title}</h3><p>${body}</p>
    ${s?`<div class="mode-save"><b>${esc(s.line)}</b><span>${esc(s.sub)}</span></div>`:`<div class="mode-save empty">No save yet</div>`}
    <div class="row"><button class="btn primary" type="button" data-act="mode-go" data-k="${m}">${s?"Continue":"Start"}</button>${s?`<button class="btn small" type="button" data-act="mode-new" data-k="${m}">New</button>`:""}</div></div></article>`; };
  $("#app").innerHTML = `${flash?`<p class="ref" role="status" style="margin:0 0 18px">${esc(flash)}</p>`:""}
  <section class="hub">
    <div class="hub-head"><div class="md-kick">Version ${VERSION} · The Floodlights Update</div><h2>Choose your path through the pyramid</h2><p class="hint">Four careers, one living football world. Each mode keeps its own save, so you can run all three.</p></div>
    <div class="modes">
      ${card("player","Player Career","Create a player and live every season: play the big moments in 3D, train your ratings, earn transfers and chase the Ballon d'Or.", artPlayer())}
      ${card("manager","Manager Career","Take the dugout. Pick the formation and the style, make the calls at half-time, work the transfer market and survive the board.", artManager())}
      ${card("dof","Director of Football","Run the club from upstairs. Hire and sack managers, build the squad, invest in the academy and balance the books.", artDof())}
      ${card("owner","Club Owner","Buy a club. Set ticket prices, build stands, take on investors, back or sack your manager, and keep the bank happy.", artOwner())}
    </div>
  </section>
  ${arenaPanel(true)}
  <section class="panel whatsnew"><h2>What's new in ${VERSION}</h2>
    <ul class="wn">
      <li><b>A real-time 3D stadium.</b> Floodlights, a crowd in your colours, broadcast cameras, slow-motion goals and a net that ripples.</li>
      <li><b>Matchday.</b> Play the big moments of your season: one-on-ones, volleys, headers, free kicks, through balls, skill moves, tackles and saves.</li>
      <li><b>Player ratings.</b> Six attributes and an overall, growth with age, a Training Ground and six playstyles with perks.</li>
      <li><b>The Arena.</b> Ten skill challenges with stars, personal bests and a daily challenge.</li>
      <li><b>Manager Career and Director of Football.</b> Squads, tactics, live matches with touchline decisions, transfer windows, contracts, the board and a moving manager market.</li>
      <li><b>On your phone.</b> Install it from a link and play offline.</li>
      <li><b>3.1: motion-captured players</b> with team kits, bloom lighting, instant replays, commentary (spoken in the Claude desktop app) and keyboard controls.</li>
      <li><b>3.1: Club Owner mode</b>, online leaderboards, pass-and-play and live two-device shootouts, press conferences and a fan feed, agents, sponsors, boots, a career-long rival, training plans, set pieces, penalty calls in 3D and two-legged European ties.</li>
    </ul>
  </section>`;
  flash = "";
}
const artPlayer = () => `<svg viewBox="0 0 200 120" aria-hidden="true"><rect width="200" height="120" fill="#0a1613"/><circle cx="40" cy="12" r="30" fill="#F5C542" opacity=".25"/><circle cx="160" cy="12" r="30" fill="#2DD4BF" opacity=".2"/><path d="M0 120 L30 70 H170 L200 120Z" fill="#164F2B"/><path d="M100 70V120" stroke="#fff" stroke-opacity=".3"/><g transform="translate(92 30)"><circle cx="8" cy="6" r="6" fill="#D9A37A"/><path d="M0 16h16l2 22H-2z" fill="#C8102E"/><path d="M2 38l-4 22M14 38l8 18" stroke="#111" stroke-width="5" stroke-linecap="round"/></g><circle cx="122" cy="86" r="5" fill="#fff"/></svg>`;
const artManager = () => `<svg viewBox="0 0 200 120" aria-hidden="true"><rect width="200" height="120" fill="#0b1124"/><rect x="20" y="20" width="160" height="80" rx="6" fill="#123b26" stroke="#fff" stroke-opacity=".4"/><path d="M100 20v80" stroke="#fff" stroke-opacity=".4"/>${[[50,40],[50,60],[50,80],[75,30],[75,60],[75,90],[120,45],[120,75],[150,60]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="5" fill="#F5C542"/>`).join("")}<path d="M75 60 Q100 40 120 45" stroke="#7AA2FF" stroke-width="2" fill="none" stroke-dasharray="3 3"/></svg>`;
const artOwner = () => `<svg viewBox="0 0 200 120" aria-hidden="true"><rect width="200" height="120" fill="#1a1208"/><path d="M20 96 L40 50 H160 L180 96Z" fill="#3b2a12"/><path d="M40 50 Q100 28 160 50" fill="none" stroke="#F5C542" stroke-width="3"/>${[50,70,90,110,130,150].map(x=>`<rect x="${x-5}" y="58" width="10" height="26" fill="#F5C542" opacity=".75"/>`).join("")}<path d="M30 96h140" stroke="#164F2B" stroke-width="8"/><circle cx="172" cy="24" r="12" fill="#F5C542"/><text x="172" y="29" text-anchor="middle" font-size="13" font-family="sans-serif" fill="#1a1208">£</text></svg>`;
const artDof = () => `<svg viewBox="0 0 200 120" aria-hidden="true"><rect width="200" height="120" fill="#14101f"/><rect x="24" y="64" width="18" height="36" fill="#7AA2FF"/><rect x="52" y="50" width="18" height="50" fill="#7AA2FF"/><rect x="80" y="40" width="18" height="60" fill="#F5C542"/><rect x="108" y="30" width="18" height="70" fill="#F5C542"/><path d="M24 58 L60 44 L90 36 L118 22 L170 14" stroke="#3DDC97" stroke-width="3" fill="none"/><circle cx="160" cy="72" r="18" fill="none" stroke="#fff" stroke-opacity=".5"/><text x="160" y="78" text-anchor="middle" font-size="16" fill="#fff" font-family="sans-serif">€</text></svg>`;

/* ================= EVENTS ================= */
document.addEventListener("click", e=>{
  const b = e.target.closest("[data-act]"); if (!b) return;
  const a = b.dataset.act, k = b.dataset.k;
  if (a==="hub"){ showHub = true; render(); window.scrollTo({top:0}); }
  else if (a==="hub-close"){ showHub = false; render(); }
  else if (a==="mode-go"){ setMode(k); if (!S) startNewFor(k); render(); window.scrollTo({top:0}); }
  else if (a==="mode-new"){ if (b.dataset.sure!=="1"){ b.dataset.sure = "1"; b.textContent = "Tap again to replace"; setTimeout(()=>{ if (b.isConnected){ b.dataset.sure = ""; b.textContent = "New"; } }, 3000); return; }
    setMode(k); startNewFor(k, true); render(); window.scrollTo({top:0}); }
  else if (a==="md-start") startMatchday(k);
  else if (a==="md-next") mdPlayNext();
  else if (a==="md-simall") mdSimAll();
  else if (a==="md-reset"){ S.md = null; save(); render(); }
  else if (a==="drill") runDrill(k);
  else if (a==="arch"){ if (S.archSeason===S.season && S.arch && S.arch!==k) return; S.arch = k; S.archSeason = S.season; save(); flash = `Playstyle set: ${ARCHETYPES[k].n}.`; render(); }
  else if (a==="celeb"){ S.celeb = k; window.G3_CELEB = k; save(); render(); }
  else if (a==="arena") runArena(k, b.dataset.daily==="1");
});
function startNewFor(m, replace){
  if (m==="player"){ draft = defaultDraft(); if (S && replace) S.newing = true; else if (!S) S = null; return; }
  if (typeof clubStartNew==="function") clubStartNew(m);
}
