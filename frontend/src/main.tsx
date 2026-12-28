import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig, motion } from 'framer-motion';
import {
  analyze,
  AnalysisResult,
  BriefDraft,
  buildBriefDraft,
  computeClarityScore,
  DOMAIN_LABELS,
  ProjectDomain,
  RequirementItem,
  RequirementStatus,
} from './api';
import './styles.css';

type BriefFieldOverrides = Partial<
  Pick<BriefDraft, 'summary' | 'timeline' | 'budget' | 'contentOwner' | 'hostingAndDomain' | 'targetAudience' | 'definitionOfDone'>
>;

type BriefRecord = {
  id: number;
  text: string;
  domain: ProjectDomain;
  followUpReplies: string[];
  previousScore?: number;
  result: AnalysisResult;
  briefOverrides: BriefFieldOverrides;
  customChecklist: { id: string; text: string }[];
  answers: Record<string, string>;
  done: string[];
};

const TEMPLATES: Record<string, { label: string; domain: ProjectDomain; text: string }> = {
  Website: {
    label: 'Website (Messy)',
    domain: 'web',
    text: 'Hey! Build a modern website quickly for our dental clinic. It needs a contact form and gallery. We will send the clinic photos next week, but we have no budget fixed yet. Launch ASAP.',
  },
  'Mobile App': {
    label: 'Mobile App (Vague)',
    domain: 'mobile',
    text: 'We need a simple mobile app with login and booking for our students. Make it look clean and professional. Target launch by 20 March.',
  },
  Ecommerce: {
    label: 'E-Commerce (Hedged)',
    domain: 'ecommerce',
    text: 'Need an ecommerce store with Stripe checkout, maybe 6 pages, budget around ₹50,000, hosting on Vercel?',
  },
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors
  }
}

function getEffectiveBrief(result: AnalysisResult, overrides: BriefFieldOverrides): BriefDraft {
  return { ...result.brief, ...overrides };
}

function formatClientBrief(brief: BriefDraft, domain: ProjectDomain): string {
  const deliverables = brief.deliverables.length
    ? brief.deliverables.map((d) => `- [${d.status}] ${d.item}${d.evidence ? ` (Quote: "${d.evidence}")` : ''}`).join('\n')
    : '- To be confirmed';
  const features = brief.features.length
    ? brief.features.map((f) => `- [${f.status}] ${f.item}${f.evidence ? ` (Quote: "${f.evidence}")` : ''}`).join('\n')
    : '- To be confirmed';

  return [
    `PROJECT BRIEF — ${DOMAIN_LABELS[domain].toUpperCase()} (CONFIRMED SCOPE ONLY)`,
    '',
    `Summary: ${brief.summary}`,
    '',
    'Deliverables:',
    deliverables,
    '',
    'Features:',
    features,
    '',
    `Timeline / Deadline: ${brief.timeline}`,
    `Budget: ${brief.budget}`,
    `Target Audience: ${brief.targetAudience}`,
    `Content & Assets Owner: ${brief.contentOwner}`,
    `${domain === 'mobile' ? 'Store Publishing' : domain === 'uiux' ? 'Design Handoff' : 'Hosting & Domain'}: ${brief.hostingAndDomain}`,
    `Definition of Done: ${brief.definitionOfDone}`,
  ].join('\n');
}

/**
 * Layers both vague-term highlights AND hovered requirement evidence spans
 * so hovering a requirement never hides vague terms.
 */
function renderAnnotatedOriginal(
  text: string,
  result: AnalysisResult,
  activeSpan: { start: number; end: number } | null,
  onClickVague: (term: string) => void
): ReactNode[] {
  const boundaries = new Set<number>([0, text.length]);
  for (const hit of result.vagueHits) {
    boundaries.add(hit.start);
    boundaries.add(hit.end);
  }
  if (activeSpan && activeSpan.start >= 0 && activeSpan.end > activeSpan.start) {
    boundaries.add(activeSpan.start);
    boundaries.add(activeSpan.end);
  }

  const pts = [...boundaries].sort((a, b) => a - b);
  const nodes: ReactNode[] = [];

  for (let i = 0; i < pts.length - 1; i++) {
    const start = pts[i];
    const end = pts[i + 1];
    if (start >= end) continue;
    const slice = text.slice(start, end);

    const vagueHit = result.vagueHits.find((h) => start >= h.start && end <= h.end);
    const inEvidence = Boolean(activeSpan && start >= activeSpan.start && end <= activeSpan.end);

    if (vagueHit) {
      nodes.push(
        <mark
          key={`seg-${start}-${end}`}
          className={`vague-mark ${inEvidence ? 'evidence-mark' : ''}`}
          title={`${vagueHit.reason} — Click to jump to question`}
          onClick={() => onClickVague(vagueHit.term.toLowerCase())}
        >
          {slice}
        </mark>
      );
    } else if (inEvidence) {
      nodes.push(
        <mark key={`seg-${start}-${end}`} className="evidence-mark">
          {slice}
        </mark>
      );
    } else {
      nodes.push(slice);
    }
  }

  return nodes;
}

