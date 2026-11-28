// Bad-word filter. Used on forum posts, display names and bios.
// Matching words are replaced with their first letter and asterisks, e.g. "s***".
//
// STEMS also catch longer forms ("fucking", "shitty"); EXACT words only match on their own,
// so that ordinary words that contain them ("class", "assess", "Scunthorpe") are left alone.
// Add or remove words freely — keep them lowercase.

const STEMS = [
  'fuck', 'motherfuck', 'shit', 'bullshit', 'bitch', 'cunt', 'asshole', 'arsehole', 'bastard',
  'wank', 'twat', 'slut', 'whore', 'dickhead', 'jackass', 'douche', 'bollock',
  // slurs (hate speech)
  'faggot', 'kike', 'wetback', 'raghead', 'towelhead',
];
const EXACT = [
  'ass', 'arse', 'cock', 'cocks', 'piss', 'pissed', 'prick', 'pricks',
  // slurs (hate speech)
  'nigger', 'niggers', 'nigga', 'niggas', 'fag', 'fags', 'coon', 'coons', 'dyke', 'dykes', 'tranny', 'trannies',
  'retard', 'retards', 'retarded', 'spic', 'spics', 'chink', 'chinks', 'gook', 'gooks',
];

// Also catch a few common disguises: f*ck, sh1t, b!tch
const LEET = { '0': 'o', '1': 'i', '!': 'i', '3': 'e', '4': 'a', '@': 'a', '$': 's', '5': 's', '7': 't', '*': 'u' };
const normalise = w => w.toLowerCase().replace(/[01!34@$57*]/g, c => LEET[c]);

// a word starts and ends with a letter or digit, and may hide symbols inside (f*ck, sh!t)
const WORD = /[\p{L}\p{N}](?:[\p{L}\p{N}@$!*]*[\p{L}\p{N}])?/gu;

function censor(text) {
  if (typeof text !== 'string' || !text) return text;
  return text.replace(WORD, word => {
    const w = normalise(word);
    const bad = EXACT.includes(w) || STEMS.some(stem => w.startsWith(stem));
    return bad ? word[0] + '*'.repeat(Math.max(word.length - 1, 2)) : word;
  });
}

const hasBadWords = text => censor(text) !== text;

module.exports = { censor, hasBadWords };