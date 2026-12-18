"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatMoney, type Row } from "@/lib/decide/ev";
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

type Summary = { id: string; title: string; tier: Tier; status: string; step: DecisionStep; review_on: string | null; decided_at: string | null; updated_at: string };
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
  goals: string | null;
  criteria: { id: string; label: string; points: number }[];
  options: { id: string; label: string; fresh?: boolean }[];
  premortem: { risk: string; sign: string }[];
  choice: string | null;
  tripwire: string | null;
  decidingFact: string | null;
  reviewOn: string | null;
};
type Detail = { decision: Record_; items: Item[]; steps: { key: string; label: string }[]; progress: { index: number; total: number }; table: Row[] | null; resumeDue: boolean };

const STEP_NAMES: Record<string, string> = { noise: "Noise", goals: "Goals", points: "Points", options: "Options", odds: "Odds", premortem: "Premortem", decide: "Decide" };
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

  const open = (list ?? []).filter((d) => d.status === "open");
  const done = (list ?? []).filter((d) => d.status !== "open");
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
      {open.length > 0 && <Group title="Open" items={open} line={line} onOpen={onOpen} />}
      {done.length > 0 && <Group title="Recent" items={done} line={line} onOpen={onOpen} />}
      {list?.length === 0 && <p className="note-line">No decisions yet. Coach walks you through one big call at a time.</p>}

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
        Where the thinking comes from: one-way and two-way doors, the 100-point weighting of what matters, expected value, the premortem, and judging a decision apart from
        its outcome. Widely published decision methods.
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
        if (x.decision.status !== "open") return;
        if (x.items.length === 0 || fresh) void turn({ start: true });
        else if (x.resumeDue) void turn({ resume: true });
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      live = false;
    };
  }, [id, fresh, turn]);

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
        <RecordView d={d} onDelete={remove} />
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
            {tier === 2 ? <th className={s.num}>Gut</th> : <><th className={s.num}>Fit</th><th className={s.num}>EV</th></>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.label}</td>
              {tier === 2 ? (
                <td className={s.num}>{r.gut != null ? `${Math.round(r.gut * 100)}%` : "–"}</td>
              ) : (
                <>
                  <td className={s.num}>{r.fit != null ? r.fit.toFixed(1) : "–"}</td>
                  <td className={s.num}>{r.ev != null ? formatMoney(r.ev, unit) : "–"}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {tier !== 2 && <p className={s.foot}>Fit is out of 10, weighted by your points. EV is the odds-weighted outcome.</p>}
    </div>
  );
}

function RecordView({ d, onDelete }: { d: Detail; onDelete: (onlyChat: boolean) => void }) {
  const r = d.decision;
  const empty = !r.noise && !r.goals && !r.criteria.length && !r.options.length && !r.premortem.length && !r.choice && !r.decidingFact;
  return (
    <div className={s.record}>
      {empty && <p className="note-line">Nothing in the record yet. Coach fills it in as you talk.</p>}
      {r.noise && <Field label="Noise" text={r.noise} />}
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
      {r.tripwire && <Field label="Tripwire" text={r.tripwire} />}
      {r.decidingFact && <Field label="What would decide it" text={r.decidingFact} />}
      {r.reviewOn && <Field label="Look back" text={day(r.reviewOn)} />}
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
