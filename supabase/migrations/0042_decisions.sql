-- Coach, the private decision partner (docs/plans/decision-partner.html).
--
-- Numbered 0042, not 0024 as the plan says: 0024 was taken by kitty categories
-- before the plan was written.
--
-- Privacy is the point of this feature, so:
-- - decisions and decision_messages are owner-only while the owner is an active
--   member. There is no is_forum_admin() policy: an admin reads nothing here.
-- - every column ending _enc holds AES-256-GCM ciphertext (lib/decide/crypto.ts,
--   key DECISIONS_ENCRYPTION_KEY). Numbers stay plain so arithmetic and counts
--   work without decrypting; labels inside the jsonb columns are encrypted too.
-- - decision_briefs is the one way out: a frozen snapshot the owner attaches to a
--   forum, readable by active members who may see that forum's date (the same
--   join-date rule as agendas), until the owner revokes it.
-- - nothing here is chunked into meeting_chunks, so Ask and the MCP agenda
--   search never see it.
--
-- decision_method_steps is the method library Coach reads at runtime: each step's
-- purpose, question bank, "done when" test, nudges and turn budget. The prompt is
-- built from these rows, so the method can be tuned without a deploy. The server
-- still enforces each step's done-when test in code (lib/decide/method.ts).

-- ─────────────────────────────────────────────────────────
-- Method library (read by active members, written only by migrations)
create table if not exists public.decision_method_steps (
  key          text primary key check (key in ('noise', 'goals', 'points', 'options', 'odds', 'premortem', 'decide')),
  position     smallint not null unique,
  label        text not null,             -- the word on the step strip
  tiers        smallint[] not null,       -- which tiers walk this step
  method       text not null,             -- the published method it comes from, by name
  purpose      text not null,             -- why the step exists, one or two sentences
  done_when    text not null,             -- the test, in words (code enforces it)
  questions    text[] not null,           -- the question bank, in the order Coach tries them
  tier2_questions text[] not null default '{}', -- the shortened version, when the step is in tier 2
  nudges       text[] not null,           -- reflections for drift, contradiction or a stuck member
  turn_budget  smallint not null,         -- member replies before Coach must wrap the step up
  updated_at   timestamptz not null default now()
);

alter table public.decision_method_steps enable row level security;
drop policy if exists "decision method read" on public.decision_method_steps;
create policy "decision method read" on public.decision_method_steps for select to authenticated
  using (public.is_active_member());
revoke insert, update, delete on public.decision_method_steps from anon, authenticated;

insert into public.decision_method_steps (key, position, label, tiers, method, purpose, done_when, questions, tier2_questions, nudges, turn_budget) values
('noise', 1, 'Noise', '{1}', 'Clearing the noise (immunity to change, self-authoring questions)',
 'Before weighing anything, surface the story the member is telling themselves, the fear underneath it and what they have quietly ruled out. Hidden commitments distort every later step.',
 'Coach has saved a short note of the story, the main fear and anything already ruled out (with why).',
 array[
   'What have you already ruled out, and why?',
   'What story are you telling yourself about this decision?',
   'What are you most afraid happens if this goes wrong?',
   'What would you pick if nobody would ever know?',
   'Who are you trying not to disappoint here?'
 ],
 '{}',
 array[
   'If something was ruled out fast, ask whether it is that one option or the whole category.',
   'If the fear is about how it looks, ask what it would cost them if nobody were watching.',
   'If they jump to solutions, note it kindly and come back: "Hold that option; we will get to options. First, what is driving this?"'
 ], 3),
('goals', 2, 'Goals', '{1,2}', 'Goal clarity (value-focused thinking)',
 'Decisions serve goals. Name what success looks like and which goals this decision serves or puts at risk, so options are judged against something.',
 'Coach has saved what success looks like in three years and which goals this serves and risks.',
 array[
   'What does success look like three years from now?',
   'Which of your goals does this decision serve?',
   'Which goals does it put at risk?',
   'If this went perfectly, what would be different for you, the company and the people at home?'
 ],
 array['In one or two lines: what does a good result look like, and which goal does it serve?'],
 array[
   'If every goal is about the company, ask what it means for family and health.',
   'If a goal is vague ("growth"), ask how they would know it had happened.'
 ], 3),
