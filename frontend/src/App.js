import React, { useState, useRef, useEffect, useCallback } from 'react';
import axios from 'axios';
import { 
  Brain, FileText, Upload, Terminal, Bot, Database, 
  Cloud, Target, BadgeCheck, CheckCircle2, Circle, Bolt,
  Layout, BarChart3, Download, RefreshCw, AlertCircle, File, FileCode
} from 'lucide-react';
import './index.css';

const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';

// ── Skill categorizer ─────────────────────────────────────────────────────────
const LANG_SKILLS = new Set(['python','javascript','typescript','java','c','c++','c#','go','golang','rust','ruby','php','swift','kotlin','scala','r','matlab','perl','dart','lua']);
const WEB_SKILLS  = new Set(['react','react.js','angular','vue','vue.js','next.js','nuxt.js','svelte','html','html5','css','css3','tailwind','bootstrap','sass','scss','jquery','redux','webpack','vite','babel','graphql']);
const DB_SKILLS   = new Set(['sql','mysql','postgresql','mongodb','redis','elasticsearch','cassandra','dynamodb','firebase','sqlite','oracle','prisma','mongoose','sequelize','typeorm','sqlalchemy']);
const CLOUD_SKILLS= new Set(['aws','amazon web services','azure','gcp','google cloud platform','docker','kubernetes','jenkins','ci/cd','terraform','ansible','linux','nginx']);
const AI_SKILLS   = new Set(['machine learning','deep learning','artificial intelligence','tensorflow','pytorch','keras','scikit-learn','pandas','numpy','opencv','natural language processing','computer vision','bert','gpt','langchain','data science','spark','hadoop','tableau','power bi']);

function categorizeSkill(skill) {
  const s = skill.toLowerCase();
  if (LANG_SKILLS.has(s))  return 'lang';
  if (WEB_SKILLS.has(s))   return 'web';
  if (DB_SKILLS.has(s))    return 'db';
  if (CLOUD_SKILLS.has(s)) return 'cloud';
  if (AI_SKILLS.has(s))    return 'ai';
  return 'other';
}

// ── Components ────────────────────────────────────────────────────────────────
function SkillTag({ skill }) {
  return (
    <span className={`skill-tag ${categorizeSkill(skill)}`}>
      {skill}
    </span>
  );
}

function QuestionCard({ q, type, index }) {
  const [showHint, setShowHint] = useState(false);
  return (
    <div className="question-card">
      <div className="q-header">
        <div className={`q-num ${type}`}>{index + 1}</div>
        <div className="q-text">{q.question}</div>
      </div>
      <div className="q-meta">
        {q.topic && <span className="q-topic">{q.topic}</span>}
        {q.hint && (
          <button className="q-hint-toggle" onClick={() => setShowHint(h => !h)}>
            <BadgeCheck size={14} />
            {showHint ? 'Hide hint' : 'Show hint'}
          </button>
        )}
      </div>
      {showHint && q.hint && <div className="q-hint">{q.hint}</div>}
    </div>
  );
}

function SectionViewer({ sections }) {
  const keys = Object.keys(sections).filter(k => sections[k]);
  const [active, setActive] = useState(keys[0] || '');
  if (!keys.length) return <div className="empty-state">No sections detected</div>;
  return (
    <>
      <div className="section-tabs">
        {keys.map(k => (
          <button
            key={k}
            className={`section-tab ${active === k ? 'active' : ''}`}
            onClick={() => setActive(k)}
          >
            {k.charAt(0).toUpperCase() + k.slice(1)}
          </button>
        ))}
      </div>
      <div className="section-content">
        {sections[active] || <span className="section-empty">No content extracted</span>}
      </div>
    </>
  );
}

