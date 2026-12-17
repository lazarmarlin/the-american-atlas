/**
 * Where tapping "Listening to … on Spotify" goes: a search for the song in the app it's
 * playing in. These are the apps' own web addresses, which Android hands to the app when it's
 * installed (and open the website when it isn't). An app with no search link: a web search.
 */
const SEARCH: Record<string, (q: string) => string> = {
  spotify: (q) => `https://open.spotify.com/search/${q}`,
  "youtube music": (q) => `https://music.youtube.com/search?q=${q}`,
  youtube: (q) => `https://www.youtube.com/results?search_query=${q}`,
  "apple music": (q) => `https://music.apple.com/us/search?term=${q}`,
  "amazon music": (q) => `https://music.amazon.com/search/${q}`,
  pandora: (q) => `https://www.pandora.com/search/${q}/all`,
  soundcloud: (q) => `https://soundcloud.com/search?q=${q}`,
  deezer: (q) => `https://www.deezer.com/search/${q}`,
  tidal: (q) => `https://listen.tidal.com/search?q=${q}`,
  audible: (q) => `https://www.audible.com/search?keywords=${q}`,
};

export function songLink(song: { title: string; artist?: string; app?: string }) {
  const q = encodeURIComponent([song.title, song.artist].filter(Boolean).join(" ").trim());
  const search = SEARCH[(song.app ?? "").trim().toLowerCase()];
  return search ? search(q) : `https://www.google.com/search?q=${q}`;
}
