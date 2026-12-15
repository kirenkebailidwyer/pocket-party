// Five TV fixes: square board, colour card stacks, feed move,
// SFX on old TV browser, controller never scrolls.
// Run: PORT=3100 npm start, then node tests/tv-five-fixes-test.mjs
import { chromium } from "playwright";
let passed=0,failed=0;
const check=(n,ok,d="")=>{if(ok){passed++;console.log("PASS",n);}else{failed++;console.log("FAIL",n,d);}};
const BASE="http://127.0.0.1:3100";
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const api=async(body)=>(await fetch(`${BASE}/api/rooms`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)})).json();
const SCREEN=crypto.randomUUID(),P1=crypto.randomUUID(),P2=crypto.randomUUID();
const created=await api({action:"create",playerId:SCREEN,tv:true});const code=created.room.code;
await api({action:"join",code,name:"Kiren",playerId:P1});
await api({action:"join",code,name:"Sofia",playerId:P2});
await api({action:"act",code,playerId:SCREEN,command:{type:"settings",goal:7000,rounds:30,rentInJail:true,floor:-1000,sellToSurvive:false,partyChest:true,chestInstead:"fortune",chat:true,god:true,twoDice:false}});
await api({action:"act",code,playerId:SCREEN,command:{type:"start"}});
await sleep(400);
const poll=async()=>(await api({action:"poll",code,playerId:SCREEN})).room;
const act=async(id,command)=>api({action:"act",code,playerId:id,command});
// Kiren buys across colours incl. full green set + shops; Sofia pays tax.
const targets=[1,3,4,6,5,13,9];
for(let step=0;step<80;step++){
  const room=await poll(),t=room.table,cur=t.seats[t.turn];
  if(!targets.length && t.phase==="turn") break;
  if(t.phase==="buy"){
    await act(cur.id,{type:cur.id===P1?"buy":"pass"});
  }else if(t.phase==="turn"){
    if(cur.id===P1) await act(cur.id,{type:"godMove",space:targets.shift()});
    else await act(cur.id,{type:"godMove",space:10});
  }else if(t.phase==="chest"||t.phase==="chest-done"){
    await act(cur.id,{type:"chestNext"}).catch(()=>{});
  }else{
    await act(cur.id,{type:"pass"}).catch(()=>{});
  }
  await sleep(650);
}
let room=await poll();
console.log("setup phase",room.table.phase,"owned",room.table.lots.filter(l=>l.owner===P1).length,"log",room.table.log.length,JSON.stringify(room.table.seats.map(x=>[x.name,x.cash,x.pos])),JSON.stringify(room.table.log.slice(-5)));
check("setup bought many properties",room.table.lots.filter(l=>l.owner===P1).length>=6);