('points', 3, 'Points', '{1,2}', '100-point weighting of what matters (multi-attribute value)',
 'Spread exactly 100 points across what matters, so trade-offs are explicit instead of all things being important.',
 'At least two things that matter, with whole-number points that add to exactly 100 (tier 2: at most three).',
 array[
   'What matters most in this decision: money, time with family, the team, control, health, something else?',
   'If you had 100 points to spread across those, how would you split them?',
   'Is anything here at zero that you would actually miss?'
 ],
 array['What are the top three things that matter here, and how would you split 100 points across them?'],
 array[
   'Members speak in rough words ("growth most, family maybe 20"); turn it into points, save it, and ask them to confirm or adjust the card.',
   'Point out a mismatch between points and what they said earlier, e.g. a low score for something that drove an earlier ruling.',
   'If the points do not add to 100, ask where the difference goes; never spread it yourself.'
 ], 3),
('options', 4, 'Options', '{1,2}', 'Widening the options (avoiding narrow framing)',
 'Most bad decisions are a choice between too few options. Get at least three, including doing nothing and one the member had not considered.',
 'At least three options, one of them new to the member (tier 1 also includes doing nothing).',
 array[
   'What options are you considering?',
   'What does doing nothing look like, honestly?',
   'If both of those options disappeared, what would you do?',
   'What would someone you admire do here, and is that an option for you?',
   'Is there a smaller version you could try first?'
 ],
 array['Name three options, including one you had not thought of before today.'],
 array[
   'If they have only "yes or no", ask what a third way would be.',
   'If every option is big, ask for a reversible small test.'
 ], 4),
('odds', 5, 'Odds', '{1,2}', 'Expected value and weighted fit (decision analysis)',
 'Score each option against what matters and put rough odds on best, likely and worst outcomes. Code does the arithmetic; Coach asks about what the numbers show.',
 'Tier 1: every option is scored 0–10 on every point, and has outcomes whose probabilities add to exactly 1. Tier 2: every option has a gut probability that it works.',
 array[
   'Take the first option. From 0 to 10, how well does it do on each thing that matters?',
   'What is the best, the likely and the worst outcome for it, roughly in money, and how likely is each?',
   'What would have to be true for the worst case to happen?',
   'The table is in. What surprises you about it?'
 ],
 array['For each option, what is your gut probability that it works out?'],
 array[
   'Go option by option, one at a time; never ask for the whole table at once.',
   'If probabilities do not add to 1, say so and ask which one to change; never fix it yourself.',
   'When the money winner and the best fit differ, ask what would close the gap.'
 ], 6),
('premortem', 6, 'Premortem', '{1}', 'Premortem (prospective hindsight)',
 'Imagine the decision has already failed and explain why. Each reason becomes a risk with an early warning sign the member can watch for.',
 'At least one risk, each with an early sign that would show it starting.',
 array[
   'It is 18 months from now and this went badly. What happened?',
   'What else went wrong?',
   'What would be the first sign that this is starting to happen?'
 ],
 '{}',
 array[
   'Push past the first, polite reason: "And if it was not that?"',
   'Every risk needs an early sign; ask for one if it is missing.'
 ], 3),
('decide', 7, 'Decide', '{1,2,3}', 'Commitment with a tripwire; judging decisions apart from outcomes',
 'End with a choice and a tripwire that would make the member revisit it, or the one fact that would decide it and how to get it. A look-back date lets them judge the way they decided apart from how it turned out.',
 'A choice with a tripwire, or the one fact that would decide it. Look-back date set (default 90 days).',
 array[
   'Where are you landing?',
   'What would make you stop or change course? That is your tripwire.',
   'If you cannot decide yet, what one fact would decide it, and how will you get it?',
   'When should we look back at this? Ninety days is the default.'
 ],
 array['What would you pick if you had to decide now? Do that, and name a tripwire: what would make you change course?'],
 array[
   'If they choose against their own table, ask what the table is missing rather than arguing.',
   'Do not congratulate the choice; ask about the tripwire.'
 ], 3)
on conflict (key) do nothing;

-- ─────────────────────────────────────────────────────────
-- Decisions
create table if not exists public.decisions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  title_enc       text not null,
  tier            smallint not null check (tier in (1, 2, 3)),
  status          text not null default 'open' check (status in ('open', 'decided', 'reviewed', 'dropped')),
  step            text not null references public.decision_method_steps (key),
  sizing          jsonb not null default '{}',   -- the four taps and the computed tier
  unit            text not null default 'USD',   -- currency of outcome values
  noise_enc       text,
  goals_enc       text,
  criteria        jsonb not null default '[]',   -- [{id, label_enc, points}]
  options         jsonb not null default '[]',   -- [{id, label_enc, fresh, scores {criterionId: 0..10}, outcomes [{label_enc, value, p}], gut}]
  premortem_enc   text,                          -- JSON [{risk, sign}], encrypted whole
  choice_enc      text,
  tripwire_enc    text,
  deciding_fact_enc text,
  recovery_on_decision smallint check (recovery_on_decision between 0 and 100),
  decided_at      timestamptz,
  review_on       date,
  outcome_enc     text,
  outcome_rating  smallint check (outcome_rating between 1 and 5),
  process_rating  smallint check (process_rating between 1 and 5),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists decisions_user_idx on public.decisions (user_id, updated_at desc);
