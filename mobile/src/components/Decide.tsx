// Decide (Coach) in the app: the list, the four sizing taps, the chat, and the look-back.
// Everything goes through the website's /api/decide routes with the member's own token,
// so the server holds the step, does the arithmetic and encrypts what is stored.
// The forum brief is edited on the website; the app links to it.
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatMoney, type Row as TableRow } from "@shared/decide/ev";
import { band, pattern, verdict } from "@shared/decide/lookback";
import { AFFECTED, DEADLINE, STAKE, TIER_NAME, UNDO, overrule, sizeDecision, type Affected, type Deadline, type Stake, type Tier, type Undo } from "@shared/decide/sizing";
import { Banner, Button, Eyebrow, Field, Loading, Row, Small } from "@/components/ui";
import { api } from "@/lib/api";
import { config } from "@/lib/config";
import { long } from "@/lib/format";
import { color, font, fs, radius, space } from "@/theme/tokens";

type Summary = {
  id: string;
  title: string;
  tier: Tier;
  status: string;
  step: string;
  review_on: string | null;
  decided_at: string | null;
  created_at: string;
  outcome_rating: number | null;
  process_rating: number | null;
  recovery_on_decision: number | null;
};
type Card =
  | { kind: "points"; criteria: { label: string; points: number }[] }
  | { kind: "options"; unit: string; tier: number; rows: TableRow[] }
  | { kind: "step"; step: string; label: string }
  | { kind: "decided"; choice: string | null; tripwire: string | null; decidingFact: string | null; reviewOn: string | null; recovery?: number | null };
type Item = { id: string; role: "user" | "assistant"; text: string } | { id: string; role: "card"; card: Card };
type Record_ = {
  id: string;
  title: string;
  tier: Tier;
  status: string;
  step: string;
  reviewOn: string | null;
  recovery: number | null;
  outcome: string | null;
  outcomeRating: number | null;
  processRating: number | null;
};
type Detail = { decision: Record_; items: Item[]; steps: { key: string; label: string }[]; progress: { index: number; total: number }; resumeDue: boolean };

const todayIso = () => new Date().toISOString().slice(0, 10);

export function Decide() {
  const [open, setOpen] = useState<{ id: string; fresh: boolean } | null>(null);
  const [sizing, setSizing] = useState(false);
  if (open) return <Session id={open.id} fresh={open.fresh} onBack={() => setOpen(null)} />;
  if (sizing) return <SizeIt onCancel={() => setSizing(false)} onStart={(id) => (setSizing(false), setOpen({ id, fresh: true }))} />;
  return <List onNew={() => setSizing(true)} onOpen={(id) => setOpen({ id, fresh: false })} />;
}

function List({ onNew, onOpen }: { onNew: () => void; onOpen: (id: string) => void }) {
  const [list, setList] = useState<Summary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<{ decisions: Summary[] }>("GET", "/api/decide")
      .then((r) => setList(r.decisions))
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  function removeAll() {
    Alert.alert("Delete every decision?", "Every decision, conversation and forum brief goes. This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => api("DELETE", "/api/decide?all=1").then(load, (e: Error) => setError(e.message)) },
    ]);
  }

  const due = (list ?? []).filter((d) => d.status === "decided" && d.review_on && d.review_on <= todayIso());
  const openOnes = (list ?? []).filter((d) => d.status === "open");
  const recent = (list ?? []).filter((d) => d.status !== "open" && !due.includes(d));
  const rows = pattern(list ?? []);
  const group = (title: string, items: Summary[]) =>
    items.length ? (
      <View style={{ gap: 2 }}>
        <Eyebrow>{title}</Eyebrow>
        {items.map((d) => (
          <Row key={d.id} title={d.title} detail={`Tier ${d.tier} · ${d.status === "open" ? d.step : d.status}`} onPress={() => onOpen(d.id)} />
        ))}
      </View>
    ) : null;

  return (
    <ScrollView contentContainerStyle={{ padding: space.page, gap: space.section }}>
      <Text style={st.intro}>Coach walks you through one big call at a time. It asks; it never tells you what to do. Only you can read your decisions.</Text>
      <Button label="New decision" onPress={onNew} />
      {error ? <Banner tone={color.red}>{error}</Banner> : null}
      {!list && !error ? <Loading /> : null}
      {group("Time to look back", due)}
      {group("Open", openOnes)}
      {group("Recent", recent)}
      {rows.length ? (
        <View style={{ gap: 6 }}>
          <Eyebrow>Your pattern</Eyebrow>
          {rows.map((r) => (
            <Small key={r.label} tone={color.inkSoft}>
              {`${r.label}: ${r.count} · outcome ${r.outcome ?? "–"} · process ${r.process ?? "–"}`}
            </Small>
          ))}
        </View>
      ) : null}
      {list?.length ? <Button ghost danger small label="Delete every decision" onPress={removeAll} /> : null}
    </ScrollView>
  );
}

