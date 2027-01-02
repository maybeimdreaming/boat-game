# Hosting a multiplayer session

Use Node.js 22.18 or newer. From the repository root run

```sh
npm ci
npm run build
npm run multiplayer
```

Open http://127.0.0.1:8080/crew and pick a username. The server redirects you to an invite URL. Joining the same URL in a second tab with a different name is a quick local test. Each tab plays a game of its own in the room.

## Invite another device

On a trusted local network, start the server with a reachable address. For example, if your computer’s LAN address is 192.168.1.20, run

```sh
HOST=192.168.1.20 PORT=8080 npm run multiplayer
```

Open the printed address on the host first. **Controls → Trips → Copy invite link** copies the current room link. On browsers without clipboard access, copy the address from the prompt. Share it only with players you trust. Anyone with the link can join while a slot is available. Loopback links work only on the same computer.

To pick a place, use `/crew?place=great-leaks`, substituting `foghorn`, `flamingo` or `empire-harbor` as desired. The default is Foghorn Bay. Each visit to `/crew` creates a fresh invite. Start a new room to change maps.

## Under way

- Everybody makes a character before joining their first room. Anyone who already has one goes straight to picking a username.
- Each player starts at a random dock that no other player is at. Reloading the page, or a dropped connection, keeps you where you were.
- Giving up the boat over a bill you can't pay ends that game. You leave the room for a moment, come to the character screen and the username page with both filled in, and join again with a fresh start at a new random dock. Your saves are not touched.
- A room is a game of its own. Everybody starts it with the starter boat and the same money, and brings only their character. It has no saving and no loading, and ends when you leave: your own game is there as you left it. It is kept in the browser tab, so reloading the page carries on.
- Names start with a letter and contain 3–18 ASCII letters, digits or underscores. Names are unique within a room, ignoring case. The filter checks common English profanity and spelling disguises. It can miss words or flag innocent ones.
- Look for numbered dots on the small chart and names on the full chart. Boats on the same berth separate on the chart. Cast off and move a few metres apart to see each other’s hulls.
- The chatbox under the map always shows the latest messages. Press it, or open **Trips → Room chat**, to talk to the room. Each message is limited to 180 characters and one send per second. Use **Mute** beside a sender to silence that name locally. The boat keeps moving with the chat window open.
- Talk to captains near you with the microphone button, which takes the place of pause and faster time in a room, or with **B** on a keyboard. The first press asks your browser for the microphone. After that, hold to talk. On a controller, the button for slower time (D-pad left) talks, or give talking a button of its own in **Controls → Controller**. Nobody needs a microphone to listen.
- Voices are as loud as you are near and come from the side the other boat is on. Side by side you hear every word, at 200 m it is a shout across the water, and past 400 m there is nothing. The rest of the game turns down a little while somebody near speaks.
- The chatbox shows who is speaking. Press it for everybody’s distance, **Mute** for anyone you don’t want to hear or read, **Open microphone** if you would rather not hold a button, and **Turn microphone off**. Use headphones with an open microphone, above all on a phone. How loud voices are is in **Controls → Sound**.
- A red sign or the lit button shows for as long as the microphone is on. It goes off by itself when you leave the room, or after a minute away from the page.
- **Trips → Leave session** ends the room for you and opens the title screen. Closing the page also disconnects. If the connection drops the game keeps running and tries to reconnect.
- Everybody is shown where they are now, not where they were when the news left them, so what you see of a crash is what the other captain sees. Boats bump, slide along each other, push and spin, and one that lies still can be shoved along.
- Boats are solid to each other. A crash hurts both, a gentle touch hurts neither, and whoever is hit in the side comes off worse than whoever hits with the bow. A ram in the side at full speed can sink a boat outright, and a hard one can leave her slowly filling. Half speed costs about a quarter of the hull. Hitting piers, rocks and the bottom hurts as it does when sailing alone.
- Tied up at a dock, nobody can hurt you. Two boats that start on the same berth pass through each other until they are clear.
- Everyone in a room pays for insurance: one bill for every 24 minutes sailed there. A Skipjack 30 costs $10 a day, a Solstice 41 $24, an Ironclad 38 $33 and a Twinfin 44 $46. Each accident on your record adds a quarter, up to five, and a day without a new one takes one off. A bill you can't pay waits until you can. **Controls → Trips** shows the price and when the next bill is due.
- If another player sinks or disables you, insurance pays 75% of the claim or the tow. Whoever brought the speed to the crash is to blame. The server works that out for both, and how hard it was. They get it on their record and pay in full for their own boat. Head on, both are to blame. Switching to another boat after losing one costs the same as the claim while in a room.
- Time runs at one speed for everyone, and nobody can pause it. Menus open while your boat sails on, so tie up first if you need a break.
- Everybody in a room sails in one world: the same weather, sea, tide, time of day, other boats, whales, drifting logs, drawbridges and harbor patrols. If one player calls a drawbridge it opens for all, and a boat somebody sinks is gone for everybody. Trees and lamp posts that somebody drives over go down for all. Other captains’ boats leave wakes that rock yours, and push floating debris aside. When a room starts it is 9 in the morning.
- Still separate for each player: riders, money and careers, and which cars and people are about ashore, though cars stop for every captain and are shoved aside by all. Debris is the same when a boat goes down and may drift apart slowly afterwards. Somebody whose connection goes quiet for more than a second or so can’t be run into until they are heard of again.

