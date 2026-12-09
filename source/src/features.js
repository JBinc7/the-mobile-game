/* =====================================================================
   3.1 · features
   Online leaderboard · pass-and-play and live shootouts · press & fans ·
   agent, sponsors, boots and a rival for Player Career · training plans,
   set pieces and 3D penalty calls for Manager · Club Owner mode
   ===================================================================== */
MODES.owner = {key:"efp-owner-v1", doc:"save-owner", name:"Club Owner", short:"Owner"};
const aiBoss = () => S && (S.mode==="dof" || S.mode==="owner");

/* ================= PLATFORM: shared db, names, voice, rooms ================= */
const NET = {db:null, user:null, me:null, tts:null, room:null, ready:false, lb:[], names:{}};
(async()=>{
  if (!window.claude || !window.claude.use) return;
  try{ NET.tts = await window.claude.use("tts"); if (NET.tts) G3.setTTS(NET.tts); }catch(e){}
  try{ NET.db = await window.claude.use("db"); NET.user = await window.claude.use("user"); if (NET.user) NET.me = await NET.user.id(); }catch(e){}
  try{ NET.room = await window.claude.use("room"); }catch(e){}
  NET.ready = true; lbRefresh();
})();
async function lbRefresh(){
  if (!NET.db || !NET.me) return;
  try{ const snap = await NET.db.collection("lb").limit(200).get(); NET.lb = snap.docs.map(d=>({id:d.id, ...d.data()}));
    if (NET.user && NET.user.profiles){ const ps = await NET.user.profiles(NET.lb.map(r=>r.id)); NET.lb.forEach(r=>{ NET.names[r.id] = (ps[r.id] && ps[r.id].name) || ""; }); }
    const box = document.getElementById("lbBox"); if (box) box.outerHTML = lbPanel();
  }catch(e){}
}
async function lbSubmit(id, score, daily){
  if (!NET.db || !NET.me) return;
  try{ const ref = NET.db.doc("lb/"+NET.me), snap = await ref.get(), cur = snap.exists ? snap.data() : {best:{}};
    const best = {...(cur.best||{})}; if (score > (best[id]||0)) best[id] = score;
    const out = {best, updated:Date.now(), stars:ARENA.reduce((s,c)=>s+starsFor(c, best[c.id]||0), 0)};
    if (daily){ const d = todayStr(); const prev = cur.daily && cur.daily.date===d ? cur.daily.score : -1; out.daily = {date:d, id, score:Math.max(prev, score)}; } else if (cur.daily) out.daily = cur.daily;
    await ref.set(out); lbRefresh();
  }catch(e){}
}
function lbPanel(){
  if (!NET.db) return `<div id="lbBox"></div>`;
  const d = todayStr(), dc = dailyChallenge(), nm = id => id===NET.me ? "You" : (NET.names[id] || "A player");
  const daily = NET.lb.filter(r=>r.daily && r.daily.date===d).sort((a,b)=>b.daily.score-a.daily.score).slice(0, 10);
  const stars = NET.lb.slice().sort((a,b)=>(b.stars||0)-(a.stars||0)).slice(0, 10);
  const row = (r, i, v) => `<li class="${r.id===NET.me?"me":""}"><span class="lb-pos">${i+1}</span><span class="lb-who"><b class="lbn" data-id="${esc(r.id)}">${esc(nm(r.id))}</b></span><span class="lb-val">${esc(String(v))}</span></li>`;
  return `<div id="lbBox" class="lbgrid"><div><h3>Today's ${esc(dc.n.toLowerCase())}</h3>${daily.length?`<ol class="lb">${daily.map((r,i)=>row(r,i,r.daily.score)).join("")}</ol>`:`<p class="empty">Nobody's posted a score today. Be first.</p>`}</div>
    <div><h3>Arena stars</h3>${stars.length?`<ol class="lb">${stars.map((r,i)=>row(r,i,(r.stars||0)+"★")).join("")}</ol>`:`<p class="empty">No stars banked yet.</p>`}</div>
    <p class="hint" style="grid-column:1/-1">Leaderboards are shared with everyone who can open this game. Share it with friends from the Share menu to compete.</p></div>`;
}

/* ================= TWO PLAYERS ================= */
// pass and play: one phone, the keeper picks a dive in secret, then the shooter shoots
async function passAndPlay(){
  const th = ARENA_THEME(); await G3.open(th);
  const names = ["Player 1","Player 2"], goals = [[],[]];
  const done = () => { const a = goals[0].filter(Boolean).length, b = goals[1].filter(Boolean).length, n0 = goals[0].length, n1 = goals[1].length;
    if (n0 >= 5 && n1 >= 5 && n0===n1) return a!==b; // after 5 each, sudden death
    if (n0 <= 5 && n1 <= 5){ const left0 = 5-n0, left1 = 5-n1; if (a + left0 < b || b + left1 < a) return true; } return false; };
  let k = 0;
  const sc = () => `${names[0]} ${goals[0].filter(Boolean).length} – ${goals[1].filter(Boolean).length} ${names[1]}`;
  while (!done() && k < 30){
    const shooter = k % 2, keeper = 1 - shooter;
    const i = await G3.card(`<div class="g3-kick">${esc(sc())}</div><h3>${names[keeper]} in goal</h3><p>${names[shooter]}, look away. ${names[keeper]}, pick your dive. It stays secret.</p>`, ["Dive left","Stay central","Dive right"]);
    const dir = [-1,0,1][i];
    await G3.card(`<div class="g3-kick">${esc(sc())}</div><h3>${names[shooter]} to shoot</h3><p>Hand it over. The keeper has chosen.</p>`, ["Take the penalty"]);
    const r = await G3.play({kind:"shot", penalty:true, keeperGuess:{dir}, ball:[0,-41.5], theme:shooter ? {...th, c1:th.awayC1, c2:th.awayC2, awayC1:th.c1} : th, intro:false, title:`${names[shooter]} · penalty ${goals[shooter].length+1}`, score:sc(), skill:70, number:shooter?7:9, surname:names[shooter]});
    if (!r || r.aborted) return;
    goals[shooter].push(!!r.goal); k++;
  }
  const a = goals[0].filter(Boolean).length, b = goals[1].filter(Boolean).length;
  await G3.card(`<div class="g3-kick">Full time</div><h3>${a>b?names[0]:names[1]} wins</h3><p>${esc(sc())} after ${Math.max(goals[0].length, goals[1].length)} kicks each.</p>`, ["Done"]);
  G3.close();
}
// live duel: two devices, same room code, five penalties each against the AI keeper; scores travel by presence
const DUEL = {code:"", room:null, peers:[], mine:{pens:[], done:false}};
async function duelJoin(code){
  if (!NET.room) { flash = "Live duels need the game opened in Claude."; render(); return; }
  code = String(code||"").trim().toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,6); if (code.length < 3){ flash = "Pick a code of at least 3 letters or numbers and share it."; render(); return; }
  try{ if (DUEL.room) DUEL.room.leave(); DUEL.room = await NET.room.join("duel-"+code); DUEL.code = code; DUEL.mine = {pens:[], done:false};
    DUEL.room.onPeers(ps=>{ DUEL.peers = ps; const el = document.getElementById("duelBox"); if (el) el.outerHTML = duelPanel(); });
    DUEL.room.presence({pens:[], done:false, tag:(S&&S.player&&S.player.name)||"Player"}); flash = `In room ${code}. When you're both here, take your five.`; render();
  }catch(e){ flash = "Couldn't join that room."; render(); }
}
async function duelPlay(){
  if (!DUEL.room) return; const th = ARENA_THEME(); DUEL.mine = {pens:[], done:false};
  for (let i=0;i<5;i++){
    const r = await G3.play({kind:"shot", penalty:true, ball:[0,-41.5], theme:th, intro: i===0 ? "Five penalties. Your opponent is taking theirs right now." : false, title:`Live duel · penalty ${i+1} of 5`, score:`You ${DUEL.mine.pens.filter(Boolean).length} · Them ${duelOpp().score}`, skill:70, diff:.6, skippable:false});
    if (!r || r.aborted){ G3.close(); render(); return; }
    DUEL.mine.pens.push(!!r.goal); try{ DUEL.room.presence({pens:DUEL.mine.pens, done:i===4, tag:(S&&S.player&&S.player.name)||"Player"}); }catch(e){}
  }
  DUEL.mine.done = true; G3.close(); render();
}
function duelOpp(){ const o = (DUEL.peers||[]).find(p=>!p.you && p.state); const pens = o && Array.isArray(o.state.pens) ? o.state.pens.slice(0,5).map(Boolean) : []; return {here:!!o, pens, score:pens.filter(Boolean).length, done:!!(o && o.state.done)}; }
function duelPanel(){
  if (!NET.room) return `<div id="duelBox"></div>`;
  const o = duelOpp(), me = DUEL.mine.pens.filter(Boolean).length, dots = a => [0,1,2,3,4].map(i=>`<i class="pd ${a[i]===true?"g":a[i]===false?"m":""}"></i>`).join("");
  return `<div id="duelBox" class="duel"><h3>Live duel</h3>
    ${DUEL.room ? `<p class="hint">Room <b>${esc(DUEL.code)}</b> · ${o.here?"opponent connected":"waiting for your opponent to join with the same code"}</p>
      <div class="duel-sc"><div><span class="label">You</span><div class="pens">${dots(DUEL.mine.pens)}</div><b>${me}</b></div><div><span class="label">Them</span><div class="pens">${dots(o.pens)}</div><b>${o.score}</b></div></div>
      ${DUEL.mine.done && o.done ? `<p class="pill ${me>o.score?"up":me<o.score?"down":""}">${me>o.score?"You win!":me<o.score?"They win":"Level. Go again for sudden death."}</p>`:""}
      <div class="row"><button class="btn primary" type="button" data-act="duel-play" ${DUEL.mine.done?"":""}>${DUEL.mine.pens.length?"Take five again":"Take your five"}</button><button class="btn small" type="button" data-act="duel-leave">Leave</button></div>`
    : `<p class="hint">Play a friend on another device. Both type the same code, then take five penalties each. Scores update live.</p>
      <form class="row" id="duelForm"><input id="duelCode" maxlength="6" placeholder="Code, e.g. JOSH7" style="max-width:180px" autocomplete="off"><button class="btn primary" type="submit">Join</button></form>`}
  </div>`;
}

