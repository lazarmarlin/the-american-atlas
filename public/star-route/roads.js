// Real roads. Wagons follow US and state routes (the Atlas's lines), and country lanes where there are none.
const LANE=1.9,SMOOTH=.955;
const GRID={};
function roadGrid(k,kind){const gk=k+(kind==='rig'?'!':'');if(GRID[gk])return GRID[gk];const G=ROADS[k],[x0,y0,x1,y1]=G.box,r=G.res,w=Math.ceil((x1-x0)/r)+1,h=Math.ceil((y1-y0)/r)+1,on=new Uint8Array(w*h);
 for(const l of kind==='rig'?[...G.lines.filter(l=>l.s),...INTER[k]]:G.lines)for(let i=1;i<l.p.length;i++){const[a,b]=[l.p[i-1],l.p[i]],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/r*2));for(let j=0;j<=n;j++){const x=Math.round((a[0]+(b[0]-a[0])*j/n-x0)/r),y=Math.round((a[1]+(b[1]-a[1])*j/n-y0)/r);if(x>=0&&y>=0&&x<w&&y<h)on[y*w+x]=l.s===2?2:Math.max(1,on[y*w+x])}}
 return GRID[gk]={x0,y0,r,w,h,on,kx:Math.cos((y0+y1)/2*Math.PI/180)}}
const cell=(g,s)=>Math.round((s.lat-g.y0)/g.r)*g.w+Math.round((s.lon-g.x0)/g.r);
// Shortest way from one place, over the grid. Stops early at `to` if given.
function spread(k,from,to,kind){const g=roadGrid(k,kind),lane=kind==='semi'||kind==='rig'?3:LANE,N=g.w*g.h,cost=new Float64Array(N).fill(1e9),len=new Float32Array(N),par=new Int32Array(N).fill(-1),S=cell(g,from),E=to?cell(g,to):-1;const hp=[],hc=[];
 const push=(n,c)=>{let i=hp.length;hp.push(n);hc.push(c);while(i){const p=(i-1)>>1;if(hc[p]<=c)break;hp[i]=hp[p];hc[i]=hc[p];i=p}hp[i]=n;hc[i]=c};
 const pop=()=>{const n=hp[0],c=hc[0],ln=hp.pop(),lc=hc.pop(),m=hp.length;if(m){let i=0;for(;;){let j=2*i+1;if(j>=m)break;if(j+1<m&&hc[j+1]<hc[j])j++;if(hc[j]>=lc)break;hp[i]=hp[j];hc[i]=hc[j];i=j}hp[i]=ln;hc[i]=lc}return[n,c]};
 const D=[];for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)if((dx||dy)&&!(Math.abs(dx)===2&&dy===0)&&!(Math.abs(dy)===2&&dx===0)&&!(Math.abs(dx)===2&&Math.abs(dy)===2))D.push([dx,dy,Math.hypot(dx*g.kx,dy)*g.r*69.1]);
 cost[S]=0;push(S,0);while(hp.length){const[n,c]=pop();if(c>cost[n])continue;if(n===E)break;const x=n%g.w,y=(n-x)/g.w;for(const[dx,dy,m]of D){const a=x+dx,b=y+dy;if(a<0||b<0||a>=g.w||b>=g.h)continue;const q=b*g.w+a,z=c+m*(g.on[q]&&g.on[n]?(g.on[q]===2&&g.on[n]===2?.55:1):lane);if(z<cost[q]){cost[q]=z;len[q]=len[n]+(g.on[q]&&g.on[n]?m:m*1.2);par[q]=n;push(q,z)}}}
 return{g,cost,len,par,S,E}}
const LEG={};
// The way between two stops as points, for drawing.
function leg(k,a,b,kind){if(a.id===b.id)return[[a.lon,a.lat]];const v=kind==='semi'||kind==='rig'?kind:'',key=v+a.id+'|'+b.id,rev=v+b.id+'|'+a.id;if(LEG[key])return LEG[key];if(LEG[rev])return LEG[key]=LEG[rev].slice().reverse();
 const s=spread(k,a,b,kind);let p=[],n=s.E;while(n>=0){p.push([s.g.x0+(n%s.g.w)*s.g.r,s.g.y0+Math.floor(n/s.g.w)*s.g.r]);n=s.par[n]}p.reverse();p[0]=[a.lon,a.lat];p[p.length-1]=[b.lon,b.lat];
 // Drop points that barely bend.
 const thin=(q,e)=>{if(q.length<3)return q;let mx=0,mi=0;const[a,b]=[q[0],q[q.length-1]],L=Math.hypot(b[0]-a[0],b[1]-a[1])||1e-9;for(let i=1;i<q.length-1;i++){const d=Math.abs((b[0]-a[0])*(a[1]-q[i][1])-(a[0]-q[i][0])*(b[1]-a[1]))/L;if(d>mx){mx=d;mi=i}}return mx<e?[a,b]:[...thin(q.slice(0,mi+1),e).slice(0,-1),...thin(q.slice(mi),e)]};
 return LEG[key]=thin(p,s.g.r*.8)}
