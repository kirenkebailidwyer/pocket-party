// Cash or Spin bug fixes: turn flow, landing/flash timing, gold reel parity.
// node --experimental-strip-types tests/spin-bugs-test.mjs
import { readFileSync } from "node:fs";
import { emptyTable, addSeat, apply, tick, goldReel, chestReel, CHEST_SPIN_MS, CHEST_PRIZE_HOLD_MS, SPIN_GOLD_MS, SPIN_LAND_MS, SPIN_FLASH_MS } from "../src/shared/board.ts";
let passed=0, failed=0;
const check=(n,ok,d="")=>{ if(ok){passed++;console.log("PASS",n);}else{failed++;console.log("FAIL",n,d);} };
let clock=1_700_000_000_000; const now=()=>(clock+=1000);
function game(){ const t=emptyTable("a","Kiren",clock); addSeat(t,"b","Sofia",clock); t.phase="turn"; t.turn=0; t.lap=9; t.settings.goal=99999; t.seats.forEach(s=>s.cash=1000); return t; }
function rollTo(t,pos,dice){ t.seats[0].pos=pos; const q=[...dice]; apply(t,"a",{type:"roll"},now(),()=>0,()=>q.shift()); }
function throughSpin(t,sectionRoll=0.1){ apply(t,"a",{type:"spinSpin"},now(),()=>0); tick(t,clock+SPIN_GOLD_MS+100,[]); clock+=SPIN_GOLD_MS+100;
  apply(t,"a",{type:"spinStop"},now(),()=>sectionRoll); const stopAt=clock;
  tick(t,stopAt+SPIN_LAND_MS-1,[]); const stillLanding=t.spin?.stage;
  tick(t,stopAt+SPIN_LAND_MS,[]); const flashStage=t.spin?.stage; const cashAtFlash=t.seats[0].cash;
  tick(t,stopAt+SPIN_LAND_MS+SPIN_FLASH_MS-1,[]); const stillFlash=t.spin?.stage;
  tick(t,stopAt+SPIN_LAND_MS+SPIN_FLASH_MS,[]); clock=stopAt+SPIN_LAND_MS+SPIN_FLASH_MS;
  return {stillLanding,flashStage,cashAtFlash,stillFlash}; }
function finishResult(t){ tick(t,clock+3100,[]); clock+=3100; }
// Non-6 spin: exact remaining, no reroll, next player
{ const t=game(); rollTo(t,29,[4]); check("offer at Go remaining1",t.spin.stage==="choice"&&t.spin.remaining===1&&t.spin.dest===1);
  const r=throughSpin(t); check("arrow landing then flash stages",r.stillLanding==="landing"&&r.flashStage==="flash"&&r.stillFlash==="flash",JSON.stringify(r));
  check("result not applied during flash",r.cashAtFlash===1000);
  check("result applied after 2.5s flash",t.spin.stage==="result"&&t.seats[0].cash===1350);
  finishResult(t); check("exact remaining to Brixton buy, resume move",t.seats[0].pos===1&&t.phase==="buy"&&t.moves.at(-1).resume===true&&t.moves.at(-1).die===1,`${t.seats[0].pos} ${t.phase}`);
  apply(t,"a",{type:"pass"},now(),()=>0); check("non-6: turn passes, no reroll",t.turn===1&&t.held===false); }
// Cash path non-6
{ const t=game(); rollTo(t,29,[4]); apply(t,"a",{type:"spinCash"},now(),()=>0); finishResult(t);
  check("cash exact remaining",t.seats[0].cash===1200&&t.seats[0].pos===1&&t.phase==="buy");
  apply(t,"a",{type:"pass"},now(),()=>0); check("cash non-6 turn passes",t.turn===1&&!t.held); }
// 6 = roll again only
{ const t=game(); rollTo(t,27,[6]); apply(t,"a",{type:"spinCash"},now(),()=>0); finishResult(t);
  check("6 exact remaining dest1",t.seats[0].pos===1&&t.phase==="buy");
  apply(t,"a",{type:"pass"},now(),()=>0); check("6: same player rolls again",t.turn===0&&t.held===true&&t.locked===false); }
