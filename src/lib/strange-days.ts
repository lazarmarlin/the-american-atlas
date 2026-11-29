// Generated from data/strange-days.csv by scripts/gen-strange-days.py. Edit the CSV, then regenerate:
//   python3 scripts/gen-strange-days.py data/strange-days.csv src/lib/strange-days.ts

export type StrangeDay = {
  id: string;
  title: string;
  /** What happens on your screen. */
  see: string;
  /** The clipping. */
  card: string;
  place: string;
  when: string;
  /** Its anniversary (likely that day). */
  month?: number;
  day?: number;
  /** Days the anniversary lasts, from that date (default 1). */
  span?: number;
  /** A little likelier in these months. */
  months?: number[];
  /** Only after dark. */
  night?: boolean;
  /** What drifts across the screen. */
  glyph: string;
  /** A field guide creature it's about. */
  creature?: string;
};

export const STRANGE_DAYS: StrangeDay[] = [
  {"id": "meat-from-a-clear-sky", "title": "Meat from a clear sky", "see": "Something hits the ground around you and it is not rain.", "card": "On March 3, 1876, flakes of meat fell on a farm near Olympia Springs, in Bath County, Kentucky. A doctor said it looked like lung. The best explanation is still a flock of vultures that threw up in flight.", "place": "Bath County, Kentucky", "when": "March 3, 1876", "month": 3, "day": 3, "glyph": "🥩"},
  {"id": "fish-on-dry-ground", "title": "Fish on dry ground", "see": "Small fish are scattered where you are, and none of them are in the water.", "card": "On October 23, 1947, fish fell on Marksville, Louisiana. A biologist who was there wrote it up. People picked them up and cooked them.", "place": "Marksville, Louisiana", "when": "October 23, 1947", "month": 10, "day": 23, "glyph": "🐟"},
  {"id": "a-giant-in-the-dirt", "title": "A giant in the dirt", "see": "The map says something huge is buried under you. You dig it up. It is a petrified man.", "card": "In October 1869 a farmer near Cardiff, New York, dug up a ten-foot stone giant. It had been carved, buried, and then found. P. T. Barnum made his own copy when he could not buy it.", "place": "Cardiff, New York", "when": "October 16, 1869", "month": 10, "day": 16, "glyph": "🗿"},
  {"id": "a-second-giant", "title": "A second giant", "see": "Another stone man turns up under you. This one does not last.", "card": "In 1877 another stone man turned up in Beulah, Colorado. Same hoaxer as the Cardiff Giant. This one was exposed within about a year.", "place": "Beulah, Colorado", "when": "1877", "glyph": "🗿"},
  {"id": "something-just-landed", "title": "Something just landed", "see": "For a minute the map insists a cylinder came down nearby.", "card": "On October 30, 1938, a radio play put a Martian landing in Grover's Mill, New Jersey. Some people believed the broadcast. The panic was real in places and much smaller than the newspapers later said.", "place": "Grover's Mill, New Jersey", "when": "October 30, 1938", "month": 10, "day": 30, "glyph": "🛸"},
  {"id": "the-turtle-nobody-caught", "title": "The turtle nobody caught", "see": "A pond near you has a snapping turtle the size of a car. It slips away.", "card": "In the summer of 1949 a man in Churubusco, Indiana, said one lived in his lake. The town tried to haul it out. They never did. The town still calls itself Turtle Town.", "place": "Churubusco, Indiana", "when": "Summer 1949", "months": [6, 7, 8], "glyph": "🐢", "creature": "beast-of-busco"},
  {"id": "pits-in-the-glass", "title": "Pits in the glass", "see": "A few pits show on the screen. They were always there.", "card": "In April 1954, drivers around Bellingham, Washington, decided their windshields were being eaten. Police took thousands of calls. The pits were ordinary. People only saw them once the papers said to look.", "place": "Bellingham, Washington", "when": "April 1954", "months": [4], "glyph": "🔍"},
  {"id": "the-night-the-stars-fell", "title": "The night the stars fell", "see": "After dark the sky over you fills with meteors.", "card": "On November 13, 1833, a meteor storm did this across the eastern half of the country. People thought the world was ending. It was the Leonids, and it started the study of meteor showers.", "place": "Eastern United States", "when": "November 13, 1833", "month": 11, "day": 13, "glyph": "☄️", "night": true, "span": 8},
  {"id": "a-ship-before-airplanes", "title": "A ship before airplanes", "see": "A lit cigar crosses your sky and does not land.", "card": "In 1896 and 1897, newspapers from California to the Midwest reported airships. The Wright brothers would not fly until 1903. Some of the reports were jokes that the next paper printed as news.", "place": "California to the Midwest", "when": "1896–1897", "glyph": "🚬"},
  {"id": "life-on-the-moon", "title": "Life on the moon", "see": "The moon on your map grows bats, bison, and a beach.", "card": "In August 1835 the New York Sun ran a series claiming a famous astronomer had seen all of that through a giant telescope. He had not. He was in South Africa. The paper's sales went up anyway.", "place": "New York City", "when": "August 1835", "months": [8], "glyph": "🌕"},
  {"id": "the-mermaid-in-the-jar", "title": "The mermaid in the jar", "see": "A mermaid shows up and it looks wrong.", "card": "In 1842 Barnum showed New York a Feejee mermaid. It was a monkey sewn to a fish. He did not build it. He rented it and wrote the sign.", "place": "New York City", "when": "1842", "glyph": "🧜"},
  {"id": "a-serpent-for-the-hotel", "title": "A serpent for the hotel", "see": "A lake monster surfaces near you, then the card admits it was wires.", "card": "In 1855 a hotel on Silver Lake, in Perry, New York, did a good summer after guests came to see the serpent. Two years later the hotel burned and the machinery was in the attic.", "place": "Perry, New York", "when": "1855", "glyph": "🐍"},
];