const browser=await chromium.launch();
const errors=[];const watch=p=>{p.on("pageerror",e=>errors.push(e.message));p.on("console",m=>{if(m.type()==="error")errors.push(m.text());});};
async function attach(page,id,tvMode=false){
  await page.goto(BASE,{waitUntil:"domcontentloaded"});
  await page.evaluate(([c,i,t])=>{sessionStorage.setItem("pp-player",i);sessionStorage.setItem(`pp-room-${c}`,t?"TV":"Kiren");if(t)sessionStorage.setItem(`pp-tv-${c}`,"1");},[code,id,tvMode]);
  await page.goto(`${BASE}/?room=${code}`,{waitUntil:"networkidle"});
}
// TV with old-browser audio: context suspended forever, promise-less
// resume; record every <audio> play() so SFX fallback is observable.
const tv=await browser.newPage({viewport:{width:1280,height:720}});
watch(tv);
await tv.addInitScript(()=>{
  window.__plays=[];
  const origPlay=HTMLAudioElement.prototype.play;
  HTMLAudioElement.prototype.play=function(){window.__plays.push(this.src);return origPlay.call(this).catch(()=>{});};
  class FakeCtx{
    constructor(){this.state="suspended";this.currentTime=0;this.destination={};}
    resume(){return undefined;}
    createOscillator(){return{type:"sine",frequency:{setValueAtTime(){}},connect(){},start(){},stop(){}};}
    createGain(){return{gain:{value:0,setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}};}
    decodeAudioData(data,ok,err){if(err)err(new Error("no decode"));}
  }
  window.AudioContext=FakeCtx;window.webkitAudioContext=FakeCtx;
});
await attach(tv,SCREEN,true);
await tv.locator('[data-testid="tv-c"]').waitFor({timeout:8000}).catch(()=>null);
await sleep(1500);
let m=await tv.evaluate(()=>{
  const r=s=>{const el=document.querySelector(s);if(!el)return null;const b=el.getBoundingClientRect();return{x:Math.round(b.x),w:Math.round(b.width),h:Math.round(b.height),right:Math.round(b.right),bottom:Math.round(b.bottom)};};
  const cell=document.querySelector(".cell");const cb=cell?cell.getBoundingClientRect():null;
  const feed=[...document.querySelectorAll('[data-testid="tv-feed"] li')];
  return{board:r('[data-testid="board"]'),left:r(".tv-rail-l"),right:r(".tv-rail-r"),
    cell:cb?{w:cb.width,h:cb.height}:null,feedCount:feed.length,
    feedBottom:feed.length?Math.round(feed[feed.length-1].getBoundingClientRect().bottom):0,
    roomTop:Math.round(document.querySelector(".tv-roomblock").getBoundingClientRect().top),
    plays:window.__plays};
});
console.log(JSON.stringify(m));
check("1 board square 720p",Math.abs(m.board.w-m.board.h)<=2&&Math.abs(m.board.w-662)<=4,JSON.stringify(m.board));
check("1 tile aspect ~1",m.cell&&Math.abs(m.cell.w/m.cell.h-1)<0.03,JSON.stringify(m.cell));
check("3 TV feed more lines (>=7)",m.feedCount>=7,String(m.feedCount));
check("3 TV feed no overlap room block",m.feedBottom<=m.roomTop+2,`${m.feedBottom} vs ${m.roomTop}`);
await tv.screenshot({path:"/home/hatch/workspace/monoparty-tv-five-board-feed.png"});
await tv.setViewportSize({width:1920,height:1080});await sleep(800);
m=await tv.evaluate(()=>{const b=document.querySelector('[data-testid="board"]').getBoundingClientRect();const c=document.querySelector(".cell").getBoundingClientRect();return{w:Math.round(b.width),h:Math.round(b.height),cell:{w:c.width,h:c.height}};});
check("1 board square 1080p",Math.abs(m.w-m.h)<=2&&Math.abs(m.w-994)<=4,JSON.stringify(m));
await tv.setViewportSize({width:1280,height:720});await sleep(500);

// Trigger a buy/rent log line so TV SFX fires with suspended context.
room=await poll();
for(let step=0;step<20;step++){
  const t=room.table,cur=t.seats[t.turn];
  if(t.phase==="buy") await act(cur.id,{type:"pass"});
  else if(t.phase==="turn") await act(cur.id,{type:"godMove",space:cur.id===P2?1:10});
  await sleep(700);room=await poll();
  const plays=await tv.evaluate(()=>window.__plays);
  if(plays.some(u=>String(u).startsWith("blob:")))break;
}
const plays=await tv.evaluate(()=>window.__plays);
console.log("plays",plays);
check("4 SFX fallback plays via audio element (suspended ctx)",plays.some(u=>String(u).startsWith("blob:")),JSON.stringify(plays));

