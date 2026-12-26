// The Rails: you lease the right to run your train on a real railroad, and choose which towns get a station.
const RAIL={mph:45,stop:.3,cars:6,coal:.01,rent:1.5,mile:.07,station:20,credit:30,most:.8,goal:70,bulk:.3,full:17,max:7,dist:null};
const FREIGHT=[['Coal',3],['Grain',3],['Limestone',4],['Cattle',2],['Lumber',3],['Bricks',2],['Mail car',1],['Pig iron',4],['Milk',1],['A whole circus',4],['One enormous cheese',1],['Hay',2],['Passengers',1],['Plows',2]];
const lineMiles=(L,a=0,b=L.length-1)=>{let m=0;for(let i=Math.min(a,b);i<Math.max(a,b);i++)m+=RAIL.dist(L[i],L[i+1]);return m};
const trainHours=L=>2*lineMiles(L)/RAIL.mph+2*RAIL.stop*(L.length-1);
function freight(L,cars,a,b,R,name){const m=lineMiles(L,a,b);return{name,cars,a:L[a].id,b:L[b].id,pay:Math.round(Math.pow(cars,RAIL.bulk)*(.6+3.6*m/(m+50))*(RAIL.k||1)*(.4+R()*.95)*20)/20}}
// Most of a day's freight goes one way, so the trip back is the hard part.
function makeFreight(L,R){const out=[],n=Math.min(15,5+2*L.length),up=R()<.5;for(let i=0;i<n;i++){let a=Math.floor(R()*L.length),b;do b=Math.floor(R()*L.length);while(a===b);if((a<b)!==(R()<.68?up:!up))[a,b]=[b,a];const g=FREIGHT[Math.floor(R()*FREIGHT.length)];out.push(freight(L,g[1],a,b,R,g[0]))}return out}
// Cars in use on every stretch, going out and coming back.
function carsUsed(L,picks){const o=[[],[]];for(let i=0;i<L.length-1;i++){o[0].push(0);o[1].push(0)}for(const f of picks){const a=L.findIndex(s=>s.id===f.a),b=L.findIndex(s=>s.id===f.b),d=a<b?0:1;for(let i=Math.min(a,b);i<Math.max(a,b);i++)o[d][i]+=f.cars}return o}
// Last on, first off: two loads going the same way can't overlap unless one sits inside the other.
function tangle(L,picks){const q=picks.map(f=>{const a=L.findIndex(s=>s.id===f.a),b=L.findIndex(s=>s.id===f.b);return{f,d:a<b,x:a<b?a:-a,y:a<b?b:-b}});for(const p of q)for(const r of q)if(p.d===r.d&&p.x<r.x&&r.x<p.y&&p.y<r.y)return[p.f,r.f];return null}
const fits=(L,picks)=>carsUsed(L,picks).every(r=>r.every(n=>n<=RAIL.cars))&&!tangle(L,picks);
const fullOnes=(L,picks)=>carsUsed(L,picks).flat().filter(n=>n===RAIL.cars).length;
// A full stretch pays by how much of the line it covers.
const fullPay=(L,picks)=>{const T=lineMiles(L);let s=0;for(const row of carsUsed(L,picks))row.forEach((n,i)=>{if(n===RAIL.cars)s+=RAIL.full*RAIL.dist(L[i],L[i+1])/(T+60)});return Math.round(s*20)/20};
const railPay=(L,picks)=>picks.reduce((s,f)=>s+f.pay,0)+fullPay(L,picks);
