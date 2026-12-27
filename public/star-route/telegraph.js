// The people on the other end of the wire, and the rules for haggling with them.
const MORSE={A:'.-',B:'-...',C:'-.-.',D:'-..',E:'.',F:'..-.',G:'--.',H:'....',I:'..',J:'.---',K:'-.-',L:'.-..',M:'--',N:'-.',O:'---',P:'.--.',Q:'--.-',R:'.-.',S:'...',T:'-',U:'..-',V:'...-',W:'.--',X:'-..-',Y:'-.--',Z:'--..'};
// What you can say. Each word answers a different worry.
const WORDS={
 FAST:{say:"I'll get it there quick",vow:'Promise: deliver it first',short:'FA',huh:'WHO ARE YOU CALLING FAT'},
 SAFE:{say:"I'll take good care of it",vow:'Promise: no big loads with it',short:'SA',huh:'I AM NOT FOR SALE'},
 FAIR:{say:"It's an honest price",short:'FR',huh:'WHAT ABOUT MY HAIR'},
 KIND:{say:'Say something friendly',short:'KD',huh:'NO KING LIVES HERE'},
 BEST:{say:"Nobody's better than us",short:'BT',huh:'I DO NOT WANT A BEET'},
 NO:{say:'Refuse, and wait',short:'NO',huh:'DID YOU SAY GOAT'},
 OK:{say:'Take the offer',short:'OK',huh:'WHAT OAK'}};
// How they feel. They never say it: you read the face, the words and the rhythm of the tapping.
// beat: dot, dash, gap between taps, gap between letters, in ms.
const MOODS={
 rushed:{want:'FAST',hate:['KIND'],beat:[32,85,26,50],says:['YES WHAT IS [IT]','GO [ON]','I HAVE ONE [MINUTE]','TALK [QUICKER]']},
 worried:{want:'SAFE',hate:['BEST'],beat:[60,160,60,330],says:['I BARELY [SLEPT]','ARE YOU [SURE] ABOUT THIS','I HEARD A [NOISE]','WHAT IF IT [RAINS]']},
 cheerful:{want:'KIND',hate:['FAIR'],beat:[45,130,40,75],swing:1,says:['LOVELY [DAY]','I WAS JUST [SINGING]','HELLO [HELLO]','THE DOG SAYS [HELLO]']},
 grumpy:{want:'FAIR',hate:['BEST','KIND'],beat:[95,270,55,120],loud:1,says:['WHAT [NOW]','PRICES THESE [DAYS]','MY KNEE [HURTS]','[HMPH]']},
 proud:{want:'BEST',hate:['FAIR'],beat:[75,215,75,190],says:['DO YOU KNOW WHO I [AM]','I HAVE A [REPUTATION]','THEY NAMED A PIG AFTER [ME]','ONLY THE [FINEST]']}};
const PEOPLE=[
 {id:'ezra',name:'Ezra Tull',job:'Farmer',usual:'worried',about:'Worries about everything he owns',yes:['WELL ALRIGHT','THAT EASES MY MIND'],no:['I DO NOT LIKE IT','HM'],mad:'I WILL CARRY IT MYSELF',deal:'MIND THE BUMPS',bg:'#9dc060',skin:'#d9a27a',coat:'#3f6fa0'},
 {id:'odessa',name:'Odessa Finch',job:'Hat maker',usual:'rushed',about:'Always late for something',yes:['NOW YOU ARE TALKING','GOOD QUICK ANSWER'],no:['NO TIME FOR THIS','GET TO THE POINT'],mad:'YOU MADE ME LATE',deal:'WHY ARE YOU STILL THERE',bg:'#ee8159',skin:'#8a5a3c',coat:'#5b3a86'},
 {id:'hobbs',name:'Deacon Hobbs',job:'Preacher',usual:'grumpy',about:'Counts the collection plate twice',yes:['SPOKEN HONESTLY','AMEN TO THAT'],no:['PRIDE COMES BEFORE A FALL','I WILL PRAY FOR YOU'],mad:'GOOD DAY SIR',deal:'BLESS YOUR HORSE',bg:'#62b5a8',skin:'#5f3d2a',coat:'#17303a'},
 {id:'vane',name:'Cornelius Vane',job:'Banker',usual:'proud',about:'Only deals with the finest',yes:['QUITE RIGHT','I DO LIKE CONFIDENCE'],no:['HOW ORDINARY','I OWN A BANK'],mad:'MY LAWYER WILL WIRE YOU',deal:'A PLEASURE TAKING YOUR MONEY. I MEAN GIVING',bg:'#f0b43c',skin:'#efc6a4',coat:'#17303a'},
 {id:'marsh',name:'Mrs. Marsh',job:'Runs the boarding house',usual:'cheerful',about:'Would rather chat than haggle',yes:['OH YOU ARE SWEET','YOU REMIND ME OF MY NEPHEW'],no:['WELL THAT WAS RUDE','ARE YOU EATING ENOUGH'],mad:'I RAISED SIX BOYS AND NONE LIKE YOU',deal:'WEAR A SCARF',bg:'#c4553a',skin:'#f0cfb4',coat:'#b3202a'}];
