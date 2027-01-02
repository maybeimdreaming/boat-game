import { CHAT_LIMIT, nameError, type ChatLine } from '../crew.ts';
import { colors, type Fleet } from '../fleet.ts';
import type { StoreKey } from '../sim/slots.ts';
import { HEAR } from '../voice.ts';
import { stepBack, voiceWay } from './sound.ts';
import { Voice, type Mode } from './voice.ts';
import worklet from './voice.worklet.ts?worker&url';
import './crew.css';

const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v5.5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/><path class="no" d="M4 3.5l16 17"/></svg>';
const SAYS = { off: 'Mic off', asking: 'Allow mic', ready: 'Hold to talk', open: 'Mic on', talking: 'Talking' } as const;
/** What the microphone and the list of captains need from the game. */
export interface Aboard { me(): { x: number; y: number; h: number }; say(title: string, sub: string): void; store: { get(k: StoreKey): string | null; set(k: StoreKey, v: string): void } }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export function crewUI(session: Fleet, map: string, leave: () => void, aboard: Aboard) {
  const dialog = el('dialog'), title = el('h2'), note = el('p'), error = el('small');
  const form = el('form'), input = el('input'), send = el('button'), close = el('button');
  const history = el('section'), box = el('button');
  const latest = el('div'), prompt = el('span'), speakers = el('em');
  const muted = new Set<string>(), said: ChatLine[] = [];
  let naming = true, unread = 0;
  dialog.id = 'crew-dialog';
  dialog.setAttribute('aria-labelledby', title.id = 'crew-heading');
  error.setAttribute('role', 'status');
  history.setAttribute('role', 'log');
  history.setAttribute('aria-label', 'Room chat');
  input.required = true;
  input.autocomplete = 'off';
  input.autocapitalize = 'off';
  send.type = 'submit';
  close.onclick = () => naming ? leave() : dialog.close();
  form.append(input, send);
  const aloud = el('div');
  aloud.id = 'crew-voice';
  dialog.append(title, note, aloud, history, error, form, close);
  document.body.append(dialog);
  // Keep text entry and shortcuts inside the dialog.
  dialog.onkeydown = e => e.stopPropagation();
  dialog.onpointerdown = e => e.stopPropagation();
  dialog.oncancel = e => { if (naming) { e.preventDefault(); leave(); } };
  // The box under the picture always shows the last few messages. Pressing it opens the whole chat, to read back or write.
  box.id = 'crew-chat';
  box.hidden = true;
  box.append(speakers, latest, prompt);
  speakers.hidden = true;
  document.getElementById('flip')!.after(box);

  function show() {
    const lines = said.filter(l => !muted.has(l.name.toLowerCase())).slice(-4);
    latest.replaceChildren(...lines.reverse().map(l => {
      const row = el('p'), who = el('b', l.name);
      who.style.color = colors[l.id - 1];
      row.append(who, ' ' + l.text);
      return row;
    }));
    if (!lines.length) latest.append(el('p', 'No messages yet'));
    prompt.textContent = unread ? unread + ' new' : 'Message the room';
    box.classList.toggle('new', unread > 0);
    box.setAttribute('aria-label', 'Room chat' + (unread ? ', ' + unread + ' new' : ''));
  }

  function open() {
    if (!dialog.open) dialog.showModal();
    input.focus();
    history.scrollTop = history.scrollHeight;
  }
  function username(message = '') {
    naming = true;
    box.hidden = history.hidden = aloud.hidden = true;
    title.textContent = 'Sail together';
    note.textContent = map + ' · Choose a username for this room. Other players will see your name, boat position and messages.';
    input.maxLength = 18;
    input.placeholder = 'Username';
    input.setAttribute('aria-label', 'Username');
    input.value = '';
    error.textContent = message || 'Use 3–18 letters, numbers or underscores. Start with a letter.';
    send.textContent = 'Join';
    close.textContent = 'Back to the title';
    open();
  }
  function chat() {
    if (!session.name) return username();
    naming = false;
    unread = 0;
    show();
    history.hidden = false;
    captains();
    title.textContent = 'Room chat and voice';
    note.textContent = map + ' · ' + session.name + ' · Your boat keeps moving while you chat.';
    input.maxLength = CHAT_LIMIT;
    input.placeholder = 'Message this room';
    input.setAttribute('aria-label', 'Message this room');
    error.textContent = '';
    send.textContent = 'Send';
    close.textContent = 'Back to sailing';
    open();
  }
  box.onclick = chat;

