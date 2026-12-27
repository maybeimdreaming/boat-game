# Hosting a multiplayer session

Use Node.js 22.18 or newer. From the repository root run

```sh
npm ci
npm run build
npm run multiplayer
```

Open http://127.0.0.1:8080/crew and pick a username. The server redirects you to an invite URL. Joining the same URL in a second tab with a different name is a quick local test. For independent saves, use different browser profiles or devices.

## Invite another device

On a trusted local network, start the server with a reachable address. For example, if your computer’s LAN address is 192.168.1.20, run

```sh
HOST=192.168.1.20 PORT=8080 npm run multiplayer
```

Open the printed address on the host first. **Controls → Trips → Copy invite link** copies the current room link. On browsers without clipboard access, copy the address from the prompt. Share it only with players you trust. Anyone with the link can join while a slot is available. Loopback links work only on the same computer.

To pick a place, use `/crew?place=great-leaks`, substituting `foghorn`, `flamingo` or `empire-harbor` as desired. The default is Foghorn Bay. Each visit to `/crew` creates a fresh invite. Start a new room to change maps.

## Under way

- Everybody makes a character before joining their first room. Anyone who already has one goes straight to picking a username.
- Each player starts at a random dock that no other player is at. The boat arrives with the damage and charge it had. Riders already aboard come along, and a boat on tow is let go. Reloading the page, or a dropped connection, keeps you where you were.
- Names start with a letter and contain 3–18 ASCII letters, digits or underscores. Names are unique within a room, ignoring case. The filter checks common English profanity and spelling disguises. It can miss words or flag innocent ones.
- Look for numbered dots on the small chart and names on the full chart. Boats on the same berth separate on the chart. Cast off and move a few metres apart to see each other’s hulls.
- The chatbox under the map always shows the latest messages. Press it, or open **Trips → Room chat**, to talk to the room. Each message is limited to 180 characters and one send per second. Use **Mute** beside a sender to silence that name locally. The boat keeps moving with the chat window open.
- **Trips → Leave session** returns to solo play. Closing the page also disconnects. If the connection drops the game keeps running and tries to reconnect.
- Boats are solid to each other. A crash hurts both, a gentle touch hurts neither, and whoever is hit in the side comes off worse than whoever hits with the bow. A ram in the side at full speed can sink a boat outright, and a hard one can leave her slowly filling. Half speed costs about a quarter of the hull. Hitting piers, rocks and the bottom hurts as it does when sailing alone.
- Tied up at a dock, nobody can hurt you. Two boats that start on the same berth pass through each other until they are clear.
- Everyone in a room pays for insurance: one bill for every 24 minutes sailed there. A Skipjack 30 costs $10 a day, a Solstice 41 $24, an Ironclad 38 $33 and a Twinfin 44 $46. Each accident on your record adds a quarter, up to five, and a day without a new one takes one off. A bill you can't pay waits until you can. **Controls → Trips** shows the price and when the next bill is due.
- If another player sinks or disables you, insurance pays 75% of the claim or the tow. Whoever brought the speed to the crash is to blame. They get it on their record and pay in full for their own boat. Head on, both are to blame. Switching to another boat after losing one costs the same as the claim while in a room.
- Time runs at one speed for everyone, and nobody can pause it. Menus open while your boat sails on, so tie up first if you need a break.
- Everybody in a room sails in one world: the same weather, sea, tide, time of day, other boats, whales, drifting logs, drawbridges and harbor patrols. If one player calls a drawbridge it opens for all, and a boat somebody sinks is gone for everybody. When a room starts it is 9 in the morning.
- Still separate for each player: riders, money and careers, cars and people ashore, knocked over trees and lamp posts, and floating debris. 

## Hosting details

The Node process serves the production build from `dist/` and accepts same-origin WebSocket upgrades at `/sail`. Run it from the project root with its TypeScript source and production dependencies. Rebuild after client changes. The Vite development server and static hosting alone do not provide multiplayer.

For Internet play, put a TLS reverse proxy in front of the loopback listener. Forward the whole site, including WebSocket upgrades on `/sail`, to the same process. Set `PUBLIC_ORIGIN=https://your-game.example` to the exact external origin. Keep the Node listener private, set proxy connection limits and avoid logging invite query strings. Use HTTPS for Internet play. Plain HTTP on the LAN is unencrypted.

The server accepts up to 128 sockets and eight boats per map and room. It sends position snapshots ten times a second. It checks message size, shape, membership and rate. It passes a crash on only between two boats that are close together and out on the water, and drops the rest. Clients supply their own movement and report their own crashes. This is for friendly sessions, with no accounts or verified identity. An empty room is kept for two minutes, so a dropped connection doesn't lose its world. Using the link after that starts the room afresh. The server keeps no chat history or save data. Each tab keeps up to 60 chat lines until it leaves.

The server also runs the world of each room, from the maps in `public/data/`, or `dist/data/` if that is missing. No extra setting is needed. If it finds neither, it says so in its log and rooms still work, but each player then has a world of their own. Each running room takes roughly 2 to 8% of one processor core. The process needs about 200 to 600 MB of memory, depending on how many maps are in use. Each player receives about 2 to 4 KB a second, and 40 to 85 KB on joining.

**Updating the server.** The world runs on the server, so it must run the same version as the game. After pulling a new version run `npm ci`, then `npm run build`, and restart `npm run multiplayer` with the same settings. Players should then reload the page.

## Verification

Run `node --test test/multiplayer.test.ts test/oneworld.test.ts` for the HTTP and WebSocket integration checks. For a live check, open the same invite on two devices, exchange messages, change hulls, drive apart, compare both chart markers, the weather and the boats around you, run into each other and leave one session. Confirm the departed boat disappears.
