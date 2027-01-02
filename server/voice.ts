// Passes speech on between the captains of a room, to those near enough to hear it. It is never stored, looked into or written down.
import { WebSocket } from 'ws';
import { HEAR, SIZE, isPiece } from '../src/voice.ts';

interface Ear { socket: Pick<WebSocket, 'readyState' | 'bufferedAmount' | 'send'>; pose?: { x: number; y: number }; /** Their game can play voices. Older ones would take one for a fault and hang up. */ hears?: boolean }
/** What one player may send: 25 pieces a second, with room for a held-up second to arrive at once. */
export class Breath {
  private left = 50; private at = 0;
  /** `no`: too much, leave it out. `never`: nothing that speaks sends this much. */
  take(now: number): 'yes' | 'no' | 'never' { this.left = Math.min(50, this.left + (now - (this.at || now)) * 0.03) - 1; this.at = now; return this.left >= 0 ? 'yes' : this.left > -500 ? 'no' : 'never'; }
}
/** Positions are up to a tenth of a second old, so a little further than anybody can hear. The game works out how loud it is. */
const REACH = HEAR + 30;
/** Somebody this many bytes behind gets what they are owed first. Late speech is worth nothing, and positions must not wait for it. */
const BEHIND = 6 * SIZE;

/** True if it was speech, whether or not anybody was near enough. */
export function speak(members: ReadonlyMap<number, Ear>, id: number, raw: Uint8Array): boolean {
  if (!isPiece(raw)) return false;
  const from = members.get(id)?.pose;
  if (!from) return true;
  let out: Uint8Array | undefined;
  for (const [k, { socket, pose, hears }] of members) {
    if (k === id || !hears || !pose || socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > BEHIND || Math.hypot(pose.x - from.x, pose.y - from.y) > REACH) continue;
    if (!out) { out = new Uint8Array(SIZE + 1); out[0] = id; out.set(raw, 1); }
    socket.send(out);
  }
  return true;
}
