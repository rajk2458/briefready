import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig, motion } from 'framer-motion';
import { analyze, Result } from './api';
import './styles.css';

type Brief = { id: number; text: string; result: Result; done: number[] };
const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k)!) ?? d; } catch { return d; } };
const score = (r: Result) => Math.round(60 * (1 - r.missing.length / 7) + 40 * r.items.filter(i => i.status === 'Confirmed').length / (r.items.length || 1));
const templates = {
  Website: 'Build a modern website quickly. It needs a contact form.',
  'Mobile app': 'We need a simple app with login for our students. Launch soon.',
  Redesign: 'Redesign our dashboard to look clean and professional. Budget is ₹20,000.',
};

function App() {
  const [briefs, setBriefs] = useState<Brief[]>(() => {
    const old = read<any>('briefready', null);
    return read<Brief[]>('briefs', old?.result ? [{ ...old, id: 1 }] : []);
  });
  const [id, setId] = useState<number | null>(briefs[0]?.id ?? null);
  const [text, setText] = useState(briefs[0]?.text ?? '');
  const [tab, setTab] = useState('Questions');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  useEffect(() => { try { localStorage.setItem('briefs', JSON.stringify(briefs)); } catch {} }, [briefs]);
  const b = briefs.find(x => x.id === id);
  const r = b?.result;
  const update = (patch: Partial<Brief>) => setBriefs(briefs.map(x => x.id === id ? { ...x, ...patch } : x));
  const run = async (input: string) => {
    const next = { id: id ?? Date.now(), text: input, result: await analyze(input), done: [] };
    setText(input); setId(next.id); setAnswers({}); setNote('Analysis ready');
    setBriefs([next, ...briefs.filter(x => x.id !== next.id)]);
  };
  const open = (x?: Brief) => { setId(x?.id ?? null); setText(x?.text ?? ''); setAnswers({}); setNote(''); };
  const list = (s: string) => r!.items.filter(i => i.status === s).map(i => '- ' + i.text).join('\n') || '- None';
  const doc = r ? `PROJECT BRIEF\n\nConfirmed\n${list('Confirmed')}\n\nUnclear\n${list('Unclear')}\n\nMissing\n${r.missing.map(m => '- ' + m).join('\n') || '- None detected'}` : '';
  const questions = r?.questions.map(q => `[${q.priority}] ${q.text}`).join('\n') ?? '';
  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => setNote('Copied'), () => setNote('Copy failed'));
  const added = r?.missing.filter(m => answers[m]?.trim()).map(m => `${m}: ${answers[m].trim()}.`) ?? [];

  return <MotionConfig reducedMotion="user">
    <nav className="bar"><b>BriefReady</b><button onClick={() => open()}>+ New brief</button></nav>
    <main className="mx-auto grid max-w-5xl gap-5 p-4 lg:grid-cols-[2fr_1fr]">
      <div className="min-w-0 space-y-5">
        <h1 className="text-3xl font-bold">Turn unclear requests into clear briefs.</h1>
        <section className="card space-y-3">
          <div className="flex justify-between"><b>Raw client request</b><small>{text.length}/10000</small></div>
          <textarea aria-label="Client request" className="field h-32" maxLength={10000} value={text} onChange={e => setText(e.target.value)} placeholder="Paste the client’s message" />
          <div className="flex flex-wrap gap-2">
            <button className="btn" disabled={text.trim().length < 10} onClick={() => run(text)}>Analyse request →</button>
            <button onClick={() => setText('')}>Clear</button>
          </div>
          <div className="flex flex-wrap items-center gap-2"><small>Examples:</small>{Object.entries(templates).map(([n, t]) => <button key={n} onClick={() => { open(); setText(t); }}>{n}</button>)}</div>
          <p role="status">{note}</p>
        </section>
        {r && b && <motion.section key={b.id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="card space-y-3">
          <div className="flex flex-wrap gap-2">{['Questions', 'Requirements', 'Brief', 'Checklist'].map(t => <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>{t}</button>)}</div>
          {tab === 'Questions' && <>
            {r.questions.map((q, i) => <div key={q.text}><span className="tag">{q.priority}</span> {q.text}
              {i < r.missing.length && <input aria-label={q.text} className="field mt-1" placeholder="Type the client’s answer" value={answers[r.missing[i]] ?? ''} onChange={e => setAnswers({ ...answers, [r.missing[i]]: e.target.value })} />}</div>)}
            <div className="flex flex-wrap gap-2">
              <button onClick={() => copy(questions)}>Copy questions</button>
              <button className="btn" disabled={!added.length} onClick={() => run([b.text, ...added].join('\n'))}>Add answers and re-check</button>
            </div></>}
          {tab === 'Requirements' && r.items.map(i => {
            const set = (p: object) => update({ result: { ...r, items: r.items.map(x => x.id === i.id ? { ...x, ...p } : x) } });
            return <div key={i.id}><input aria-label="Requirement" className="field" value={i.text} onChange={e => set({ text: e.target.value })} />
              <button className="mt-2" onClick={() => set({ status: i.status === 'Confirmed' ? 'Unclear' : 'Confirmed' })}>{i.status} ⇄</button>
              <p className="text-sm">Evidence: “{i.evidence}”</p></div>;
          })}
          {tab === 'Brief' && <><pre className="whitespace-pre-wrap font-sans">{doc}</pre><button onClick={() => copy(doc)}>Copy brief</button></>}
          {tab === 'Checklist' && <><progress className="w-full" max={r.items.length} value={b.done.length} />
            {r.items.map(i => <label key={i.id} className="flex gap-3"><input type="checkbox" checked={b.done.includes(i.id)} onChange={() => update({ done: b.done.includes(i.id) ? b.done.filter(d => d !== i.id) : [...b.done, i.id] })} />{i.text}</label>)}</>}
        </motion.section>}
      </div>
      <aside className="space-y-5">
        {r && <>
          <section className="card !bg-[#FFE0DB]">
            <small>CLARITY SCORE</small><p className="text-5xl font-bold">{score(r)}%</p>
            <b>{score(r) >= 75 ? 'Nearly ready' : 'Needs clarity'}</b><progress className="w-full" max={100} value={score(r)} />
          </section>
          <section className="card space-y-2"><b>Scope gaps ({r.missing.length})</b>{r.missing.map(m => <p key={m} className="tag block">{m}</p>)}</section>
        </>}
        <section className="card space-y-2"><b>Recent briefs</b>
          {!briefs.length && <p>Analyse a request to save it here.</p>}
          {briefs.map(x => <div key={x.id} className="flex gap-2">
            <button className="min-w-0 flex-1 truncate text-left" aria-pressed={x.id === id} onClick={() => open(x)}>{x.text.slice(0, 40)} · {score(x.result)}%</button>
            <button aria-label="Delete brief" onClick={() => { setBriefs(briefs.filter(y => y.id !== x.id)); if (x.id === id) open(); }}>✕</button></div>)}
        </section>
      </aside>
    </main>
  </MotionConfig>;
}
createRoot(document.getElementById('root')!).render(<App />);