const Icon = ({ d }: { d: string }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

function App() {
  const [briefs, setBriefs] = useState<BriefRecord[]>(() => readStorage<BriefRecord[]>('briefready_v3_briefs', []));
  const [activeId, setActiveId] = useState<number | null>(() => briefs[0]?.id ?? null);
  const [text, setText] = useState<string>(() => readStorage<string>('briefready_v3_draft', briefs[0]?.text ?? ''));
  const [domain, setDomain] = useState<ProjectDomain>(() => briefs[0]?.domain ?? 'web');
  const [tab, setTab] = useState<'Review' | 'Brief' | 'Questions' | 'Checklist'>('Review');
  const [bucketFilter, setBucketFilter] = useState<'All' | RequirementStatus>('All');
  const [activeSpan, setActiveSpan] = useState<{ start: number; end: number } | null>(null);
  const [focusedQuestionId, setFocusedQuestionId] = useState<string | null>(null);
  const [newChecklistText, setNewChecklistText] = useState('');
  const [showBlockersInChecklist, setShowBlockersInChecklist] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [showGuardrailInfo, setShowGuardrailInfo] = useState(false);
  const [simulatedHallucination, setSimulatedHallucination] = useState(false);
  const [dark, setDark] = useState<boolean>(() => readStorage('briefready_v3_dark', false));

  const resultsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    writeStorage('briefready_v3_dark', dark);
  }, [dark]);

  useEffect(() => {
    writeStorage('briefready_v3_briefs', briefs);
  }, [briefs]);

  useEffect(() => {
    writeStorage('briefready_v3_draft', text);
  }, [text]);

  const activeBrief = briefs.find((b) => b.id === activeId) ?? null;
  const result = activeBrief?.result ?? null;

  const updateActiveBrief = (patch: Partial<BriefRecord>) => {
    if (!activeBrief) return;
    setBriefs((prev) => prev.map((b) => (b.id === activeBrief.id ? { ...b, ...patch } : b)));
  };

  const runAnalysis = async (
    input: string,
    opts: { domain?: ProjectDomain; followUpReplies?: string[]; forceNewId?: boolean; prevScore?: number } = {}
  ) => {
    const trimmed = input.trim();
    if (trimmed.length < 10) {
      setError('Please enter at least 10 characters so BriefReady can extract requirements.');
      return;
    }
    const targetDomain = opts.domain ?? domain;
    const replies = opts.followUpReplies ?? [];

    setError('');
    setLoading(true);
    setActiveSpan(null);

    try {
      const res = await analyze(trimmed, { domain: targetDomain, followUpReplies: replies });
      const isSameBrief = activeBrief && activeBrief.text.trim() === trimmed && !opts.forceNewId;
      const nextId = isSameBrief ? activeBrief.id : Date.now();
      const nextRecord: BriefRecord = {
        id: nextId,
        text: trimmed,
        domain: targetDomain,
        followUpReplies: replies,
        previousScore: opts.prevScore,
        result: res,
        briefOverrides: isSameBrief ? activeBrief.briefOverrides : {},
        customChecklist: isSameBrief ? activeBrief.customChecklist : [],
        answers: {},
        done: isSameBrief ? activeBrief.done : [],
      };
      setText(trimmed);
      setDomain(targetDomain);
      setActiveId(nextId);
      setBriefs((prev) => [nextRecord, ...prev.filter((b) => b.id !== nextId)]);

      if (window.innerWidth < 1024) {
        setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
      }
    } catch (e) {
      setError((e as Error).message || 'Analysis failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const openBrief = (record?: BriefRecord) => {
    setActiveId(record?.id ?? null);
    setText(record?.text ?? '');
    setDomain(record?.domain ?? 'web');
    setError('');
    setActiveSpan(null);
  };

  const setItemStatus = (item: RequirementItem, nextStatus: RequirementStatus) => {
    if (!activeBrief || !result || item.status === nextStatus) return;
    const nextItems = result.items.map((x) => (x.id === item.id ? { ...x, status: nextStatus } : x));
    const nextMissing = nextItems
      .filter((x) => x.status === 'Missing')
      .map((x) => x.title.replace(/ — not specified$/, ''));
    const nextBrief = buildBriefDraft(nextItems, nextMissing);
    const nextScore = computeClarityScore(nextItems, nextMissing);
    updateActiveBrief({
      result: { ...result, items: nextItems, missing: nextMissing, brief: nextBrief, clarityScore: nextScore },
    });
  };

  const editItemText = (itemId: string, value: string) => {
    if (!activeBrief || !result) return;
    const nextItems = result.items.map((x) => (x.id === itemId ? { ...x, text: value } : x));
    const nextBrief = buildBriefDraft(nextItems, result.missing);
    const nextScore = computeClarityScore(nextItems, result.missing);
    updateActiveBrief({
      result: { ...result, items: nextItems, brief: nextBrief, clarityScore: nextScore },
    });
  };

  const jumpToVagueQuestion = (term: string) => {
    if (!result) return;
    setTab('Questions');
    const match = result.questions.find(
      (q) => q.topic.toLowerCase().includes(term) || q.text.toLowerCase().includes(`"${term}"`)
    );
    if (match) {
      setFocusedQuestionId(match.id);
    }
  };

  const handleCopy = (key: string, payload: string) => {
    navigator.clipboard.writeText(payload).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    });
  };

  const effectiveBrief = useMemo(() => {
    if (!activeBrief || !result) return null;
    return getEffectiveBrief(result, activeBrief.briefOverrides);
  }, [activeBrief, result]);

  const answeredAdditions = useMemo(() => {
    if (!activeBrief || !result) return [];
    return result.questions
      .filter((q) => activeBrief.answers[q.id]?.trim())
      .map((q) => `${q.topic}: ${activeBrief.answers[q.id].trim()}`);
  }, [activeBrief, result]);

  const counts = useMemo(() => {
    if (!result) return { confirmed: 0, unclear: 0, missing: 0 };
    return {
      confirmed: result.items.filter((i) => i.status === 'Confirmed').length,
      unclear: result.items.filter((i) => i.status === 'Unclear').length,
      missing: result.items.filter((i) => i.status === 'Missing').length,
    };
  }, [result]);

  const filteredItems = useMemo(() => {
    if (!result) return [];
    return bucketFilter === 'All' ? result.items : result.items.filter((i) => i.status === bucketFilter);
  }, [result, bucketFilter]);

  const confirmedChecklist = useMemo(() => {
    if (!activeBrief || !result) return [];
    const fromItems = result.items
      .filter((i) => i.status === 'Confirmed')
      .map((i) => ({ id: i.id, text: i.text, evidence: i.evidence, isCustom: false }));
    const fromCustom = activeBrief.customChecklist.map((c) => ({
      id: c.id,
      text: c.text,
      evidence: '',
      isCustom: true,
    }));
    return [...fromItems, ...fromCustom];
  }, [activeBrief, result]);

  const unresolvedBlockers = useMemo(() => {
    if (!result) return [];
    return result.items.filter((i) => i.status === 'Unclear' || i.status === 'Missing');
  }, [result]);

  const formattedQuestions = useMemo(() => {
    if (!result) return '';
    return [
      'Hi! Before we lock scope and start, could you clarify these points?',
      '',
      ...result.questions.map((q, idx) => `${idx + 1}. [${q.priority}] ${q.text}`),
    ].join('\n');
  }, [result]);

  const formattedChecklist = useMemo(() => {
    if (!activeBrief) return '';
    return confirmedChecklist
      .map((item) => `- [${activeBrief.done.includes(item.id) ? 'x' : ' '}] ${item.text}`)
      .join('\n');
  }, [activeBrief, confirmedChecklist]);

  const scoreDelta =
    activeBrief && result && typeof activeBrief.previousScore === 'number'
      ? result.clarityScore - activeBrief.previousScore
      : 0;

  const scoreTone = !result
    ? 'status-unclear'
    : result.clarityScore >= 80
      ? 'status-confirmed'
      : result.clarityScore >= 50
        ? 'status-unclear'
        : 'status-missing';

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col">
        <header className="bar no-print">
          <div className="flex items-center gap-3">
            <span className="logo">
              <Icon d="M6 3h9l4 4v14H6zM9 13l2 2 4-4" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <b className="display text-xl">BriefReady</b>
                <span className="tag status-confirmed hidden sm:inline-flex">Evidence-First</span>
              </div>
              <p className="text-xs muted hidden sm:block">Zero assumptions · Quote-verified project scoping</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={() => setDark((d) => !d)}
              title={dark ? 'Light paper mode' : 'Dark ink mode'}
            >
              <Icon d={dark ? 'M12 8a4 4 0 100 8 4 4 0 000-8M12 2v3M12 19v3M2 12h3M19 12h3' : 'M20 14A8 8 0 1110 4a7 7 0 0010 10z'} />
            </button>
            <button
              onClick={() => {
                openBrief();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              + New brief
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 space-y-4 no-print">
          {/* Compact Workspace Intro + 1-Click Sample Presets */}
          <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h1>Turn messy client messages into verified briefs.</h1>
              <p className="muted">
                Separates <b>Confirmed</b> facts from <b>Unclear</b> wording &amp; <b>Missing</b> decisions—quoting exact phrases.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="mono text-xs muted">TRY SAMPLE:</span>
              {Object.entries(TEMPLATES).map(([key, tpl]) => (
                <button
                  key={key}
                  className="chip"
                  aria-pressed={text.trim() === tpl.text.trim()}
                  onClick={() => runAnalysis(tpl.text, { domain: tpl.domain, forceNewId: true })}
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </section>

          {/* Side-by-Side Split-Pane Workspace */}
          <div className="grid items-start gap-6 lg:grid-cols-[44fr_56fr]">
            {/* LEFT PANE */}
            <div className="min-w-0 space-y-5">
              <section className="card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="req" className="font-bold flex items-center gap-2">
                    <Icon d="M4 6h16M4 12h16M4 18h10" />
                    Client Request Input
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Project domain"
                      value={domain}
                      onChange={(e) => {
                        const nextDomain = e.target.value as ProjectDomain;
                        setDomain(nextDomain);
                        if (activeBrief && text.trim().length >= 10) {
                          runAnalysis(activeBrief.text, {
                            domain: nextDomain,
                            followUpReplies: activeBrief.followUpReplies,
                          });
                        }
                      }}
                    >
                      {Object.entries(DOMAIN_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <span className="mono text-xs muted">{text.length}/10k</span>
                  </div>
                </div>

                <textarea
                  id="req"
                  className="field min-h-[120px]"
                  maxLength={10000}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Paste the client's WhatsApp message, email, or rough notes here..."
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    className="btn"
                    disabled={loading || text.trim().length < 10}
                    onClick={() => runAnalysis(text, { domain, forceNewId: Boolean(activeBrief && activeBrief.text.trim() !== text.trim()) })}
                  >
                    {loading ? 'Verifying quotes…' : 'Analyse Request →'}
                  </button>
                  {text.trim().length > 0 && text.trim().length < 10 && (
                    <span className="text-xs muted">Enter at least {10 - text.trim().length} more chars</span>
                  )}
                  {text.length > 0 && (
                    <button className="link ml-auto" onClick={() => setText('')}>
                      Clear
                    </button>
                  )}
                </div>

                {error && (
                  <div role="alert" className="alert">
                    <span className="text-sm font-medium">{error}</span>
                    <button onClick={() => runAnalysis(text, { domain })}>Retry</button>
                  </div>
                )}
              </section>

              {/* Immutable Original Request + Follow-up Replies Reconciled */}
              {activeBrief && result && (
                <section className="card space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2">
                      <Icon d="M9 12h6M9 16h6M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z" />
                      Original Request (Immutable)
                    </h2>
                    <span className="tag status-unclear">{result.vagueHits.length} vague terms</span>
                  </div>

                  <div className="card-subtle text-[14.5px] leading-relaxed whitespace-pre-wrap">
                    {renderAnnotatedOriginal(activeBrief.text, result, activeSpan, jumpToVagueQuestion)}
                  </div>

                  {result.vagueHits.length > 0 && (
                    <div className="space-y-1">
                      <p className="mono text-xs muted">CLICK A VAGUE WORD TO JUMP TO ITS QUESTION:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {[...new Set(result.vagueHits.map((h) => h.term.toLowerCase()))].map((term) => (
                          <button
                            key={term}
                            className="chip status-unclear"
                            onClick={() => jumpToVagueQuestion(term)}
                          >
                            “{term}” →
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeBrief.followUpReplies.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <p className="mono text-xs muted">CLIENT FOLLOW-UP REPLIES RECONCILED ({activeBrief.followUpReplies.length}):</p>
                      <div className="space-y-1">
                        {activeBrief.followUpReplies.map((r, idx) => (
                          <div key={idx} className="card-subtle text-xs flex items-center justify-between gap-2">
                            <span>{r}</span>
                            <span className="tag status-confirmed">Reconciled</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Recent Briefs */}
              <section className="card space-y-3">
                <div className="flex items-center justify-between">
                  <h2>Recent Briefs</h2>
                  {briefs.length > 3 && (
                    <button className="link text-sm" onClick={() => setShowAllHistory((v) => !v)}>
                      {showAllHistory ? 'Show less' : `View all (${briefs.length})`}
                    </button>
                  )}
                </div>
                {!briefs.length ? (
                  <p className="muted">Your analysed briefs are saved locally in this browser—no login required.</p>
                ) : (
                  <div className="space-y-2">
                    {(showAllHistory ? briefs : briefs.slice(0, 3)).map((item) => (
                      <div key={item.id} className="card-subtle flex min-w-0 items-center gap-2 overflow-hidden">
                        <button
                          className="link min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-left text-sm"
                          aria-current={item.id === activeId}
                          onClick={() => openBrief(item)}
                        >
                          {item.text}
                        </button>
                        <span className="tag mono">{item.result.clarityScore}%</span>
                        <button
                          aria-label="Delete brief"
                          onClick={() => {
                            setBriefs((prev) => prev.filter((x) => x.id !== item.id));
                            if (item.id === activeId) openBrief();
                          }}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* RIGHT PANE */}
            <div ref={resultsRef} className="min-w-0 space-y-5">
              {!activeBrief || !result || !effectiveBrief ? (
                <section className="card space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="mono text-xs muted">WORKSPACE READY</span>
                    <span className="tag">Waiting for input</span>
                  </div>
                  <h2>Paste a request or pick a sample above to start</h2>
                  <p className="muted">
                    BriefReady inspects the client’s exact words, splits multi-fact clauses, verifies every quote verbatim,
                    locks unresolved fields as <code>To be confirmed</code>, and drafts a prioritised question list.
                  </p>
                  <div className="grid sm:grid-cols-3 gap-3 pt-1">
                    <div className="card-subtle">
                      <b className="text-sm">1. Quote-Verified</b>
                      <p className="muted text-xs mt-1">Every Confirmed &amp; Unclear item cites a verbatim phrase.</p>
                    </div>
                    <div className="card-subtle">
                      <b className="text-sm">2. Zero Assumptions</b>
                      <p className="muted text-xs mt-1">Missing deadlines, budgets &amp; owners stay To be confirmed.</p>
                    </div>
                    <div className="card-subtle">
                      <b className="text-sm">3. Reply Reconciliation</b>
                      <p className="muted text-xs mt-1">Answer client questions to promote items to Confirmed.</p>
                    </div>
                  </div>
                </section>
              ) : (
                <motion.div
                  key={activeBrief.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-5"
                >
                  {/* Clarity Score & Guardrail Telemetry */}
                  <section className="card space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm">Clarity Score</span>
                        <span className="mono text-xs muted">· BR-{String(activeBrief.id).slice(-4)}</span>
                        <span className="tag status-verified">
                          {result.analysisMode === 'ai-verified'
                            ? `AI + Quote-Verified (${result.model ?? 'LLM'})`
                            : result.analysisMode === 'deterministic-verified'
                              ? 'API · Quote-Verified'
                              : 'Local · Quote-Verified'}
                        </span>
                        {(result.guardrailCatchesCount + result.downgradedQuotesCount > 0 || simulatedHallucination) && (
                          <span className="tag status-unclear">
                            Guardrail Caught {(result.guardrailCatchesCount + result.downgradedQuotesCount) || 1} AI Mistake(s)
                          </span>
                        )}
                        <button
                          className="chip"
                          aria-pressed={showGuardrailInfo}
                          onClick={() => setShowGuardrailInfo((v) => !v)}
                        >
                          {showGuardrailInfo ? 'Hide Guardrail' : 'How Guardrail Works'}
                        </button>
                      </div>
                      <span className={`tag ${scoreTone}`}>
                        {result.clarityScore >= 80 ? 'Ready to Quote' : result.clarityScore >= 50 ? 'Needs Clarification' : 'High Risk / Vague'}
                      </span>
                    </div>

                    <div className="flex items-baseline gap-4">
                      <div className="flex items-baseline gap-2">
                        <span className="display text-4xl font-extrabold mono">{result.clarityScore}%</span>
                        {scoreDelta > 0 && (
                          <span className="tag status-confirmed mono">+{scoreDelta}%</span>
                        )}
                      </div>
                      <div className="flex-1 space-y-1">
                        <progress aria-label="Clarity score" max={100} value={result.clarityScore} />
                        <div className="flex flex-wrap gap-3 text-xs mono muted pt-1">
                          <span>Confirmed: {counts.confirmed}</span>
                          <span>Unclear: {counts.unclear}</span>
                          <span>Missing: {counts.missing}</span>
                          <span>Verified Quotes: {result.verifiedQuotesCount}</span>
                        </div>
                      </div>
                    </div>

                    {showGuardrailInfo && (
                      <div className="card-subtle space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <b>Two-Stage Anti-Hallucination Guardrail</b>
                          <button
                            className="chip"
                            onClick={() => setSimulatedHallucination((v) => !v)}
                          >
                            {simulatedHallucination ? 'Reset Simulation' : 'Simulate AI Hallucination'}
                          </button>
                        </div>
                        <p className="muted text-xs">
                          <b>Stage 1 (Extract):</b> AI / parser proposes requirements + verbatim quotes.{' '}
                          <b>Stage 2 (Verify):</b> <code>verifyQuote()</code> checks exact substring match &amp; blocks vague/hedged terms.
                        </p>
                        {simulatedHallucination && (
                          <div className="alert text-xs">
                            <span>
                              <b>Blocked Hallucination:</b> AI claimed <code>Budget: $5,000</code> (quote <code>"budget is 5k"</code> not found verbatim) → Auto-downgraded to <code>Unclear</code> &amp; locked as <code>To be confirmed</code>.
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  {/* Main 4-Tab Review Card */}
                  <section className="card space-y-4">
                    <div role="tablist" aria-label="Brief analysis views" className="flex flex-wrap gap-2">
                      {(['Review', 'Brief', 'Questions', 'Checklist'] as const).map((t) => (
                        <button
                          key={t}
                          role="tab"
                          aria-selected={tab === t}
                          onClick={() => setTab(t)}
                        >
                          {t === 'Review' && `3-Bucket Review (${result.items.length})`}
                          {t === 'Brief' && 'Editable Brief'}
                          {t === 'Questions' && `Client Questions (${result.questions.length})`}
                          {t === 'Checklist' && `Checklist (${confirmedChecklist.length})`}
                        </button>
                      ))}
                    </div>

                    {/* TAB 1: 3-BUCKET CLASSIFIER */}
                    {tab === 'Review' && (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {(['All', 'Confirmed', 'Unclear', 'Missing'] as const).map((f) => (
                            <button
                              key={f}
                              className="chip"
                              aria-pressed={bucketFilter === f}
                              onClick={() => setBucketFilter(f)}
                            >
                              {f}
                            </button>
                          ))}
                        </div>

                        <div className="space-y-3">
                          {filteredItems.map((item) => (
                            <div
                              key={item.id}
                              className="card-subtle space-y-2"
                              onMouseEnter={() => item.evidenceSpan && setActiveSpan(item.evidenceSpan)}
                              onMouseLeave={() => setActiveSpan(null)}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1">
                                  {(['Confirmed', 'Unclear', 'Missing'] as const).map((st) => (
                                    <button
                                      key={st}
                                      className={`chip ${
                                        item.status === st
                                          ? st === 'Confirmed'
                                            ? 'status-confirmed'
                                            : st === 'Unclear'
                                              ? 'status-unclear'
                                              : 'status-missing'
                                          : ''
                                      }`}
                                      aria-pressed={item.status === st}
                                      onClick={() => setItemStatus(item, st)}
                                    >
                                      {st}
                                    </button>
                                  ))}
                                  <span className="tag mono uppercase ml-1">{item.category}</span>
                                  {item.evidenceSource === 'reply' && (
                                    <span className="tag status-confirmed">From Reply</span>
                                  )}
                                </div>
                                {item.status !== 'Missing' && (
                                  <span className="tag status-verified">
                                    {item.evidenceVerified ? '✓ Verbatim Quote' : '⚠ Unverified Quote'}
                                  </span>
                                )}
                              </div>

                              <input
                                aria-label={`Requirement: ${item.title}`}
                                className="field text-sm"
                                value={item.text}
                                onChange={(e) => editItemText(item.id, e.target.value)}
                              />

                              {item.evidence && (
                                <p className="text-xs muted">
                                  <b>Cited phrase:</b> “{item.evidence}”
                                </p>
                              )}
                              {item.note && (
                                <p className="text-xs muted">
                                  <b>Why:</b> {item.note}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* TAB 2: STRUCTURED TWO-WAY EDITABLE BRIEF */}
                    {tab === 'Brief' && (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs muted">
                            Built strictly from <b>Confirmed</b> details. Unresolved fields stay locked as{' '}
                            <code>To be confirmed</code>.
                          </p>
                          {Object.keys(activeBrief.briefOverrides).length > 0 && (
                            <button
                              className="link text-xs"
                              onClick={() => updateActiveBrief({ briefOverrides: {} })}
                            >
                              Reset custom edits
                            </button>
                          )}
                        </div>

                        <div className="space-y-3">
                          <div className="card-subtle space-y-1">
                            <label className="mono text-xs muted">EXECUTIVE SUMMARY</label>
                            <textarea
                              className="field text-sm min-h-[60px]"
                              value={effectiveBrief.summary}
                              onChange={(e) =>
                                updateActiveBrief({
                                  briefOverrides: { ...activeBrief.briefOverrides, summary: e.target.value },
                                })
                              }
                            />
                          </div>

                          <div className="grid sm:grid-cols-2 gap-3">
                            {(
                              [
                                ['timeline', 'Timeline / Deadline'],
                                ['budget', 'Approved Budget'],
                                ['targetAudience', 'Target Audience'],
                                ['contentOwner', 'Content & Assets Owner'],
                                [
                                  'hostingAndDomain',
                                  activeBrief.domain === 'mobile'
                                    ? 'Store Publishing'
                                    : activeBrief.domain === 'uiux'
                                      ? 'Design Handoff'
                                      : 'Hosting & Domain',
                                ],
                                ['definitionOfDone', 'Definition of Done'],
                              ] as const
                            ).map(([fieldKey, label]) => {
                              const val = effectiveBrief[fieldKey];
                              const isTbc = val === 'To be confirmed';
                              return (
                                <div key={fieldKey} className="card-subtle space-y-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <label className="mono text-xs muted uppercase">{label}</label>
                                    <span className={`tag ${isTbc ? 'status-missing' : 'status-confirmed'}`}>
                                      {isTbc ? 'To be confirmed' : '✓ Confirmed'}
                                    </span>
                                  </div>
                                  <input
                                    className="field text-sm"
                                    value={val}
                                    onChange={(e) =>
                                      updateActiveBrief({
                                        briefOverrides: { ...activeBrief.briefOverrides, [fieldKey]: e.target.value },
                                      })
                                    }
                                  />
                                </div>
                              );
                            })}
                          </div>

                          <div className="card-subtle space-y-2">
                            <span className="mono text-xs muted">CONFIRMED DELIVERABLES &amp; FEATURES</span>
                            {effectiveBrief.deliverables.length + effectiveBrief.features.length === 0 ? (
                              <p className="text-sm muted">No unambiguous deliverables confirmed yet — To be confirmed.</p>
                            ) : (
                              <ul className="space-y-1.5 text-sm">
                                {[...effectiveBrief.deliverables, ...effectiveBrief.features].map((d, idx) => (
                                  <li key={idx} className="flex flex-wrap items-center gap-2">
                                    <span className={`tag ${d.status === 'Confirmed' ? 'status-confirmed' : 'status-missing'}`}>
                                      {d.status}
                                    </span>
                                    <span>{d.item}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            className="btn"
                            onClick={() => handleCopy('brief', formatClientBrief(effectiveBrief, activeBrief.domain))}
                          >
                            {copiedKey === 'brief' ? '✓ Copied Brief!' : 'Copy Client-Ready Brief'}
                          </button>
                          <button onClick={() => window.print()}>
                            Print / Save PDF Sign-Off
                          </button>
                        </div>
                      </div>
                    )}

                    {/* TAB 3: PRIORITISED CLIENT QUESTIONS */}
                    {tab === 'Questions' && (
                      <div className="space-y-3">
                        <p className="text-xs muted">
                          Prioritised blockers first. Type the client’s answers below to reconcile without altering the original message.
                        </p>

                        <div className="space-y-3">
                          {result.questions.map((q) => (
                            <div
                              key={q.id}
                              className={`card-subtle space-y-2 ${focusedQuestionId === q.id ? 'ring-2 ring-[var(--accent)]' : ''}`}
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`tag ${q.priority === 'Critical' ? 'status-missing' : 'status-unclear'}`}>
                                  {q.priority}
                                </span>
                                <span className="tag">{q.topic}</span>
                              </div>
                              <p className="text-sm font-medium">{q.text}</p>
                              <input
                                autoFocus={focusedQuestionId === q.id}
                                aria-label={q.text}
                                className="field text-sm"
                                placeholder="Type client's answer to reconcile..."
                                value={activeBrief.answers[q.id] ?? ''}
                                onChange={(e) =>
                                  updateActiveBrief({
                                    answers: { ...activeBrief.answers, [q.id]: e.target.value },
                                  })
                                }
                              />
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap gap-2 pt-1">
                          <button onClick={() => handleCopy('questions', formattedQuestions)}>
                            {copiedKey === 'questions' ? '✓ Copied Questions!' : 'Copy Client Questions'}
                          </button>
                          <button
                            className="btn"
                            disabled={!answeredAdditions.length || loading}
                            onClick={() =>
                              runAnalysis(activeBrief.text, {
                                domain: activeBrief.domain,
                                followUpReplies: [...activeBrief.followUpReplies, ...answeredAdditions],
                                prevScore: result.clarityScore,
                              })
                            }
                          >
                            {answeredAdditions.length
                              ? `Reconcile ${answeredAdditions.length} Answer${answeredAdditions.length === 1 ? '' : 's'} →`
                              : 'Reconcile Answers →'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* TAB 4: CLEAN DELIVERABLES-ONLY CHECKLIST */}
                    {tab === 'Checklist' && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs mono muted">
                          <span>
                            CONFIRMED COMPLETED: {activeBrief.done.length} / {confirmedChecklist.length}
                          </span>
                          <span>UNRESOLVED BLOCKERS: {unresolvedBlockers.length}</span>
                        </div>
                        <progress max={confirmedChecklist.length || 1} value={activeBrief.done.length} />

                        {!confirmedChecklist.length ? (
                          <p className="card-subtle muted">
                            No confirmed items yet. Confirm items in 3-Bucket Review or reconcile client answers first.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {confirmedChecklist.map((item) => {
                              const checked = activeBrief.done.includes(item.id);
                              return (
                                <label key={item.id} className="card-subtle flex items-start gap-3 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => {
                                      const nextDone = checked
                                        ? activeBrief.done.filter((id) => id !== item.id)
                                        : [...activeBrief.done, item.id];
                                      updateActiveBrief({ done: nextDone });
                                    }}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <span className={`text-sm font-medium ${checked ? 'line-through opacity-60' : ''}`}>
                                      {item.text}
                                    </span>
                                    {item.evidence && (
                                      <p className="text-xs muted mt-0.5">Quote: “{item.evidence}”</p>
                                    )}
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        )}

                        <form
                          className="flex gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const val = newChecklistText.trim();
                            if (!val) return;
                            updateActiveBrief({
                              customChecklist: [...activeBrief.customChecklist, { id: `custom-${Date.now()}`, text: val }],
                            });
                            setNewChecklistText('');
                          }}
                        >
                          <input
                            className="field text-sm flex-1"
                            placeholder="Add custom deliverable item..."
                            value={newChecklistText}
                            onChange={(e) => setNewChecklistText(e.target.value)}
                          />
                          <button type="submit">+ Add</button>
                        </form>

                        {unresolvedBlockers.length > 0 && (
                          <div className="pt-1">
                            <button
                              className="link text-xs"
                              onClick={() => setShowBlockersInChecklist((v) => !v)}
                            >
                              {showBlockersInChecklist ? 'Hide' : 'Show'} {unresolvedBlockers.length} unresolved items (To be confirmed)
                            </button>
                            {showBlockersInChecklist && (
                              <div className="space-y-1.5 mt-2">
                                {unresolvedBlockers.map((u) => (
                                  <div key={u.id} className="card-subtle text-xs flex items-center gap-2 opacity-80">
                                    <span className="tag status-missing">To be confirmed</span>
                                    <span>{u.text}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        <button onClick={() => handleCopy('checklist', formattedChecklist)}>
                          {copiedKey === 'checklist' ? '✓ Copied Checklist!' : 'Copy Clean Checklist'}
                        </button>
                      </div>
                    )}
                  </section>
                </motion.div>
              )}
            </div>
          </div>
        </main>

        {/* Printable Sign-Off Sheet */}
        {activeBrief && result && effectiveBrief && (
          <section className="print-only p-8 space-y-6">
            <div className="flex justify-between items-start border-b-2 border-black pb-4">
              <div>
                <h1 className="text-2xl font-bold">BriefReady — Client Scope Sign-Off</h1>
                <p className="text-sm">
                  Domain: {DOMAIN_LABELS[activeBrief.domain]} · Clarity Score: {result.clarityScore}% · Brief ID: BR-
                  {String(activeBrief.id).slice(-4)}
                </p>
              </div>
              <span className="text-xs font-mono">Evidence-First · Zero-Assumption Brief</span>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
              {formatClientBrief(effectiveBrief, activeBrief.domain)}
            </pre>
            <div className="grid grid-cols-2 gap-8 pt-10 border-t border-black text-sm">
              <div>
                <p className="font-bold">Client Approval Signature</p>
                <p className="mt-8 border-t border-black pt-1">Name &amp; Date</p>
              </div>
              <div>
                <p className="font-bold">Builder / Agency Lead</p>
                <p className="mt-8 border-t border-black pt-1">Name &amp; Date</p>
              </div>
            </div>
          </section>
        )}

        <footer className="muted p-4 text-center text-xs border-t border-[var(--border)] mt-6 no-print">
          BriefReady · Team Limitless (Raj Kumar &amp; Ankush Kumar) · Evidence-First, Zero-Assumption Brief Review
        </footer>
      </div>
    </MotionConfig>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
