import Link from "next/link";
import { redirect } from "next/navigation";
import { getForumContext } from "@/app/_data/context";
import { getMeeting } from "@/app/_data/forum";
import { longDay, shortDay } from "@/app/_data/format";
import { AskAI } from "@/components/AskAI";
import { PageBanner } from "@/components/PageBanner";
import { Decide } from "./Decide";
import s from "./ask.module.css";

const FORUM_SUGGESTIONS = ["What did I commit to at the last forum?", "Summarise the newest agenda"];

// Ask AI about the forum, or Decide with Coach (?mode=decide). Questions about your
// own WHOOP data are asked on Biometrics.
export default async function AskPage({ searchParams }: { searchParams: Promise<{ about?: string; meeting?: string; mode?: string }> }) {
  const { about, meeting: meetingParam, mode } = await searchParams;
  if (about === "data") redirect("/biometrics#ask");
  const decide = mode === "decide";
  const { db, viewer } = await getForumContext();
  // "Ask about this forum" passes the meeting's date; only a meeting the member can see is used
  const m = !decide && meetingParam ? await getMeeting(db, viewer, meetingParam) : null;
  const meeting = m ? { id: m.id, label: `the ${shortDay(m.held_on)} ${m.title}` } : null;

  return (
    <>
    <PageBanner src="/banners/ask.webp" position="50% 55%">
      <header>
        <div className="eyebrow">{decide ? "Coach · your decision partner" : "AI · your forum assistant"}</div>
        <h1>{decide ? "Decide" : "Ask AI"}</h1>
        <p className="sub">
          {decide ? (
            "Size a decision in four taps, then think it through with Coach, one question at a time. Coach asks; it never advises. Only you see your decisions."
          ) : (
            <>
              An AI that has read the forums you attended{viewer.forum_joined_on ? `, from ${longDay(viewer.forum_joined_on)}` : ""}, and nothing else.
              Answers cite their agenda. Only you see your questions.
            </>
          )}
        </p>
      </header>
    </PageBanner>
    <main className="page">
      <nav className={`seg ${s.modes}`} aria-label="Ask or Decide">
        <Link href="/ask" className={`seg-btn ${decide ? "" : "on"}`} aria-current={decide ? undefined : "page"}>
          Ask
        </Link>
        <Link href="/ask?mode=decide" className={`seg-btn ${decide ? "on" : ""}`} aria-current={decide ? "page" : undefined}>
          Decide
        </Link>
        {decide && (
          <Link href="/ask/method" className={s.info} aria-label="How Coach works: the method and frameworks">
            <span className={s.infoIcon} aria-hidden>
              i
            </span>
            How it works
          </Link>
        )}
      </nav>
      <section className={`zone-card ${s.card}`}>{decide ? <Decide /> : <AskAI meeting={meeting} suggestions={FORUM_SUGGESTIONS} />}</section>
    </main>
    </>
  );
}