// Two dice double / non-double
{ const t=game(); t.settings.twoDice=true; rollTo(t,29,[3,3]); apply(t,"a",{type:"spinCash"},now(),()=>0); finishResult(t);
  check("double exact remaining dest3",t.seats[0].pos===3&&t.phase==="buy",`${t.seats[0].pos} ${t.phase}`);
  apply(t,"a",{type:"pass"},now(),()=>0); check("double: same player rolls again",t.turn===0&&t.held===true);
  const u=game(); u.settings.twoDice=true; rollTo(u,28,[2,3]); throughSpin(u); finishResult(u);
  check("non-double exact remaining dest1",u.seats[0].pos===1&&u.phase==="buy");
  apply(u,"a",{type:"pass"},now(),()=>0); check("non-double turn passes",u.turn===1&&!u.held); }
// Walkies red cancels remaining, no resume move
{ const t=game(); rollTo(t,29,[4]); throughSpin(t,0.5); const movesBefore=t.moves.length; finishResult(t);
  check("walkies cancels remaining",t.seats[0].pos===16&&t.seats[0].jail===3&&t.moves.length===movesBefore&&t.turn===0&&t.seats[0].justJailed); }
// Timeout cannot skip landing/flash
{ const t=game(); rollTo(t,29,[4]); apply(t,"a",{type:"spinSpin"},now(),()=>0); tick(t,clock+3100,[]); clock+=3100;
  apply(t,"a",{type:"spinStop"},now(),()=>0.1); tick(t,clock+99999,[]); clock+=99999;
  check("timeout only advances landing->flash",t.spin?.stage==="flash"&&t.seats[0].cash===1000,t.spin?.stage);
  tick(t,clock+99999,[]); clock+=99999; check("then flash->result applied",t.spin?.stage==="result"&&t.seats[0].cash===1350); }
// Gold reel parity with Party Chest
{ check("gold duration = chest spin+hold",SPIN_GOLD_MS===CHEST_SPIN_MS+CHEST_PRIZE_HOLD_MS);
  check("gold reel lands on prize at chest spin time",goldReel(CHEST_SPIN_MS,2).done&&goldReel(CHEST_SPIN_MS,2).value===2&&!goldReel(CHEST_SPIN_MS-1,2).done);
  let mono=true,last=-1; for(let ms=0;ms<=CHEST_SPIN_MS;ms+=100){const r=goldReel(ms,4); if(r.step<last)mono=false; last=r.step;}
  check("gold reel steps monotonic slowing (cubic ease)",mono&&goldReel(1100,0).step>goldReel(2200,0).step/2);
  check("chest reel unchanged",chestReel(CHEST_SPIN_MS,150).done&&chestReel(CHEST_SPIN_MS,150).value===150); }
// Source parity: sounds, symbols, no tumble on resume, flash CSS
{ const spin=readFileSync(new URL("../src/components/spin.tsx",import.meta.url),"utf8");
  const table=readFileSync(new URL("../src/screens/Table.tsx",import.meta.url),"utf8");
  const css=readFileSync(new URL("../src/styles.css",import.meta.url),"utf8");
  check("gold selector tick+ding, no shuffle",spin.includes('sfx("tick")')&&spin.includes('sfx("ding")')&&!spin.includes('sfx("shuffle")'));
  check("x2 rent house+green arrow symbol",spin.includes('data-testid="symbol-doublerent"')&&spin.includes('fill="#1fa85a"'));
  check("x2 paid green note red 2x symbol",spin.includes('data-testid="symbol-doublepaid"')&&spin.includes('fill="#e03131">2×'));
  check("resume move skips dice tumble",table.includes("if (move.resume)"));
  check("flash animation 0.5s x5 = 2.5s",css.includes(".spin-wedge.is-flashing{animation:spin-wedge-flash .5s ease-in-out 5}"));
  check("arrow landing animation 2.6s decel",css.includes(".spin-arrow.is-landing{animation:spin-arrow-land 2.6s"));
  check("wheel fits box (36cqw)",css.includes("width:36cqw;height:36cqw")); }
console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed?1:0);