// Phone controller
const phone=await browser.newPage({viewport:{width:390,height:844}});
watch(phone);await attach(phone,P1);
await phone.locator('[data-testid="controller"]').waitFor({timeout:8000}).catch(()=>null);
await sleep(1200);
async function scrollMetrics(page){
  return page.evaluate(()=>{
    const els=[document.documentElement,document.body,document.querySelector(".stage"),document.querySelector(".tv-ctrl"),document.querySelector(".ctrl-main")].filter(Boolean);
    return els.map(el=>({cls:el.className||el.tagName,sh:el.scrollHeight,ch:el.clientHeight,sw:el.scrollWidth,cw:el.clientWidth,overflowY:getComputedStyle(el).overflowY}));
  });
}
async function checkNoScroll(label){
  const ms=await scrollMetrics(phone);
  const bad=ms.filter(x=>x.sh>x.ch+1||x.sw>x.cw+1);
  check(`5 no scroll ${label}`,bad.length===0,JSON.stringify(ms));
  return ms;
}
check("3 no feed on controller",(await phone.locator('[data-testid="ctrl-feed"]').count())===0);
const stacks=await phone.evaluate(()=>[...document.querySelectorAll(".ctrl-stack")].map(el=>({id:el.dataset.testid,count:el.dataset.count,cls:el.className})));
console.log("stacks",stacks);
check("2 colour stacks present",stacks.length>=4,JSON.stringify(stacks));
check("2 green stack count 2 full set",stacks.some(s=>s.id==="card-stack-green"&&s.count==="2"&&/is-full-set/.test(s.cls)),JSON.stringify(stacks));
check("2 shops stack grouped",stacks.some(s=>s.id==="card-stack-shops"&&Number(s.count)>=2),JSON.stringify(stacks));
await checkNoScroll("844 turn");
await phone.screenshot({path:"/home/hatch/workspace/monoparty-tv-five-controller-stacks.png"});
// Expand green stack
await phone.locator('[data-testid="card-stack-green"]').click();await sleep(500);
check("2 stack expands",await phone.locator('[data-testid="stack-expanded-green"]').count()===1);
check("2 expanded shows both cards",(await phone.locator('[data-testid="stack-expanded-green"] .is-expanded-card').count())===2);
await checkNoScroll("844 expanded");
await phone.screenshot({path:"/home/hatch/workspace/monoparty-tv-five-controller-expanded.png"});
// Open a card from expanded stack
await phone.locator('[data-testid="stack-expanded-green"] .is-expanded-card').first().click();await sleep(600);
check("2 card opens deed sheet",await phone.locator('[data-testid="deed-sheet"]').count()===1);
await checkNoScroll("844 deed sheet");
await phone.locator('[data-testid="deed-put-back"]').click();await sleep(400);
// Short heights
for(const h of [684,660]){
  await phone.setViewportSize({width:390,height:h});await sleep(600);
  await checkNoScroll(`${h}`);
  const roll=await phone.evaluate(()=>{const el=document.querySelector('[data-testid="roll"]');if(!el)return null;const b=el.getBoundingClientRect();return{w:Math.round(b.width),h:Math.round(b.height),bottom:Math.round(b.bottom)};});
  check(`5 roll usable ${h}`,!!roll&&roll.w>=120&&roll.bottom<=h,JSON.stringify(roll));
}
await phone.screenshot({path:"/home/hatch/workspace/monoparty-tv-five-controller-660.png"});
await phone.setViewportSize({width:390,height:844});await sleep(400);
// Auction state no-scroll: move current player to Auction via god
room=await poll();
for(let step=0;step<24&&room.table.phase!=="auction";step++){
  const t=room.table,cur=t.seats[t.turn];
  if(t.phase==="buy")await act(cur.id,{type:"pass"});
  else if(t.phase==="turn")await act(cur.id,{type:"godMove",space:24});
  else if(t.phase==="chest-done")await act(cur.id,{type:"chestNext"});
  await sleep(600);room=await poll();
}
console.log("auction phase",room.table.phase);
await sleep(1500);
if(room.table.phase==="auction"){
  await checkNoScroll("844 auction");
  await phone.setViewportSize({width:390,height:660});await sleep(600);
  await checkNoScroll("660 auction");
  await phone.screenshot({path:"/home/hatch/workspace/monoparty-tv-five-controller-auction-660.png"});
}else{
  check("auction reached for no-scroll check",false,room.table.phase);
}
const realErrors=errors.filter(e=>!/vibrate/.test(e));
check("console clean",realErrors.length===0,realErrors.join(" | "));
await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed?1:0);
