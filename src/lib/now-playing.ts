/**
 * Share what I'm listening to (Settings › Chats): the phone app's NowPlayingService sees the song
 * playing (Spotify and the rest) and tells the server when it changes; friends see it by your
 * name in your chat. Off by default, and it needs Android's notification access.
 */
import { registerPlugin } from "@capacitor/core";

export type NowPlayingStatus = { on: boolean; access: boolean; playing?: { title: string; artist: string; app: string } };
type Native = {
  status: () => Promise<NowPlayingStatus>;
  setSharing: (o: { on: boolean }) => Promise<void>;
  openAccess: () => Promise<void>;
};
let plugin: Native | null = null;
const native = () => (plugin ??= registerPlugin<Native>("NowPlaying"));

export const nowPlayingStatus = () => native().status();
export const setSharingListening = (on: boolean) => native().setSharing({ on });
export const openListeningAccess = () => native().openAccess();
