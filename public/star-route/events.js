// Trouble on the road. Drivers wire in, you wire back an order.
const CREW=[{id:'dot',name:'Dot',bg:'#ee8159',skin:'#e3b38d',coat:'#17474a'},{id:'dash',name:'Dash',bg:'#62b5a8',skin:'#8a5a3c',coat:'#b3202a'},{id:'stop',name:'Stop',bg:'#f0b43c',skin:'#efc6a4',coat:'#5b3a86'},{id:'comma',name:'Comma',bg:'#e8b64e',skin:'#d9a27a',coat:'#6f7a35'},{id:'dash2',name:'Double Dash',bg:'#7cc4bd',skin:'#8a5a3c',coat:'#c23b3b'},{id:'period',name:'Period',bg:'#a4ab5e',skin:'#efc6a4',coat:'#c4552f'},{id:'semi',name:'Semi Colon',bg:'#86b0d0',skin:'#b98560',coat:'#1f6b4a'}];
// h: hours lost. cost: money. p: chance it works, else bad. lose: 'one' or 'heavy' load ruined or left behind.
const EVENTS=[
 {id:'bridge',says:'BRIDGE IS OUT. WATER IS IN',opts:[{w:'WAIT',say:'Take the long way round',h:3,ok:'TOOK THE LONG WAY. SAW A HERON'},{w:'FORD',say:'Drive through the creek',p:.6,h:0,ok:'WE ARE ACROSS. HORSE IS VERY PROUD',bad:{h:3,lose:'one',text:'WE ARE ACROSS. ONE LOAD IS NOT'}}]},
 {id:'wheel',says:'LOST A WHEEL. FOUND IT. IT IS NOW TWO WHEELS',opts:[{w:'MEND',say:'Fix it by the road',h:2.5,ok:'MENDED. DO NOT ASK WITH WHAT'},{w:'PAY',say:'Fetch the blacksmith',h:.5,cost:1.25,ok:'BLACKSMITH LAUGHED AT US. WHEEL IS GOOD'}]},
 {id:'mud',says:'STUCK IN MUD UP TO THE HORSE',opts:[{w:'DIG',say:'Dig it out',h:3,ok:'OUT. I HAVE LOST A BOOT'},{w:'DUMP',say:'Leave the heaviest load',h:.5,lose:'heavy',ok:'LIGHTER NOW. SOME COW OWNS IT'}]},
 {id:'duck',says:'HORSE SAW A DUCK. HORSE WILL NOT DISCUSS IT',opts:[{w:'WAIT',say:'Give the horse a moment',h:2,ok:'DUCK HAS LEFT. HORSE HAS FORGIVEN'},{w:'PIE',say:'Bribe the horse with pie',cost:.35,p:.7,h:0,ok:'HORSE LIKES PIE. I ALSO LIKE PIE',bad:{h:3,text:'DUCK ATE THE PIE'}}]},
 {id:'storm',says:'SKY HAS GONE THE COLOR OF A PLUM',opts:[{w:'WAIT',say:'Shelter in a barn',h:3,ok:'STORM IS OVER. BARN HAD KITTENS'},{w:'GO',say:'Race the storm',p:.55,h:0,ok:'BEAT IT BY A NOSE. THE HORSES',bad:{h:1,lose:'one',text:'DID NOT BEAT IT. ONE LOAD IS SOUP'}}]},
 {id:'cows',says:'COWS. ALL OF THEM',opts:[{w:'WAIT',say:'Let them finish',h:2,ok:'COWS HAVE CONCLUDED'},{w:'SING',say:'Sing to them',p:.5,h:0,ok:'THEY MOVED. I THINK THEY HATED IT',bad:{h:3.5,text:'THEY LOVED IT. MORE COWS CAME'}}]},
 {id:'toll',says:'MAN SAYS THIS IS A TOLL ROAD. IT WAS NOT YESTERDAY',opts:[{w:'PAY',say:'Pay the man',cost:1,h:0,ok:'PAID. HE TIPPED HIS HAT. IT IS MY HAT'},{w:'ARGUE',say:'Argue about it',p:.5,h:.5,ok:'WON THE ARGUMENT. HE CRIED',bad:{h:3,text:'LOST. HE HAD A PAMPHLET'}}]},
 {id:'lost',lost:true,says:'FIELD ON LEFT. FIELD ON RIGHT. WHICH WAY'},
 {id:'pie',good:true,says:'LADY WANTS A PIE TAKEN DOWN THE ROAD. PAYS A DOLLAR',opts:[{w:'YES',say:'Take the pie',h:1,gain:1,ok:'PIE DELIVERED. MOSTLY'},{w:'NO',say:'Keep moving',h:0,ok:'SHE IS SAD. I AM SAD. ONWARD'}]}];
