import Link from "next/link";
import { getForumContext } from "@/app/_data/context";
import { PageBanner } from "@/components/PageBanner";
import { STEP_LABEL, stepsFor } from "@/lib/decide/method";
import { TIER_NAME, type Tier } from "@/lib/decide/sizing";
import s from "./method.module.css";

// How Coach works: the method behind Decide and the frameworks it draws on. The seven
// steps are read from the method library (decision_method_steps), the same rows Coach
// reads at runtime, so this page and the bot cannot drift apart.

const TIERS: { tier: Tier; when: string; how: string }[] = [
  { tier: 1, when: "Hard to undo, or over 10% of the company or your wealth at stake, or costly to undo with family affected.", how: "All seven steps, over days if you need them." },
  { tier: 2, when: "Everything in between.", how: "Six steps, shortened: a few lines each, and the odds without the fit scores." },
  { tier: 3, when: "Easy to undo, under 1% at stake, family not affected.", how: "Two messages: what you pick, and what would make you change it." },
];

const FRAMEWORKS: { name: string; step: string; what: string; why: string }[] = [
  {
    name: "One-way and two-way doors",
    step: "Sizing",
    what: "Ask first how easily a decision can be undone. A two-way door can be walked back through; a one-way door cannot.",
    why: "Most decisions are two-way doors and deserve speed. The slow, careful process is kept for the few that are not.",
  },
  {
    name: "Laddering to the why",
    step: "Why",
    what: "Ask why it matters, then why that matters, until the answer is a value or a need rather than a fact. Starts with: why now?",
    why: "The stated reason is rarely the real one. A choice that serves the real reason holds up; Coach checks it against the why at the end.",
  },
  {
    name: "Taking the emotion out",
    step: "Why",
    what: "Coach listens for fear, anger, pride, guilt, urgency, sunk cost and excitement, names what it hears, and asks you to say it again without the feeling.",
    why: "Strong feelings shrink the options you can see and inflate the odds you give. The rest of the method weighs the calm version, and before you decide Coach asks whether any of those feelings is making the choice.",
  },
  {
    name: "Immunity to change",
    step: "Why",
    what: "Surface the story you are telling yourself, the fear underneath, and the commitments you are quietly protecting.",
    why: "A hidden commitment (not disappointing someone, not looking foolish) can steer every later step without being named.",
  },
  {
    name: "Value-focused thinking",
    step: "Goals",
    what: "Start from what you want, not from the options on the table. Name what success looks like and which goals the decision serves or risks.",
    why: "Options judged against clear goals are judged on what matters, not on what is familiar.",
  },
  {
    name: "Multi-attribute weighting",
    step: "Points",
    what: "Spread exactly 100 points across what matters: money, time, family, team, control, health.",
    why: "When everything is important, nothing is. A fixed budget of points forces the trade-offs into the open.",
  },
  {
    name: "Widening the frame",
    step: "Options",
    what: "Get at least three options, including doing nothing and one you had not thought of before today.",
    why: "Many poor decisions are a choice between too few options, often just yes or no.",
  },
  {
    name: "Expected value, simplified",
    step: "Odds",
    what: "For each option: the probability it works, what you gain if it does, and what it costs either way. Expected value = probability × gain − cost. At tier 1 you also score each option 0 to 10 on what matters, for a weighted fit.",
    why: "Putting a number on a hunch exposes it: an option that feels exciting can be worth less than it costs. When the money and the fit disagree, that is the conversation worth having.",
  },
  {
    name: "Premortem",
    step: "Premortem",
    what: "Imagine it is 18 months on and the decision failed. Explain why, and name the first sign that each failure is starting.",
    why: "Looking back from an imagined failure surfaces risks that optimism hides, and turns them into things you can watch for.",
  },
  {
    name: "Tripwires",
    step: "Decide",
    what: "Commit to a choice together with the condition that would make you stop or change course.",
    why: "Deciding in advance when to revisit protects you from sticking with a choice out of pride or sunk cost.",
  },
  {
    name: "Process apart from outcome",
    step: "Look-back",
    what: "On the look-back date, rate the outcome and the way you decided separately, 1 to 5 each.",
    why: "A good decision can meet bad luck, and a rushed one can get lucky. Judging the process on its own is how you get better at deciding.",
  },
  {
    name: "The body",
    step: "Decide",
    what: "If you wear a WHOOP, Coach sees today's recovery. On a red day, before a tier 1 choice, it asks once whether you would rather decide tomorrow.",
    why: "Tired, stressed decisions are worse decisions. Your own look-backs show whether red-day calls hold up for you.",
  },
  {
    name: "The outside view",
    step: "Forum",
    what: "Bring a tier 1 decision to the next forum as a short brief and ask for experiences, not advice.",
    why: "People who have faced the same call see what you cannot from inside it. The forum's protocol keeps it to their experience.",
  },
];

