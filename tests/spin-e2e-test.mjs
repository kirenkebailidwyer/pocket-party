// Full Cash or Spin end-to-end, mobile + TV, real server + real UI clicks.
// Server on :3100 with fresh build. No screenshots (Kiren: none this time).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:3100";
let passed=0, failed=0;
const check=(n,ok,d="")=>{ if(ok){passed++;console.log("PASS",n);}else{failed++;console.log("FAIL",n,d);} };
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
async function api(body){ const res=await fetch(`${BASE}/api/rooms`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}); const d=await res.json().catch(()=>({})); if(!res.ok) throw new Error(`${body.action} ${res.status} ${JSON.stringify(d)}`); return d; }
const SETTINGS={goal:5000,rounds:30,rentInJail:true,floor:-500,sellToSurvive:false,partyChest:false,chestInstead:"gone",chat:true,god:false,spinCash:true,spinEveryRound:true};
const browser=await chromium.launch();

async function setup(tv){
  const screen=crypto.randomUUID(), p1=crypto.randomUUID(), p2=crypto.randomUUID();
  let code, host;
  if(tv){ const c=await api({action:"create",tv:true,playerId:screen}); code=c.room.code; host=screen;
    await api({action:"join",code,name:"Kiren",playerId:p1}); await api({action:"join",code,name:"Sofia",playerId:p2});
  } else { const c=await api({action:"create",name:"Kiren",playerId:p1}); code=c.room.code; host=p1;
    await api({action:"join",code,name:"Sofia",playerId:p2}); }
  await api({action:"act",code,playerId:host,command:{type:"settings",...SETTINGS}});
  await api({action:"act",code,playerId:host,command:{type:"start"}});
  async function page(id,name,viewport,isTv=false){
    const pg=await browser.newPage({viewport});
    await pg.addInitScript(({id,code,name,isTv})=>{ sessionStorage.setItem("pp-player",id); sessionStorage.setItem(`pp-room-${code}`,name); if(isTv)sessionStorage.setItem(`pp-tv-${code}`,"1"); },{id,code,name,isTv});
    await pg.goto(`${BASE}?room=${code}`,{waitUntil:"networkidle"}); await sleep(700); return pg;
  }
  const pages={};
  if(tv) pages.board=await page(screen,"TV",{width:1280,height:720},true);
  pages[p1]=await page(p1,"Kiren",{width:390,height:844});
  pages[p2]=await page(p2,"Sofia",{width:390,height:844});
  if(!tv) pages.board=null; // actor page is the board
  return {code,p1,p2,pages,tv};
}
const poll=async(env)=> (await api({action:"poll",code:env.code,playerId:env.p1})).room.table;
async function clickIf(page,testid,timeout=6000){
  const loc=page.locator(`[data-testid="${testid}"]`).first();
  try{ await loc.waitFor({state:"visible",timeout}); if(await loc.isEnabled()){ await loc.click(); return true; } }catch{}
  return false;
}
async function driveToChoice(env,label){
  for(let i=0;i<160;i++){
    const t=await poll(env); console.log(label,"drive",i,t.phase,t.spin?.stage??"",t.seats.map(x=>x.pos).join(","),"turn",t.turn);
    if(t.phase==="spin"&&t.spin?.stage==="choice") return t;
    if(t.phase==="spin"){ await sleep(600); continue; } // collect pause
    const cur=t.seats[t.turn]; const page=env.pages[cur.id];
    if(t.phase==="turn"){ const cmd=cur.jail>0?{type:"jailStay"}:{type:"roll"}; await api({action:"act",code:env.code,playerId:cur.id,command:cmd}).catch(async()=>{ await sleep(1600); }); }
    else if(t.phase==="buy"){ await api({action:"act",code:env.code,playerId:cur.id,command:{type:"pass"}}).catch(()=>{}); }
    else if(t.phase==="auction"){ const lander=t.auction?.landerId; if(!await clickIf(env.pages[lander],"auction-pass",5000)) await api({action:"act",code:env.code,playerId:lander,command:{type:"auctionPass"}}).catch(()=>{}); }
    else if(t.phase==="card"){ if(!await clickIf(page,"card-pass",5000)) await api({action:"act",code:env.code,playerId:cur.id,command:{type:"cardPass"}}).catch(()=>{}); }
    else if(t.phase==="chest"||t.phase==="chest-done"){ await sleep(1000); }
    else await sleep(600);
    await sleep(1600);
  }
  throw new Error(`${label}: never reached Cash or Spin choice`);
}
async function settleTurn(env,label,before){
  // After resume: may land on buy/auction/card/chest. Resolve pass-style,
  // then the turn must pass unless original roll held (6/double).
  for(let i=0;i<60;i++){
    const t=await poll(env);
    if(t.phase==="turn"){
      const otherJailed=before.otherJailed||t.seats.some((x,i)=>i!==before.turn&&x.jail>0);
      const expectSame=before.held||otherJailed;
      check(`${label}: turn ${before.held?"stays (6/double)":otherJailed?"returns only via Walkies skip":"passes (no reroll)"}`, expectSame? t.turn===before.turn : t.turn!==before.turn, `turn ${before.turn}->${t.turn} held=${before.held} otherJailed=${otherJailed}`);
      return t;
    }
    const cur=t.seats[t.turn]; const page=env.pages[cur.id];
    if(t.phase==="buy"){ if(!await clickIf(page,"pass",6000)) await api({action:"act",code:env.code,playerId:cur.id,command:{type:"pass"}}).catch(()=>{}); }
    else if(t.phase==="auction"){ const l=t.auction?.landerId; if(!await clickIf(env.pages[l],"auction-pass",5000)) await api({action:"act",code:env.code,playerId:l,command:{type:"auctionPass"}}).catch(()=>{}); }
    else if(t.phase==="card"){ if(!await clickIf(page,"card-pass",5000)) await api({action:"act",code:env.code,playerId:cur.id,command:{type:"cardPass"}}).catch(()=>{}); }
    else if(t.phase==="turn"&&cur.jail>0){ await api({action:"act",code:env.code,playerId:cur.id,command:{type:"jailStay"}}).catch(()=>{}); }
    else await sleep(700);
    await sleep(300);
  }
  check(`${label}: settles to turn`,false); return poll(env);
}
async function runPath(tv,path){
  const label=`${tv?"TV":"mobile"} ${path}`;
  const env=await setup(tv);
  const t0=await driveToChoice(env,label);
  const actorId=t0.spin.seatId, actor=env.pages[actorId];
  const board=env.tv?env.pages.board:actor;
  const before={turn:t0.turn,held:t0.held,dest:t0.spin.dest,remaining:t0.spin.remaining,cash:t0.seats.find(s=>s.id===actorId).cash,otherJailed:t0.seats.some((x,i)=>i!==t0.turn&&x.jail>0)};
  check(`${label}: offer at Go, remaining exact`,t0.seats.find(s=>s.id===actorId).pos===0&&before.remaining>=0);
  // Offer visible: spinner on board surface, buttons on actor phone
  await board.locator('[data-testid="spin-centre"][data-stage="choice"]').waitFor({state:"visible",timeout:30000}).catch(()=>{});
  check(`${label}: choice spinner on ${tv?"TV":"phone board"}`,await board.locator('[data-testid="spin-reel"]').count()===1);
  if(tv) check(`${label}: controller buttons only, no spinner`,await actor.locator('[data-testid="spin-reel"]').count()===0&&await actor.locator('[data-testid="spin-spin"]').count()===1);
  if(path==="cash"){
    check(`${label}: click CASH`,await clickIf(actor,"spin-cash",10000));
    await board.locator('[data-testid="spin-result"]').waitFor({state:"visible",timeout:30000}).catch(()=>{});
    check(`${label}: cash announcement`,await board.locator('[data-testid="spin-result"]').count()===1);
    const t1=await poll(env);
    check(`${label}: +£200 cash`,t1.seats.find(s=>s.id===actorId).cash===before.cash+200,`${before.cash}->${t1.seats.find(s=>s.id===actorId).cash}`);
  } else {
    check(`${label}: click SPIN`,await clickIf(actor,"spin-spin",10000));
    // Gold selector reel on board, then wheel + STOP
    let sawGold=false; for(let i=0;i<40;i++){ const t=await poll(env); if(t.spin?.stage==="gold"){sawGold=true;break;} if(t.spin?.stage==="wheel")break; await sleep(150); }
    check(`${label}: gold selector stage`,sawGold);
    await board.locator('[data-testid="spin-centre"][data-stage="wheel"]').waitFor({state:"visible",timeout:20000}).catch(()=>{});
    check(`${label}: wheel on board`,await board.locator(".spin-wheel").count()===1);
    check(`${label}: x2 symbols present`,await board.locator('[data-testid="symbol-doublerent"]').count()===1&&await board.locator('[data-testid="symbol-doublepaid"]').count()===1);
    // Fit: wheel + who text inside centre box
    const fit=await board.evaluate(()=>{ const c=document.querySelector('[data-testid="spin-centre"]')?.getBoundingClientRect(); const w=document.querySelector(".spin-wheel-wrap")?.getBoundingClientRect(); const who=document.querySelector(".spin-who")?.getBoundingClientRect(); if(!c||!w||!who)return null; return {c:{t:c.top,b:c.bottom,l:c.left,r:c.right},w:{t:w.top,b:w.bottom},who:{t:who.top,b:who.bottom}}; });
    check(`${label}: wheel+text fit in box`,!!fit&&fit.w.t>=fit.c.t-1&&fit.who.b<=fit.c.b+1&&fit.who.t>=fit.c.t,JSON.stringify(fit));
    const cashBeforeStop=(await poll(env)).seats.find(s=>s.id===actorId).cash;
    check(`${label}: click STOP`,await clickIf(actor,"spin-stop",10000));
    // Landing stage, then flash, then result — measure flash duration
    let sawLanding=false,flashAt=0,resultAt=0,cashDuringFlash=null;
    for(let i=0;i<160;i++){ const t=await poll(env); const st=t.spin?.stage;
      if(st==="landing")sawLanding=true;
      if(st==="flash"&&!flashAt){flashAt=Date.now();cashDuringFlash=t.seats.find(s=>s.id===actorId).cash;}
      if(st==="result"){resultAt=Date.now();break;}
      if(t.phase!=="spin")break;
      await sleep(120); }
    check(`${label}: arrow landing stage seen`,sawLanding);
    check(`${label}: section flash ~2.5s before announcement`,flashAt>0&&resultAt-flashAt>=2100&&resultAt-flashAt<=3600,`${resultAt-flashAt}ms`);
    await board.locator('[data-testid="spin-result"]').waitFor({state:"visible",timeout:30000}).catch(()=>{});
    check(`${label}: result announcement after flash`,await board.locator('[data-testid="spin-result"]').count()===1);
    // pick stage if free build / super
    for(let i=0;i<40;i++){ const t=await poll(env); if(t.spin?.stage==="pick"){ await clickIf(actor,`spin-pick-${(await poll(env)).spin? "" : ""}`,100).catch(()=>false);
        const btn=actor.locator('[data-testid^="spin-pick-"]').first(); if(await btn.count()) await btn.click().catch(()=>{});
        // mobile pick is board tiles; API fallback
        const t2=await poll(env); if(t2.spin?.stage==="pick"){ const {spinChoices}=await import("../src/shared/board.ts").catch(()=>({})); }
        break; } if(t.phase!=="spin")break; await sleep(400); }
  }
  // Resume: exact dest (unless walkies red) then turn settles
  let resumed=null;
  for(let i=0;i<80;i++){ const t=await poll(env); if(t.phase!=="spin"){resumed=t;break;} 
    if(t.spin?.stage==="pick"){ // choose via API using board logic mirror: first owned city
      const seat=t.seats.find(s=>s.id===actorId); const idx=t.lots.findIndex((l,i)=>l.owner===actorId);
      if(idx>=0) await api({action:"act",code:env.code,playerId:actorId,command:{type:"spinPick",space:idx}}).catch(()=>{}); }
    await sleep(400); }
  check(`${label}: resumes from Go (no auto-roll phase)`,!!resumed);
  if(resumed){ const pos=resumed.seats.find(s=>s.id===actorId).pos;
    check(`${label}: exact remaining dest or Walkies`,pos===before.dest||pos===16,`pos=${pos} dest=${before.dest} remaining=${before.remaining}`);
    const lastMove=resumed.moves?.at(-1);
    if(pos===before.dest&&before.remaining>0) check(`${label}: resume move flagged, die=remaining`,lastMove?.resume===true&&lastMove?.die===before.remaining,JSON.stringify(lastMove));
  }
  await settleTurn(env,label,before);
  for(const pg of Object.values(env.pages)) if(pg) await pg.close().catch(()=>{});
}
await runPath(false,"cash");
await runPath(false,"spin");
await runPath(true,"cash");
await runPath(true,"spin");
await browser.close();
console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed?1:0);
