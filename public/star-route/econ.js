// Money by era. "real" lines have a source; the rest are our estimates, made to fit between them.
const ECON=[null,
 {small:1,   load:1,   wage:1.75, price:{wagon:170}, gas:0, rail:1, county:40},
 {small:1.15,load:1.15,wage:2.25, price:{wagon:175,tt:600}, gas:.15, rail:2.5, county:50},
 {small:1.9, load:2.15,wage:4.5,    price:{wagon:150,tt:325,semi:3000}, gas:.21, rail:4.5, county:90},
 {small:3.5, load:3.6, wage:17.36,price:{wagon:250,tt:1900,semi:8000,rig:15900}, gas:.30, rail:9, county:250}];
// What a big load pays, against the base rate, by vehicle and era.
const BIGPAY={tt:[0,1,1.75,2.4,4.2],semi:[0,1,1,3.9,6.9],rig:[0,1,1,1,9.4]};
// Miles to the gallon, and tires and repairs per mile in 1926 money.
const MPG={tt:13,semi:6,rig:5},WEAR={wagon:.004,tt:.012,semi:.035,rig:.04};
const LOAN={down:.2,days:120,rate:.06};
const milesCost=(k,e)=>{const p=ECON[e].small/1.9;return{fuel:k==='wagon'?.02*ECON[e].small:ECON[e].gas/MPG[k],wear:WEAR[k]*p}};
const ALMANAC={1:[
  ['A postage stamp','2¢','The first-class letter rate from 1883 to 1917. Postal Service history'],
  ['Moving a ton one mile by rail','0.78¢','What railroads earned in 1904. National Bureau of Economic Research'],
  ['A horse and wagon','$170','Our estimate. The average farm horse was worth about $108 in 1910, by a newspaper of the time'],
  ['A driver, for a day','$1.75','Our estimate']],
 2:[['A little truck','$600','Ford’s first one-ton truck, the Model TT. It really came in 1917, so ours is five years early'],
  ['Its speed','20 mph','Ford advised 15 mph, or 22 with special gearing'],
  ['Moving a ton one mile by rail','0.7¢','What railroads earned in 1912. National Bureau of Economic Research'],
  ['A postage stamp','2¢','Still. Postal Service history'],['A gallon of gas','15¢','Our estimate'],
  ['A driver, for a day','$2.25','Our estimate']],
 3:[['A semi','$3,000','The list price of a Mack AB chassis sold out of Chicago on June 25, 1926, according to its owner'],
  ['Its speed','30 mph','The top speed listed for that same truck'],
  ['A little truck','$325','The Model TT had come down from $600 by 1926'],
  ['A gallon of gas','21¢','The 1929 average, the first year in the federal table'],
  ['A postage stamp','2¢','Up to 3¢ for the war, then back down. Postal Service history'],
  ['A driver, for a day','$4.50','Our estimate'],['Hard times','1926 to 1927','A real slump in business, and short. The game picks its own dates']],
 4:[['A big rig','$15,900','The Eastern Freightliner, a sleeper tractor from 1950, sold for $15,871'],
  ['A driver, for a day','$17.36','Eight hours at $2.17, the average union scale on July 1, 1956. Bureau of Labor Statistics'],
  ['A gallon of gas','30¢','The 1956 average, from the Department of Energy'],
  ['A postage stamp','3¢','Until 1958. Postal Service history'],
  ['Landing a plane','$9.00','20¢ for every 1,000 pounds, from an old federal fee schedule still on the books. Parking is 10¢ and a hangar is 20¢. Ours weighs 45,000 pounds'],['An airport lease','$24','Our estimate. Half if you’ve been there in real life'],['A used semi','$8,000','Our estimate'],['A little truck','$1,900','Our estimate'],['Hard times','1957 to 1958','A real recession. The game picks its own dates']]};
if(typeof module!=="undefined")module.exports={ECON,BIGPAY,milesCost};
