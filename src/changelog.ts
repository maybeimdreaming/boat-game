// What changed in each version, newest first, in words for players. Shown in Controls, About.
// Shipping something players will notice? Add a version at the top, and give package.json the same number.
// Players read this, so nothing here may give away the hunt or anything else they are meant to find.
export interface Release { v: string; /** The day it came in, in US Central time. */ date: string; name: string; changes: readonly string[] }

export const CHANGELOG: readonly Release[] = [
  { v: '0.19.0', date: '2026-12-27', name: 'Turn it down a bit', changes: [
    'Six new volumes in the sound settings: weather and water, your motor, towns and harbors, wildlife, horn and bumps, and alerts. You hear a bit of each as you move it, even while paused',
    'The sound settings are the same everywhere now: in Controls, in the pause menu and on the title',
    'Turning the weather off turns off the thunder too, and the city volume also covers sirens and bridge bells',
    'The sound switch always shows whether you can hear anything, and works when the volume is at zero',
  ] },
  { v: '0.18.0', date: '2026-12-27', name: 'Nowhere in particular', changes: [
    'Self-driving no longer needs a destination. Press Start, or pick No destination under Where to?, and she sails around until you stop her',
    'With no destination she still looks after herself: low on battery or damaged, she heads for a dock',
    'Every road on all four maps has been tidied up: no more loose ends, odd loops or roads that miss each other',
    'Bridge columns no longer stand in the middle of a road',
  ] },
  { v: '0.17.3', date: '2026-12-27', name: 'After you', changes: [
    'Buttons that open a page on the boat\u2019s screen no longer flash the page up before the camera gets there',
  ] },
  { v: '0.17.2', date: '2026-12-27', name: 'Keep talking', changes: [
    'In a multiplayer room, a chatbox under the map always shows the latest messages. Press it to write or read back',
    'On unfolded phones and other mid-sized screens, riders and alerts come up between the speed and the map, clear of your boat',
    'The name of where you are going fades out instead of showing through a card',
  ] },
  { v: '0.17.1', date: '2026-12-27', name: 'A berth of your own', changes: [
    'Join a multiplayer room and you start at a random dock, never one where another player is',
    'Everybody makes their own character before they join a room. If you already have one, you go straight in',
  ] },
  { v: '0.17.0', date: '2026-12-27', name: 'Same boat, same sea', changes: [
    'Everyone in a multiplayer room now sails in the same world: the same weather, waves, tide and time of day',
    'Other boats, whales, drifting logs and harbor patrols are in the same place for all of you',
    'Call a drawbridge and it opens for everybody. Sink a boat and it is gone for everybody',
  ] },
  { v: '0.16.3', date: '2026-12-27', name: 'Easy on the ropes', changes: [
    'Lying at a dock runs more smoothly',
  ] },
  { v: '0.16.2', date: '2026-12-27', name: 'Fully insured', changes: [
    'In a multiplayer room, one ram in the side at full speed can now sink a boat, and a hard one can leave her slowly filling',
    'Everyone in a room pays for insurance by the day: more for a dearer boat, and more for each accident you have caused',
    'If somebody else sinks you, the insurance pays most of the bill. If it was your fault, you pay it all',
  ] },
  { v: '0.16.1', date: '2026-12-27', name: 'Clean walls', changes: [
    'Some buildings had speckled walls that flickered as you went past. They are clean now',
  ] },
  { v: '0.16.0', date: '2026-12-27', name: 'Get a move on', changes: [
    'Normal speed is much quicker: open water goes by five times faster, and trips that took ten minutes take about two',
    'She eases off near docks, so there is still time to line up and tie up',
    'The picture opens up and the camera drops closer to the water as she gathers speed',
    'Steering by hand is steadier at speed, and the waves roll at their own pace',
    'Arrival times are in your own minutes, and the time buttons now go 1\u00d7, 2\u00d7 and 4\u00d7',
  ] },
  { v: '0.15.1', date: '2026-12-27', name: 'Into the rafts', changes: [
    'When a boat goes down, her crew wave from an orange life raft',
    'Planks, drums, cushions and life rings bob up where she sank, drift with the wind and tide, and slide out of your way',
  ] },
  { v: '0.15.0', date: '2026-12-27', name: 'Bumper boats', changes: [
    'In a multiplayer room, boats are solid: run into a friend and you both feel it, and enough hard hits will sink a boat',
    'Tied up at a dock you are safe, and being sunk by another player costs nothing',
    'Time runs at one speed for everyone in a room, and nobody can pause it',
  ] },
  { v: '0.14.2', date: '2026-12-27', name: 'Out of the way', changes: [
    'On computers, ride requests come up in the bottom left corner, clear of the large alerts at the top',
  ] },
  { v: '0.14.1', date: '2026-12-27', name: 'Real thunder', changes: [
    'Thunder is recorded from real storms: a hard crack when it strikes close by, a long roll when it is far off',
    'Rain, downpours, rain on a roof, gales, wakes and water along a dock are real recordings too',
    'So are city traffic, passing cars, gulls, crickets, tree frogs, foghorns, ship horns and creaking docks',
  ] },
  { v: '0.14.0', date: '2026-12-27', name: 'Life in the streets', changes: [
    'Every city has proper streets now, with pavements, crossings, street lights and parked cars',
    'Shops have opened along them, with signs, awnings and windows that light up at night',
    'People are out walking, on balanced and full graphics',
    'Trees near you have leaves instead of smudges',
    'There are a few new things in each city to look out for',
  ] },
  { v: '0.13.0', date: '2026-12-26', name: 'Sail together', changes: [
    'On a multiplayer server, open an invite link and choose a username to sail with up to seven other skippers',
    'Find your friends by their flags and chart labels, then use Chat to plan a rendezvous or mute a player',
  ] },
  { v: '0.12.4', date: '2026-12-26', name: 'Around the block', changes: [
    'Look for striped fish stands, drink counters, bus stops and people out on the sidewalks when you drive through town',
    'Smaller streets have clearer edges and striped crossings near junctions',
  ] },
  { v: '0.12.3', date: '2026-12-26', name: 'Sounds of the coast', changes: [
    'Hear recorded thunder, wind and rain as storms roll in, breaking waves near the surf and birds near green shores',
    'Each sound downloads the first time you need it, and the boat still sounds alive offline',
  ] },
  { v: '0.12.2', date: '2026-12-26', name: 'Softer rain', changes: [
    'Rain is quieter and falls as one steady sound, without loud single drops',
    'Rain on a marina roof is a soft patter instead of a bubbling noise',
    'Water against the hull washes gently instead of blipping',
  ] },
  { v: '0.12.1', date: '2026-12-26', name: 'Washed ashore', changes: [
    'A big white coast guard cutter has run aground on every map: rusted through, plates torn open and her mast snapped. One on each, if you can find her',
  ] },
  { v: '0.12', date: '2026-12-26', name: 'Back at your fingertips', changes: [
    'A small live picture of what the self-driving sees stays in the corner while you drive or lie at a dock. One tap changes it to the map',
    'Battery, money, depth, pause, time speed, anchor, camera and horn are back on the driving view, on computers and phones',
    'On a wide window the boat\u2019s screen has a live map beside your boat, and pages open over it',
  ] },
  { v: '0.11', date: '2026-12-26', name: 'A world of sound', changes: [
    'Rain you can hear landing, drumming louder under a marina roof, with gusts that howl in the rigging and thunder that cracks close by or rolls in from far away',
    'Waves break on nearby shores, and small water laps at the hull when you stop',
    'Cities hum with traffic, car horns and clock bells, busiest at rush hour and quiet before dawn',
    'Harbors have gulls, ringing masts, creaking lines, cranes and bell buoys, and foghorns answer each other in fog',
    'Engines, ship horns, bridges overhead and drawbridge bells come from the side they are on',
    'Each place has its own animals by day and by night',
    'A new switch under Sound turns the city, harbor and wildlife off and leaves the weather and water',
  ] },
  { v: '0.10.3', date: '2026-12-26', name: 'A clearer look around', changes: [
    'The 360 view on the boat\u2019s screen shows the real scene around you, with no more streaks on the water at night or cut-up piers',
    'Tied up at a dock, the driving view looks at your boat from the water instead of from behind the pier',
    'The 360 view also works on the lightest graphics setting',
  ] },
  { v: '0.10.2', date: '2026-12-26', name: 'Man the lifeboats', changes: [
    'Other boats take damage when you hit them: they slow down, take on water, lean over and can sink',
    'Small boats go down after one hard ram. Ferries, tugs and ships take a great deal more',
    'Sink somebody and the harbor patrol comes looking for you, with a much bigger fine',
  ] },
  { v: '0.10.1', date: '2026-12-26', name: 'Phones, tidied up', changes: [
    'On phones, the stick, ride offers, notices, warnings and texts each keep to their own place, upright and sideways',
    'The labels around your boat on her screen stay clear of the speed, the buttons and the notch',
    'Start Self-Driving, Tie up and the speed limit no longer cover each other on small screens',
  ] },
  { v: '0.10', date: '2026-12-26', name: 'The boat\u2019s own screen', changes: [
    'A clearer view while you drive: your speed, self-driving, notices, riders and texts, and a Menu button',
    'Menu flies the camera down to the display at the helm, where the map, Schlooper, controls and everything else now live',
    'That display shows a 360 view of your surroundings, put together from the boat\u2019s own cameras',
    'Simple View is now a choice for that display, under Display',
    'Opening the menu pauses the game while you steer. When self-driving has the helm, the boat carries on',
    'Phones: a Take Over button while self-driving has the helm',
  ] },
  { v: '0.9.1', date: '2026-12-26', name: 'Sideways phones', changes: [
    'On a phone held sideways, the stick, Marina button, ride offers and texts no longer cover each other',
    'The Twinfin lines up with a marina\u2019s posts before leaving, so it no longer scrapes them',
    'The stranded skipper you can tow looks better up close',
    'This changelog',
  ] },
  { v: '0.9', date: '2026-12-25', name: 'Title film and wardrobe', changes: [
    'A film of Sock Boy, his boats and all four places plays behind the title menu',
    'A wardrobe for Sock Boy: ready-made outfits, hats, faces, clothes and extras',
    'Controllers: change what the buttons do, pick from three stick layouts, set the game speed and use every menu',
    'More graphics choices, including sharpness, shadows, reflections and frame rate',
    'Save and Quit on the title and pause menus',
    'Self-driving reads its cameras better, brakes more gently, gives whales more room and holds its place in a current',
    'Parcels show on deck, and the tow line pulls tight',
    'Ride offers can be accepted on phones held sideways',
  ] },
  { v: '0.8', date: '2026-12-25', name: 'More ways to earn', changes: [
    'New jobs: VIP charters, parcel runs, anchoring cruises, and tows for stranded boats',
    'Busy harbors pay higher fares for a while',
    'Full repairs are only at marinas now, and a tow costs more the farther you are from one',
    'Fares are higher and insurance is cheaper',
    'Rewards along the way in the artifact hunt',
    'A Light graphics level for basic computers, picked automatically',
    'Every road, bridge and dock joins the land, and cars stop for open drawbridges',
    'Better keyboard and screen reader support, clearer colors, and labels for places saved offline',
    'More ways for a trip to end badly, now with radio calls',
    'Many bug fixes',
  ] },
  { v: '0.7', date: '2026-12-25', name: 'Higher stakes', changes: [
    'A new game over scene, with a tow, insurance, a backup boat or an earlier save to get you going again',
    'Patrol radar and stealth upgrades',
    'Better trained self-driving in all four boats, and cleaner docking under marina roofs',
    'Dolphins, lighthouse beams and moving throttle levers',
    'Other boats dock and leave, and nobody takes a berth that\u2019s in use',
    'Pausing stops everything, and self-driving says why it slows down',
    'Fixed the picture flickering to black',
  ] },
  { v: '0.6', date: '2026-12-25', name: 'Empire Harbor', changes: [
    'A fourth place to sail: Empire Harbor, with its skyline, great bridges and drawbridges',
    'Marinas with covered berths, boat upgrades, paint, names and flags',
    'Start in the Skipjack 30 and buy the other boats as you earn',
    'A captain\u2019s log with ranks and harbors to discover, and a photo mode',
    'A pause menu, three save slots, and a code that moves a save to another device',
    'Ropes, charging cables and anchor chains that hang and swing',
    'Passengers step aboard properly',
    'New sounds for each boat, the anchor and the dock',
  ] },
  { v: '0.5', date: '2026-12-24', name: 'The Great Leaks', changes: [
    'A third place to sail: The Great Leaks, five joined lakes with 52 destinations',
    'Four boats: Skipjack 30, Solstice 41, Twinfin 44 and Ironclad 38',
    'A new start screen, and people going about their day on the docks',
    'A redrawn Simple View, with smoother dawns and sunsets',
    'Search for a destination by name',
    'Easier controls on phones held upright',
  ] },
  { v: '0.4', date: '2026-12-23', name: 'Flamingo Coast', changes: [
    'A second place to sail: Flamingo Coast, with beaches, canals, long keys and 18 drawbridges',
    'Foghorn Bay, a made-up bay, takes the place of the first map',
    'Long shadows, warmer sunsets, and fog that hides the towers',
    'What riders say arrives as texts',
    'Bigger tips for beating the estimate',
    'The patrol arrives sooner and locks the controls during a stop',
    'Smoother and sharper on phones',
  ] },
  { v: '0.3', date: '2026-12-23', name: 'Schlooper', changes: [
    'Schlooper, the ride app: pick people up, share the boat, and earn fares, tips and reviews',
    'A daily price for self-driving',
    'Drawbridges that open for your horn or on a timetable',
    'Weather that changes on the way: rain, squalls and fog banks',
    'Seven cameras, and self-driving that only knows about boats it can see',
    'Patrol boats out on the water, and bystanders who report you',
    'Swimmers, crab pots, jet skis, a dinghy race and drifting containers',
    'The hunt for the lost artifact',
    'Controller support, and trips that carry on after a reload',
  ] },
  { v: '0.2', date: '2026-12-23', name: 'Meet Sock Boy', changes: [
    'Sock Boy takes the helm, with a story and a character editor',
    'Damage, flooding and flat batteries, and trips that can end early',
    'Money, charging stations and paid repairs, and debt if you can\u2019t pay',
    'Harbor patrol warnings and tickets for speeding',
    'Day and night, electric motor sounds and a knitted title screen',
    'Mooring lines, a charging cable and an anchor',
    'Self-driving shows what it\u2019s thinking, and keeps clear of ferries',
  ] },
  { v: '0.1', date: '2026-12-22', name: 'First sail', changes: [
    'A boat that drives itself: pick a destination, and it plans a route, avoids traffic and docks',
    'Reality View, with a living sea, a city, bridges and landmarks',
    'Waves and wakes that rock the hull',
    'A choice of cameras, and a chart to pick places from',
    'Self-driving that practices while you play',
    'Installs as an app and works offline',
  ] },
];
/** "Dec 26, 2026", whatever time zone it's read in. */
export const dayOf = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });
