// Draws up the game's map around your real home, on the phone, from the Atlas's own files.
// Towns, counties, roads: /atlas. Railroads: the federal North American Rail Network, downloaded once.
// Weather: Open-Meteo's archive, for the middle of your county. Nothing about you is sent anywhere else.
const SURVEY=(()=>{
const V=1,DB='star-route';
const db=()=>new Promise((ok,no)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const kv=async(k,v)=>{try{const d=await db();return await new Promise((ok,no)=>{const t=d.transaction('kv',v===undefined?'readonly':'readwrite').objectStore('kv'),r=v===undefined?t.get(k):t.put(v,k);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}catch{return undefined}};
const get=async u=>{const r=await fetch(u);if(!r.ok)throw new Error(u+' '+r.status);return r.json()},breathe=()=>new Promise(r=>setTimeout(r,0));
const hav=(a,b)=>{const r=Math.PI/180,h=Math.sin((b[1]-a[1])*r/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin((b[0]-a[0])*r/2)**2;return 7918*Math.asin(Math.sqrt(h))};
const miles=(a,b)=>hav([a.lon,a.lat],[b.lon,b.lat]);
const thin=(q,e)=>{if(q.length<3)return q;let mx=0,mi=0;const a=q[0],b=q[q.length-1],L=Math.hypot(b[0]-a[0],b[1]-a[1]);for(let i=1;i<q.length-1;i++){const d=L<1e-9?Math.hypot(q[i][0]-a[0],q[i][1]-a[1]):Math.abs((b[0]-a[0])*(a[1]-q[i][1])-(a[0]-q[i][0])*(b[1]-a[1]))/L;if(d>mx){mx=d;mi=i}}return mx<e?[a,b]:[...thin(q.slice(0,mi+1),e).slice(0,-1),...thin(q.slice(mi),e)]};
const rd=p=>p.map(q=>[+q[0].toFixed(3),+q[1].toFixed(3)]);
const inside=(o,x,y)=>{let k=false;for(const r of o.rings)for(let i=0,j=r.length-1;i<r.length;j=i++){const[a,b]=r[i],[c,d]=r[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)k=!k}return k};
const BIGS=[['Nashville','TN',689447,36.166,-86.784],['Louisville','KY',633045,38.253,-85.759],['Indianapolis','IN',887642,39.768,-86.158],['Augusta','GA',202081,33.471,-81.975],['Athens','GA',127315,33.958,-83.377],['Macon','GA',157346,32.838,-83.633],['Baton Rouge','LA',227470,30.451,-91.187],['Butte','MT',34494,46.004,-112.535],['Anaconda','MT',9421,46.129,-112.943],['Honolulu','HI',350964,21.307,-157.858],['Washington','DC',689545,38.905,-77.037],['Carson City','NV',58639,39.164,-119.767]];
const csv=t=>t.trim().split(/\r?\n/).slice(1).map(l=>l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map(x=>x.replace(/,$/,'').replace(/"/g,'')));
// Your county, its neighbors, and theirs. Keeps the stops an older map had, in the same order.
async function world(home,towns,old){
 const pad=2.6,meta=await get('/atlas/meta.json'),sts=meta.states.filter(s=>home.lon>s.w-pad&&home.lon<s.e+pad&&home.lat>s.s-pad&&home.lat<s.n+pad).map(s=>s.abbr);
 const cs=[];for(const st of sts)for(const c of await get(`/atlas/counties/${st}.json`)){const p=c.rings.flat(),x=p.map(q=>q[0]),y=p.map(q=>q[1]);cs.push({...c,st,w:Math.min(...x),e:Math.max(...x),s:Math.min(...y),n:Math.max(...y),t:[],g:[]})}
 const find=(st,o)=>cs.find(c=>(!st||c.st===st)&&o.lon>=c.w&&o.lon<=c.e&&o.lat>=c.s&&o.lat<=c.n&&inside(c,o.lon,o.lat));
 // County lines are simplified, so a home by the water can sit just outside: take the nearest one.
 const h=find(null,home)||cs.map(c=>[Math.min(...c.rings.flat().map(q=>hav(q,[home.lon,home.lat]))),c]).sort((a,b)=>a[0]-b[0])[0]?.[1];if(!h)throw new Error('nowhere');
 const vk=new Map();for(const c of cs)for(const r of c.rings)for(const[x,y]of r){const k=x.toFixed(2)+','+y.toFixed(2);(vk.get(k)||vk.set(k,new Set()).get(k)).add(c)}
 const nb=new Map(cs.map(c=>[c,new Set()]));for(const s of vk.values())if(s.size>1)for(const a of s)for(const b of s)if(a!==b)nb.get(a).add(b);
 // An island county has no neighbors: take the closest few.
 let r1=[...nb.get(h)];if(r1.length<3)r1=[...new Set([...r1,...cs.filter(c=>c!==h).sort((a,b)=>miles(h,a)-miles(h,b)).slice(0,5)])];
 const on=new Set([h,...r1]);
 const mine=new Set(towns||[]);for(const[name,st,,pop,lat,lon,geo]of csv(await(await fetch('/atlas/towns-cities.csv')).text())){if(!sts.includes(st))continue;const t={name:name.replace(/ (metropolitan|metro|unified|consolidated|urban).*$/i,'').replace(/ \(balance\)$/,'').replace(/^(Nashville|Louisville|Lexington)[-\/ ].*$/,'$1'),lat:+lat,lon:+lon,geo,pop:+pop||0},c=find(st,t);if(c&&on.has(c))c.t.push(t)}
 // Big cities merged with their county are missing from the town list.
 for(const[name,st,pop,lat,lon]of BIGS)if(sts.includes(st)){const c=find(st,{lat,lon});if(c&&on.has(c)&&!c.t.some(t=>t.name===name))c.t.push({name,lat,lon,pop,geo:'big-'+name})}
 for(const st of new Set([...on].map(c=>c.st)))try{for(const t of await get(`/atlas/cat/ghost/${st}.json`)){const c=find(st,t);if(c&&on.has(c))c.g.push(t)}}catch{}
 const mid=c=>c.t.length?c.t.reduce((a,b)=>b.pop>a.pop?b:a):c;r1.sort((a,b)=>miles(mid(h),mid(a))-miles(mid(h),mid(b)));
 const r2=new Set();for(const c of r1)for(const d of nb.get(c))if(!on.has(d))r2.add(d);
 const was={};for(const c of old||[])was[c.id]=c.stops;
 const mk=(c,ring)=>{let stops=[];if(ring<2){c.t.sort((a,b)=>b.pop-a.pop);const key=s=>s.geo||s.name;stops=(was[c.id]||[]).slice();const have=new Set(stops.map(key)),add=s=>{if(!have.has(key(s))){have.add(key(s));stops.push(s)}};
   if(!stops.length){c.t.slice(0,9).forEach((t,i)=>add({name:t.name,lat:t.lat,lon:t.lon,geo:t.geo,main:i===0}));c.g.slice(0,c.t.length?5:8).forEach((t,i)=>add({name:t.name.replace(/, [A-Z].*$/,''),lat:t.lat,lon:t.lon,ghost:true,main:!c.t.length&&i===0}));
    // Nowhere at all to stop? The middle of the county will do.
    if(!stops.length)add({name:c.name.replace(/ (County|Parish)$/,''),lat:c.lat,lon:c.lon,main:true})}
   for(const t of c.t)if(mine.has(t.geo)&&stops.length<16)add({name:t.name,lat:t.lat,lon:t.lon,geo:t.geo,main:false})}
  return{id:c.id,name:c.name.replace(/ County$/,''),st:c.st,ring,rings:c.rings,stops}};
 return[mk(h,0),...r1.map(c=>mk(c,1)),...[...r2].map(c=>mk(c,2))]}
async function roads(W,big){
 const S=W.filter(c=>c.ring<2).flatMap(c=>c.stops),x=S.map(s=>s.lon),y=S.map(s=>s.lat),pad=big?.35:.18,box=[Math.min(...x)-pad,Math.min(...y)-pad,Math.max(...x)+pad,Math.max(...y)+pad].map(v=>+v.toFixed(2)),lines=[],inter=[];
 for(const st of new Set(W.map(c=>c.st))){let rs=[];try{rs=await get(`/atlas/roads/${st}.json`)}catch{}
  for(const r of rs){if(!r.paths||(r.sys==='I'&&r.id.split(':')[4]))continue;for(const p of r.paths){let c=[];const end=()=>{if(c.length>1)(r.sys==='I'?inter:lines).push({s:r.sys==='I'?2:r.sys==='US'?1:0,r:r.ref,p:rd(thin(c,big?.004:.002))});c=[]};for(const q of p)if(q[0]>box[0]&&q[0]<box[2]&&q[1]>box[1]&&q[1]<box[3])c.push(q);else end();end()}}
  await breathe()}
 // Keep the grid small enough for a phone.
 const area=(box[2]-box[0])*(box[3]-box[1]),res=Math.max(.01,Math.round(Math.sqrt(area/32000)*1000)/1000);
 return{R:{box,res,lines},I:inter}}
const OWN={UP:'Union Pacific',CN:'Canadian National',IAIS:'Iowa Interstate',BNSF:'BNSF',CSXT:'CSX',NS:'Norfolk Southern',CPRS:'Canadian Pacific Kansas City',CPKC:'Canadian Pacific Kansas City',KCS:'Kansas City Southern',AMTK:'Amtrak',IORY:'Indiana & Ohio',GC:'Georgia Central',GS:'Georgia Southern',IARR:'Iowa River',BSVY:'Boone & Scenic Valley',EIRR:'Eastern Idaho',BVRR:'Boise Valley',CIND:'Central of Indiana',RJCW:'R.J. Corman',IERR:'Indiana Eastern',NNRX:'Nevada Northern',FEC:'Florida East Coast',WC:'Wisconsin Central',NCRR:'North Carolina Railroad'};
const RAILURL='https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/NTAD_North_American_Rail_Network_Lines/FeatureServer/0/query';
async function rails(W,box,big){
 const F=[];for(let at=0;at<24000;){const q=new URLSearchParams({where:'1=1',geometry:box.join(','),geometryType:'esriGeometryEnvelope',inSR:'4326',outSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:'FRFRANODE,TOFRANODE,MILES,NET,RROWNER1,STATEAB',geometryPrecision:'4',maxAllowableOffset:'0.001',orderByFields:'FRFRANODE,TOFRANODE',resultOffset:String(at),resultRecordCount:'2000',f:'geojson'}),j=await get(RAILURL+'?'+q);if(j.error||!j.features)throw new Error('rail');F.push(...j.features);at+=j.features.length;if(!j.features.length||!(j.exceededTransferLimit||(j.properties&&j.properties.exceededTransferLimit)))break}
 const stops=W.filter(c=>c.ring<2).flatMap(c=>c.stops.map((s,i)=>({...s,id:c.id+'/'+i}))),G=new Map(),pos=new Map();
 for(const f of F){const p=f.properties;if(!f.geometry||['I','S'].includes(p.NET)||['TRAX','UTF'].includes(p.RROWNER1)||!p.STATEAB)continue;const g=f.geometry.type==='LineString'?f.geometry.coordinates:f.geometry.coordinates.flat(),a=p.FRFRANODE,b=p.TOFRANODE,m=p.MILES,w=m*({M:1,Y:1.05,O:1.25}[p.NET]||1.35);pos.set(a,g[0]);pos.set(b,g[g.length-1]);const add=(u,v,q)=>{if(!G.has(u))G.set(u,[]);G.get(u).push({v,m,w,g:q,o:p.RROWNER1})};add(a,b,g);add(b,a,[...g].reverse())}
 if(!G.size)return[];
 const comp=new Map();let nc=0;for(const n of G.keys())if(!comp.has(n)){const st=[n];comp.set(n,nc);while(st.length)for(const e of G.get(st.pop()))if(!comp.has(e.v)){comp.set(e.v,nc);st.push(e.v)}nc++}
 const size={};for(const c of comp.values())size[c]=(size[c]||0)+1;const main=+Object.entries(size).sort((a,b)=>b[1]-a[1])[0][0],LIM=big?6:3.2,at=new Map(),tw=[];
 stops.forEach((s,i)=>{let b=null;for(const[n,p]of pos){if(comp.get(n)!==main)continue;const d=hav(p,[s.lon,s.lat])*(at.has(n)?3:1);if(d<LIM&&(!b||d<b.d))b={n,d}}if(b&&!at.has(b.n)){at.set(b.n,i);tw.push([b.n,i])}});
 const edges=[],has=(i,j)=>edges.some(e=>(e.a===i&&e.b===j)||(e.a===j&&e.b===i));
 for(const[s,i]of tw){await breathe();const D=new Map([[s,0]]),Pv=new Map(),H=[],done=new Set(),push=x=>{let k=H.length;H.push(x);while(k){const p=(k-1)>>1;if(H[p][0]<=x[0])break;H[k]=H[p];k=p}H[k]=x},pop=()=>{const t=H[0],x=H.pop(),m=H.length;if(m){let k=0;for(;;){let j=2*k+1;if(j>=m)break;if(j+1<m&&H[j+1][0]<H[j][0])j++;if(H[j][0]>=x[0])break;H[k]=H[j];k=j}H[k]=x}return t};push([0,s]);
  while(H.length){const[d,u]=pop();if(done.has(u))continue;done.add(u);if(u!==s&&at.has(u)){const j=at.get(u);if(!has(i,j)){let g=[],m=0,o={},n=u;while(n!==s){const e=Pv.get(n);g=[...e.g,...g];m+=e.m;o[e.o]=(o[e.o]||0)+e.m;n=e.from}edges.push({a:i,b:j,m:+m.toFixed(1),o:Object.entries(o).sort((a,b)=>b[1]-a[1])[0][0],p:rd(thin(g,big?.006:.002))})}continue}
   for(const e of G.get(u)||[]){const z=d+e.w;if(z<(D.get(e.v)??1e9)&&z<(big?200:60)){D.set(e.v,z);Pv.set(e.v,{...e,from:u});push([z,e.v])}}}}
 const keep=edges.filter(e=>!edges.some(f=>f!==e&&[f.a,f.b].includes(e.a)&&(()=>{const x=f.a===e.a?f.b:f.a,h=edges.find(q=>q!==e&&q!==f&&((q.a===x&&q.b===e.b)||(q.b===x&&q.a===e.b)));return h&&f.m+h.m<=e.m*1.06})()));
 return keep.map(e=>({a:stops[e.a].id,b:stops[e.b].id,m:e.m,o:OWN[e.o]||e.o||'a short line',p:e.p}))}
// Days with rain or snow by month, from the last ten years, and what fell on each real day of 1956 and 1957.
async function weather(c){const at=`latitude=${c.lat.toFixed(1)}&longitude=${c.lon.toFixed(1)}&daily=precipitation_sum,snowfall_sum&timezone=auto`,U='https://archive-api.open-meteo.com/v1/archive?',[a,b]=await Promise.all([get(U+at+'&start_date=2015-01-01&end_date=2024-12-31'),get(U+at+'&start_date=1956-01-01&end_date=1957-12-31')]);
 const rain=Array(12).fill(0),snow=Array(12).fill(0);a.daily.time.forEach((t,i)=>{const m=+t.slice(5,7)-1;if((a.daily.precipitation_sum[i]||0)>=1)rain[m]++;snow[m]+=(a.daily.snowfall_sum[i]||0)/2.54});
 if(!rain.some(x=>x))throw new Error('no weather');
 return{rain:rain.map(x=>+(x/10).toFixed(1)),snow:snow.map(x=>+(x/10).toFixed(1)),old:{from:'1956-01-01',s:b.daily.time.map((t,i)=>(b.daily.snowfall_sum[i]||0)>=1?'s':(b.daily.precipitation_sum[i]||0)>=1?'r':'.').join('')}}}
const NEAR={iowa:[42,-93.6],nevada:[40.8,-115.8],ohio:[39.8,-84.2],georgia:[32.8,-83.6]};
// say(text, share done). Puts the map in WORLD.me, ROADS.me and the rest.
async function run(A,say){
 const home=A.home,towns=A.towns||[],id=V+'|'+home.lat.toFixed(3)+','+home.lon.toFixed(3);let d=await kv('map');const same=d&&d.id===id;
 const know=same?new Set(d.W.flatMap(c=>c.stops.map(s=>s.geo))):null;
 let W=same?d.W:null;
 if(!same||(d.asked||'')!==towns.length+''){say('Finding your county',.03);W=await world(home,towns,same?d.W:null)}
 const grew=!same||W.flatMap(c=>c.stops).length!==d.W.flatMap(c=>c.stops).length;
 if(grew){const mains=W.filter(c=>c.ring===1&&c.stops.length).map(c=>miles(W[0].stops[0],c.stops.find(s=>s.main)||c.stops[0])).sort((a,b)=>a-b),big=(mains[mains.length>>1]||0)>50;
  say('Tracing the highways',.1);const{R,I}=await roads(W,big);ROADS.me=R;INTER.me=I;for(const g in GRID)if(g.startsWith('me'))delete GRID[g];
  const S=W.filter(c=>c.ring<2).flatMap(c=>c.stops.map((s,i)=>({...s,id:c.id+'/'+i}))),m=[];
  for(let i=0;i<S.length;i++){if(i%3===0){say(`Measuring the roads. Town ${i+1} of ${S.length}`,.18+.6*i/S.length);await breathe()}const f=spread('me',S[i]);m.push(S.slice(0,i).map(b=>+Math.max(hav([S[i].lon,S[i].lat],[b.lon,b.lat]),f.len[cell(f.g,b)]*SMOOTH).toFixed(1)))}
  d={id,W,R,I,big,D:{ids:S.map(s=>s.id),m},rail:null,wx:same?d.wx:null}}
 d.asked=towns.length+'';
 if(!d.rail){say('Finding the railroads',.82);try{d.rail=await rails(d.W,d.R.box,d.big)}catch(e){console.warn('rail',e)}}
 if(!d.wx){say('Asking about the weather',.94);try{d.wx=await weather(d.W[0].stops[0])}catch(e){console.warn('weather',e)}}
 await kv('map',d);
 WORLD.me=d.W;ROADS.me=d.R;INTER.me=d.I;DIST.me=d.D;RAILS.me=d.rail||[];SURVEY.big=d.big;SURVEY.noRail=!d.rail;SURVEY.old=d.wx&&d.wx.old;
 const k=Object.entries(NEAR).sort((a,b)=>Math.hypot(a[1][0]-home.lat,a[1][1]-home.lon)-Math.hypot(b[1][0]-home.lat,b[1][1]-home.lon))[0][0];SURVEY.like=k;RAIN.me=d.wx?d.wx.rain:RAIN[k];SNOW.me=d.wx?d.wx.snow:SNOW[k];SURVEY.wx=!!d.wx;
 try{Object.assign(FARM,await get('farm.json'))}catch{}
 say('Ready',1)}
return{run,kv}})();