## Hosting details

The Node process serves the production build from `dist/` and accepts same-origin WebSocket upgrades at `/sail`. Run it from the project root with its TypeScript source and production dependencies. Rebuild after client changes. The Vite development server and static hosting alone do not provide multiplayer.

For Internet play, put a TLS reverse proxy in front of the loopback listener. Forward the whole site, including WebSocket upgrades on `/sail`, to the same process. Set `PUBLIC_ORIGIN=https://your-game.example` to the exact external origin. Keep the Node listener private, set proxy connection limits and avoid logging invite query strings. Use HTTPS for Internet play. Plain HTTP on the LAN is unencrypted.

The server accepts up to 128 sockets and eight boats per map and room. It sends everybody’s position ten times a second, or passes it on at once, twenty times a second, between boats within 200 m of each other. It checks message size, shape, membership and rate. A game only says that it ran into somebody, and when. The server finds the crash in what both had said about where they were, works out how hard it was and who was to blame, and tells both the same. It drops a report of boats that were not near each other then. Clients supply their own movement. This is for friendly sessions, with no accounts or verified identity. An empty room is kept for two minutes, so a dropped connection doesn't lose its world. Using the link after that starts the room afresh. The server keeps no chat history, speech or save data. Each tab keeps up to 60 chat lines until it leaves.

**Voices.** Speech goes over the same `/sail` connection as positions, through this server, and only on to players in the room within 430 m of the speaker. It is never stored or written to a log. Players never connect to each other, so they don’t learn each other’s addresses, and there is no outside service, extra port or setting. Browsers only give a page the microphone over HTTPS or on the same computer, so a plain HTTP address on your own network has no voices. A proxy that adds a `Permissions-Policy` header has to leave `microphone` allowed for the site itself. One speaker sends about 8 KB a second, and as much goes out to everybody near enough to hear: about 0.5 Mbit/s of upload with one person speaking to seven, and 4 at the very most, with eight talking at once. A player whose connection is behind misses speech, never positions. Games from before voices get none and carry on as they were.

The server also runs the world of each room, from the maps in `public/data/`, or `dist/data/` if that is missing. No extra setting is needed. If it finds neither, it says so in its log and rooms still work, but each player then has a world of their own. Each running room takes roughly 2 to 8% of one processor core. The process needs about 200 to 600 MB of memory, depending on how many maps are in use. Each player receives about 2 to 5 KB a second, up to 20 KB with eight boats close together, and 40 to 85 KB on joining.

**Updating the server.** The world runs on the server, so it must run the same version as the game. After pulling a new version run `npm ci`, then `npm run build`, and restart `npm run multiplayer` with the same settings. Players should then reload the page.

## Verification

Run `node --test test/multiplayer.test.ts test/oneworld.test.ts test/mates.test.ts test/voice.test.ts` for the HTTP and WebSocket integration checks and for crashes on slow lines. `node tools/rooms-lab.ts` tries a dozen kinds of crash on four kinds of line in a few seconds and prints what each player saw. For a live check, open the same invite on two devices, exchange messages, change hulls, drive apart, compare both chart markers, the weather and the boats around you, run into each other and leave one session. Confirm the departed boat disappears. For voices, sail within 100 m of each other, talk both ways, then drive apart until they fade, and try one phone without headphones.
