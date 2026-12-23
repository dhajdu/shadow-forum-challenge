// The plan for a coming forum: its run sheet (meeting_agenda_items) with times, conversation
// starters, host and after-forum activity. Shown until the forum has a recap.
import { weekdayDay } from "@/app/_data/format";
import type { Db } from "@/app/_data/types";
import { Markdown } from "@/components/Markdown";
import r from "../recap.module.css";

export type Plan = {
  host: string | null;
  theme: string | null;
  starters: string[];
  after: string | null;
  items: { id: string; day: string | null; starts_at: string | null; minutes: number | null; title: string; details: string | null; owner: string | null }[];
};

/** Reads on the member's own session, so RLS applies the join-date rule. */
export async function getPlan(db: Db, meetingId: string): Promise<Plan> {
  const [meeting, items] = await Promise.all([
    db.from("meetings").select("host_id, theme, conversation_starters, after_activity").eq("id", meetingId).maybeSingle(),
    db.from("meeting_agenda_items").select("id, day, starts_at, minutes, title, details, owner_id").eq("meeting_id", meetingId).order("position"),
  ]);
  const error = meeting.error ?? items.error;
  if (error) throw new Error(`forum plan: ${error.message}`);
  const ids = [meeting.data?.host_id, ...(items.data ?? []).map((i) => i.owner_id)].filter((id): id is string => id != null);
  const { data: people } = ids.length ? await db.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const nameOf = (id: string | null | undefined) => people?.find((p) => p.id === id)?.full_name ?? null;
  return {
    host: nameOf(meeting.data?.host_id),
    theme: meeting.data?.theme ?? null,
    starters: meeting.data?.conversation_starters ?? [],
    after: meeting.data?.after_activity ?? null,
    items: (items.data ?? []).map(({ owner_id, ...i }) => ({ ...i, owner: nameOf(owner_id) })),
  };
}

export const hasPlan = (p: Plan) => p.items.length > 0 || p.starters.length > 0 || p.after != null;

export function RunSheet({ items }: { items: Plan["items"] }) {
  if (!items.length) return <p className="note-line">The agenda is not set yet.</p>;
  return (
    <ol className={r.timeline}>
      {items.map((x, i) => {
        // the owner is often in the title already ("Trung, coached by Vinh")
        const owner = x.owner && !x.title.includes(x.owner.split(" ")[0]) ? x.owner : null;
        const meta = [x.minutes ? `${x.minutes} min` : null, owner].filter(Boolean).join(" · ");
        return (
          <li key={x.id}>
            {x.day && x.day !== items[i - 1]?.day && <p className={r.pdate}>{weekdayDay(x.day)}</p>}
            <div className={r.step}>
              <span className={r.mins}>{x.starts_at?.slice(0, 5)}</span>
              <div className={r.planBody}>
                <p className={r.planTitle}>
                  <b>{x.title}</b>
                  {meta && <small>{meta}</small>}
                </p>
                {x.details && <Markdown text={x.details} />}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function PlanAside({ plan }: { plan: Plan }) {
  return (
    <>
      {plan.starters.length > 0 && (
        <section>
          <h3 className={r.label}>Conversation starters</h3>
          <ol className={r.learnings}>
            {plan.starters.map((x, i) => (
              <li key={i}>
                <span>{String(i + 1).padStart(2, "0")}</span>
                <p>{x}</p>
              </li>
            ))}
          </ol>
        </section>
      )}
      {plan.after && (
        <section>
          <h3 className={r.label}>After the forum</h3>
          <p className={r.after}>{plan.after}</p>
        </section>
      )}
    </>
  );
}
