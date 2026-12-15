// Older smart-TV browser compat: boot with modern APIs removed and
// container-query units unsupported (CSS rewritten cqw->invalid).
// Run: PORT=3100 npm start, then node tests/tv-browser-compat-test.mjs
import { chromium } from "playwright";
let passed=0, failed=0;
const check=(n,ok,d="")=>{ if(ok){passed++;console.log("PASS",n);}else{failed++;console.log("FAIL",n,d);} };
const BASE="http://127.0.0.1:3100";
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const api=async(body)=>(await fetch(`${BASE}/api/rooms`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)})).json();
const browser=await chromium.launch();
async function oldPage(viewport){
  const page=await browser.newPage({viewport});
  page.on("pageerror",e=>console.log("PAGEERROR",e.message));
  await page.addInitScript(()=>{
    try{ delete Crypto.prototype.randomUUID; }catch(e){}
    try{ Object.defineProperty(window,"structuredClone",{value:undefined}); }catch(e){}
    delete Array.prototype.at; delete String.prototype.at;
    delete String.prototype.replaceAll; delete Array.prototype.flatMap;
    delete Object.fromEntries; delete Promise.allSettled;
    try{ Object.defineProperty(window,"ResizeObserver",{value:undefined}); }catch(e){}
    try{ Object.defineProperty(window,"queueMicrotask",{value:undefined}); }catch(e){}
  });
  await page.route("**/*.css", async(route)=>{
    const res=await route.fetch(); let css=await res.text();
    css=css.replace(/aspect-ratio\s*:[^;}]+;?/g,"").replace(/cqw/g,"cqx").replace(/cqh/g,"cqy").replace(/dvh/g,"dvx").replace(/svh/g,"svx");
    await route.fulfill({response:res, body:css});
  });
  return page;
}
// 1. Home/menu boots (this is what was blank blue on the Hisense)
const home=await oldPage({width:1280,height:720});
await home.goto(BASE,{waitUntil:"networkidle"});
await sleep(800);
const homeText=await home.evaluate(()=>document.body.innerText);
check("menu boots without modern APIs", /TV MODE/.test(homeText), homeText.slice(0,200));
check("boot placeholder replaced", await home.evaluate(()=>!document.getElementById("pp-boot")));
await home.screenshot({path:"/home/hatch/workspace/monoparty-tvcompat-home.png"});
// 2. TV lobby + in-game with cqw unsupported (vw fallbacks)
const SCREEN=crypto.randomUUID(),P1=crypto.randomUUID(),P2=crypto.randomUUID();
const created=await api({action:"create",playerId:SCREEN,tv:true}); const code=created.room.code;
await api({action:"join",code,name:"Kiren",playerId:P1});
await api({action:"join",code,name:"Sofia",playerId:P2});
const tv=await oldPage({width:1280,height:720});
await tv.goto(BASE,{waitUntil:"domcontentloaded"});
await tv.evaluate(([c,i])=>{sessionStorage.setItem("pp-player",i);sessionStorage.setItem(`pp-room-${c}`,"TV");sessionStorage.setItem(`pp-tv-${c}`,"1");},[code,SCREEN]);
await tv.goto(`${BASE}/?room=${code}`,{waitUntil:"networkidle"}); await sleep(1000);
const lobbyText=await tv.evaluate(()=>document.body.innerText);
check("TV lobby renders", lobbyText.includes(code), lobbyText.slice(0,200));
await tv.screenshot({path:"/home/hatch/workspace/monoparty-tvcompat-lobby.png"});
await api({action:"act",code,playerId:SCREEN,command:{type:"start"}});
await sleep(1800);
const m=await tv.evaluate(()=>{
  const r=s=>{const el=document.querySelector(s);if(!el)return null;const b=el.getBoundingClientRect();return{x:Math.round(b.x),w:Math.round(b.width),h:Math.round(b.height),right:Math.round(b.right)};};
  return {left:r(".tv-rail-l"),right:r(".tv-rail-r"),board:r('[data-testid="board"]'),clock:getComputedStyle(document.querySelector(".tv-clock")).fontSize,text:document.body.innerText.slice(0,160)};
});
console.log(JSON.stringify(m));
check("UI C rails render without cqw", !!m.left && Math.abs(m.left.w-301)<=2 && Math.abs(m.right.w-250)<=2, JSON.stringify(m));
check("board 662px without cqw/aspect-ratio reliance", !!m.board && Math.abs(m.board.w-662)<=4 && Math.abs(m.board.h-662)<=4, JSON.stringify(m.board));
check("rail text sized via vw fallback", parseFloat(m.clock)>40, m.clock);
await tv.screenshot({path:"/home/hatch/workspace/monoparty-tvcompat-ingame.png"});
// 3. Phone unchanged size sanity
const phone=await browser.newPage({viewport:{width:390,height:844}});
await phone.goto(BASE,{waitUntil:"networkidle"}); await sleep(600);
check("phone menu boots", /TV MODE/.test(await phone.evaluate(()=>document.body.innerText)));
await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed?1:0);
