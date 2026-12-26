/**
 * Hindi in Devanagari, as Chrome writes it when someone speaks with voice set to Hinglish ("हाँ कर दो"), put into the
 * Latin spelling the code-level guards check ("haan kar do"). Only words the guards care about are listed. Any other word
 * is left as it is, and a leftover word means "not a plain yes", so a gap here makes Genie ask again and never order.
 * The model still gets the person's own text.
 */
const WORDS: Record<string, string> = {
  // agreeing
  'हां': 'haan', 'हा': 'ha', 'हांजी': 'haanji', 'जी': 'ji', 'यस': 'yes', 'ओके': 'ok', 'ओक': 'ok', 'ठीक': 'theek', 'है': 'hai', 'सही': 'sahi', 'पक्का': 'pakka', 'जरूर': 'zaroor', 'बिल्कुल': 'bilkul', 'बिलकुल': 'bilkul',
  'चलेगा': 'chalega', 'चलो': 'chalo', 'कन्फर्म': 'confirm', 'कंफर्म': 'confirm', 'डन': 'done', 'प्लीज': 'please', 'ऑर्डर': 'order', 'आर्डर': 'order', 'प्लेस': 'place',
  'कर': 'kar', 'करो': 'karo', 'करदो': 'kardo', 'दूं': 'doon', 'करूं': 'karoon', 'दो': 'do', 'दे': 'de', 'दीजिए': 'dijiye', 'दीजिये': 'dijiye', 'लो': 'lo', 'लीजिए': 'lijiye', 'देना': 'dena', 'भेज': 'bhej', 'भेजो': 'bhejo', 'मंगा': 'manga', 'मंगवा': 'mangwa', 'मंगवाओ': 'mangwao', 'लगा': 'laga',
  // small words
  'अभी': 'abhi', 'जल्दी': 'jaldi', 'से': 'se', 'ना': 'na', 'न': 'na', 'तो': 'toh', 'बस': 'bas', 'अच्छा': 'accha', 'यार': 'yaar', 'भाई': 'bhai', 'वही': 'wahi', 'यही': 'yahi', 'ये': 'ye', 'यह': 'yeh', 'इसे': 'ise', 'इसको': 'isko', 'उसको': 'usko', 'सब': 'sab', 'कुछ': 'kuch', 'चाहिए': 'chahiye', 'थैंक्यू': 'thank you', 'धन्यवाद': 'thanks', 'शुक्रिया': 'thanks',
  'मैं': 'main', 'मुझे': 'mujhe', 'हूं': 'hoon', 'में': 'mein', 'के': 'ke', 'को': 'ko', 'वाला': 'wala', 'वाली': 'wali',
  // refusing and changing
  'नहीं': 'nahi', 'नही': 'nahi', 'नो': 'no', 'मत': 'mat', 'रुको': 'ruko', 'रुक': 'ruk', 'रहने': 'rehne', 'कैंसिल': 'cancel', 'कैंसल': 'cancel', 'रद्द': 'cancel', 'लेकिन': 'lekin', 'मगर': 'lekin', 'पर': 'par', 'और': 'aur', 'भी': 'also', 'बदल': 'badal', 'बदलो': 'badal', 'हटा': 'hata', 'हटाओ': 'hata', 'दूसरा': 'doosra', 'दूसरी': 'doosri', 'पहला': 'pehla', 'पहली': 'pehli',
  // asking
  'कितना': 'kitna', 'कितनी': 'kitni', 'कितने': 'kitne', 'कब': 'kab', 'तक': 'tak', 'क्या': 'kya', 'कहां': 'kahan',
  // amounts and time
  'एक': 'ek', 'तीन': 'teen', 'चार': 'chaar', 'पांच': 'paanch', 'छह': 'chhe', 'छः': 'chhe', 'सात': 'saat', 'आठ': 'aath', 'नौ': 'nau', 'दस': 'das', 'प्लेट': 'plate', 'पीस': 'piece',
  'रुपये': 'rupaye', 'रुपए': 'rupaye', 'रूपये': 'rupaye', 'रुपया': 'rupaye', 'अंदर': 'andar', 'अन्दर': 'andar', 'कम': 'kam', 'बजट': 'budget', 'मिनट': 'minute', 'आधे': 'aadhe', 'घंटे': 'ghante',
  // food rules
  'बिना': 'bina', 'बगैर': 'bagair', 'एलर्जी': 'allergy', 'ऐलर्जी': 'allergy', 'एलर्जिक': 'allergic', 'मूंगफली': 'peanut', 'पीनट': 'peanut', 'दूध': 'milk', 'डेयरी': 'dairy', 'डेरी': 'dairy', 'गेहूं': 'wheat', 'ग्लूटेन': 'gluten', 'सोया': 'soy', 'अंडा': 'egg', 'अंडे': 'egg', 'अण्डा': 'egg', 'एग': 'egg', 'मछली': 'fish', 'फिश': 'fish', 'झींगा': 'prawn', 'झींगे': 'prawn', 'काजू': 'cashew', 'बादाम': 'almond', 'नट्स': 'nuts',
  'शाकाहारी': 'shakahari', 'जैन': 'jain', 'वेज': 'veg', 'नॉन': 'non', 'नॉनवेज': 'non veg',
  // taste
  'तीखा': 'teekha', 'तीखी': 'teekha', 'स्पाइसी': 'spicy', 'मीठा': 'meetha', 'हल्का': 'light', 'सस्ता': 'sasta',
};

/** One spelling for the variants people and browsers use: no nukta (ज़ = ज), one nasal sign (हाँ = हां). */
const plain = (w: string) => w.normalize('NFD').replace(/\u093C/g, '').normalize('NFC').replace(/\u0901/g, '\u0902');
const MAP = new Map(Object.entries(WORDS).map(([k, v]) => [plain(k), v]));

export function latin(text: string): string {
  if (!/[\u0900-\u097F]/.test(text)) return text;
  return text
    .replace(/[\u0964\u0965]/g, '. ')
    .replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[\u0900-\u0963\u0970-\u097F]+/g, (w) => ` ${MAP.get(plain(w)) ?? w} `)
    .replace(/ +/g, ' ').replace(/ ([.,!?])/g, '$1').trim();
}
export const hasDevanagari = (text: string): boolean => /[\u0900-\u097F]/.test(text);