export default async function MethodPage() {
  const { db } = await getForumContext();
  const { data: steps } = await db
    .from("decision_method_steps")
    .select("key, position, label, tiers, method, purpose, done_when, turn_budget")
    .order("position");

  return (
    <>
      <PageBanner src="/banners/ask.webp" position="50% 55%">
        <header>
          <div className="eyebrow">Coach · how it works</div>
          <h1>The method</h1>
          <p className="sub">
            How Coach sizes a decision, the seven steps it walks you through, and the frameworks behind each one.
          </p>
        </header>
      </PageBanner>
      <main className={`page ${s.page}`}>
        <Link href="/ask?mode=decide" className={s.back}>
          ← Back to Decide
        </Link>

        <section className={s.block}>
          <h2 className={s.label}>What Coach is</h2>
          <p className={s.lede}>
            Coach is a thinking partner for big decisions. It asks one question at a time and never tells you what to do. The
            choice stays yours; Coach makes sure you have looked at it from every side before you make it.
          </p>
          <ul className={s.rules}>
            <li>
              <b>It asks; it never advises.</b> Coach will not say what it would do. If you ask, it turns the question back to you.
            </li>
            <li>
              <b>One question at a time, kept short.</b> Every reply is a few sentences and each step has a budget of turns, so a
              session moves.
            </li>
            <li>
              <b>The server holds the step.</b> Coach cannot move on until the step&apos;s record is complete: points that add to
              100, a why that reaches a value, at least three options, a probability, gain and cost for each.
            </li>
            <li>
              <b>The why comes first.</b> Coach asks why the decision matters until it reaches the value underneath, and
              checks your choice against it at the end.
            </li>
            <li>
              <b>Emotion is named, then set aside.</b> When Coach hears fear, anger, pride or urgency, it says so and asks
              you to put the point again without the feeling.
            </li>
            <li>
              <b>Code does the arithmetic.</b> Expected value is probability × gain − cost, calculated, never estimated
              by the AI.
            </li>
            <li>
              <b>Only you can read it.</b> Your decisions are encrypted and visible to you alone; admins cannot read them either. Nothing goes to
              the forum unless you write a brief and attach it.
            </li>
          </ul>
        </section>

        <section className={s.block}>
          <h2 className={s.label}>Step 0 · Size it</h2>
          <p className={s.lede}>
            Four taps (can you undo it, how much is at stake, who it touches, when you must decide) put the decision in a tier, so a
            small call does not get the full process. You can always say it is smaller or bigger.
          </p>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Tier</th>
                <th>When</th>
                <th>What Coach runs</th>
              </tr>
            </thead>
            <tbody>
              {TIERS.map((t) => (
                <tr key={t.tier}>
                  <td>
                    <b>{t.tier}</b> {TIER_NAME[t.tier]}
                  </td>
                  <td>{t.when}</td>
                  <td>
                    {t.how} <span className={s.steps}>{stepsFor(t.tier).map((k) => STEP_LABEL[k]).join(" · ")}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className={s.block}>
          <h2 className={s.label}>The seven steps</h2>
          <ol className={s.stepList}>
            {(steps ?? []).map((st) => (
              <li key={st.key} className={s.step}>
                <div className={s.stepHead}>
                  <span className={s.num}>{st.position}</span>
                  <b>{st.label}</b>
                  <span className={s.tiers}>Tier {st.tiers.join(", ")}</span>
                </div>
                <p className={s.method}>{st.method}</p>
                <p>{st.purpose}</p>
                <p className={s.done}>
                  <span>Done when</span> {st.done_when}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section className={s.block}>
          <h2 className={s.label}>The frameworks</h2>
          <p className={s.lede}>Widely published decision methods. Coach uses each at one point in the process.</p>
          <dl className={s.frameworks}>
            {FRAMEWORKS.map((f) => (
              <div key={f.name} className={s.framework}>
                <dt>
                  {f.name} <span className={s.when}>{f.step}</span>
                </dt>
                <dd>{f.what}</dd>
                <dd className={s.why}>{f.why}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className={s.block}>
          <h2 className={s.label}>After you decide</h2>
          <p className={s.lede}>
            Coach saves your choice, your tripwire and a look-back date, 90 days out by default. On that day a notification says only
            &ldquo;Time to look back at a decision&rdquo;. Over time your own look-backs build a pattern: how your fast calls compare with
            the ones you slept on, and how red-day decisions hold up.
          </p>
        </section>

        <section className={s.block}>
          <h2 className={s.label}>When Coach stops</h2>
          <p className={s.lede}>
            If anything you write suggests you are in crisis, Coach stops the method and gives you help lines. For legal, tax or medical
            questions it suggests a professional and goes back to the method.
          </p>
        </section>

        <Link href="/ask?mode=decide" className={`btn inline ${s.cta}`}>
          Start a decision
        </Link>
      </main>
    </>
  );
}