/* ================= PRESS & FANS (all modes) ================= */
const PRESS_Q = {
  win:["A big result today. What made the difference?","Are you starting to believe this season could be special?","Your performance stood out. How did it feel out there?"],
  loss:["A painful one. What went wrong?","Are you worried about the run you're on?","The fans let you hear it at the end. Your response?"],
  big:["Bigger clubs are said to be watching. Are you going anywhere?","There's talk of an international call-up. Ready?","The board are under pressure to spend. Is that your message?"]
};
const ANSWERS = [
  {k:"humble", l:"Stay humble", d:{morale:2, fans:1, media:0, board:1}},
  {k:"bold", l:"Talk it up", d:{morale:4, fans:3, media:3, board:-1}},
  {k:"deflect", l:"Deflect", d:{morale:0, fans:-1, media:-2, board:0}},
  {k:"fiery", l:"Fire a shot", d:{morale:-3, fans:4, media:4, board:-3}}
];
const HANDLES = ["@TerraceTalk","@AwayDaysOnly","@StatsBoy","@Ultras_88","@TheFanzine","@BoxToBoxPod","@xG_Andy","@MatchdayMeg","@PieAtHalfTime","@OldSkoolTerraces"];
function feedPush(text, mood){ (S.feed ||= []).push({s:seasonLabel(S.season), h:pick(HANDLES), t:text, m:mood||0}); if (S.feed.length > 40) S.feed.shift(); }
function maybePresser(kind, ctx){
  if (S.presser || Math.random() > (kind==="big" ? .9 : .4)) return;
  const qs = shuffle(PRESS_Q[kind]).slice(0, 2);
  S.presser = {kind, qs, i:0, ctx:ctx||""};
}
function answerPresser(k){
  const P = S.presser; if (!P) return; const a = ANSWERS.find(x=>x.k===k); if (!a) return;
  S.fans = clamp((S.fans ?? 55) + a.d.fans*1.5, 0, 100); S.media = clamp((S.media ?? 50) + a.d.media*1.5, 0, 100);
  if (isClubMode()){ S.squad.forEach(p=>p.morale = clamp(p.morale + a.d.morale, 5, 99)); S.board.conf = clamp(S.board.conf + a.d.board, 0, 100); S.boss.rep = clamp(S.boss.rep + a.d.media*.3, 0, 100); }
  feedPush(pick({humble:["Proper class in that presser. Respect.","No arrogance, just graft. Love it."], bold:["Now THAT is confidence. Let's go!","Big words. Better back them up."], deflect:["Said absolutely nothing. Classic.","Media trained to death."], fiery:["Finally someone says it! 🔥","That's going to cause a storm…"]}[k]), a.d.fans);
  P.i++; if (P.i >= P.qs.length){ S.presser = null; flash = `Press conference over. Fans ${a.d.fans>=0?"warm to":"cool on"} you; the media ${a.d.media>0?"love the headlines":"found it dull"}.`; }
  save(); render();
}
function presserPanel(){
  const P = S.presser; if (!P) return "";
  return `<section class="panel presser"><div class="md-kick">Press conference${P.ctx?` · ${esc(P.ctx)}`:""} · question ${P.i+1} of ${P.qs.length}</div><h2 style="text-transform:none">“${esc(P.qs[P.i])}”</h2>
    <div class="answers">${ANSWERS.map(a=>`<button class="ans" type="button" data-act="press" data-k="${a.k}"><b>${a.l}</b><span>${a.k==="humble"?"Credit the group":a.k==="bold"?"Back yourself, loudly":a.k==="deflect"?"Give them nothing":"Call someone out"}</span></button>`).join("")}</div></section>`;
}
function feedPanel(){
  const f = (S.feed||[]).slice(-6).reverse(); if (!f.length) return "";
  return `<section class="panel"><h2>Fan feed</h2><div class="meters2"><div><span class="label">Fans</span><div class="meter"><span style="width:${Math.round(S.fans??55)}%"></span></div></div><div><span class="label">Media</span><div class="meter trust"><span style="width:${Math.round(S.media??50)}%"></span></div></div></div>
    <div class="feed">${f.map(p=>`<div class="post ${p.m>0?"pos":p.m<0?"neg":""}"><b>${esc(p.h)}</b><p>${esc(p.t)}</p></div>`).join("")}</div></section>`;
}

