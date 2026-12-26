import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { analyze, Result } from './api';
import './styles.css';

type Saved = { text: string; result: Result | null; done: number[] };
const load = (): Saved => { try { return JSON.parse(localStorage.getItem('briefready')!) ?? empty; } catch { return empty; } };
const empty: Saved = { text: '', result: null, done: [] };
const rise = { initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 } };
const tabs = ['Analysis', 'Brief', 'Checklist', 'Questions'];

function App() {
  const [s, setS] = useState(load);
  const [tab, setTab] = useState('Analysis');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => { try { localStorage.setItem('briefready', JSON.stringify(s)); } catch {} }, [s]);
  const run = async () => {
    setBusy(true); setNote('');
    try { setS({ ...s, result: await analyze(s.text), done: [] }); } catch (e) { setNote((e as Error).message); }
    setBusy(false);
  };
  const r = s.result;
  const edit = (id: number, patch: object) => setS({ ...s, result: { ...r!, items: r!.items.map(i => i.id === id ? { ...i, ...patch } : i) } });
  const list = (status: string) => r!.items.filter(i => i.status === status).map(i => '- ' + i.text).join('\n') || '- None';
  const brief = r ? `PROJECT BRIEF\n\nConfirmed\n${list('Confirmed')}\n\nUnclear\n${list('Unclear')}\n\nMissing\n${r.missing.map(m => '- ' + m).join('\n')}` : '';
  const questions = r?.questions.map(q => `[${q.priority}] ${q.text}`).join('\n') ?? '';
  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => setNote('Copied'), () => setNote('Copy failed'));

  return <MotionConfig reducedMotion="user">
    <motion.div aria-hidden className="pointer-events-none fixed -top-40 left-1/4 h-96 w-96 rounded-full bg-[#8065FF]/30 blur-3xl" animate={{ x: [0, 120, 0], y: [0, 60, 0] }} transition={{ duration: 14, repeat: Infinity }} />
    <main className="relative mx-auto max-w-3xl space-y-6 px-4 py-12">
      <motion.header {...rise} className="text-center">
        <p className="font-semibold text-[#31C5F4]">BriefReady</p>
        <h1 className="mt-3 text-4xl font-bold sm:text-5xl">Turn unclear requests into crystal-clear project briefs.</h1>
      </motion.header>
      <section className="card space-y-3">
        <textarea aria-label="Project request" className="field h-36" maxLength={10000} placeholder="Paste the client’s request" value={s.text} onChange={e => setS({ ...s, text: e.target.value })} />
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn" disabled={busy || s.text.trim().length < 10} onClick={run}>{busy ? 'Analysing…' : 'Analyse request'}</button>
          <button onClick={() => setS({ ...s, text: 'Build a modern website quickly. It needs a contact form.' })}>Try an example</button>
          <button onClick={() => setS(empty)}>Clear</button>
          <span className="ml-auto text-sm opacity-60">{s.text.length}/10000</span>
        </div>
        {busy && <motion.div className="h-1 rounded bg-[#31C5F4]" animate={{ width: ['0%', '100%'] }} transition={{ repeat: Infinity }} />}
        <p role="status">{note}</p>
      </section>
      {r && <section className="space-y-4">
        <nav className="flex flex-wrap gap-2">{tabs.map(t => <button key={t} onClick={() => setTab(t)} className={t === tab ? 'btn' : 'px-4'}>{t}</button>)}</nav>
        <AnimatePresence mode="wait"><motion.div key={tab} {...rise} className="card space-y-3">
          {tab === 'Analysis' && <>{r.items.map(i => <div key={i.id}>
            <div className="flex gap-2">
              <input aria-label="Requirement" className="field" value={i.text} onChange={e => edit(i.id, { text: e.target.value })} />
              <select aria-label="Status" className="field !w-36" value={i.status} onChange={e => edit(i.id, { status: e.target.value })}><option>Confirmed</option><option>Unclear</option></select>
            </div>
            <p className="mt-1 text-sm opacity-60">Evidence: “{i.evidence}”</p></div>)}
            <p className="text-[#F59E0B]">Missing: {r.missing.join(', ') || 'none detected'}</p></>}
          {tab === 'Brief' && <><pre className="whitespace-pre-wrap font-sans">{brief}</pre><button className="btn" onClick={() => copy(brief)}>Copy brief</button></>}
          {tab === 'Checklist' && <>
            <progress className="w-full accent-[#22C55E]" max={r.items.length} value={s.done.length} />
            {r.items.map(i => <label key={i.id} className="flex gap-3"><input type="checkbox" checked={s.done.includes(i.id)} onChange={() => setS({ ...s, done: s.done.includes(i.id) ? s.done.filter(d => d !== i.id) : [...s.done, i.id] })} />{i.text}</label>)}</>}
          {tab === 'Questions' && <><pre className="whitespace-pre-wrap font-sans">{questions}</pre><button className="btn" onClick={() => copy(questions)}>Copy questions</button></>}
        </motion.div></AnimatePresence>
      </section>}
    </main>
  </MotionConfig>;
}
createRoot(document.getElementById('root')!).render(<App />);