function Taps<K extends string>({ label, map, value, onPick }: { label: string; map: Record<K, string>; value: K[]; onPick: (k: K) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={st.legend}>{label}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {(Object.keys(map) as K[]).map((k) => {
          const on = value.includes(k);
          return (
            <Pressable key={k} onPress={() => onPick(k)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[st.tap, on && st.tapOn]}>
              <Text style={[st.tapText, on && { color: color.bg }]}>{map[k]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function SizeIt({ onCancel, onStart }: { onCancel: () => void; onStart: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [undo, setUndo] = useState<Undo | null>(null);
  const [stake, setStake] = useState<Stake | null>(null);
  const [affected, setAffected] = useState<Affected[]>([]);
  const [deadline, setDeadline] = useState<Deadline | null>(null);
  const [tier, setTier] = useState<Tier | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sizing = undo && stake && affected.length && deadline ? { undo, stake, affected, deadline } : null;
  const sized = sizing ? sizeDecision(sizing) : null;
  const shown = tier ?? sized?.tier ?? null;

  async function start() {
    if (!sizing || !shown || !title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>("POST", "/api/decide", { title: title.trim(), sizing, tier: shown });
      onStart(id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: space.page, gap: space.section }} keyboardShouldPersistTaps="handled">
      <Pressable onPress={onCancel} accessibilityRole="button">
        <Text style={st.link}>‹ Decisions</Text>
      </Pressable>
      <Field label="What are you deciding?" value={title} onChangeText={setTitle} maxLength={200} placeholder="Sell the warehouse or keep it?" />
      <Taps label="Can you undo it?" map={UNDO} value={undo ? [undo] : []} onPick={(k) => (setUndo(k), setTier(null))} />
      <Taps label="How much is at stake?" map={STAKE} value={stake ? [stake] : []} onPick={(k) => (setStake(k), setTier(null))} />
      <Taps label="Who does it touch?" map={AFFECTED} value={affected} onPick={(k) => (setAffected(affected.includes(k) ? affected.filter((a) => a !== k) : [...affected, k]), setTier(null))} />
      <Taps label="When must you decide?" map={DEADLINE} value={deadline ? [deadline] : []} onPick={(k) => (setDeadline(k), setTier(null))} />
      {sized && shown ? (
        <View style={st.tierBox}>
          <Text style={st.tier}>{`Tier ${shown} · ${TIER_NAME[shown]}`}</Text>
          <Small tone={color.inkSoft}>{sized.why}</Small>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
            <Button ghost small label="It's smaller" disabled={shown === 3} onPress={() => setTier(overrule(shown, "smaller"))} />
            <Button ghost small label="It's bigger" disabled={shown === 1} onPress={() => setTier(overrule(shown, "bigger"))} />
          </View>
        </View>
      ) : null}
      <Button label="Start" busy={busy} disabled={!sized || !title.trim()} onPress={start} />
      {error ? <Banner tone={color.red}>{error}</Banner> : null}
    </ScrollView>
  );
}

function CardView({ card }: { card: Card }) {
  if (card.kind === "step") return <Text style={st.stepMark}>{`— ${card.label} —`}</Text>;
  if (card.kind === "points")
    return (
      <View style={st.card}>
        <Eyebrow>What matters</Eyebrow>
        {card.criteria.map((c) => (
          <View key={c.label} style={{ gap: 3 }}>
            <Text style={st.cardText}>{`${c.label} · ${c.points}`}</Text>
            <View style={st.track}>
              <View style={[st.fill, { width: `${c.points}%` }]} />
            </View>
          </View>
        ))}
      </View>
    );
  if (card.kind === "options")
    return (
      <View style={st.card}>
        <Eyebrow>Options</Eyebrow>
        {card.rows.map((r) => (
          <Text key={r.id} style={st.cardText}>
            {[r.label, r.fit != null ? `fit ${r.fit}` : null, r.p != null ? `${Math.round(r.p * 100)}%` : null, r.gain != null ? `gain ${formatMoney(r.gain, card.unit)}` : null, r.cost != null ? `cost ${formatMoney(-r.cost, card.unit)}` : null, r.ev != null ? `EV ${formatMoney(r.ev, card.unit)}` : null].filter(Boolean).join(" · ")}
          </Text>
        ))}
      </View>
    );
  return (
    <View style={st.card}>
      <Eyebrow tone={color.green}>Decided</Eyebrow>
      {card.choice ? <Text style={st.cardText}>{card.choice}</Text> : null}
      {card.tripwire ? <Small>{`Tripwire: ${card.tripwire}`}</Small> : null}
      {card.decidingFact ? <Small>{`Deciding fact: ${card.decidingFact}`}</Small> : null}
      {card.recovery != null ? <Small>{`Recovery today: ${card.recovery}% · ${band(card.recovery)}`}</Small> : null}
      {card.reviewOn ? <Small>{`Look back: ${long(card.reviewOn)}`}</Small> : null}
    </View>
  );
}

function Session({ id, fresh, onBack }: { id: string; fresh: boolean; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const [d, setD] = useState<Detail | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const opened = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const turn = useCallback(
    async (body: { message?: string; start?: boolean; resume?: boolean }) => {
      setBusy(true);
      setError(null);
      try {
        const r = await api<{ items: Item[]; decision: Record_; progress: Detail["progress"] }>("POST", `/api/decide/${id}/turn`, body);
        setD((x) => (x ? { ...x, items: [...x.items.filter((i) => !i.id.startsWith("local-")), ...r.items], decision: r.decision, progress: r.progress } : x));
      } catch (e) {
        setError((e as Error).message);
      }
      setBusy(false);
    },
    [id],
  );

  const load = useCallback(() => {
    api<Detail>("GET", `/api/decide/${id}`)
      .then((x) => {
        setD(x);
        if (opened.current || x.decision.status !== "open") return;
        opened.current = true;
        if (fresh || x.items.length === 0) void turn({ start: true });
        else if (x.resumeDue) void turn({ resume: true });
      })
      .catch((e: Error) => setError(e.message));
  }, [id, fresh, turn]);
  useEffect(load, [load]);

  function send() {
    const text = input.trim();
    if (!text || busy || !d) return;
    setInput("");
    setD({ ...d, items: [...d.items, { id: `local-${Date.now()}`, role: "user", text }] });
    void turn({ message: text });
  }

  function remove() {
    Alert.alert("Delete this decision?", "The decision, its conversation and any forum brief go. This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => api("DELETE", `/api/decide/${id}`).then(onBack, (e: Error) => setError(e.message)) },
    ]);
  }

  if (!d) return <View style={{ padding: space.page }}>{error ? <Banner tone={color.red}>{error}</Banner> : <Loading />}</View>;
  const r = d.decision;
  const due = r.status === "decided" && r.reviewOn != null && r.reviewOn <= todayIso();

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={insets.top + 20}>
      <View style={st.bar}>
        <Pressable onPress={onBack} accessibilityRole="button">
          <Text style={st.link}>‹ Decisions</Text>
        </Pressable>
        <Text style={st.link}>{r.status === "open" ? `${d.steps[d.progress.index]?.label ?? ""} · ${d.progress.index + 1} of ${d.progress.total}` : r.status}</Text>
        <Pressable onPress={remove} accessibilityRole="button" accessibilityLabel="Delete this decision" hitSlop={10}>
          <Text style={[st.link, { color: color.red }]}>Delete</Text>
        </Pressable>
      </View>
      <ScrollView ref={scroll} contentContainerStyle={{ padding: space.page, gap: 10 }} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} keyboardShouldPersistTaps="handled">
        <Text style={st.title}>{r.title}</Text>
        {d.items.map((i) =>
          i.role === "card" ? (
            <CardView key={i.id} card={i.card} />
          ) : (
            <View key={i.id} style={[st.bubble, i.role === "user" ? st.me : st.bot]}>
              <Text style={st.text} selectable>
                {i.text}
              </Text>
            </View>
          ),
        )}
        {busy ? <Small>Coach is thinking…</Small> : null}
        {error ? <Banner tone={color.red}>{error}</Banner> : null}
        {due ? <LookBack id={id} onSaved={load} /> : null}
        {r.status === "reviewed" && r.outcomeRating != null && r.processRating != null ? (
          <View style={st.card}>
            <Eyebrow>Looking back</Eyebrow>
            <Text style={st.cardText}>{r.outcome}</Text>
            <Small>{`Outcome ${r.outcomeRating}/5 · the way I decided ${r.processRating}/5. ${verdict(r.outcomeRating, r.processRating)}`}</Small>
          </View>
        ) : null}
        {r.tier === 1 && r.status !== "open" ? (
          <Button ghost small label="Bring it to forum (website)" onPress={() => WebBrowser.openBrowserAsync(`${config.apiBaseUrl}/ask?mode=decide`)} />
        ) : null}
      </ScrollView>
      {r.status === "open" ? (
        <View style={[st.composer, { paddingBottom: insets.bottom + 10 }]}>
          <TextInput value={input} onChangeText={setInput} placeholder="Reply to Coach…" placeholderTextColor={color.muted} style={st.input} multiline accessibilityLabel="Reply" />
          <Pressable onPress={send} disabled={busy || !input.trim()} style={[st.send, (busy || !input.trim()) && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel="Send">
            <Text style={{ color: color.white, fontFamily: font.bold, fontSize: fs.lg }}>↑</Text>
          </Pressable>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function Rating({ label, value, onPick }: { label: string; value: number | null; onPick: (n: number) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={st.legend}>{label}</Text>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => onPick(n)} accessibilityRole="radio" accessibilityState={{ checked: value === n }} style={[st.tap, value === n && st.tapOn]}>
            <Text style={[st.tapText, value === n && { color: color.bg }]}>{n}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function LookBack({ id, onSaved }: { id: string; onSaved: () => void }) {
  const [outcome, setOutcome] = useState("");
  const [o, setO] = useState<number | null>(null);
  const [p, setP] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api("POST", `/api/decide/${id}/lookback`, { outcome, outcomeRating: o, processRating: p });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }
  return (
    <View style={[st.card, { gap: 12 }]}>
      <Eyebrow>Look back</Eyebrow>
      <Field label="What happened?" value={outcome} onChangeText={setOutcome} multiline maxLength={4000} />
      <Rating label="Outcome" value={o} onPick={setO} />
      <Rating label="The way I decided" value={p} onPick={setP} />
      {o != null && p != null ? <Small tone={color.inkSoft}>{verdict(o, p)}</Small> : null}
      <Button small label="Save" busy={busy} disabled={!outcome.trim() || o == null || p == null} onPress={save} />
      {error ? <Banner tone={color.red}>{error}</Banner> : null}
    </View>
  );
}

const st = StyleSheet.create({
  intro: { color: color.muted, fontSize: fs.md, lineHeight: 19, fontFamily: font.body },
  link: { color: color.inkSoft, fontFamily: font.semi, fontSize: fs.sm },
  legend: { color: color.inkSoft, fontFamily: font.semi, fontSize: fs.sm },
  tap: { borderWidth: 1, borderColor: color.line, borderRadius: radius.btn, paddingHorizontal: 12, paddingVertical: 8 },
  tapOn: { backgroundColor: color.ink, borderColor: color.ink },
  tapText: { color: color.inkSoft, fontFamily: font.semi, fontSize: fs.sm },
  tierBox: { borderLeftWidth: 2, borderLeftColor: color.amber, paddingLeft: 12, gap: 4 },
  tier: { color: color.amber, fontFamily: font.bold, fontSize: fs.lg },
  bar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: space.page, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.lineSoft },
  title: { color: color.ink, fontFamily: font.bold, fontSize: fs.xl, marginBottom: 6 },
  bubble: { borderRadius: radius.lg, paddingVertical: 10, paddingHorizontal: 12, maxWidth: "88%" },
  me: { alignSelf: "flex-end", backgroundColor: color.navy },
  bot: { alignSelf: "flex-start", backgroundColor: color.well, borderColor: color.lineSoft, borderWidth: 1 },
  text: { color: color.ink, fontSize: fs.base, lineHeight: 20, fontFamily: font.body },
  stepMark: { alignSelf: "center", color: color.muted, fontFamily: font.semi, fontSize: fs.xs, letterSpacing: 2, textTransform: "uppercase", marginVertical: 6 },
  card: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: color.lineSoft, paddingVertical: 10, gap: 6 },
  cardText: { color: color.ink, fontFamily: font.body, fontSize: fs.base },
  track: { height: 3, backgroundColor: color.lineSoft },
  fill: { height: 3, backgroundColor: color.blue },
  composer: { flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingTop: 10, borderTopColor: color.lineSoft, borderTopWidth: 1, backgroundColor: color.bg2 },
  input: { flex: 1, color: color.ink, fontSize: fs.lg, fontFamily: font.body, backgroundColor: color.well, borderRadius: radius.md, borderColor: color.line, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, maxHeight: 120 },
  send: { backgroundColor: color.blue, borderRadius: radius.md, width: 46, alignItems: "center", justifyContent: "center" },
});
