"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BRIEF_FIELDS, type Brief } from "@/lib/decide/brief";
import { formatMoney, type Row } from "@/lib/decide/ev";
import { band, pattern, verdict } from "@/lib/decide/lookback";
import { progress, stepsFor } from "@/lib/decide/method";
import {
  AFFECTED,
  DEADLINE,
  STAKE,
  TIER_NAME,
  UNDO,
  overrule,
  sizeDecision,
  type Affected,
  type Deadline,
  type Sizing,
  type Stake,
  type Tier,
  type Undo,
} from "@/lib/decide/sizing";
import type { Card } from "@/lib/decide/tools";
import type { DecisionStep } from "@/lib/database.types";
import s from "./decide.module.css";

type Summary = {
  id: string;
  title: string;
  tier: Tier;
  status: string;
  step: DecisionStep;
  review_on: string | null;
  decided_at: string | null;
  updated_at: string;
  created_at: string;
  outcome_rating: number | null;
  process_rating: number | null;
  recovery_on_decision: number | null;
};
type Item =
  | { id: string; role: "user" | "assistant"; text: string; step: string; created_at: string }
  | { id: string; role: "card"; card: Card; step: string; created_at: string };
type Record_ = {
  id: string;
  title: string;
  tier: Tier;
  status: string;
  step: string;
  unit: string;
  noise: string | null;
  why: string | null;
  triggers: { trigger: string; heard: string }[];
  neutral: string | null;
  goals: string | null;
  criteria: { id: string; label: string; points: number }[];
  options: { id: string; label: string; fresh?: boolean }[];
  premortem: { risk: string; sign: string }[];
  choice: string | null;
  tripwire: string | null;
  decidingFact: string | null;
  servesWhy: string | null;
  emotionCheck: string | null;
  reviewOn: string | null;
  recovery: number | null;
  outcome: string | null;
  outcomeRating: number | null;
  processRating: number | null;
};
type Detail = { decision: Record_; items: Item[]; steps: { key: string; label: string }[]; progress: { index: number; total: number }; table: Row[] | null; resumeDue: boolean };

const STEP_NAMES: Record<string, string> = { noise: "Why", goals: "Goals", points: "Points", options: "Options", odds: "Odds", premortem: "Premortem", decide: "Decide" };
const day = (iso: string | null) =>
  iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || "Something went wrong.");
  return data as T;
}

/** Decide mode on /ask: the list, the four sizing taps, then the chat with Coach. */
export function Decide() {
  const [view, setView] = useState<"list" | "size" | "session">("list");
  const [openId, setOpenId] = useState<string | null>(null);
  const [startFresh, setStartFresh] = useState(false);

  const open = (id: string, fresh = false) => {
    setOpenId(id);
    setStartFresh(fresh);
    setView("session");
  };

  if (view === "size") return <SizeIt onBack={() => setView("list")} onCreated={(id) => open(id, true)} />;
  if (view === "session" && openId) return <Session id={openId} fresh={startFresh} onBack={() => setView("list")} />;
  return <List onNew={() => setView("size")} onOpen={(id) => open(id)} />;
}