/* ================= PLAYER CAREER: agent, sponsors, boots, rival ================= */
const AGENTS = {none:{n:"No agent", fee:0, slots:1, d:"You negotiate alone. One sponsor slot."}, local:{n:"Local agent", fee:.05, slots:2, d:"Takes 5%. Two sponsor slots and slightly better deals."}, super:{n:"Super-agent", fee:.1, slots:3, d:"Takes 10%. Three slots and the biggest brands, once you're famous enough."}};
const BRANDS = [["Boots","Stryde"],["Boots","Kinetic"],["Drinks","Volt"],["Gaming","PixelPitch"],["Watches","Meridian"],["Fashion","JBP"],["Headphones","Basso"],["Food","Nourish"]];
const BOOTS = [["#121212","Blackout"],["#f8fafc","White"],["#F5C542","Gold"],["#ef4444","Red"],["#22d3ee","Ice"],["#a3e635","Volt"],["#e879f9","Pink"],["#f97316","Orange"]];
function fame(){ return S.player ? Math.log10(Math.max(1e5, S.value||1e5)) * 10 + (myOvr()||60)*.4 + (S.fans??55)*.15 : 0; }
function seasonPay(){ return S.wage ? Math.round(S.wage*52) : Math.round((S.value||5e5) * .05); }
function genSponsorOffers(){
  const f = fame(), ag = AGENTS[S.agent||"none"], q = clamp((f - 60)/75, 0, 1) * (S.agent==="super" ? 1.2 : S.agent==="local" ? 1.08 : 1);
  return shuffle(BRANDS).slice(0, 3).map(([type, brand])=>{ const pay = roundTM(Math.max(5000, Math.pow(10, 3.6 + q*3) * (.8 + Math.random()*.4)));
    const cond = pick([["goals", 10 + Math.round(Math.random()*15)], ["apps", 30 + Math.round(Math.random()*15)], ["ovr", (myOvr()||60) + 2]]);
    return {id:newPid(), type, brand, pay, bonus:roundTM(pay*.5), cond}; });
}
function careerExtrasInit(){
  if (!S || !S.player) return;
  S.agent ||= "none"; S.earn ||= {total:0, log:[]}; S.sp ||= {deals:[], offers:[], season:null}; S.kit ||= {boot:"#121212", sleeves:"short", unlocked:["#121212","#f8fafc"]};
  if (S.fans==null) S.fans = 55; if (S.media==null) S.media = 50;
  if (!S.rival) S.rival = makeRival();
  if (S.sp.season !== S.season){ settleSeason(); S.sp.season = S.season; S.sp.offers = genSponsorOffers(); }
}
function settleSeason(){
  if (S.sp.season==null) return; // first run: nothing to pay yet
  const last = (S.history||[]).slice(-1)[0], tot = last && last.tot || {};
  let income = seasonPay(), lines = [`Wages ${money(seasonPay())}`];
  S.sp.deals = (S.sp.deals||[]).filter(d=>{ income += d.pay; let hit = false; const [k, v] = d.cond; hit = k==="goals" ? (tot.g||0) >= v : k==="apps" ? (tot.apps||0) >= v : (myOvr()||0) >= v; if (hit){ income += d.bonus; lines.push(`${d.brand} bonus ${money(d.bonus)}`); } d.left = (d.left ?? 2) - 1; return d.left > 0; });
  const fee = Math.round(income * AGENTS[S.agent||"none"].fee); income -= fee; if (fee) lines.push(`Agent fee −${money(fee)}`);
  S.earn.total += income; S.earn.log.push({s:seasonLabel(S.season-1), v:income}); if (S.earn.log.length > 25) S.earn.log.shift();
  rivalSeason();
}
function makeRival(){
  const pos = S.player.pos, clubs = (S.world.tiers[tierOf(S.club)]||[]).filter(n=>n!==S.club), club = pick(clubs) || "Rivals FC";
  const c = TIERS[tierOf(club)].country, [f,l] = MGR_NAMES[c] || MGR_NAMES.England;
  const tot = (S.history||[]).reduce((t,h)=>({g:t.g+(h.tot?.g||0), a:t.a+(h.tot?.a||0)}), {g:0,a:0}), r = () => .7 + Math.random()*.6;
  return {n:pick(f)+" "+pick(l), pos, club, age:S.age + (Math.random()<.5?0:1), ovr:(myOvr()||60) + Math.round(gauss()*2), g:0, a:0, tg:Math.round(tot.g*r()), ta:Math.round(tot.a*r()), val:roundTM((S.value||5e5)*r()), hist:[]};
}
function rivalSeason(){
  const R = S.rival; if (!R) return;
  R.age++; R.ovr = clamp(R.ovr + (R.age<=22?2.5:R.age<=26?1:R.age<=29?0:-1.5) + Math.round(gauss()), 40, 96);
  const share = GOAL_SHARE[R.pos] ?? .1, apps = 30 + Math.round(Math.random()*15), q = Math.exp((R.ovr-70)/14);
  R.g = Math.round(apps*share*1.5*q*(.7+Math.random()*.6)); R.a = Math.round(apps*(ASSIST_SHARE[R.pos] ?? .1)*1.3*q*(.7+Math.random()*.6)); R.tg += R.g; R.ta += R.a;
  R.val = roundTM(Math.max(1e5, R.val * (1 + (R.ovr - 70)/60 + (Math.random()-.4)*.3)));
  if (Math.random() < .25 + Math.max(0, R.ovr-75)*.03){ const up = ALLKEYS.filter(k=>TIERS[k].pr > TIERS[tierOf(R.club)].pr); const k = pick(up.length ? up : [tierOf(R.club)]); const nc = pick(S.world.tiers[k]||[]); if (nc && nc!==S.club){ feedPush(`${R.n} completes a move to ${nc}. Your rival keeps climbing.`, 0); R.club = nc; } }
  R.hist.push({s:seasonLabel(S.season-1), g:R.g, a:R.a, ovr:R.ovr}); if (R.hist.length>20) R.hist.shift();
}
function playerExtrasPanel(){
  careerExtrasInit();
  const ag = AGENTS[S.agent], R = S.rival, last = (S.history||[]).slice(-1)[0], tot = (S.history||[]).reduce((t,h)=>({g:t.g+(h.tot?.g||0), a:t.a+(h.tot?.a||0)}), {g:0,a:0});
  const slots = ag.slots - S.sp.deals.length;
  const cmp = (a, b) => a>b ? "up-t" : a<b ? "down-t" : "";
  return `${presserPanel()}
  <section class="panel"><h2>Agent & money</h2>
    <div class="kv"><div><span class="label">Career earnings</span><div class="v">${money(S.earn.total)}</div></div><div><span class="label">Wages this season</span><div class="v">${money(seasonPay())}</div></div><div><span class="label">Fame</span><div class="v">${Math.round(fame())}</div></div></div>
    <h3>Agent</h3><div class="archs">${Object.entries(AGENTS).map(([k,a])=>`<button class="arch ${S.agent===k?"on":""}" type="button" data-act="agent" data-k="${k}"><b>${a.n}</b><span>${a.d}</span></button>`).join("")}</div>
    <h3>Sponsors · ${S.sp.deals.length} of ${ag.slots} slots used</h3>
    ${S.sp.deals.length?`<div class="col" style="gap:6px">${S.sp.deals.map(d=>`<div class="offerrow"><span><b>${esc(d.brand)}</b> (${esc(d.type)}) · ${money(d.pay)} a season · bonus ${money(d.bonus)} for ${d.cond[0]==="goals"?d.cond[1]+" goals":d.cond[0]==="apps"?d.cond[1]+" appearances":"reaching "+d.cond[1]+" OVR"} · ${d.left ?? 2} season${(d.left ?? 2)>1?"s":""} left</span></div>`).join("")}</div>`:""}
    <div class="col" style="gap:6px;margin-top:8px">${S.sp.offers.map(o=>`<div class="offerrow"><span><b>${esc(o.brand)}</b> wants you (${esc(o.type)}) · ${money(o.pay)} a season · bonus ${money(o.bonus)} for ${o.cond[0]==="goals"?o.cond[1]+" goals":o.cond[0]==="apps"?o.cond[1]+" apps":"reaching "+o.cond[1]+" OVR"}${o.type==="Boots"?" · unlocks new boots":""}</span>${slots>0?`<button class="btn small primary" type="button" data-act="sp-sign" data-k="${o.id}">Sign</button>`:`<span class="pill">No free slot</span>`}</div>`).join("") || `<p class="empty">No new offers this season.</p>`}</div>
  </section>
  <section class="panel"><h2>Boots & kit</h2>
    <h3>Boots</h3><div class="swatches">${BOOTS.map(([c,n])=>{ const ok = S.kit.unlocked.includes(c); return `<button class="sw ${S.kit.boot===c?"on":""}" type="button" data-act="boot" data-k="${c}" ${ok?"":"disabled"} title="${n}${ok?"":" · sign a boot deal to unlock"}" style="--c:${c}"><span>${n}</span></button>`; }).join("")}</div>
    <h3>Sleeves</h3><div class="chips">${[["short","Short sleeves"],["long","Long sleeves"]].map(([k,l])=>`<button class="chip ${S.kit.sleeves===k?"on":""}" type="button" data-act="sleeves" data-k="${k}">${l}</button>`).join("")}</div>
  </section>
  ${R?`<section class="panel rival"><h2>Your rival</h2><p class="hint">${esc(R.n)} came through at the same time as you. Same position, same ambition. ${esc(R.club)} now.</p>
    <div class="vs"><div><b>You</b><span>OVR <i class="${cmp(myOvr(),R.ovr)}">${myOvr()}</i></span><span>Career goals <i class="${cmp(tot.g,R.tg)}">${tot.g}</i></span><span>Assists <i class="${cmp(tot.a,R.ta)}">${tot.a}</i></span><span>Value <i class="${cmp(S.value,R.val)}">${money(S.value)}</i></span></div>
      <div><b>${esc(R.n.split(" ").pop())}</b><span>OVR <i>${R.ovr}</i></span><span>Career goals <i>${R.tg}</i></span><span>Assists <i>${R.ta}</i></span><span>Value <i>${money(R.val)}</i></span></div></div></section>`:""}
  ${feedPanel()}`;
}

