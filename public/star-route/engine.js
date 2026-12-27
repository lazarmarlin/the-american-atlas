// Rules shared by the simulation and the playable game.
const CFG={mph:15,day:12,crates:4,feed:.02,bonus:[1,1.25,1.5,1.75,1.75],fee:.9,mile:.014,crateMile:.008,perDay:10,life:2,round:3,due:.4,rush:1.35,far:.35};
const crow=(a,b)=>{const r=Math.PI/180,h=Math.sin((b.lat-a.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lon-a.lon)*r/2)**2;return 7918*Math.asin(Math.sqrt(h))};
// Miles by road, measured along real roads ahead of time (geo.js).
let ROADMI=null;
function useRoads(d){ROADMI=d&&{ix:new Map(d.ids.map((x,i)=>[x,i])),m:d.m}}
const mi=(a,b)=>{if(a===b)return 0;if(ROADMI){const i=ROADMI.ix.get(a.id),j=ROADMI.ix.get(b.id);if(i!==undefined&&j!==undefined)return i===j?0:i>j?ROADMI.m[i][j]:ROADMI.m[j][i]}return crow(a,b)*1.2};
function rng(s){return()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
// Best driving order for a set of loads: fewest miles, never over the crate limit.
// A load promised FAST is dropped first, if it can be.
function route(from,loads,home,back,used=0){const f=loads.map((l,i)=>l.vow&&l.vow.includes('FAST')?i:-1).filter(i=>i>=0);let b=null;for(const i of f){const r=order(from,loads,home,back,i,used);if(r&&(!b||r.miles<b.miles))b=r}return b||order(from,loads,home,back,-1,used)}
// Missing a deadline counts as a very long detour, so it's avoided whenever it can be.
function order(from,loads,home,back,first,used){
 const n=loads.length;let best=null;const seq=[],st=new Array(n).fill(0);
 const go=(at,m,cr,done,pen)=>{if(best&&m+pen>=best.score)return;if(done===n){const t=back?m+mi(at,home):m;if(!best||t+pen<best.score)best={score:t+pen,miles:t,seq:seq.slice(),end:back?home:at};return}
  for(let i=0;i<n;i++){const l=loads[i];if(st[i]===0){if(cr+l.crates>CFG.crates)continue;st[i]=1;seq.push([0,i]);go(l.from,m+mi(at,l.from),cr+l.crates,done,pen);seq.pop();st[i]=0}
   else if(st[i]===1){if(!done&&first>=0&&i!==first)continue;st[i]=2;seq.push([1,i]);{const q=m+mi(at,l.to);go(l.to,q,cr-l.crates,done+1,pen+(l.by&&used+q/CFG.mph>l.by?5000:0))};seq.pop();st[i]=1}}};
 go(from,0,0,0,0);if(!best)return null;
 const by={};let pay=0,extra=0;let mm=0,pt=from;best.late=0;best.steps=best.seq.map(([d,i])=>{const l=loads[i],pl=d?l.to:l.from;mm+=mi(pt,pl);pt=pl;if(!d)return{at:l.from,load:l,drop:false};const k=by[l.to.county]=(by[l.to.county]||0)+1,full=l.pay*CFG.bonus[Math.min(k,5)-1],late=!!l.by&&used+mm/CFG.mph>l.by,p=late?full/2:full;if(late)best.late++;pay+=p;extra+=p-p/CFG.bonus[Math.min(k,5)-1];return{at:l.to,load:l,drop:true,pay:p,full,late,nth:k}});
 best.pay=pay;best.extra=extra;best.hours=best.miles/CFG.mph;best.days=Math.max(1,Math.ceil(best.hours/CFG.day-1e-9));best.profit=pay-best.miles*CFG.feed;return best}
const GOODS=[["Letters",1],["Seed corn",2],["Writing paper",2],["Eggs",1],["Lamp oil",2],["Boots",1],["Flour",3],["Fence wire",3],["Church bell",4],["Piano",4],["Cast-iron stove",4],["Hats",1],["Medicine",1],["School books",2],["Apples",3],["Honey",1]];
// Set by the game: what the county a load leaves from really makes.
let LOCAL=null;
const SMALL=GOODS.filter(g=>g[1]===1);
let uid=1;
function makeLoads(R,stops,home,day,wagons){
 const out=[];const pick=a=>a[Math.floor(R()*a.length)];const mains=stops.filter(s=>s.main);const cap=CFG.day*2*CFG.mph*.8;
 const add=(from,to,g)=>{if(from===to)return;const d=mi(from,to);if(d<2||d>cap)return;const pay=(CFG.fee+(to.main?.35:0)+d*(CFG.mile+CFG.crateMile*g[1]))*(.75+R()*.7)*(g[2]||1);out.push({id:uid++,name:g[0],crates:g[1],from,to,pay:Math.max(.5,Math.round(pay*20)/20),day,until:day+CFG.life-1})};
 // The day's round: small loads from one place to towns in one county.
 const cs=[...new Set(stops.map(s=>s.county))].filter(c=>stops.filter(s=>s.county===c).length>1);
 if(cs.length){const c=pick(cs);const t=stops.filter(s=>s.county===c&&s!==home).sort(()=>R()-.5).slice(0,CFG.round);for(const s of t)add(home,s,pick(SMALL))}
 let g=0;while(out.length<CFG.perDay&&g++<240){const x=R();let a,b;
  if(x<CFG.far){a=home;b=pick(mains)}                       // out to a main town
  else if(x<CFG.far+.35){a=pick(stops);b=R()<.7?home:pick(mains)}   // something to bring back
  else{const near=stops.filter(s=>s!==wagons[0]);a=pick(near);const c=near.filter(s=>s!==a).sort((p,q)=>mi(a,p)-mi(a,q)).slice(0,6);b=pick(c)}
  if(a&&b)add(a,b,LOCAL&&LOCAL(R,a)||pick(GOODS))}
 // Some can't wait: due by 10, noon or 3 (the day starts at 6). They pay extra.
 for(const l of out){const t=Math.min(mi(home,l.from),mi(wagons[0],l.from))+mi(l.from,l.to),h=t/CFG.mph*1.1+.4,o=[4,6,9].filter(b=>b>=h);if(o.length&&R()<CFG.due){l.by=o[R()<.7?0:Math.floor(R()*o.length)];l.pay=Math.round(l.pay*CFG.rush*20)/20}}
 return out}
// Loads only bigger vehicles can take. About half head home, so the way back can pay.
const BIG={tt:[["Furniture",5],["Canned beans",5],["Barrels",6],["Bathtubs",5],["An upright piano",6]],
 semi:[["Steel beams",9],["A barn, in pieces",10],["Farm machinery",8],["Refrigerators",7],["Church organ",7],["A carousel",10],["Oranges",6],["Neon signs",6]],
 rig:[["A whole house, sort of",18],["Television sets",10],["Bowling balls",12],["Frozen dinners",9],["Lawn flamingos",8],["School desks",11],["Swimming pool, some assembly",15]]};
const bigPay=(k,c,d)=>k==='tt'?1.7+c*.12+d*.035:k==='semi'?2.2+c*.16+d*.05:3.2+c*.17+d*.065;
function makeBig(R,on,home,day,n,k){const o=[],G=BIG[k],tier={tt:1,semi:2,rig:3}[k];let g=0;while(o.length<n&&g++<200&&on.length>1){const a=o.length%2?on[Math.floor(R()*on.length)]:R()<.6?home:on[Math.floor(R()*on.length)],b=o.length%2&&R()<.6?home:on[Math.floor(R()*on.length)],d=a===b?0:mi(a,b);if(d<4||d>(k==='tt'?90:240))continue;const lo=LOCAL&&LOCAL(R,a),q=lo?[lo[0],{tt:5,semi:9,rig:14}[k]]:G[Math.floor(R()*G.length)];o.push({id:uid++,name:q[0],crates:q[1],big:tier,from:a,to:b,pay:Math.round(bigPay(k,q[1],d)*(.75+R()*.6)*20)/20,day,until:day+1})}return o}
if(typeof module!=="undefined")module.exports={makeBig,CFG,mi,useRoads,rng,route,makeLoads};