function POSTable({ posTags }) {
  const sample = (posTags || []).slice(0, 40);
  if (!sample.length) return <div className="empty-state">No POS data</div>;
  return (
    <div className="pos-table-wrapper" style={{ overflowX: 'auto', maxHeight: 280, overflowY: 'auto' }}>
      <table className="pos-table">
        <thead>
          <tr>
            <th>Token</th>
            <th>Lemma</th>
            <th>POS</th>
            <th>Tag</th>
          </tr>
        </thead>
        <tbody>
          {sample.map((t, i) => (
            <tr key={i}>
              <td>{t.text}</td>
              <td style={{ color: 'var(--text-muted)' }}>{t.lemma}</td>
              <td>
                <span className={`pos-badge pos-${t.pos || 'other'}`}>{t.pos}</span>
              </td>
              <td style={{ color: 'var(--text-muted)' }}>{t.tag}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const STEPS = [
  { id: 'upload',    icon: <Upload size={18} />,     label: 'Uploading & validating file...' },
  { id: 'extract',   icon: <FileText size={18} />,   label: 'Extracting text from document...' },
  { id: 'nlp',       icon: <Brain size={18} />,      label: 'Running NLP analysis (POS, NER)...' },
  { id: 'skills',    icon: <Target size={18} />,     label: 'Extracting & normalizing skills...' },
  { id: 'gemini',    icon: <Bot size={18} />,        label: 'Generating interview questions with Gemini...' },
];

// ── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  const [file, setFile]         = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading]   = useState(false);
  const [stepIdx, setStepIdx]   = useState(-1);
  const [result, setResult]     = useState(null);
  const [error, setError]       = useState('');
  const [activeQ, setActiveQ]   = useState('easy');
  const [nlpStatus, setNlpStatus] = useState(null);
  const fileInputRef = useRef(null);
  const resultsRef   = useRef(null);

  // Health check on mount
  useEffect(() => {
    axios.get(`${API}/api/health`, { timeout: 5000 })
      .then(r => setNlpStatus(r.data))
      .catch(() => setNlpStatus(null));
  }, []);

  const onFileChange = (e) => {
    const f = e.target.files?.[0];
    if (f) { setFile(f); setError(''); setResult(null); }
  };

  const onDrop = useCallback((e) => {
    e.preventDefault(); setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) { setFile(f); setError(''); setResult(null); }
  }, []);

  const removeFile = () => { setFile(null); setResult(null); setError(''); };

  const formatBytes = (b) => b < 1024*1024 ? `${(b/1024).toFixed(1)} KB` : `${(b/1024/1024).toFixed(2)} MB`;

  const analyze = async () => {
    if (!file) return;
    setLoading(true); setError(''); setResult(null); setStepIdx(0);

    const stepTimer = (idx) => new Promise(r => setTimeout(() => { setStepIdx(idx); r(); }, 800));

    try {
      await stepTimer(1); // extracting
      const form = new FormData();
      form.append('resume', file);

      await stepTimer(2); // nlp
      await stepTimer(3); // skills
      await stepTimer(4); // gemini

      const res = await axios.post(`${API}/api/analyze`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 90000,
      });

      setStepIdx(5); // done
      await new Promise(r => setTimeout(r, 600));
      setResult(res.data);
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 200);
    } catch (err) {
      const msg = err.response?.data?.error || err.response?.data?.detail || err.message;
      setError(msg || 'Analysis failed. Make sure all services are running.');
      setStepIdx(-1);
    } finally {
      setLoading(false);
    }
  };

  const exportJSON = () => {
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = 'resume_analysis.json'; a.click();
    URL.revokeObjectURL(url);
  };

  const qTypes = ['easy','medium','hard','scenario'];

  return (
    <div className="app">
      {/* ── Nav ── */}
      <nav className="nav">
        <div className="nav-logo">
          <div className="nav-logo-icon">
            <Brain size={20} />
          </div>
          ResumeAI
          <span className="nav-badge">Powered by Gemini</span>
        </div>
        <div className="nav-status">
          <span className={`status-dot ${nlpStatus ? '' : 'error'}`} />
          {nlpStatus?.backend === 'ok' ? 'All systems online' : 'Checking services...'}
        </div>
      </nav>

      {/* ── Hero ── */}
      <section className="hero">
        <div className="hero-eyebrow">
          <Bolt size={14} /> NLP + Gemini AI
        </div>
        <h1>
          Analyze Resumes &<br />
          Generate Interview Questions
        </h1>
        <p>
          Upload a Word (.docx) or PDF resume. Our AI extracts skills using spaCy NLP — POS tagging,
          Named Entity Recognition, and skill matching — then uses Gemini to generate personalized
          interview questions.
        </p>
        <div className="hero-chips">
          {[
            { icon: <File size={16} />, label: 'POS Tagging' },
            { icon: <Target size={16} />, label: 'Entity Recognition' },
            { icon: <Brain size={16} />, label: 'Skill Extraction' },
            { icon: <Bot size={16} />, label: 'Gemini 2.5 Flash' },
            { icon: <Layout size={16} />, label: 'Structured Output' }
          ].map(({ icon, label }) => (
            <div key={label} className="hero-chip">
              {icon}
              {label}
            </div>
          ))}
        </div>
      </section>

      {/* ── Upload ── */}
      <section className="upload-section">
        <div
          className={`upload-zone ${dragOver ? 'drag-over' : ''}`}
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          onClick={() => !file && fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef} type="file"
            accept=".docx,.pdf" style={{ display: 'none' }}
            onChange={onFileChange}
          />
          <div className="upload-icon-wrap">
            <Upload size={32} />
          </div>
          <div className="upload-title">Drop your resume here</div>
          <div className="upload-sub">Supports .docx and .pdf files • Max 10MB</div>
          {!file && (
            <button className="upload-btn" onClick={e => { e.stopPropagation(); fileInputRef.current?.click(); }}>
              Browse Files
            </button>
          )}
        </div>

        {file && (
          <div className="file-selected">
            <div className="file-icon">
              <FileText size={24} />
            </div>
            <div>
              <div className="file-name">{file.name}</div>
              <div className="file-size">{formatBytes(file.size)}</div>
            </div>
            <button className="file-remove" onClick={removeFile} title="Remove file">
              <AlertCircle size={18} />
            </button>
          </div>
        )}

        {error && (
          <div className="error-banner">
            <AlertCircle size={20} />
            <div><strong>Error: </strong>{error}</div>
          </div>
        )}

        {file && (
          <button
            className="analyze-btn"
            onClick={analyze}
            disabled={loading}
          >
            {loading ? (
              <><div className="spinner" /> Analyzing Resume...</>
            ) : (
              <>
                <Bolt size={18} />
                Analyze Resume &amp; Generate Questions
              </>
            )}
          </button>
        )}

        {loading && (
          <div className="processing-steps">
            {STEPS.map((step, i) => (
              <div
                key={step.id}
                className={`step ${i === stepIdx ? 'active' : i < stepIdx ? 'done' : ''}`}
              >
                <span className="step-icon">
                  {i < stepIdx ? <CheckCircle2 size={18} /> : (i === stepIdx ? step.icon : <Circle size={18} strokeWidth={1.5} />)}
                </span>
                {step.label}
              </div>
            ))}
            {stepIdx === 5 && (
              <div className="step done">
                <span className="step-icon"><CheckCircle2 size={18} /></span>
                Analysis complete!
              </div>
            )}
          </div>
        )}
      </section>

      {/* ── Results ── */}
      {result && (
        <section className="results-section" ref={resultsRef}>
          {/* Header */}
          <div className="results-header">
            <div className="results-title">
              <div className="results-title-icon"><BarChart3 size={28} /></div>
              Analysis Results
              <span className="results-filename">
                — {result.filename}
              </span>
            </div>
            <div className="results-actions">
              <button className="action-btn" onClick={exportJSON}>
                <Download size={16} />
                Export JSON
              </button>
              <button className="action-btn" onClick={() => { setResult(null); setFile(null); }}>
                <RefreshCw size={16} />
                New Analysis
              </button>
            </div>
          </div>

          {/* Stats */}
          <div className="stats-bar">
            {[
              { n: result.stats?.total_skills || 0,    l: 'Skills Found', icon: <Target size={16} /> },
              { n: result.stats?.total_questions || 0, l: 'Questions Generated', icon: <Bot size={16} /> },
              { n: result.stats?.word_count || 0,      l: 'Word Count', icon: <FileText size={16} /> },
              { n: (result.pos_analysis?.pos_tags?.length || 0), l: 'POS Tokens', icon: <FileCode size={16} /> },
              { n: Object.values(result.entities || {}).flat().length, l: 'Entities Found', icon: <Layout size={16} /> },
            ].map(({ n, l, icon }) => (
              <div key={l} className="stat-card">
                <div className="stat-header">
                  {icon}
                  <span className="stat-label">{l}</span>
                </div>
                <span className="stat-number">{n}</span>
              </div>
            ))}
          </div>

          {/* Grid */}
          <div className="results-grid">
            {/* Skills */}
            <div className="card full-width">
              <div className="card-header">
                <div className="card-icon"><Target size={20} /></div>
                <div className="card-title">Extracted Skills</div>
                <div className="card-count">{result.skills?.length} Total</div>
              </div>
              <div className="skills-legend">
                <span className="skill-tag lang">Languages</span>
                <span className="skill-tag web">Web</span>
                <span className="skill-tag db">Databases</span>
                <span className="skill-tag cloud">Cloud / DevOps</span>
                <span className="skill-tag ai">AI / ML</span>
                <span className="skill-tag other">Other Tools</span>
              </div>
              <div className="skills-grid" style={{ marginTop: '1.25rem' }}>
                {(result.skills && result.skills.length > 0) ? (
                  result.skills.map(s => <SkillTag key={s} skill={s} />)
                ) : (
                  <div className="empty-state">No skills detected. Try a different resume format.</div>
                )}
              </div>
            </div>

            {/* Named Entities */}
            <div className="card">
              <div className="card-header">
                <div className="card-icon"><Layout size={20} /></div>
                <div className="card-title">Named Entities (NER)</div>
              </div>
              <div className="entity-groups">
                {Object.entries({
                  PERSON:  'People',
                  ORG:     'Organizations',
                  GPE:     'Locations',
                  DATE:    'Dates',
                  PRODUCT: 'Products',
                }).map(([key, label]) => {
                  const items = result.entities?.[key] || [];
                  return (
                    <div key={key} className="entity-group">
                      <div className="entity-group-label">{label}</div>
                      <div className="entity-list">
                        {items.length
                          ? items.slice(0, 6).map((e, i) => <span key={i} className="entity-item">{e}</span>)
                          : <span className="entity-item" style={{ opacity: 0.4 }}>—</span>
                        }
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Action Verbs */}
            <div className="card">
              <div className="card-header">
                <div className="card-icon"><Bolt size={20} /></div>
                <div className="card-title">Action Verbs (POS)</div>
                <div className="card-count">{result.pos_analysis?.action_verbs?.length} Found</div>
              </div>
              <div className="verbs-wrap">
                {(result.pos_analysis?.action_verbs || []).map((v, i) => (
                  <span key={i} className="verb-chip">{v}</span>
                ))}
                {!result.pos_analysis?.action_verbs?.length && (
                  <div className="empty-state">No verbs extracted</div>
                )}
              </div>
            </div>

            {/* POS Table */}
            <div className="card full-width">
              <div className="card-header">
                <div className="card-icon"><FileCode size={20} /></div>
                <div className="card-title">POS Tagging Results</div>
                <div className="card-count">Top 40 tokens preview</div>
              </div>
              <POSTable posTags={result.pos_analysis?.pos_tags} />
            </div>

            {/* Resume Sections */}
            <div className="card full-width">
              <div className="card-header">
                <div className="card-icon"><FileText size={20} /></div>
                <div className="card-title">Detected Resume Sections</div>
              </div>
              <SectionViewer sections={result.sections || {}} />
            </div>

            {/* Interview Questions */}
            <div className="card full-width">
              <div className="card-header">
                <div className="card-icon"><Bot size={20} /></div>
                <div className="card-title">AI Interview Questions</div>
                <div className="card-count">{result.stats?.total_questions} questions</div>
              </div>

              <div className="questions-tabs">
                {qTypes.map(type => {
                  const q = result.questions?.[type] || [];
                  return (
                    <button
                      key={type}
                      className={`q-tab ${type} ${activeQ === type ? 'active' : ''}`}
                      onClick={() => setActiveQ(type)}
                    >
                      <span className="q-tab-dot" />
                      {type.charAt(0).toUpperCase() + type.slice(1)} ({q.length})
                    </button>
                  );
                })}
              </div>

              <div className="questions-list">
                {(result.questions?.[activeQ] || []).map((q, i) => (
                  <QuestionCard key={q.id || i} q={q} type={activeQ} index={i} />
                ))}
                {!(result.questions?.[activeQ]?.length) && (
                  <div className="empty-state">No {activeQ} questions generated</div>
                )}
              </div>

              {result.questions?.error && (
                <div className="error-banner">
                  <AlertCircle size={20} />
                  <div><strong>Gemini API Error: </strong>{result.questions.error}</div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