const TRUCKS=[
 {id:'crank',tt:1,says:'TRUCK WILL NOT START. TRUCK HAS BITTEN ME',opts:[{w:'CRANK',say:'Keep cranking',h:2,ok:'STARTED. LEFT WITHOUT ME. CAUGHT IT'},{w:'KICK',say:'Kick it',p:.55,h:.2,ok:'KICKING WORKED. WE ARE FRIENDS NOW',bad:{h:3,text:'IT KICKED BACK'}}]},
 {id:'flat',says:'FLAT TIRE. THEN A SECOND ONE TO MATCH',opts:[{w:'PATCH',say:'Patch them both',h:2,ok:'PATCHED WITH MY OTHER BOOT'},{w:'BUY',say:'Buy new ones in town',h:.5,cost:2,ok:'NEW TIRES. VERY ROUND'}]},
 {id:'gas',says:'OUT OF GAS. NEAREST PUMP HAS NOT BEEN INVENTED',opts:[{w:'WALK',say:'Walk to a hardware store',h:2.5,ok:'THEY SELL IT IN A BUCKET'},{w:'PAY',say:'Buy some off a farmer',h:.3,cost:1.5,ok:'HE ALSO SOLD ME A GOAT'}]},
 {id:'boil',says:'RADIATOR IS NOW A TEAPOT',opts:[{w:'WAIT',say:'Let it cool down',h:2,ok:'COOLED. HAD TEA'},{w:'CREEK',say:'Fill it from the creek',p:.6,h:.3,ok:'WORKED. SMELLS OF FISH',bad:{h:3,text:'IT WAS MOSTLY FISH'}}]},
 {id:'stuck',says:'STUCK IN MUD. HORSE IS WATCHING. HORSE IS SMILING',opts:[{w:'PUSH',say:'Push it out yourself',h:3,ok:'OUT. MY BACK IS NOT'},{w:'HORSE',say:'Hire the horse',h:.5,cost:1,ok:'HORSE PULLED US OUT. TELL NOBODY'}]},
 {id:'low',semi:1,says:'DROVE UNDER A BRIDGE. MOSTLY',opts:[{w:'AIR',say:'Let some air out of the tires',p:.65,h:.5,ok:'FREE. AN INCH SHORTER',bad:{h:2.5,lose:'one',text:'FREE. SO IS ONE OF THE LOADS'}},{w:'LONG',say:'Back out, go the long way',h:3,ok:'NO BRIDGES THIS WAY. MANY HILLS'}]}];
const WAYS=[['N','north'],['E','east'],['S','south'],['W','west']];
// dir: 0 to 3 for the way the wagon should go.
function newEvent(R,last,dir,kind){const a=(kind?[...TRUCKS.filter(e=>kind==='tt'?!e.semi:!e.tt),...EVENTS.filter(e=>['cows','toll','lost','pie'].includes(e.id))]:EVENTS).filter(e=>e.id!==last),e=a[Math.floor(R()*a.length)];return eventFor(e,dir)}
function eventFor(e,dir){return{id:e.id,good:!!e.good,says:e.says,opts:e.lost?WAYS.map((w,i)=>({w:w[0],say:'Head '+w[1],h:i===dir?0:3,hide:true,ok:i===dir?'FOUND THE ROAD. NEVER DOUBTED YOU':'MORE FIELD. TURNED AROUND'})):e.opts}}
function play(o,R){const ok=!o.p||R()<o.p,x=ok?o:o.bad;return{h:x.h||0,cost:o.cost||0,gain:ok?o.gain||0:0,lose:x.lose||null,text:ok?o.ok:o.bad.text}}
if(typeof module!=="undefined")module.exports={EVENTS,TRUCKS,newEvent,eventFor,play};
