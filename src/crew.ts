// The same rules give immediate feedback in the dialog and are enforced again by the server.
export const CHAT_LIMIT = 180;
export interface ChatLine { name: string; id: number; text: string }

const substitutions: Record<string, string> = {
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g',
  '@': 'a', '$': 's', '!': 'i', '|': 'i', '+': 't',
};
function offensive(value: string) {
  const folded = value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[01345789@$!|+]/g, c => substitutions[c]);
  const plain = folded.replace(/[^a-z]/g, '');
  const compact = plain.replace(/(.)\1+/g, '$1');
  return /fuck|fuk|fck|shit|bitch|cunt|dick|pussy|cock|asshole|bastard|wanker|whore|slut|nigg[ae]|fagg?ot|retard|douche|bollocks|dumbass|jackass|dildo|porn|penis|vagina|handjob|blowjob|fagg|piss|cumshot|rimjob|nazi|kike/.test(plain)
    || /fuck|shit|bitch|cunt|ashole|nig[ae]r|fagot|wanker/.test(compact)
    || /(?:^|[^a-z])(ass|arse|fag|anus|sex|twat|cum|tits|boobs)(?:$|[^a-z])/.test(value.toLowerCase())
    || /^(ass|arse|fag|anus|sex|twat|cum|tits|boobs)$/.test(plain);
}

export function nameError(name: unknown): string {
  if (typeof name !== 'string' || !/^[a-z][a-z0-9_]{2,17}$/i.test(name))
    return 'Use 3–18 letters, numbers or underscores. Start with a letter.';
  if (offensive(name) || offensive(name.replace(/[0-9_]/g, '')) || /^(admin|server|system|moderator)$/i.test(name)) return 'Choose a different username.';
  return '';
}

export function chatError(text: unknown): string {
  if (typeof text !== 'string' || !text.trim() || text.length > CHAT_LIMIT || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text))
    return 'Send a single line of up to ' + CHAT_LIMIT + ' characters.';
  return offensive(text) ? 'Please keep chat friendly.' : '';
}