const SKILLS=[
 {id:'hand1',b:'Steady hand',n:'Forgiven',d:'One slip a word never counts'},{id:'hand2',b:'Steady hand',n:'Shorthand',d:'Send two letters instead of the whole word',need:'hand1'},
 {id:'tongue1',b:'Silver tongue',n:'Persuasive',d:'The right word moves the price further'},{id:'tongue2',b:'Silver tongue',n:'Charming',d:'Everyone starts with one more bit of patience',need:'tongue1'},
 {id:'ear1',b:'Good ear',n:'Sharp listener',d:'Crosses out one wrong answer'},{id:'ear2',b:'Good ear',n:'Mind reader',d:'Shows the most they would ever pay',need:'ear1'}];
const nickel=n=>Math.round(n*20)/20;
const ofTown=id=>{let h=7;for(const c of id)h=(h*31+c.charCodeAt(0))>>>0;return PEOPLE[h%PEOPLE.length]};
const has=(o,s)=>!!(o.skills&&o.skills.includes(s));
// o: {skills, tel, hard, rel, sore}. R: a random function.
function newTalk(pay,who,o,R){const t={who,first:pay,offer:pay,max:nickel(pay*(o.up||1)*(1.12+R()*.17+Math.min(3,o.rel||0)*.03+(o.hard?.05:0))),pat:3+(has(o,'tongue2')?1:0),round:0,said:[],vows:[],over:null,mood:o.sore?'grumpy':R()<.45?who.usual:Object.keys(MOODS)[Math.floor(R()*5)]};ask(t,o,R);return t}
function shift(t,R){const left=Object.keys(MOODS).filter(m=>m!==t.mood&&!t.said.includes(MOODS[m].want));if(left.length)t.mood=left.includes(t.who.usual)&&R()<.35?t.who.usual:left[Math.floor(R()*left.length)]}
function ask(t,o,R){const pick=a=>a[Math.floor(R()*a.length)];t.round++;t.last=t.round>3||t.max-t.offer<.1;t.clue=t.last?'THAT IS MY [LAST] OFFER':pick(MOODS[t.mood].says);
 const k=MOODS[t.mood].want,wrong=Object.values(MOODS).map(m=>m.want).filter(w=>w!==k).sort(()=>R()-.5).slice(0,2);t.cross=has(o,'ear1')?wrong[0]:null;t.opts=t.last?[]:[k,...wrong].sort(()=>R()-.5)}
// Play one word. Returns what happened, and changes the talk.
function reply(t,word,slips,o,R){const pick=a=>a[Math.floor(R()*a.length)];const s=Math.max(0,slips-(has(o,'hand1')?1:0)),M=MOODS[t.mood];
 const mad=()=>{t.over='mad';t.offer=t.first;t.vows=[];return{mood:'mad',text:t.who.mad,why:'Out of patience. They hung up.'}};
 if(s>=3){if(word!=='OK')t.pat--;if(t.pat<=0)return mad();return{mood:'huh',text:WORDS[word].huh,why:"They couldn't read that. Try again.",again:true}}
 if(word==='OK'){t.over='deal';return{mood:'cheerful',text:t.who.deal,why:''}}
 const clean=s===0?(o.tel?1.35:1.15):.75;let e=0,why,good=false;
 if(word==='NO'){const c=t.mood==='cheerful'?0:t.mood==='grumpy'?2:1;t.pat-=c;e=t.last?.4*R():.22;why=c===0?"You held out. They're too cheerful to mind.":c===2?'You held out. Bad time for it.':'You held out. It cost some patience.'}
 else if(t.said.includes(word)){t.pat--;if(t.pat<=0)return mad();ask(t,o,R);return{mood:t.mood,text:'YOU SAID THAT ALREADY',why:'The same word never works twice.',up:0}}
 else if(word===M.want){e=(has(o,'tongue1')?.53:.4)+(WORDS[word].vow?.14:0);good=true;why="That's just what they needed to hear."}
 else if(M.hate.includes(word)){t.pat--;why='Wrong mood for that. It cost some patience.'}
 else{e=.05;why="That barely landed. Listen to how they're tapping."}
 if(t.pat<=0)return mad();
 if(word!=='NO'){t.said.push(word);if(WORDS[word].vow&&e>0)t.vows.push(word)}
 const was=t.offer;t.offer=Math.min(t.max,nickel(t.offer+(t.max-t.offer)*Math.min(.9,e*clean)));if(good&&t.offer===was)t.offer=Math.min(t.max,nickel(was+.05));
 if(good||R()<.4)shift(t,R);ask(t,o,R);return{mood:t.mood,text:pick(good?t.who.yes:t.who.no),why,up:t.offer-was}}
if(typeof module!=="undefined")module.exports={PEOPLE,WORDS,MOODS,newTalk,reply};
