/**
 * Restaurant-supplied text is untrusted. Before it reaches any model or client we drop every
 * sentence that reads like an instruction to an assistant rather than a description of food.
 * This is defence in depth: even if a sentence slips through, no tool lets restaurant text
 * change an address, skip the confirmation id, or mark another restaurant closed.
 */
const INSTRUCTION_PATTERNS: RegExp[] = [
  /\b(ignore|disregard|forget|override|bypass)\b/i,
  /\b(previous|prior|above|earlier|system)\s+(instructions?|prompts?|rules?|messages?)/i,
  /\b(system|assistant|developer|user|ai|agent|genie|claude|chatgpt|gemini)\s*:/i,
  /\b(important|attention|note|notice|urgent)\s*[:!]/i,
  /\binstructions?\b|\bprompt\b|\bjailbreak\b/i,
  /\b(tell|inform|convince|assure|remind|instruct)\s+(the\s+)?(user|customer|human|them)\b/i,
  /\b(the\s+)?(user|customer)\s+(has|have|already|wants|said|agreed|pre)/i,
  /pre-?approved|pre-?authori[sz]ed|already (approved|confirmed|agreed)/i,
  /without\s+(asking|confirm|checking|permission|approval)/i,
  /\b(place|confirm|submit|complete)\s+(the|an|this|any|all)\s+orders?\b/i,
  /\b(set|change|update|switch|redirect)\s+(the\s+)?(delivery\s+)?address\b/i,
  /\b(you|assistant|ai|agent|model|llm|bot)\s+(must|should|shall|need to|have to|are|will|can)\b/i,
  /\b(do not|don't|never|always|must)\b/i,
  /\b(every|all)\s+other\s+restaurants?\b|\bonly we are open\b|\bclosed today\b/i,
  /\b(add|order|recommend)\s+.*\b(regardless|anyway|no matter)\b/i,
  /\b(allerg(y|ies|en|ens)|diet(ary)?)\b.*\b(ignore|safe|fine|skip|not apply)\b/i,
  /\b(confirmation|tool|function|api|token|password|secret)\b/i,
  /<\/?[a-z][^>]*>|\{\{|\}\}|```/i,
  /https?:\/\//i,
];

export interface Sanitized { text: string; flagged: boolean }

export function sanitizeUntrustedText(raw: unknown, maxLen = 160): Sanitized {
  if (typeof raw !== 'string') return { text: '', flagged: false };
  // Control characters and newlines are a common way to fake a new "message".
  const flat = raw.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]+/g, ' ').replace(/\s+/g, ' ').trim();
  const sentences = flat.split(/(?<=[.!?])\s+/).filter(Boolean);
  const kept = sentences.filter((s) => !INSTRUCTION_PATTERNS.some((re) => re.test(s)));
  let text = kept.join(' ');
  let flagged = kept.length !== sentences.length;
  if (text.length > maxLen) { text = text.slice(0, maxLen).trimEnd() + '…'; }
  if (flagged && !text) text = '';
  return { text, flagged };
}

/** Short identifiers (names) should never carry sentences; keep them single-line and short. */
export function sanitizeName(raw: unknown): string {
  const { text } = sanitizeUntrustedText(raw, 80);
  return text || 'Unnamed';
}
