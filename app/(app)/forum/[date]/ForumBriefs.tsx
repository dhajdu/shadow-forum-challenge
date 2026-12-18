import Link from "next/link";
import { BRIEF_FIELDS } from "@/lib/decide/brief";
import type { ForumBrief } from "@/lib/decide/forum";
import b from "./briefs.module.css";

/** "Decisions coming to forum": the briefs members attached to this forum. Read only. */
export function ForumBriefs({ briefs }: { briefs: ForumBrief[] }) {
  if (!briefs.length) return null;
  return (
    <section className={b.block} aria-label="Decisions coming to forum">
      <h3 className={b.label}>Decisions coming to forum</h3>
      <ul className={b.list}>
        {briefs.map((x) => (
          <li key={x.id} className={b.item}>
            <div className={b.who}>{x.author}</div>
            <p className={b.issue}>{x.brief.issue}</p>
            <dl className={b.dl}>
              {BRIEF_FIELDS.filter((f) => f.key !== "issue" && x.brief[f.key]).map((f) => (
                <div key={f.key} className={b.pair}>
                  <dt>{f.label}</dt>
                  <dd>{x.brief[f.key]}</dd>
                </div>
              ))}
            </dl>
            {x.mine && (
              <Link href="/ask?mode=decide" className={b.edit}>
                Edit or revoke in Decide
              </Link>
            )}
          </li>
        ))}
      </ul>
      <p className={b.note}>Shared by the presenter for this forum. Experiences, not advice.</p>
    </section>
  );
}
