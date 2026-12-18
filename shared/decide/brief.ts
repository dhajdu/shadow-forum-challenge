// The forum brief: a frozen snapshot of a decision that the member edits and
// attaches to one forum. It carries only what the member puts in it. The draft
// takes the title, goals, sizing, option names and choice; the chat, the noise
// note, the scores and the premortem stay private unless the member adds them.
import { DEADLINE, type Sizing } from "./sizing";

/** The parts of a decision the draft reads (a subset of lib/decide/record's DecisionRecord). */
export type BriefSource = { title: string; goals: string | null; sizing: Partial<Sizing> | null; options: { label: string }[]; choice: string | null };

export type Brief = {
  issue: string; // the issue in one sentence
  background: string;
  stake: string; // what is at stake
  considered: string; // what I have considered
  leaning: string; // where I am leaning
  ask: string; // what I want from the forum: experiences, not advice
  deadline: string;
};

export const BRIEF_FIELDS: { key: keyof Brief; label: string; hint: string }[] = [
  { key: "issue", label: "The issue", hint: "One sentence, as a question." },
  { key: "background", label: "Background", hint: "What the forum needs to know." },
  { key: "stake", label: "What is at stake", hint: "For the company, for you, for home." },
  { key: "considered", label: "What I have considered", hint: "The options, and what you ruled out." },
  { key: "leaning", label: "Where I am leaning", hint: "Optional." },
  { key: "ask", label: "From the forum I want", hint: "Experiences, not advice." },
  { key: "deadline", label: "My deadline", hint: "When you must decide." },
];

const MAX = 1200;

const STAKE_WORDS: Record<string, string> = { small: "under 1%", medium: "1–10%", large: "over 10%" };
const UNDO_WORDS: Record<string, string> = { easy: "easy to undo", costly: "costly to undo", hard: "hard to undo" };

export function draftBrief(r: BriefSource): Brief {
  const sz = r.sizing ?? {};
  const affected = (sz.affected ?? []).filter((a) => a !== "me");
  const stakeBits = [
    sz.undo ? UNDO_WORDS[sz.undo] : "",
    sz.stake ? `${STAKE_WORDS[sz.stake]} of the company or my wealth` : "",
    affected.length ? `affects my ${affected.join(" and ")}` : "",
  ].filter(Boolean);
  return {
    issue: /\?$/.test(r.title.trim()) ? r.title.trim() : `${r.title.trim()}?`,
    background: r.goals ?? "",
    stake: stakeBits.length ? `${stakeBits.join(", ").replace(/^./, (c) => c.toUpperCase())}.` : "",
    considered: r.options.map((o) => o.label).join("; "),
    leaning: r.choice ?? "",
    ask: "",
    deadline: sz.deadline ? DEADLINE[sz.deadline] : "",
  };
}

/** Validates an edited brief from a request body. The issue and the ask are required. */
export function parseBrief(v: unknown): Brief | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const b = Object.fromEntries(BRIEF_FIELDS.map(({ key }) => [key, typeof o[key] === "string" ? (o[key] as string).trim().slice(0, MAX) : ""])) as Brief;
  return b.issue && b.ask ? b : null;
}