  // ---- voices ----
  /** Silences one name for this player only, both what they write and what they say. Every button for that name follows. */
  function muter(name: string) {
    const key = name.toLowerCase(), b = el('button');
    b.type = 'button';
    b.className = 'mute';
    b.dataset.who = key;
    b.dataset.name = name;
    b.onclick = () => { if (!muted.delete(key)) muted.add(key); for (const q of dialog.querySelectorAll<HTMLElement>('.mute')) if (q.dataset.who === key) label(q); show(); };
    label(b);
    return b;
  }
  function label(b: HTMLElement) {
    b.textContent = muted.has(b.dataset.who!) ? 'Unmute' : 'Mute';
    b.setAttribute('aria-label', b.textContent + ' ' + b.dataset.name);
  }
  const talk = el('button'), says = el('b'), sign = el('button'), toggle = el('button'), modes = el('div'), people = el('ul'), hint = el('p');
  const keys = !!globalThis.matchMedia?.('(hover: hover)').matches;
  const voice = new Voice(session, aboard.store.get('mic') === 'open' ? 'open' : 'hold', {
    way: voiceWay, worklet, keys, stepBack, say: aboard.say, me: aboard.me, muted: name => muted.has(name.toLowerCase()), changed: () => mic(),
  });
  talk.id = 'talk';
  talk.type = 'button';
  talk.hidden = true;
  talk.innerHTML = MIC;
  talk.append(says);
  // Held like a radio. A press that comes from a keyboard, a controller or a screen reader has no end, so it switches instead.
  talk.onpointerdown = e => { if (e.button) return; try { talk.setPointerCapture(e.pointerId); } catch { /* synthetic */ } voice.press('touch'); };
  talk.onpointerup = talk.onpointercancel = talk.onlostpointercapture = () => voice.release('touch');
  talk.onclick = e => { if (!e.detail) { if (latched) voice.release('latch'); else voice.press('latch'); latched = !latched && voice.mode === 'hold' && voice.on; } };
  talk.oncontextmenu = e => e.preventDefault();
  let latched = false;
  document.getElementById('ctl')!.append(talk);
  // Always somewhere on the screen while the microphone is on, even when the talk button is covered or put away.
  sign.id = 'mic-sign';
  sign.type = 'button';
  sign.hidden = true;
  sign.innerHTML = MIC;
  sign.append(el('b', 'Microphone on'));
  sign.setAttribute('aria-label', 'Microphone on. Press to turn it off');
  sign.onclick = () => voice.stop();
  document.body.append(sign);

  toggle.type = 'button';
  toggle.onclick = () => { if (voice.mic === 'off') void voice.start(); else voice.stop(); };
  modes.setAttribute('role', 'group');
  modes.setAttribute('aria-label', 'How to talk');
  for (const [m, text] of [['hold', 'Hold to talk'], ['open', 'Open microphone']] as const) {
    const b = el('button', text);
    b.type = 'button';
    b.dataset.m = m;
    b.onclick = () => { voice.setMode(m as Mode); aboard.store.set('mic', m); latched = false; mic(); };
    modes.append(b);
  }
  aloud.append(toggle, modes, hint, people);