/* ================= MANAGER: training plans, set pieces, penalty calls ================= */
const PLANS = {none:"Standard", develop:"Develop (youth focus)", fitness:"Fitness (fewer injuries)", retrain:"Retrain position"};
function plansPanel(){
  S.plans ||= {}; S.setp ||= {corners:"far"};
  const fit = setPieceFit();
  return `<section class="panel"><h2>Set pieces</h2><p class="hint">Corner routine. Fit with your squad: <b class="${fit>0?"up-t":fit<0?"down-t":""}">${fit>0?"good":fit<0?"poor":"neutral"}</b>.</p>
    <div class="chips">${[["near","Near-post flick"],["far","Far-post big men"],["short","Short and recycle"]].map(([k,l])=>`<button class="chip ${S.setp.corners===k?"on":""}" type="button" data-act="setp" data-k="${k}">${l}</button>`).join("")}</div></section>
  <section class="panel"><h2>Individual training</h2><p class="hint">Plans apply at the end of the season. Retraining moves a player to a neighbouring position.</p>
    <div class="tablewrap"><table class="plans stack"><thead><tr><th>Player</th><th>Pos</th><th class="n">Age</th><th>Plan</th></tr></thead><tbody>
    ${S.squad.slice().sort((a,b)=>a.age-b.age).map(p=>{ const v = S.plans[p.id] || "none"; return `<tr><td>${esc(p.n)}</td><td>${p.pos}</td><td class="n">${p.age}</td><td><select data-plan="${p.id}" aria-label="Training plan for ${esc(p.n)}">${Object.entries(PLANS).map(([k,l])=>k==="retrain" ? (ADJ[p.pos]||[]).map(t=>`<option value="retrain:${t}" ${v==="retrain:"+t?"selected":""}>Retrain to ${t}</option>`).join("") : `<option value="${k}" ${v===k?"selected":""}>${l}</option>`).join("")}</select></td></tr>`; }).join("")}
    </tbody></table></div></section>`;
}
function setPieceFit(){
  const xi = pickXI(S.squad, S.tactics.form, S.pins).filter(x=>x.p), avg = xi.reduce((s,x)=>s+x.p.ovr,0)/Math.max(1,xi.length);
  const cbs = xi.filter(x=>x.slot==="CB" && x.p.ovr >= avg).length, sts = xi.filter(x=>x.slot==="ST").length, mids = xi.filter(x=>["CM","CAM","CDM"].includes(x.slot)).length;
  const c = (S.setp||{}).corners || "far";
  return c==="far" ? (cbs>=2 ? 1 : -1) : c==="near" ? (sts>=2 ? 1 : sts===1 ? 0 : -1) : (mids>=3 ? 1 : 0);
}
document.addEventListener("change", e=>{ const id = e.target.dataset && e.target.dataset.plan; if (!id || !isClubMode()) return; S.plans[id] = e.target.value; save(); });
// called from the live match: a penalty or a big chance the manager can play out in 3D
async function managerMoment(L, kind){
  L.paused = true; paintLive();
  const xi = L.xi.filter(x=>x.p && x.slot!=="GK"), takers = xi.slice().sort((a,b)=>(GOAL_SHARE[b.slot]||0)*b.p.ovr - (GOAL_SHARE[a.slot]||0)*a.p.ovr).slice(0, 3).map(x=>x.p);
  const th = {c1:meta(S.club).c1, c2:meta(S.club).c2, awayC1:meta(L.fx.opp).c1 || "#eee", awayC2:meta(L.fx.opp).c2 || "#111"};
  if (colourClash(th.c1, th.awayC1)) th.awayC1 = "#f3f4f6";
  const opts = kind==="pen" ? takers.map(p=>`${p.n.split(" ").pop()} (${p.ovr})`) : [];
  let taker = takers[0];
  if (kind==="pen"){ const i = await G3.card(`<div class="g3-kick">${L.min}' · ${esc(L.home)} ${L.hg}–${L.ag} ${esc(L.away)}</div><h3>Penalty to you!</h3><p>Who takes it?</p>`, opts.length ? opts : ["Best taker"]); taker = takers[i] || takers[0]; }
  const mode = await G3.card(`<div class="g3-kick">${L.min}' · ${kind==="pen"?"Penalty":"Big chance"}</div><h3>${esc(taker ? taker.n : "Your striker")}</h3><p>${kind==="pen"?"Step up and take it yourself, or watch him.":"Through on goal. Play it, or trust him?"}</p>`, ["Play it","Watch","Skip"]);
  let goal;
  if (mode===2) goal = Math.random() < (kind==="pen" ? .74 : .38) + ((taker?taker.ovr:70)-70)/150;
  else { const spec = kind==="pen" ? {kind:"shot", penalty:true, ball:[0,-41.5]} : {kind:"shot", oneVone:true, chipAllowed:true, ball:[(Math.random()-.5)*8, -52.5+13], timer:2.4, defenders:[[0, -52.5+26, "run", true]]};
    const r = await G3.play({...spec, theme:th, intro:false, title:`${L.min}' · ${taker ? taker.n : ""}`, score:`${L.home} ${L.hg}–${L.ag} ${L.away}`, skill:taker ? taker.ovr : 70, diff:.5, number:9, surname:taker ? taker.n.split(" ").pop() : ""});
    if (mode===1 && r && !r.aborted && !r.goal && Math.random() < .25) r.goal = false;
    goal = !!(r && r.goal); G3.close(); }
  const weHome = L.home===S.club;
  if (goal){ if (weHome) L.hg++; else L.ag++; if (taker){ taker.g++; taker._mg = (taker._mg||0)+1; } L.ev.push({m:L.min, mine:true, text:`GOAL! ${taker ? taker.n : ""} (${kind==="pen"?"penalty":"one-on-one"})`, kind:"goal"}); }
  else L.ev.push({m:L.min, mine:true, text:kind==="pen" ? `Penalty missed by ${taker ? taker.n : "us"}.` : `${taker ? taker.n : "We"} can't finish the chance.`, kind:"chance"});
  L.paused = false; paintLive();
}