// ── List ─────────────────────────────────────────────────
function List({ onNew, onOpen }: { onNew: () => void; onOpen: (id: string) => void }) {
  const [list, setList] = useState<Summary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ decisions: Summary[] }>("/api/decide")
      .then((d) => setList(d.decisions))
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function deleteAll() {
    if (!confirm("Delete every decision, its conversation and any forum briefs? This cannot be undone.")) return;
    await api("/api/decide?all=1", { method: "DELETE" }).catch((e: Error) => setError(e.message));
    load();
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const due = (list ?? []).filter((d) => d.status === "decided" && d.review_on && d.review_on <= todayIso);
  const rows = pattern(list ?? []);
  const open = (list ?? []).filter((d) => d.status === "open");
  const done = (list ?? []).filter((d) => d.status !== "open" && !due.includes(d));
  const line = (d: Summary) =>
    d.status === "open"
      ? `Tier ${d.tier} · ${STEP_NAMES[d.step] ?? d.step} · step ${progress({ tier: d.tier, step: d.step }).index} of ${stepsFor(d.tier).length}`
      : d.status === "decided"
        ? `Tier ${d.tier} · decided${d.review_on ? ` · look back ${day(d.review_on)}` : ""}`
        : `Tier ${d.tier} · ${d.status}`;

  return (
    <div className={s.wrap}>
      <button type="button" className={`btn ${s.newBtn}`} onClick={onNew}>
        What are you deciding?
      </button>
      {error && <p className="msg err">{error}</p>}
      {list === null && !error && <p className="note-line">Loading…</p>}
      {due.length > 0 && <Group title="Time to look back" items={due} line={line} onOpen={onOpen} />}
      {open.length > 0 && <Group title="Open" items={open} line={line} onOpen={onOpen} />}
      {done.length > 0 && <Group title="Recent" items={done} line={line} onOpen={onOpen} />}
      {list?.length === 0 && <p className="note-line">No decisions yet. Coach walks you through one big call at a time.</p>}
      {rows.length > 0 && (
        <section>
          <div className="eyebrow">Your pattern</div>
          <table className={s.table}>
            <thead>
              <tr>
                <th />
                <th className={s.num}>Decisions</th>
                <th className={s.num}>Outcome</th>
                <th className={s.num}>Process</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <td>{r.label}</td>
                  <td className={s.num}>{r.count}</td>
                  <td className={s.num}>{r.outcome ?? "–"}</td>
                  <td className={s.num}>{r.process ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={s.foot}>From your look-backs, rated 1 to 5. Only you see this.</p>
        </section>
      )}

      <details className={s.privacy}>
        <summary>Only you can see these. How private is this?</summary>
        <ul>
          <li>Only you can read your decisions and your conversation with Coach. Forum admins cannot.</li>
          <li>The forum sees a decision only if you turn it into a brief and attach it to a forum.</li>
          <li>The words are encrypted in the database. The server holds the key, so this guards against leaks and backups, not against the server itself.</li>
          <li>Coach runs on Claude; the AI provider does not train on these conversations.</li>
          <li>Delete is permanent: the decision, its conversation and its briefs are gone.</li>
        </ul>
        {list && list.length > 0 && (
          <button type="button" className={s.danger} onClick={deleteAll}>
            Delete every decision
          </button>
        )}
      </details>
      <p className={s.credit}>
        Where the thinking comes from: one-way and two-way doors, asking why until you reach what really matters, setting emotion aside, the 100-point weighting of what matters, expected value (probability × gain − cost), the premortem, and judging a decision apart from
        its outcome. Widely published decision methods. <a href="/ask/method">How Coach works</a>
      </p>
    </div>
  );
}

function Group({ title, items, line, onOpen }: { title: string; items: Summary[]; line: (d: Summary) => string; onOpen: (id: string) => void }) {
  return (
    <section>
      <div className="eyebrow">{title}</div>
      <ul className={s.list}>
        {items.map((d) => (
          <li key={d.id}>
            <button type="button" className={s.row} onClick={() => onOpen(d.id)}>
              <span className={s.rowTitle}>{d.title}</span>
              <small>{line(d)}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Size it ──────────────────────────────────────────────
function Choice<K extends string>({ label, options, value, onPick, multi }: { label: string; options: Record<K, string>; value: K[]; onPick: (k: K) => void; multi?: boolean }) {
  return (
    <fieldset className={s.taps}>
      <legend>{label}</legend>
      <div className={s.tapRow} role={multi ? "group" : "radiogroup"}>
        {(Object.keys(options) as K[]).map((k) => (
          <button key={k} type="button" className={`${s.tap} ${value.includes(k) ? s.on : ""}`} aria-pressed={value.includes(k)} onClick={() => onPick(k)}>
            {options[k]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function SizeIt({ onBack, onCreated }: { onBack: () => void; onCreated: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [undo, setUndo] = useState<Undo | null>(null);
  const [stake, setStake] = useState<Stake | null>(null);
  const [affected, setAffected] = useState<Affected[]>([]);
  const [deadline, setDeadline] = useState<Deadline | null>(null);
  const [tier, setTier] = useState<Tier | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sizing: Sizing | null = undo && stake && affected.length && deadline ? { undo, stake, affected, deadline } : null;
  const sized = sizing ? sizeDecision(sizing) : null;
  const shown = tier ?? sized?.tier ?? null;
  useEffect(() => setTier(null), [undo, stake, affected, deadline]);

  async function start() {
    if (!sizing || !title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>("/api/decide", { method: "POST", body: JSON.stringify({ title, sizing, tier: shown }) });
      onCreated(id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className={s.wrap}>
      <button type="button" className="ask-tool" onClick={onBack}>
        ‹ Back
      </button>
      <label className={s.titleLabel}>
        <span className="eyebrow">What are you deciding?</span>
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Whether to open an office in Hanoi" maxLength={200} autoFocus />
      </label>
      <Choice label="Can you undo it?" options={UNDO} value={undo ? [undo] : []} onPick={setUndo} />
      <Choice label="What's at stake? (share of the company or your wealth)" options={STAKE} value={stake ? [stake] : []} onPick={setStake} />
      <Choice
        label="Who is affected?"
        options={AFFECTED}
        value={affected}
        multi
        onPick={(k) => setAffected((a) => (a.includes(k) ? a.filter((x) => x !== k) : [...a, k]))}
      />
      <Choice label="When must you decide?" options={DEADLINE} value={deadline ? [deadline] : []} onPick={setDeadline} />

      {sized && shown && (
        <div className={s.tier}>
          <div className={s.tierName}>
            Tier {shown} · {TIER_NAME[shown]}
          </div>
          <p>{shown === sized.tier ? sized.why : `You overruled tier ${sized.tier}. ${sized.why}`}</p>
          <div className={s.tierActions}>
            <button type="button" className="btn-ghost inline" disabled={shown === 3} onClick={() => setTier(overrule(shown, "smaller"))}>
              It&apos;s smaller
            </button>
            <button type="button" className="btn-ghost inline" disabled={shown === 1} onClick={() => setTier(overrule(shown, "bigger"))}>
              It&apos;s bigger
            </button>
            <button type="button" className="btn inline" disabled={busy || !title.trim()} onClick={start}>
              {busy ? "…" : "Start"}
            </button>
          </div>
        </div>
      )}
      {error && <p className="msg err">{error}</p>}
    </div>
  );
}

// ── Session ──────────────────────────────────────────────
function Session({ id, fresh, onBack }: { id: string; fresh: boolean; onBack: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showRecord, setShowRecord] = useState(false);
  const [reload, setReload] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);
  const opened = useRef(false);

  const turn = useCallback(
    async (body: { message?: string; start?: boolean; resume?: boolean }) => {
      setBusy(true);
      setError(null);
      if (body.message) {
        const temp: Item = { id: `tmp-${Date.now()}`, role: "user", text: body.message, step: "", created_at: new Date().toISOString() };
        setD((x) => (x ? { ...x, items: [...x.items, temp] } : x));
      }
      try {
        const r = await api<{ items: Item[]; decision: Record_; progress: Detail["progress"]; table: Row[] | null }>(`/api/decide/${id}/turn`, {
          method: "POST",
          body: JSON.stringify(body),
        });
        setD((x) => (x ? { ...x, items: [...x.items.filter((i) => !i.id.startsWith("tmp-")), ...r.items], decision: r.decision, progress: r.progress, table: r.table } : x));
      } catch (e) {
        setError((e as Error).message);
      }
      setBusy(false);
    },
    [id]
  );

  useEffect(() => {
    let live = true;
    api<Detail>(`/api/decide/${id}`)
      .then((x) => {
        if (!live) return;
        setD(x);
        if (opened.current) return;
        opened.current = true;
        if (x.decision.status === "decided" && x.decision.reviewOn && x.decision.reviewOn <= new Date().toISOString().slice(0, 10)) setShowRecord(true);
        if (x.decision.status !== "open") return;
        if (x.items.length === 0 || fresh) void turn({ start: true });
        else if (x.resumeDue) void turn({ resume: true });
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      live = false;
    };
  }, [id, fresh, turn, reload]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [d?.items.length, busy]);

  async function remove(onlyChat: boolean) {
    const what = onlyChat ? "Delete this conversation? The decision card stays." : "Delete this decision, its conversation and any forum brief? This cannot be undone.";
    if (!confirm(what)) return;
    await api(`/api/decide/${id}${onlyChat ? "?messages=1" : ""}`, { method: "DELETE" }).catch((e: Error) => setError(e.message));
    if (onlyChat) setD((x) => (x ? { ...x, items: [] } : x));
    else onBack();
  }

  if (!d) return <div className={s.wrap}>{error ? <p className="msg err">{error}</p> : <p className="note-line">Loading…</p>}</div>;
  const r = d.decision;
  const current = d.steps.findIndex((x) => x.key === r.step);

  return (
    <div className={s.session}>
      <div className="ask-bar">
        <button type="button" className="ask-tool" onClick={onBack}>
          ‹ Decisions
        </button>
        <button type="button" className="ask-tool" aria-pressed={showRecord} onClick={() => setShowRecord((v) => !v)}>
          {showRecord ? "Chat" : "Record"}
        </button>
      </div>
      <div className={s.head}>
        <div className="eyebrow">
          Tier {r.tier} · {TIER_NAME[r.tier]}
          {r.status === "open" ? ` · step ${d.progress.index} of ${d.progress.total}` : ` · ${r.status}`}
        </div>
        <h2 className={s.title}>{r.title}</h2>
      </div>
      <ol className={s.strip} aria-label="Steps">
        {d.steps.map((x, i) => (
          <li key={x.key} className={i < current || r.status !== "open" ? s.done : i === current ? s.now : ""} aria-current={i === current ? "step" : undefined}>
            <button type="button" onClick={() => setShowRecord(true)}>
              {x.label}
            </button>
          </li>
        ))}
      </ol>

      {showRecord ? (
        <RecordView d={d} onDelete={remove} onChanged={() => setReload((n) => n + 1)} />
      ) : (
        <>
          <div className={`chat ${s.chat}`}>
            {d.items.map((m) =>
              m.role === "card" ? (
                <CardView key={m.id} card={m.card} unit={r.unit} />
              ) : (
                <div key={m.id} className={`bubble ${m.role}`}>
                  {m.text}
                </div>
              )
            )}
            {busy && <div className="bubble assistant loading">Coach is thinking…</div>}
            {error && <div className="msg err">{error}</div>}
            <div ref={endRef} />
          </div>
          {r.status === "open" ? (
            <form
              className="ask-form"
              onSubmit={(e) => {
                e.preventDefault();
                const m = input.trim();
                if (!m || busy) return;
                setInput("");
                void turn({ message: m });
              }}
            >
              <input className="field" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Type your answer…" aria-label="Your answer to Coach" maxLength={4000} />
              <button className="ask-send" type="submit" disabled={busy || !input.trim()} aria-label="Send">
                {busy ? "…" : "↑"}
              </button>
            </form>
          ) : (
            <p className="note-line">This decision is {r.status}. The record is under Record.</p>
          )}
        </>
      )}
    </div>
  );
}

function CardView({ card, unit }: { card: Card; unit: string }) {
  if (card.kind === "step") return <div className={s.stepMark}>{card.label}</div>;
  if (card.kind === "points") {
    return (
      <div className={s.card} aria-label="What matters, in 100 points">
        {card.criteria.map((c) => (
          <div key={c.label} className={s.bar}>
            <span className={s.barLabel}>{c.label}</span>
            <span className={s.barTrack}>
              <span className={s.barFill} style={{ width: `${c.points}%` }} />
            </span>
            <span className={s.num}>{c.points}</span>
          </div>
        ))}
      </div>
    );
  }
  if (card.kind === "options") return <OptionsTable rows={card.rows} tier={card.tier} unit={card.unit || unit} />;
  return (
    <div className={s.card}>
      <dl className={s.dl}>
        {card.choice && (
          <>
            <dt>I decided</dt>
            <dd>{card.choice}</dd>
          </>
        )}
        {card.tripwire && (
          <>
            <dt>Tripwire</dt>
            <dd>{card.tripwire}</dd>
          </>
        )}
        {card.decidingFact && (
          <>
            <dt>What would decide it</dt>
            <dd>{card.decidingFact}</dd>
          </>
        )}
        {card.recovery != null && (
          <>
            <dt>Recovery today</dt>
            <dd>
              {card.recovery}% · {band(card.recovery)}
            </dd>
          </>
        )}
        {card.reviewOn && (
          <>
            <dt>Look back</dt>
            <dd>{day(card.reviewOn)}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

function OptionsTable({ rows, tier, unit }: { rows: Row[]; tier: number; unit: string }) {
  return (
    <div className={s.card}>
      <table className={s.table}>
        <thead>
          <tr>
            <th>Option</th>
            <th className={s.num}>Odds</th>
            <th className={s.num}>Gain</th>
            <th className={s.num}>Cost</th>
            {tier !== 2 && <th className={s.num}>Fit</th>}
            <th className={s.num}>EV</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.label}</td>
              <td className={s.num}>{r.p != null ? `${Math.round(r.p * 100)}%` : "–"}</td>
              <td className={s.num}>{r.gain != null ? formatMoney(r.gain, unit) : "–"}</td>
              <td className={s.num}>{r.cost != null ? formatMoney(-r.cost, unit) : "–"}</td>
              {tier !== 2 && <td className={s.num}>{r.fit != null ? r.fit.toFixed(1) : "–"}</td>}
              <td className={s.num}>{r.ev != null ? formatMoney(r.ev, unit) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={s.foot}>
        EV = odds × gain − cost{tier !== 2 ? ". Fit is out of 10, weighted by your points" : ""}.
      </p>
    </div>
  );
}

function RecordView({ d, onDelete, onChanged }: { d: Detail; onDelete: (onlyChat: boolean) => void; onChanged: () => void }) {
  const r = d.decision;
  const empty = !r.why && !r.noise && !r.goals && !r.criteria.length && !r.options.length && !r.premortem.length && !r.choice && !r.decidingFact;
  return (
    <div className={s.record}>
      {empty && <p className="note-line">Nothing in the record yet. Coach fills it in as you talk.</p>}
      {r.why && <Field label="Why it matters" text={r.why} />}
      {r.noise && <Field label="The story" text={r.noise} />}
      {r.triggers.length > 0 && <Field label="Feelings named" text={r.triggers.map((t) => `${t.trigger}${t.heard ? `: “${t.heard}”` : ""}`).join("\n")} />}
      {r.neutral && <Field label="Without the emotion" text={r.neutral} />}
      {r.goals && <Field label="Goals" text={r.goals} />}
      {r.criteria.length > 0 && (
        <section>
          <div className="eyebrow">Points</div>
          <CardView card={{ kind: "points", criteria: r.criteria }} unit={r.unit} />
        </section>
      )}
      {d.table && (
        <section>
          <div className="eyebrow">Options</div>
          <OptionsTable rows={d.table} tier={r.tier} unit={r.unit} />
        </section>
      )}
      {!d.table && r.options.length > 0 && <Field label="Options" text={r.options.map((o) => `${o.label}${o.fresh ? " (new)" : ""}`).join("\n")} />}
      {r.premortem.length > 0 && <Field label="Premortem" text={r.premortem.map((x) => `${x.risk}${x.sign ? `. Sign: ${x.sign}` : ""}`).join("\n")} />}
      {r.choice && <Field label="I decided" text={r.choice} />}
      {r.servesWhy && <Field label="How it serves the why" text={r.servesWhy} />}
      {r.emotionCheck && <Field label="Emotion check" text={r.emotionCheck} />}
      {r.tripwire && <Field label="Tripwire" text={r.tripwire} />}
      {r.decidingFact && <Field label="What would decide it" text={r.decidingFact} />}
      {r.recovery != null && <Field label="Recovery when you decided" text={`${r.recovery}% · ${band(r.recovery)}`} />}
      {r.reviewOn && r.status !== "reviewed" && <Field label="Look back" text={day(r.reviewOn)} />}
      {r.status === "decided" && <LookBackForm id={r.id} onSaved={onChanged} />}
      {r.status === "reviewed" && r.outcomeRating != null && r.processRating != null && (
        <section>
          <div className="eyebrow">Looking back</div>
          <p className={s.fieldText}>{r.outcome}</p>
          <p className="note-line">
            Outcome {r.outcomeRating}/5 · the way I decided {r.processRating}/5. {verdict(r.outcomeRating, r.processRating)}
          </p>
        </section>
      )}
      {r.tier === 1 && <BriefPanel id={r.id} />}
      <div className={s.recordActions}>
        <button type="button" className={s.danger} onClick={() => onDelete(true)}>
          Delete the conversation
        </button>
        <button type="button" className={s.danger} onClick={() => onDelete(false)}>
          Delete everything
        </button>
      </div>
    </div>
  );
}

function Field({ label, text }: { label: string; text: string }) {
  return (
    <section>
      <div className="eyebrow">{label}</div>
      <p className={s.fieldText}>{text}</p>
    </section>
  );
}

function Rating({ label, value, onPick }: { label: string; value: number | null; onPick: (n: number) => void }) {
  return (
    <fieldset className={s.taps}>
      <legend>{label}</legend>
      <div className={s.tapRow} role="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} className={`${s.tap} ${value === n ? s.on : ""}`} onClick={() => onPick(n)}>
            {n}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function LookBackForm({ id, onSaved }: { id: string; onSaved: () => void }) {
  const [outcome, setOutcome] = useState("");
  const [o, setO] = useState<number | null>(null);
  const [p, setP] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/decide/${id}/lookback`, { method: "POST", body: JSON.stringify({ outcome, outcomeRating: o, processRating: p }) });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  return (
    <section className={s.form}>
      <div className="eyebrow">Look back</div>
      <label className={s.titleLabel}>
        <span className={s.legend}>What happened?</span>
        <textarea className="field" rows={3} value={outcome} onChange={(e) => setOutcome(e.target.value)} maxLength={4000} />
      </label>
      <Rating label="Outcome" value={o} onPick={setO} />
      <Rating label="The way I decided" value={p} onPick={setP} />
      {o != null && p != null && <p className="note-line">{verdict(o, p)}</p>}
      <button type="button" className="btn inline" disabled={busy || !outcome.trim() || o == null || p == null} onClick={save}>
        {busy ? "…" : "Save"}
      </button>
      {error && <p className="msg err">{error}</p>}
    </section>
  );
}

type OwnBrief = { id: string; meeting_id: string; shared_on: string; revoked_at: string | null; brief: Brief };

function BriefPanel({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ draft: Brief; nextForum: { id: string; held_on: string; title: string | null } | null; briefs: OwnBrief[] } | null>(null);
  const [brief, setBrief] = useState<Brief | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setOpen(true);
    try {
      const x = await api<NonNullable<typeof data>>(`/api/decide/${id}/brief`);
      setData(x);
      const live = x.briefs.find((b) => !b.revoked_at && b.meeting_id === x.nextForum?.id);
      setBrief(live?.brief ?? x.draft);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function attach() {
    if (!brief || !data?.nextForum) return;
    setBusy(true);
    setError(null);
    try {
      const x = await api<{ briefs: OwnBrief[] }>(`/api/decide/${id}/brief`, { method: "POST", body: JSON.stringify({ brief, meetingId: data.nextForum.id }) });
      setData({ ...data, briefs: x.briefs });
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  async function revoke(briefId: string) {
    if (!confirm("Revoke this brief? It disappears from the forum page.")) return;
    await api(`/api/decide/${id}/brief?brief=${briefId}`, { method: "DELETE" }).catch((e: Error) => setError(e.message));
    void load();
  }

  if (!open) {
    return (
      <button type="button" className="btn-ghost inline" onClick={load}>
        Bring it to forum
      </button>
    );
  }
  if (!data || !brief) return <p className="note-line">{error ?? "Loading…"}</p>;
  const live = data.briefs.filter((b) => !b.revoked_at);
  return (
    <section className={s.form}>
      <div className="eyebrow">Forum brief</div>
      {BRIEF_FIELDS.map((f) => (
        <label key={f.key} className={s.titleLabel}>
          <span className={s.legend}>
            {f.label} <small>{f.hint}</small>
          </span>
          <textarea className="field" rows={f.key === "issue" || f.key === "deadline" ? 1 : 2} value={brief[f.key]} onChange={(e) => setBrief({ ...brief, [f.key]: e.target.value })} maxLength={1200} />
        </label>
      ))}
      <p className="note-line">Not included: the chat, the scores and the premortem. Add anything you want the forum to see.</p>
      {data.nextForum ? (
        <>
          <p className="note-line">
            Forum · {day(data.nextForum.held_on)}. Members who may see that forum can read it. Revoke any time.
          </p>
          <button type="button" className="btn inline" disabled={busy || !brief.issue.trim() || !brief.ask.trim()} onClick={attach}>
            {busy ? "…" : live.some((b) => b.meeting_id === data.nextForum!.id) ? `Update the ${day(data.nextForum.held_on)} brief` : `Attach to ${day(data.nextForum.held_on)}`}
          </button>
        </>
      ) : (
        <p className="note-line">No forum is coming up yet.</p>
      )}
      {live.length > 0 && (
        <ul className={s.list}>
          {live.map((b) => (
            <li key={b.id} className={s.briefRow}>
              <span>Attached to {day(b.shared_on)}</span>
              <button type="button" className={s.danger} onClick={() => revoke(b.id)}>
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="msg err">{error}</p>}
    </section>
  );
}
