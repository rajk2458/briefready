import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig, motion } from 'framer-motion';
import { analyze, Result } from './api';
import './styles.css';
import CosmicBG from './CosmicBG';
import RisingLines from './RisingLines';

type Brief = { id: number; text: string; result: Result; done: number[] };
const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k)!) ?? d; } catch { return d; } };
const score = (r: Result) => Math.round(60 * (1 - r.missing.length / 7) + 40 * r.items.filter(i => i.status === 'Confirmed').length / (r.items.length || 1));
const templates = {
  Website: 'Build a modern website quickly. It needs a contact form.',
  'Mobile app': 'We need a simple app with login for our students. Launch soon.',
  Redesign: 'Redesign our dashboard to look clean and professional. Budget is ₹20,000.',
};

const things = (r: Result) => r.items.filter(i => /(website|app|page|form|gallery|dashboard|login|logo|search|booking|payment|cart|chat)/i.test(i.text)).map(i => i.text);
const level = (n: number) => n >= 80 ? 'high' : n >= 50 ? 'mid' : 'low';
const icons: Record<string, string> = { Website: 'M3 5h18v14H3zM3 9h18', 'Mobile app': 'M7 3h10v18H7zM11 18h2', Redesign: 'M4 20l4-1L19 8l-3-3L5 16z' };
const Icon = ({ d }: { d: string }) => <svg aria-hidden viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d={d} /></svg>;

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
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);
  const [dark, setDark] = useState(() => read('dark', matchMedia('(prefers-color-scheme: dark)').matches));
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try { localStorage.setItem('dark', JSON.stringify(dark)); } catch {}
  }, [dark]);
  useEffect(() => { try { localStorage.setItem('briefs', JSON.stringify(briefs)); } catch {} }, [briefs]);
  const b = briefs.find(x => x.id === id);
  const r = b?.result;
  const update = (patch: Partial<Brief>) => setBriefs(briefs.map(x => x.id === id ? { ...x, ...patch } : x));
  const run = async (input: string) => {
    setError('');
    try {
      const next = { id: id ?? Date.now(), text: input, result: await analyze(input), done: [] };
      setText(input); setId(next.id); setAnswers({}); setNote('Analysis ready');
      setBriefs([next, ...briefs.filter(x => x.id !== next.id)]);
    } catch (e) { setError((e as Error).message); }
  };
  const open = (x?: Brief) => { setId(x?.id ?? null); setText(x?.text ?? ''); setAnswers({}); setNote(''); };
  const list = (s: string) => r!.items.filter(i => i.status === s).map(i => '- ' + i.text).join('\n') || '- None';
  const doc = r ? `PROJECT BRIEF\n\nConfirmed\n${list('Confirmed')}\n\nUnclear\n${list('Unclear')}\n\nMissing\n${r.missing.map(m => '- ' + m).join('\n') || '- None detected'}` : '';
  const questions = r?.questions.map(q => `[${q.priority}] ${q.text}`).join('\n') ?? '';
  const copy = (t: string) => navigator.clipboard.writeText(t).then(() => setNote('Copied'), () => setNote('Copy failed'));
  const added = r?.missing.filter(m => answers[m]?.trim()).map(m => `${m}: ${answers[m].trim()}.`) ?? [];

  const shown = b ?? { id: 204, text: templates.Website, result: null };
  const pct = b ? score(b.result) : 46;
  const gaps = b ? b.result.missing : ['Deadline', 'Budget', 'Hosting and domain'];
  const items = b ? things(b.result) : ['Website', 'Contact form'];

  return <MotionConfig reducedMotion="user">
    <div aria-hidden className="rising-bg">
      <RisingLines color="#60A5FA" horizonColor="#60A5FA" particles={200} riseSpeed={15} horizonOpacity={50} />
    </div>
    <header className="bar">
      <span className="flex items-center gap-2"><span className="logo"><Icon d="M6 3h9l4 4v14H6zM9 13l2 2 4-4" /></span><b className="display text-xl">BriefReady</b></span>
      <div className="flex gap-2">
        <button aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setDark(!dark)}>{dark ? '☀️' : '🌙'}</button>
        <button onClick={() => { open(); window.scrollTo(0, 0); }}>+ New brief</button>
      </div>
    </header>
    <main className="mx-auto grid max-w-6xl items-start gap-5 p-4 md:grid-cols-[58fr_42fr]">
      <div className="min-w-0 space-y-5 md:col-start-1">
        <div className="space-y-3">
          <p className="pill-live"><i />BRIEF STUDIO · RUNS IN YOUR BROWSER</p>
          <h1>Turn unclear requests into <span className="mark">clear briefs.</span></h1>
          <p className="muted">Paste a messy client note. Spot scope gaps, deliverables & clarity score in seconds.</p>
        </div>
        <section className="card space-y-3">
          <div className="flex justify-between gap-2"><label htmlFor="req" className="flex items-center gap-2 font-bold"><Icon d="M4 6h16M4 12h16M4 18h10" />Raw client request</label><span className="mono">{text.length}/10000</span></div>
          <textarea id="req" className="field min-h-[120px]" maxLength={10000} value={text} onChange={e => setText(e.target.value)} placeholder="Paste the client’s message" />
          <button className="btn w-full sm:w-auto" disabled={text.trim().length < 10} onClick={() => run(text)}>Analyse request →</button>
          <div className="flex flex-wrap items-center gap-2">
            {Object.entries(templates).map(([n, t]) => <button key={n} className="chip" aria-pressed={text === t} onClick={() => { open(); setText(t); }}><Icon d={icons[n]} />{n}</button>)}
            <button className="link ml-auto" onClick={() => setText('')}>Clear</button>
          </div>
          {error && <div role="alert" className="alert">{error} <button onClick={() => run(text)}>Retry</button></div>}
          <p role="status" className="muted">{note}</p>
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
      <aside className="min-w-0 space-y-5 md:col-start-2 md:row-span-2 md:row-start-1">
        <section className="card card-coral space-y-3">
          <div className="flex flex-wrap justify-between gap-2"><span className="mono">{b ? 'LAST ANALYSED' : 'SAMPLE PREVIEW'} · BR-{String(shown.id).slice(-3)}</span><span className="tag">{pct >= 80 ? 'Brief Ready' : 'Needs Clarity'}</span></div>
          <div className="flex items-center gap-3"><span className="mono text-5xl">{pct}%</span><b className="line-clamp-2 min-w-0">{shown.text}</b></div>
          <progress aria-label="Clarity score" max={100} value={pct} />
          <div className="grid grid-cols-2 gap-2">{([['Scope Gaps', gaps], ['Deliverables', items]] as const).map(([n, l]) => <div key={n} className="mini"><b>{n}</b> <span className="mono">{l.length}</span><p className="muted truncate">{l[0] ?? 'None found'}</p></div>)}</div>
        </section>
        {b && <section className="card space-y-3">
          <h2>Scope gaps</h2><div className="flex flex-wrap gap-2">{gaps.length ? gaps.map(g => <span key={g} className="tag">{g}</span>) : <p>None detected</p>}</div>
          <h2>Deliverables</h2>{items.length ? items.map(i => <p key={i}>• {i}</p>) : <p>None detected</p>}
        </section>}
      </aside>
      <section className="min-w-0 space-y-3 md:col-start-1">
        <div className="flex items-center justify-between"><h2>Recent briefs</h2>{briefs.length > 3 && <button className="link" onClick={() => setAll(!all)}>{all ? 'Show less' : 'View all →'}</button>}</div>
        {!briefs.length && <p className="card-subtle muted">Analyse a request to save it here.</p>}
        {(all ? briefs : briefs.slice(0, 3)).map(x => <div key={x.id} className="card-subtle flex items-center gap-2">
          <button className="link min-w-0 flex-1 truncate text-left" aria-current={x.id === id} onClick={() => open(x)}>{x.text}</button>
          <span className={'tag mono chip-score-' + level(score(x.result))}>{score(x.result)}%</span>
          <button aria-label="Delete brief" onClick={() => { setBriefs(briefs.filter(y => y.id !== x.id)); if (x.id === id) open(); }}>×</button>
        </div>)}
      </section>
    </main>
    <footer className="muted p-4 text-center text-sm">Built with BriefReady · Fast, structured project scoping</footer>
  </MotionConfig>;
}
function Root() {
  const [page, setPage] = useState(location.hash);
  useEffect(() => {
    const change = () => { setPage(location.hash); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  if (page === '#studio') return <App />;
  return <div style={{ position: 'fixed', inset: 0, background: '#05030F', overflow: 'hidden' }}>
    <CosmicBG />
    <div className="absolute inset-0 grid place-items-center">
      <button className="start" onClick={() => { location.hash = 'studio'; }}>Start →</button>
    </div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Root />);
