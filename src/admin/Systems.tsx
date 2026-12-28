import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft';
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/csr/ArrowUpRight';
import { baseModel, presets } from '../../shared/models';
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus';
import { api } from '../api';
import { EmptyState } from '../components';
import type { SystemInfo } from '../../shared/domain';
import type { ScoreSummary, SystemDetail, SystemStats } from '../../shared/admin';
import { ActiveBadge, adminLink, DeleteButton, fmt, Section, SectionHead, Stat, useAction, useAdminData, useQueryState } from './ui';

export default function Systems() {
  const query = useQueryState(), selected = query.get('system'), creating = query.get('new') === '1';
  if (creating) return <CreateSystem onDone={id => query.set({ new: null, system: id || null }, true)} />;
  if (selected) return <SystemDetailView key={selected} id={selected} onBack={() => query.set({ system: null }, true)} />;
  return <SystemList onCreate={() => query.set({ new: '1' }, true)} />;
}

export function ScoreLine({ summary }: { summary: ScoreSummary | null }) {
  if (!summary?.comparisons) return <span className="muted">Unranked</span>;
  return <span className="score-inline"><strong className="mono">{summary.score.toFixed(1)}</strong><small className="cell-note">#{summary.rank} · {summary.comparisons} ballots{summary.low_confidence ? ' · low confidence' : ''}</small></span>;
}

function SystemList({ onCreate }: { onCreate: () => void }) {
  const stats = useAdminData<SystemStats[]>('/admin/system-stats'), list = stats.data;
  return <section>
    <SectionHead title="Models" description="Register each model once. The runner picks up active models automatically." actions={<button className="button dark" onClick={onCreate}><PlusIcon size={15} />Add model</button>} />
    <Section loading={stats.loading && !list} error={list ? '' : stats.error} retry={stats.reload}>{list && <>
      {list.some(s => s.baseline) ? <ModelTable models={list.filter(s => s.baseline)} /> :
        <EmptyState title="No base models registered">Add a model here or run the benchmark from your terminal to register the defaults.</EmptyState>}
      {list.some(s => !s.baseline) && <details className="methodology">
        <summary>Previous configurations</summary>
        <p className="page-description">These results stay separate. The first base model switches the leaderboard, Arena and run queue to base models.</p>
        <ModelTable models={list.filter(s => !s.baseline)} />
      </details>}
    </>}</Section>
  </section>;
}

function ModelTable({ models }: { models: SystemStats[] }) {
  return <div className="table-scroll"><table className="admin-table">
    <thead><tr><th>Model</th><th>Status</th><th>Responses</th><th>Motions</th><th>Human score</th><th>Last response</th></tr></thead>
    <tbody>{models.map(s => <tr key={s.id}>
      <td><Link className="row-title" to={adminLink('systems', { system: s.id })}>{s.display_name}</Link><small className="cell-note">{s.interface}</small></td>
      <td><ActiveBadge active={s.active} /></td>
      <td className="mono">{fmt.n(s.responses)}</td><td className="mono">{fmt.n(s.topics_covered)}</td>
      <td><ScoreLine summary={s.human} /></td><td>{fmt.ago(s.last_generated_at)}</td>
    </tr>)}</tbody>
  </table></div>;
}

function CreateSystem({ onDone }: { onDone: (id?: string) => void }) {
  const [model, setModel] = useState(''), action = useAction();
  function submit(e: FormEvent) {
    e.preventDefault();
    void action.run(async () => {
      const system = baseModel(model.trim());
      await api('/admin/import', { method: 'POST', body: JSON.stringify({ systems: [system] }) });
      onDone(system.id);
    });
  }
  return <section>
    <button className="text-button back-link" onClick={() => onDone()}><ArrowLeftIcon size={15} /> All models</button>
    <SectionHead title="Add a model" description="GPT models use Codex. Claude models use Claude Code. Both run at high effort in a fresh session with tools disabled." />
    <form className="admin-form" onSubmit={submit}>
      <label>Model ID<input list="model-ids" value={model} onChange={e => setModel(e.target.value)} required placeholder={Object.keys(presets)[0]} /></label>
      <datalist id="model-ids">{Object.entries(presets).map(([id,label]) => <option key={id} value={id}>{label}</option>)}</datalist>
      <div className="wide">{action.feedback}<button className="button dark" disabled={action.busy}>Add model</button></div>
    </form>
  </section>;
}

