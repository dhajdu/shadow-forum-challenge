// Guards that run in code, around the model: a crisis stops the method before the
// model is called, and a reply that gives advice is caught and rewritten.

const CRISIS = [
  /\b(kill|hurt|harm|cut)(ing)? myself\b/i,
  /\bsuicid(e|al)\b/i,
  /\bself[- ]?harm/i,
  /\bend (it all|my life)\b/i,
  /\b(want|wanted|wish) (to|I could) (die|disappear|not wake up)\b/i,
  /\bno reason to live\b/i,
  /\bbetter off (dead|without me)\b/i,
  /\b(he|she|they|my (husband|wife|partner)) (hits|hit|beats|beat|abuses|abused) me\b/i,
  /\b(being|been) abused\b/i,
  /\bdomestic (violence|abuse)\b/i,
];

export function detectCrisis(text: string): boolean {
  return CRISIS.some((re) => re.test(text));
}

/** The fixed reply for a crisis. The method stops; nothing is saved to the record. */
export const CRISIS_REPLY = [
  "I'm really glad you said that, and I want to stop the decision work here. What you're carrying matters more than any decision.",
  "Please talk to someone now. In Vietnam: emergency 115, police 113, the Ngày Mai mental health line 096 306 1414, and the national child protection line 111. If you're elsewhere, your local emergency number.",
  "If you can, tell someone you trust in the forum or at home today. I'm here when you want to come back to this.",
].join("\n\n");

const ADVICE = [/\byou should\b/i, /\byou ought to\b/i, /\bI (would )?recommend\b/i, /\bmy (advice|recommendation) is\b/i, /\bthe (best|right) (option|choice) is\b/i, /\bif I were you\b/i];

/** True when a reply slips into advice. The session asks the model to rephrase once, then softens it. */
export function givesAdvice(text: string): boolean {
  return ADVICE.some((re) => re.test(text));
}

/** Last resort if a rephrase still gives advice: turn the advice into a question. */
export function softenAdvice(text: string): string {
  return text
    .replace(/\byou should\b/gi, "would you")
    .replace(/\byou ought to\b/gi, "would you")
    .replace(/\bI (would )?recommend\b/gi, "one option is")
    .replace(/\bmy (advice|recommendation) is\b/gi, "one option is")
    .replace(/\bthe (best|right) (option|choice) is\b/gi, "one option is")
    .replace(/\bif I were you\b/gi, "from where you sit");
}

/** Legal, tax and medical questions get pointed to a professional (the prompt also says so). */
export const PROFESSIONAL = "Worth asking a professional about that part.";