/* ================= CLUB OWNER ================= */
const TICKET = {low:{n:"Cheap seats", m:.7, fans:2}, mid:{n:"Fair price", m:1, fans:0}, high:{n:"Premium", m:1.4, fans:-2.5}};
const BASE_PRICE = {1:58, 2:32, 3:26, 4:21, 5:16};
function ownerInit(){
  const T = TIERS[tierOf(S.club)], lvl = T.level || 2;
  S.own ||= {ticket:"mid", cap:[0,52000,28000,14000,9000,6000][lvl] || 20000, build:null, inv:null, invTaken:[], log:[], budgetPct:60, attTot:0, homeGames:0};
  if (S.fans==null) S.fans = 60;
}
function ownerHomeGate(){ // revenue for one home game
  const O = S.own, T = TIERS[tierOf(S.club)], lvl = T.level || 2, pr = (BASE_PRICE[lvl] || 25) * TICKET[O.ticket].m;
  const pos = myPos() || 10, n = Object.keys(S.tbl).length || 20, form = 1 - (pos-1)/n;
  const demand = O.cap * clamp(.55 + (S.fans??60)/220 + form*.25 - (TICKET[O.ticket].m-1)*.35, .25, 1.15);
  const att = Math.round(Math.min(O.cap, demand)); O.attTot += att; O.homeGames++;
  return att * pr * 1.15; // tickets plus programmes, pies and the bar
}
function ownerAfterMatch(fx, r){
  if (S.mode!=="owner") return; ownerInit();
  const T = TIERS[tierOf(S.club)];
  if (fx.home && fx.type==="league") S.balance += ownerHomeGate();
  if (fx.type==="league") S.balance -= wageBill() * 52 / Math.max(1, S.rounds.length);
  S.fans = clamp((S.fans??60) + (r.res==="W"?1.5:r.res==="L"?-1.5:0) + TICKET[S.own.ticket].fans*.15, 0, 100);
  if (S.balance < -T.ceil*.5 && !S.own.warned){ S.own.warned = true; news("bad", "The bank is calling", `You're ${money(-Math.round(S.balance))} in the red. Sell players, raise prices or take investment, or the club goes into administration.`); }
  if (S.balance < -T.ceil*1.1 && !S.sacked){ S.sacked = true; S.phase = "sacked"; S.adminOut = true; news("bad", "Administration", "The club has gone into administration. You've been forced to sell."); S.jobs = genJobs(true); }
}
function ownerSeasonEnd(){
  if (S.mode!=="owner") return; ownerInit(); const T = TIERS[tierOf(S.club)], O = S.own;
  const tv = roundTM(T.ceil*.22*(1 - (S.lastFinish.pos-1)/S.lastFinish.n*.5)), com = roundTM(T.ceil*.06*(.6 + (S.fans??60)/100));
  const run = roundTM(T.ceil*.3 + O.cap*180);
  S.balance += tv + com - run; O.log.push({s:seasonLabel(S.season), bal:Math.round(S.balance), att:O.homeGames?Math.round(O.attTot/O.homeGames):0, cap:O.cap});
  news("club", "Owner's accounts", `TV and prize money ${money(tv)}. Commercial ${money(com)}. Running costs −${money(run)}. Average crowd ${O.homeGames?Math.round(O.attTot/O.homeGames).toLocaleString():"—"} of ${O.cap.toLocaleString()}.`);
  O.attTot = 0; O.homeGames = 0;
  if (O.build){ O.build.left--; if (O.build.left <= 0){ O.cap += O.build.add; news("good", "New stand open", `Capacity is now ${O.cap.toLocaleString()}.`); O.build = null; } }
  O.inv = Math.random() < .55 ? {id:newPid(), n:pick(["Atlas Capital","Harbour Sports Group","Northgate Holdings","Pinnacle Ventures","Blue Ridge Partners"]), cash:roundTM(T.ceil*(.4 + Math.random()*.6)), stake:pick([10,15,20,25]), demand:pick(["promotion or a top-half finish","a new stand within two seasons","no more than one ticket price rise"])} : null;
}
function ownerAutoTransfers(){
  if (S.mode!=="owner") return; ownerInit();
  let budget = Math.max(0, S.balance) * S.own.budgetPct/100; const bought = [];
  for (let i=0;i<3;i++){
    const xi = pickXI(S.squad, S.tactics.form, S.pins); const weak = xi.filter(x=>x.p).sort((a,b)=>effOvr(a.p,a.slot)-effOvr(b.p,b.slot))[0]; if (!weak) break;
    const cand = (S.market||[]).filter(p=>p.pos===weak.slot && p.ovr > weak.p.ovr + 2 && (p.ask||0) <= budget && Math.random() < p.interest).sort((a,b)=>b.ovr-a.ovr)[0];
    if (!cand) continue; const wage = roundWage(wageOf(cand.val, tierOf(S.club)));
    if (wageBill() + wage > S.budget.wageCap*1.08) continue;
    S.balance -= cand.ask; budget -= cand.ask; S.squad.push({...cand, wage, yrs:3, morale:70, from:undefined, ask:undefined, interest:undefined, scoutErr:undefined, apps:0, g:0, a:0, rt:0}); S.market = S.market.filter(x=>x.id!==cand.id); bought.push(`${cand.n} (${cand.pos}, ${cand.ovr}) for ${cand.ask?money(cand.ask):"free"}`);
  }
  if (bought.length) news("good", `${S.coach.name} signs ${bought.length}`, bought.join(". ") + ".");
  syncStrength();
}
function businessPanel(){
  ownerInit(); const O = S.own, T = TIERS[tierOf(S.club)], lvl = T.level || 2, pr = (BASE_PRICE[lvl]||25)*TICKET[O.ticket].m;
  const builds = [[2000, .25, 1],[5000, .6, 1],[10000, 1.25, 2]];
  const log = O.log.slice(-8);
  return `<section class="panel"><h2>Business</h2>
    <div class="kv"><div><span class="label">Balance</span><div class="v ${S.balance<0?"down-t":""}">${money(Math.round(S.balance))}</div></div><div><span class="label">Wage bill</span><div class="v">${wageTxt(wageBill())}</div></div><div><span class="label">Capacity</span><div class="v">${O.cap.toLocaleString()}</div></div><div><span class="label">Fans</span><div class="v">${Math.round(S.fans??60)}</div></div></div>
    <h3>Ticket prices · £${pr.toFixed(0)} a seat</h3><div class="chips">${Object.entries(TICKET).map(([k,t])=>`<button class="chip ${O.ticket===k?"on":""}" type="button" data-act="ticket" data-k="${k}">${t.n}</button>`).join("")}</div>
    <h3>Transfer budget for your manager · ${O.budgetPct}% of the balance</h3><div class="chips">${[0,30,60,90].map(v=>`<button class="chip ${O.budgetPct===v?"on":""}" type="button" data-act="ownbud" data-k="${v}">${v}%</button>`).join("")}</div>
    <h3>Stadium</h3>${O.build?`<p class="hint">Building +${O.build.add.toLocaleString()} seats. Opens in ${O.build.left} season${O.build.left>1?"s":""}.</p>`:`<div class="col" style="gap:6px">${builds.map(([add, c, yrs])=>{ const cost = roundTM(T.ceil*c); return `<div class="offerrow"><span>+${add.toLocaleString()} seats · ${money(cost)} · ready in ${yrs} season${yrs>1?"s":""}</span><button class="btn small" type="button" data-act="build" data-k="${add}:${c}:${yrs}">Build</button></div>`; }).join("")}</div>`}
    ${O.inv?`<h3>Investment offer</h3><div class="offerrow"><span><b>${esc(O.inv.n)}</b> offer ${money(O.inv.cash)} for ${O.inv.stake}% of the club. They want ${esc(O.inv.demand)}.</span><span class="row"><button class="btn small primary" type="button" data-act="inv-yes">Accept</button><button class="btn small" type="button" data-act="inv-no">Decline</button></span></div>`:""}
    ${O.invTaken.length?`<p class="hint">Investors on board: ${O.invTaken.map(i=>`${esc(i.n)} (${i.stake}%)`).join(", ")}. You own ${100 - O.invTaken.reduce((s,i)=>s+i.stake,0)}%.</p>`:""}
    ${log.length?`<h3>Balance by season</h3>${balanceChart(log)}`:""}
  </section>`;
}
function balanceChart(log){ const w = 320, h = 90, vals = log.map(x=>x.bal), mn = Math.min(0, ...vals), mx = Math.max(1, ...vals), bw = (w-20)/vals.length, y = v => h-14 - (v-mn)/(mx-mn)*(h-24);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="Balance by season">${vals.map((v,i)=>`<rect x="${10+i*bw+3}" y="${Math.min(y(v), y(0))}" width="${bw-6}" height="${Math.max(2, Math.abs(y(v)-y(0)))}" rx="3" fill="${v<0?"var(--down)":"var(--accent)"}"/><text x="${10+i*bw+bw/2}" y="${h-2}" font-size="9" text-anchor="middle" fill="currentColor">${esc(log[i].s.slice(2))}</text>`).join("")}<line x1="8" x2="${w-8}" y1="${y(0)}" y2="${y(0)}" stroke="currentColor" stroke-opacity=".3"/></svg>`; }

/* ================= EUROPE: two-legged knockout ties ================= */
function euroLegs(){ // split European knockout rounds (except the final) into two legs
  if (!S.cal) return;
  const out = [];
  S.cal.forEach(ev=>{ if (ev.type==="cup" && ev.eu && !/League phase/.test(ev.round) && ev.round!=="Final" && !ev.leg){ out.push({...ev, leg:1}); out.push({...ev, leg:2, frac:ev.frac+.01}); } else out.push(ev); });
  S.cal = out;
}

/* ================= WORLD: transfers between other clubs ================= */
function worldTransfers(label){
  const big = ALLKEYS.filter(k=>TIERS[k].level===1), moves = [];
  for (let i=0;i<4;i++){ const kb = pick(big), buyer = pick(S.world.tiers[kb]||[]), ks = pick(ALLKEYS), seller = pick(S.world.tiers[ks]||[]); if (!buyer || !seller || buyer===seller || buyer===S.club || seller===S.club) continue;
    const nm = genName(TIERS[ks].country).n, fee = roundTM(TIERS[kb].ceil*(.15 + Math.random()*.6)); moves.push(`${nm}: ${seller} to ${buyer}, ${money(fee)}`);
    S.world.str[buyer] = clamp((S.world.str[buyer]||70) + .5, 30, 95); S.world.str[seller] = clamp((S.world.str[seller]||70) - .35, 30, 95); }
  if (moves.length) news("club", `${label}: around the market`, moves.join(". ") + ".");
}

/* ================= EVENTS ================= */
document.addEventListener("click", e=>{
  const b = e.target.closest("[data-act]"); if (!b) return; const a = b.dataset.act, k = b.dataset.k;
  if (a==="pnp") passAndPlay().then(()=>render());
  else if (a==="duel-play") duelPlay();
  else if (a==="duel-leave"){ try{ DUEL.room && DUEL.room.leave(); }catch(err){} DUEL.room = null; DUEL.code = ""; render(); }
  else if (a==="press") answerPresser(k);
  else if (!S) return;
  else if (a==="agent"){ S.agent = k; S.sp.offers = genSponsorOffers(); while (S.sp.deals.length > AGENTS[k].slots) S.sp.deals.pop(); save(); flash = `${AGENTS[k].n}${k==="none"?"":" hired"}. New sponsor offers are in.`; render(); }
  else if (a==="sp-sign"){ const o = S.sp.offers.find(x=>x.id===k); if (!o || S.sp.deals.length >= AGENTS[S.agent].slots) return; S.sp.deals.push({...o, left:2}); S.sp.offers = S.sp.offers.filter(x=>x.id!==k); if (o.type==="Boots"){ const locked = BOOTS.map(x=>x[0]).filter(c=>!S.kit.unlocked.includes(c)); S.kit.unlocked.push(...locked.slice(0, 3)); } feedPush(`${S.player.name} signs with ${o.brand}. Big moves off the pitch too.`, 1); save(); flash = `Signed with ${o.brand}.`; render(); }
  else if (a==="boot"){ S.kit.boot = k; save(); render(); }
  else if (a==="sleeves"){ S.kit.sleeves = k; save(); render(); }
  else if (a==="setp"){ S.setp.corners = k; save(); render(); }
  else if (a==="ticket"){ ownerInit(); S.own.ticket = k; save(); render(); }
  else if (a==="ownbud"){ ownerInit(); S.own.budgetPct = +k; save(); render(); }
  else if (a==="build"){ ownerInit(); const [add, c, yrs] = k.split(":").map(Number), cost = roundTM(TIERS[tierOf(S.club)].ceil*c); if (S.balance < cost*.5){ flash = `You need at least ${money(cost*.5)} in the bank to start that.`; render(); return; } S.balance -= cost; S.own.build = {add, left:yrs}; news("club", "Stadium works begin", `+${add.toLocaleString()} seats, ${money(cost)}.`); save(); render(); }
  else if (a==="inv-yes"){ const I = S.own.inv; if (!I) return; if (S.own.invTaken.reduce((s,i)=>s+i.stake,0) + I.stake > 49){ flash = "You'd lose control of the club. Decline it."; render(); return; } S.balance += I.cash; S.own.invTaken.push(I); S.own.inv = null; news("good", `${I.n} invest`, `${money(I.cash)} for ${I.stake}%.`); save(); render(); }
  else if (a==="inv-no"){ S.own.inv = null; save(); render(); }
});
document.addEventListener("submit", e=>{ if (e.target.id==="duelForm"){ e.preventDefault(); duelJoin(document.getElementById("duelCode").value); } });
