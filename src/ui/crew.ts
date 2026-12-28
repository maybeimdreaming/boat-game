import { CHAT_LIMIT, nameError, type ChatLine } from '../crew.ts';
import { colors, type Fleet } from '../fleet.ts';
import './crew.css';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export function crewUI(session: Fleet, map: string, leave: () => void) {
  const dialog = el('dialog'), title = el('h2'), note = el('p'), error = el('small');
  const form = el('form'), input = el('input'), send = el('button'), close = el('button');
  const history = el('section'), box = el('button');
  const latest = el('div'), prompt = el('span');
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
  dialog.append(title, note, history, error, form, close);
  document.body.append(dialog);
  // Keep text entry and shortcuts inside the dialog.
  dialog.onkeydown = e => e.stopPropagation();
  dialog.onpointerdown = e => e.stopPropagation();
  dialog.oncancel = e => { if (naming) { e.preventDefault(); leave(); } };
  // The box under the picture always shows the last few messages. Pressing it opens the whole chat, to read back or write.
  box.id = 'crew-chat';
  box.hidden = true;
  box.append(latest, prompt);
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
    box.hidden = history.hidden = true;
    title.textContent = 'Sail together';
    note.textContent = map + ' · Choose a username for this room. Other players will see your name, boat position and messages.';
    input.maxLength = 18;
    input.placeholder = 'Username';
    input.setAttribute('aria-label', 'Username');
    input.value = '';
    error.textContent = message || 'Use 3–18 letters, numbers or underscores. Start with a letter.';
    send.textContent = 'Join';
    close.textContent = 'Play solo';
    open();
  }
  function chat() {
    if (!session.name) return username();
    naming = false;
    unread = 0;
    show();
    history.hidden = false;
    title.textContent = 'Room chat';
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
      const mute = el('button', 'Mute');
      mute.setAttribute('aria-label', 'Mute ' + name);
      mute.onclick = () => {
        const off = muted.has(key);
        if (off) muted.delete(key); else muted.add(key);
        mute.textContent = off ? 'Mute' : 'Unmute';
        mute.setAttribute('aria-label', mute.textContent + ' ' + name);
        show();
      };
      row.append(mute);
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
  return { chat, remove() { dialog.close(); dialog.remove(); box.remove(); } };
}