  function mic() {
    const m = voice.mic, nobody = m === 'talking' && !voice.audience;
    talk.dataset.mic = m;
    says.textContent = nobody ? 'Nobody near' : SAYS[m];
    talk.setAttribute('aria-label', m === 'off' ? 'Turn the microphone on' : voice.mode === 'open' ? 'Turn the microphone off' : 'Hold to talk');
    toggle.textContent = m === 'off' ? 'Turn microphone on' : m === 'asking' ? 'Waiting for your browser' : 'Turn microphone off';
    toggle.classList.toggle('on', voice.on);
    for (const b of modes.children) { const on = (b as HTMLElement).dataset.m === voice.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    if (!voice.on) { sign.hidden = true; latched = false; }
  }
  /** Everybody in the room, how far off they are, and who is speaking. Rows stay put, so that a button doesn't vanish from under a finger. */
  function captains() {
    aloud.hidden = naming;
    toggle.hidden = modes.hidden = !session.voices;
    hint.textContent = !session.id ? 'Waiting for the server.' : !session.voices ? 'This room can\u2019t carry voices yet. Its server needs an update.'
      : voice.mode === 'open' ? 'Everybody near you hears you whenever you speak. Headphones keep other voices out of it.' : 'Hold the microphone button' + (keys ? ' or B' : '') + ', and everybody near you hears you.';
    const at = aboard.me(), speaking = new Set(voice.talking().map(t => t.id)), rows = new Map([...people.children].map(r => [(r as HTMLElement).dataset.key!, r as HTMLElement]));
    for (const p of session.players) {
      const key = p.id + p.name, d = Math.hypot(p.x - at.x, p.y - at.y);
      let row = rows.get(key);
      if (!row) {
        row = el('li');
        row.dataset.key = key;
        const who = el('b', p.name);
        who.style.color = colors[p.id - 1];
        row.append(who, el('span'), muter(p.name));
        people.append(row);
      }
      rows.delete(key);
      row.classList.toggle('speaking', speaking.has(p.id));
      const far = d < HEAR ? Math.round(d / 10) * 10 + ' m' : (d / 1852).toFixed(1) + ' nmi, too far to hear', text = speaking.has(p.id) ? 'Speaking, ' + far : far;
      if (row.children[1].textContent !== text) row.children[1].textContent = text;
    }
    for (const r of rows.values()) r.remove();
  }
  let beat = 0, heard = '';
  const timer = setInterval(() => {
    if (document.body.classList.contains('titled')) { if (voice.mic !== 'off') voice.stop(); return; }
    voice.tick();
    const there = session.voices && session.together;
    if (talk.hidden === there) { talk.hidden = !there; document.body.classList.toggle('voices', there); }
    const now = voice.talking(), key = now.map(t => t.id).join();
    if (key !== heard) {
      heard = key;
      speakers.hidden = !now.length;
      speakers.replaceChildren(...now.slice(0, 3).map(t => { const b = el('b', t.name); b.style.color = colors[t.id - 1]; return b; }));
    }
    if (++beat % 5) return;
    if (dialog.open && !naming) captains();
    if (!voice.on) return;
    mic();
    const r = talk.getBoundingClientRect();
    sign.hidden = r.width > 0 && talk.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }, 100);
  // B for a keyboard. Letting go counts wherever it happens.
  const down = (e: KeyboardEvent) => {
    const at = e.target as HTMLInputElement;
    if (e.code !== 'KeyB' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !session.voices || dialog.open || document.body.classList.contains('titled') || (at.tagName === 'INPUT' && at.type !== 'range')) return;
    voice.press('key');
  };
  const up = (e: KeyboardEvent) => { if (e.code === 'KeyB') voice.release('key'); }, away = () => voice.release();
  addEventListener('keydown', down);
  addEventListener('keyup', up);
  addEventListener('blur', away);
  mic();
  form.onsubmit = e => {
    e.preventDefault();
    const value = input.value.trim();
    const problem = naming ? nameError(value) : session.say(value);
    error.textContent = problem;
    if (problem) return;
    input.value = '';
    if (naming) {
      session.name = value;
      naming = false;
      box.hidden = false;
      show();
      dialog.close();
    } else input.focus();
  };
  session.onName = username;
  session.onError = message => { error.textContent = message; };
  session.onChat = (line: ChatLine) => {
    const { name, id, text } = line;
    const key = name.toLowerCase();
    if (muted.has(key)) return;
    const row = el('article'), label = el('strong', id + ' · ' + name), words = el('p', text);
    label.style.color = colors[id - 1];
    row.append(label);
    if (id !== session.id) {
      row.append(muter(name));
    }
    row.append(words);
    history.append(row);
    while (history.childElementCount > 60) history.firstElementChild!.remove();
    history.scrollTop = history.scrollHeight;
    said.push(line);
    if (said.length > 60) said.shift();
    if (!dialog.open && id !== session.id) unread = Math.min(99, unread + 1);
    show();
  };
  username();
  return {
    /** Asks for the name again, with the last one filled in. */
    rejoin(name: string) { username(); input.value = name; input.select(); },
    chat, voice, /** The window, while it is open. */ get window() { return dialog.open ? dialog : null; }, /** What the last button of the window does. */ back: () => close.click(),
    remove() {
      clearInterval(timer);
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('blur', away);
      voice.remove();
      document.body.classList.remove('voices');
      for (const e of [talk, sign, box]) e.remove();
      dialog.close();
      dialog.remove();
    },
  };
}
