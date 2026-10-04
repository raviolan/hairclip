export const symbolShortcodes = [':swirl:', ':heart:', ':face:'] as const;
export type SymbolShortcode = (typeof symbolShortcodes)[number];

export const symbolLabels: Record<SymbolShortcode, string> = {
  ':swirl:': '⋆˚꩜｡',
  ':heart:': '❤︎',
  ':face:': '☺︎',
};

export const symbolInputHints: Record<SymbolShortcode, string> = {
  ':swirl:': '🌀',
  ':heart:': 'Heart emoji',
  ':face:': 'Face emoji',
};

// Keep this deliberately curated. It is not an emoji classifier: only these
// sequences are accepted as Hairclip symbols.
const heartAliases = [
  '❤️‍🔥', '❤️‍🩹', '❤‍🔥', '❤‍🩹', '❤️', '❤︎', '❤', '♥️', '♥︎', '♥',
  '🩷', '🩵', '💜', '💙', '💚', '💛', '🧡', '🖤', '🤍', '🤎', '💔', '💖', '💗', '💓', '💞', '💕', '💘', '💝', '💟',
  '♡', 'ꨄ', '𐙚', 'ᥫ᭡',
];
const faceAliases = [
  '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🙂', '🙃', '😊', '😇', '🥰', '😍', '🤩', '😘', '😋', '😎', '🤓', '🤠', '🥳',
  '☺️', '☺︎', '☺',
];
const swirlAliases = ['🌀', '⋆˚꩜｡', '☆', '★', '✦', '✧', '⋆', '˚', '°', '•', '·', '⟡', '୨ৎ'];

const aliases: Array<[string, SymbolShortcode]> = [
  ...heartAliases.map((value) => [value, ':heart:'] as [string, SymbolShortcode]),
  ...faceAliases.map((value) => [value, ':face:'] as [string, SymbolShortcode]),
  ...swirlAliases.map((value) => [value, ':swirl:'] as [string, SymbolShortcode]),
].sort(([left], [right]) => right.length - left.length);

export type MessageNormalization = { text: string; unsupported: string[] };

export function normalizeHairclipMessage(input: string): MessageNormalization {
  let remaining = input.replace(/[\u2018\u2019]/g, "'");
  let text = '';
  const unsupported: string[] = [];
  while (remaining.length) {
    const canonical = symbolShortcodes.find((shortcode) => remaining.startsWith(shortcode));
    if (canonical) { text += canonical; remaining = remaining.slice(canonical.length); continue; }
    const alias = aliases.find(([value]) => remaining.startsWith(value));
    if (alias) { text += alias[1]; remaining = remaining.slice(alias[0].length); continue; }
    const codePoint = remaining.codePointAt(0)!;
    const character = String.fromCodePoint(codePoint);
    if (codePoint >= 0x20 && codePoint <= 0xf6) text += character;
    else unsupported.push(character);
    remaining = remaining.slice(character.length);
  }
  return { text, unsupported };
}

export const canonicalMessage = (input: string) => normalizeHairclipMessage(input).text;
export const isCanonicalHairclipMessage = (input: string) => {
  const normalized = normalizeHairclipMessage(input);
  return normalized.unsupported.length === 0 && normalized.text === input;
};

export type SymbolToken = { kind: 'text'; value: string } | { kind: 'symbol'; value: SymbolShortcode };
export function tokenizeHairclipMessage(input: string): SymbolToken[] {
  const text = canonicalMessage(input);
  const tokens: SymbolToken[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const symbol = symbolShortcodes.find((shortcode) => text.startsWith(shortcode, cursor));
    if (symbol) { tokens.push({ kind: 'symbol', value: symbol }); cursor += symbol.length; continue; }
    const next = symbolShortcodes.map((shortcode) => text.indexOf(shortcode, cursor)).filter((index) => index >= 0);
    const end = next.length ? Math.min(...next) : text.length;
    tokens.push({ kind: 'text', value: text.slice(cursor, end) });
    cursor = end;
  }
  return tokens;
}
