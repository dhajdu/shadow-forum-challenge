-- Coach, round 2: the why behind the decision, emotion taken out, and the
-- simplified expected value (probability × gain − cost).
--
-- decisions gains five encrypted fields (all text is ciphertext, as before):
--   why_enc            the real reason underneath, reached by asking "why does that matter?"
--   triggers_enc       JSON list of the emotional triggers Coach named ({trigger, heard})
--   neutral_enc        the decision restated without the emotion
--   serves_why_enc     at Decide: how the choice serves the why
--   emotion_check_enc  at Decide: the member's answer to "is any of that emotion driving this?"
-- Options (jsonb) gain p, gain and cost per option; no column change is needed for that.
--
-- The Noise step becomes "Why" (key stays 'noise'), runs in tiers 1 and 2, and has a
-- budget of 5 replies. Odds and Decide are rewritten for the new formula and checks.

alter table public.decisions
  add column if not exists why_enc text,
  add column if not exists triggers_enc text,
  add column if not exists neutral_enc text,
  add column if not exists serves_why_enc text,
  add column if not exists emotion_check_enc text;

update public.decision_method_steps set
  label = 'Why',
  tiers = '{1,2}',
  method = 'The why behind it, with the emotion taken out (laddering, emotional triggers)',
  purpose = 'Find the real reason underneath the decision by asking why it matters until the answer is a value or a need, not a fact. Listen for emotional triggers (fear, anger, pride, guilt, urgency, sunk cost, excitement), name them, and restate the decision without them, so the steps that follow weigh facts, not feelings.',
  done_when = 'The story and the fear are saved (tier 1), the why is saved as a value or need (not a restated fact), any emotional triggers heard are named, and the decision is restated without the emotion.',
  questions = array[
    'Why is this decision on your desk now, and not six months ago or six months from now?',
    'Why does that matter to you?',
    'And why does that matter? (keep asking until the answer is a value or a need: security, freedom, respect, family, proving something)',
    'What story are you telling yourself about this decision?',
    'What are you most afraid happens if this goes wrong?',
    'Who are you trying not to disappoint here?',
    'Say the decision again in one sentence, as if you were explaining it to someone with no stake in it.'
  ],
  tier2_questions = array[
    'Why does this decision matter to you, underneath the practical reason?',
    'Is any feeling pushing you here: fear, frustration, pride, a deadline that feels urgent?',
    'Say it in one plain sentence, without the feeling.'
  ],
  nudges = array[
    'Ladder: when they give a reason, reflect it in their words and ask why that matters. Stop when the answer names a value or a need. Three to four rungs is typical; never more than five.',
    'A fact ("it grows revenue") is not a why. A value ("I want the business to run without me so I can be home") is.',
    'Emotional triggers to listen for: fear or panic, anger or frustration, pride or wanting to prove someone wrong, guilt or obligation, urgency or fear of missing out, sunk cost ("we have already spent"), and excitement that skips the downside.',
    'When you hear one, name it neutrally, without judging ("I hear some frustration with your partner in that"), save it, and ask them to say the point again without it.',
    'The neutral restatement should read like a board paper: what is being decided, by when, and what is at stake. No adjectives that carry feeling.',
    'If they jump to options, hold it: "Hold that option; we will get to options. First, why does this matter?"'
  ],
  turn_budget = 5,
  updated_at = now()
where key = 'noise';

update public.decision_method_steps set
  nudges = array[
    'Ladder here too: when a goal is a fact ("hit 5 million revenue"), ask why that matters to them until it names a value or a need, and check it against the why saved earlier.',
    'If every goal is about the company, ask what it means for family and health.',
    'If a goal is vague ("growth"), ask how they would know it had happened.'
  ],
  updated_at = now()
where key = 'goals';

update public.decision_method_steps set
  method = 'Expected value, simplified: probability × gain − cost (with weighted fit at tier 1)',
  purpose = 'Put a number on each option: the probability it works, what you gain if it does, and what it costs either way. Expected value = probability × gain − cost. Tier 1 also scores each option 0–10 on what matters. Code does the arithmetic; Coach asks about what the numbers show.',
  done_when = 'Every option has a probability it works (0–1), a gain if it works and a cost either way. Tier 1: every option is also scored 0–10 on every point.',
  questions = array[
    'Take the first option. How likely is it to work, as a percentage?',
    'If it works, what do you gain, roughly in money?',
    'What does it cost you either way: money, plus time or anything else you would put a price on?',
    'From 0 to 10, how well does it do on each thing that matters?',
    'The table is in. What surprises you about it?'
  ],
  tier2_questions = array[
    'For each option: how likely is it to work, what do you gain if it does, and what does it cost either way?'
  ],
  nudges = array[
    'Go option by option, one number at a time; never ask for the whole table at once.',
    'Probability is the chance it works, 0 to 100%. Save it as 0 to 1.',
    'Gain is what they get if it works; cost is what they pay whether or not it works. Both in the decision''s currency.',
    'If they cannot put a number on something, ask for a range and use the middle; never invent the number yourself.',
    'If a probability sounds hopeful (90% for something new), ask what the base rate is for things like this.',
    'When the money winner and the best fit differ, ask what would close the gap.'
  ],
  turn_budget = 6,
  updated_at = now()
where key = 'odds';

update public.decision_method_steps set
  method = 'Commitment with a tripwire, checked against the why and the emotion; judging decisions apart from outcomes',
  purpose = 'End with a choice and a tripwire, or the one fact that would decide it. Before the choice stands, check it against the why and ask whether any emotion named earlier is driving it. A look-back date lets the member judge the way they decided apart from how it turned out.',
  done_when = 'A choice with a tripwire (or the one fact that would decide it), how the choice serves the why, and, if triggers were named, the member''s answer on whether one is driving the choice. Look-back date set (default 90 days).',
  questions = array[
    'Where are you landing?',
    'You said what really matters is your why. How does this choice serve it?',
    'Earlier you named a feeling in this. Is any of it making this choice for you?',
    'What would make you stop or change course? That is your tripwire.',
    'If you cannot decide yet, what one fact would decide it, and how will you get it?'
  ],
  updated_at = now()
where key = 'decide';