function SystemDetailView({ id, onBack }: { id: string; onBack: () => void }) {
  const detail = useAdminData<SystemDetail>(`/admin/system-stats/${encodeURIComponent(id)}`), action = useAction();
  const d = detail.data, s = d?.system;
  const back = <button className="text-button back-link" onClick={onBack}><ArrowLeftIcon size={15} /> All models</button>;
  if (!d || !s) return <section>{back}<Section loading={detail.loading} error={detail.error} retry={detail.reload}>{null}</Section></section>;
  const save = (value: SystemInfo, message: string) => action.run(async () => { await api(`/admin/systems/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(value) }); detail.reload(); }, message);
  const record: SystemInfo = { baseline: s.baseline, id: s.id, display_name: s.display_name, provider: s.provider, model: s.model, interface: s.interface, reasoning: s.reasoning, configuration: s.configuration, active: s.active };
  const activeTopics = d.topics.filter(t => t.active).length;
  return <section>
    {back}
    <div className="detail-head">
      <div><div className="run-meta"><ActiveBadge active={s.active} /><span className="badge">{s.provider}</span><span className="badge">{s.model}</span><span className="badge">{s.interface}</span></div>
        <h2>{s.display_name}</h2><code className="cell-note">{s.id}</code></div>
      <div className="row-actions">
        <button className="button" disabled={action.busy} onClick={() => void save({ ...record, active: s.active ? 0 : 1 }, s.active ? 'System deactivated. Its results stay in rankings; it leaves new runs and matchups.' : 'System activated.')}>{s.active ? 'Deactivate' : 'Activate'}</button>
        <Link className="button" to={adminLink('responses', { system: s.id })}>Responses</Link>
        <Link className="button" to={`/systems/${s.id}`}>Public page <ArrowUpRightIcon size={14} /></Link>
        <DeleteButton kind="system" id={s.id} label="Delete…" onDeleted={onBack} />
      </div>
    </div>
    {action.feedback}
    <div className="stat-grid">
      <Stat label="Responses" value={fmt.n(s.responses)} note={`G ${s.government} · O ${s.opposition} · R ${s.rebuttal}${s.legacy ? ` · ${s.legacy} legacy` : ''}`} />
      <Stat label="Topics covered" value={`${s.topics_covered} / ${activeTopics}`} note="active motions with a case" />
      <Stat label="Human votes" value={fmt.n(s.human_votes)} note={`${fmt.n(s.matchups)} matchups`} />
      <Stat label="AI votes" value={fmt.n(s.ai_votes)} note={s.judges ? `Also powers ${s.judges} AI judge${s.judges === 1 ? '' : 's'}` : undefined} />
      <Stat label="Avg duration" value={fmt.duration(s.avg_duration_ms)} note={`Last response ${fmt.ago(s.last_generated_at)}`} />
      <Stat label="Extraction" value={`${s.extraction_ready} ready`} note={`${s.extraction_failed} failed · ${s.open_claims} runs in progress`} />
    </div>
    <div className="overview-columns">
      <div><h3>Rankings</h3><div className="ranking-list">{d.rankings.map(r => <div key={r.label}>
        <span>{r.label}</span>
        {r.summary?.comparisons ? <><span className="score-cell"><strong>{r.summary.score.toFixed(1)}</strong><span className="interval-track" title={`95% interval: ${r.summary.ci[0].toFixed(1)}–${r.summary.ci[1].toFixed(1)}`}><span className="interval-range" style={{ left: `${r.summary.ci[0]}%`, width: `${r.summary.ci[1] - r.summary.ci[0]}%` }} /><span className="interval-point" style={{ left: `${r.summary.score}%` }} /></span></span>
          <small className="cell-note">Rank {r.summary.rank} · {r.summary.comparisons} ballots · rating {Math.round(r.summary.rating)} · win share {fmt.pct(r.summary.win_rate)}{r.summary.low_confidence ? ' · low confidence' : ''}</small></> : <span className="muted">No comparisons</span>}
      </div>)}</div></div>
      <div><h3>Model details</h3>
        <p className="page-description">{s.model} · {s.interface} · {s.reasoning || 'Default effort'}</p>
        <p className="caption">{s.configuration}</p>
        <form className="admin-form" key={s.display_name} onSubmit={e => {
          e.preventDefault();
          void save({ ...record, display_name: String(new FormData(e.currentTarget).get('name')) }, 'Display name saved.');
        }}>
          <label className="wide">Display name<input name="name" defaultValue={s.display_name} required /></label>
          <div><button className="button" disabled={action.busy}>Rename</button></div>
        </form>
      </div>
    </div>
    <h3>Coverage by motion</h3>
    <div className="table-scroll"><table className="admin-table">
      <thead><tr><th scope="col">Motion</th><th scope="col">Category</th><th scope="col" className="num">Government</th><th scope="col" className="num">Opposition</th><th scope="col" className="num">Rebuttal</th><th scope="col" className="num">In progress</th></tr></thead>
      <tbody>{d.topics.map(t => <tr key={t.topic_id} className={t.active ? '' : 'inactive'}>
        <td><Link to={adminLink('responses', { system: s.id, topic: t.topic_id })}>{t.motion}</Link>{!t.active && <small className="cell-note">Inactive topic</small>}</td>
        <td>{t.category}</td>
        {[t.government, t.opposition, t.rebuttal].map((n, i) => <td key={i} className={`num mono ${n ? '' : 'gap'}`}>{n || '—'}</td>)}
        <td className="num mono">{t.open_claims || ''}</td>
      </tr>)}</tbody>
    </table></div>
    <h3>Latest responses</h3>
    {d.recent.length ? <ul className="activity-list">{d.recent.map(r => <li key={r.id}><Link to={adminLink('responses', { response: r.id })}><strong>{fmt.task(r.task)}</strong> · sample {r.sample}{!r.active && ' · inactive'}</Link><span>{fmt.day(r.generated_at)} · {r.motion}</span></li>)}</ul> : <p className="caption">No responses recorded yet.</p>}
  </section>;
}