create index if not exists decisions_review_idx on public.decisions (review_on) where status = 'decided';

alter table public.decisions enable row level security;
drop policy if exists "decisions own read" on public.decisions;
drop policy if exists "decisions own insert" on public.decisions;
drop policy if exists "decisions own update" on public.decisions;
drop policy if exists "decisions own delete" on public.decisions;
create policy "decisions own read" on public.decisions for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member());
create policy "decisions own insert" on public.decisions for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_active_member());
create policy "decisions own update" on public.decisions for update to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member())
  with check (user_id = (select auth.uid()));
-- delete needs no active membership: a member who leaves can still erase their own
create policy "decisions own delete" on public.decisions for delete to authenticated
  using (user_id = (select auth.uid()));

-- ─────────────────────────────────────────────────────────
-- The conversation with Coach. role 'card' rows are the small cards (points bars,
-- options table) Coach posts into the chat; their content is encrypted JSON.
create table if not exists public.decision_messages (
  id           uuid primary key default gen_random_uuid(),
  decision_id  uuid not null references public.decisions (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  role         text not null check (role in ('user', 'assistant', 'card')),
  content_enc  text not null,
  step         text not null,
  created_at   timestamptz not null default now()
);
create index if not exists decision_messages_decision_idx on public.decision_messages (decision_id, created_at);

alter table public.decision_messages enable row level security;
drop policy if exists "decision messages own read" on public.decision_messages;
drop policy if exists "decision messages own insert" on public.decision_messages;
drop policy if exists "decision messages own delete" on public.decision_messages;
create policy "decision messages own read" on public.decision_messages for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member());
create policy "decision messages own insert" on public.decision_messages for insert to authenticated
  with check (
    user_id = (select auth.uid()) and public.is_active_member()
    and exists (select 1 from public.decisions d where d.id = decision_id and d.user_id = (select auth.uid()))
  );
create policy "decision messages own delete" on public.decision_messages for delete to authenticated
  using (user_id = (select auth.uid()));

-- ─────────────────────────────────────────────────────────
-- Forum briefs: a frozen snapshot attached to one forum. shared_on is that forum's
-- date, so the join-date rule applies: a newcomer never reads a brief from before
-- their first forum.
create table if not exists public.decision_briefs (
  id           uuid primary key default gen_random_uuid(),
  decision_id  uuid not null references public.decisions (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  meeting_id   uuid not null references public.meetings (id) on delete cascade,
  body_enc     text not null,
  shared_on    date not null,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now(),
  unique (decision_id, meeting_id)
);
create index if not exists decision_briefs_meeting_idx on public.decision_briefs (meeting_id) where revoked_at is null;

alter table public.decision_briefs enable row level security;
drop policy if exists "decision briefs own" on public.decision_briefs;
drop policy if exists "decision briefs own insert" on public.decision_briefs;
drop policy if exists "decision briefs own update" on public.decision_briefs;
drop policy if exists "decision briefs own delete" on public.decision_briefs;
drop policy if exists "decision briefs forum read" on public.decision_briefs;
create policy "decision briefs own" on public.decision_briefs for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member());
create policy "decision briefs forum read" on public.decision_briefs for select to authenticated
  using (revoked_at is null and public.is_active_member() and public.can_see_date(shared_on));
create policy "decision briefs own insert" on public.decision_briefs for insert to authenticated
  with check (
    user_id = (select auth.uid()) and public.is_active_member()
    and exists (select 1 from public.decisions d where d.id = decision_id and d.user_id = (select auth.uid()))
  );
create policy "decision briefs own update" on public.decision_briefs for update to authenticated
  using (user_id = (select auth.uid()) and public.is_active_member())
  with check (user_id = (select auth.uid()));
create policy "decision briefs own delete" on public.decision_briefs for delete to authenticated
  using (user_id = (select auth.uid()));
