import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal';
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info';
import { useResource, query } from '../api';
import { categoryOptions, taskOptions, metricOptions, Select, Loading, ErrorState, RankingTable } from '../components';
import type { Leaderboard, RankingRow } from '../../shared/domain';

const sources: [string,string][] = [['human','Human judges'], ['ai','AI judges'], ['combined','Combined']];
const groups: [string,string][] = [['all','All judges'], ['Parliamentary Debater','Parliamentary debaters'], ['Non-Parliamentary Debater','Other judges']];

export default function Leaderboards() {
  const [search, setSearch] = useSearchParams();
  const get = (key: string, fallback = 'all') => search.get(key) || fallback;
  const source = get('source','human'), task = get('task'), metric = get('metric','overall'), scope = get('scope','current');
  const values = { source, task, metric, scope, category: get('category'), subgroup: get('subgroup'),
    ...(search.get('judge') ? { judge: search.get('judge')! } : {}) };
  const rank = useResource<Leaderboard>(`/leaderboard?${query(values)}`);
  const judges = useResource<{ id: string; display_name: string }[]>(source === 'human' ? null : '/ai-judges');
  const [filters, setFilters] = useState(false);
  const extra = values.subgroup !== 'all' || values.category !== 'all' || metric !== 'overall' || !!values.judge || scope === 'archive';
  function change(key: string, value: string) {
    const next = new URLSearchParams(search);
    next.set(key, value);
    if (key === 'source') { next.delete('judge'); next.delete('subgroup'); }
    if (key === 'judge' && value === 'all') next.delete('judge');
    if (key === 'task' && value !== 'rebuttal' && metric === 'rebuttal') next.delete('metric');
    setSearch(next);
  }
  const data = rank.data;
  return <div className="page board">
    <div className="page-heading">
      <div><h1>Parliamentary debate leaderboard</h1>
        <p className="page-description">Judges compare two AI responses to the same motion. Model names stay hidden until they vote.</p>
      </div>
      <Link className="button dark" to="/arena">Judge a round <ArrowRightIcon size={17} /></Link>
    </div>
    <div className="board-tools">
      <div className="task-tabs" role="group" aria-label="Debate task">
        {taskOptions.map(([key, name]) => <button key={key} aria-pressed={task === key} onClick={() => change('task',key)}>{key === 'all' ? 'Overall' : name.replace(' Case','')}</button>)}
      </div>
      <div className="board-controls">
        <select aria-label="Judge source" value={source} onChange={e => change('source',e.target.value)}>{sources.map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select>
        <button className="button small" aria-expanded={filters} onClick={() => setFilters(!filters)}><SlidersHorizontalIcon size={16} />Filters{extra && ' (on)'}</button>
      </div>
    </div>
    {filters && <div className="leaderboard-filters">
      <Select label="Results" value={scope} onChange={v => change('scope',v)} options={[['current','Current benchmark'],['archive','Previous configurations']]} />
      <Select label="Motions" value={values.category} onChange={v => change('category',v)} options={categoryOptions} />
      <Select label="Ranking metric" value={metric} onChange={v => change('metric',v)} options={metricOptions.filter(([k]) => k !== 'rebuttal' || ['all','rebuttal'].includes(task))} />
      {source !== 'ai' && <Select label="Debate experience" value={values.subgroup} onChange={v => change('subgroup',v)} options={groups} />}
      {source !== 'human' && <Select label="AI judge" value={values.judge || 'all'} onChange={v => change('judge',v)} options={[['all','All AI judges'],...(judges.data || []).map(j => [j.id,j.display_name] as [string,string])]} />}
    </div>}
    {extra && <div className="selection-summary">
      {[scope === 'archive' && 'Previous configurations', values.category !== 'all' && values.category, values.subgroup !== 'all' && values.subgroup,
        metric !== 'overall' && metricOptions.find(([key]) => key === metric)?.[1], judges.data?.find(j => j.id === values.judge)?.display_name].filter(Boolean).join(' · ')}
      <button className="text-button" onClick={() => setSearch({ source, task })}>Reset filters</button>
    </div>}
    {rank.loading ? <Loading /> : rank.error ? <ErrorState message={rank.error} retry={rank.reload} /> : data && <>
      {!data.baseline && data.rows.length > 0 && scope === 'current' && !data.rows.every(r => r.display_name?.includes('[DEMO]')) &&
        <p className="notice">Showing previous configurations until the first base model is registered.</p>}
      <RankingTable rows={data.rows} />
      <div className="board-note">
        <span>{data.comparisons.toLocaleString()} comparisons · {data.rows.length} models</span>
        <span>{data.comparisons ? 'Scores estimate preference against an average opponent.' : 'No votes for this selection yet. Models stay unranked until judged.'}</span>
      </div>
      {source === 'combined' && <p className="caption">Target weights are {Math.round(data.source_weights.human * 100)}% human and {Math.round(data.source_weights.ai * 100)}% AI. {data.missing_source && `No ${data.missing_source} votes matched these filters.`}</p>}
      {data.rows.length > 1 && <ComparePicker rows={data.rows} />}
    </>}
    <Methodology show={search.has('method')} />
  </div>;
}

function ComparePicker({ rows }: { rows: RankingRow[] }) {
  const [a, setA] = useState(''), [b, setB] = useState('');
  const options = (other: string): [string,string][] => [['','Choose a model'], ...rows.filter(r => r.id !== other).map(r => [r.id,r.display_name || r.id] as [string,string])];
  return <details className="methodology compare-picker"><summary>Compare two models</summary>
    <div className="filter-row">
      <Select label="Model A" value={a} onChange={setA} options={options(b)} />
      <Select label="Model B" value={b} onChange={setB} options={options(a)} />
      {a && b && <Link className="button dark" to={`/compare/${a}/${b}`}>Compare all votes <ArrowRightIcon /></Link>}
    </div>
  </details>;
}

function Methodology({ show }: { show: boolean }) {
  useEffect(() => { if (show) document.getElementById('method')?.scrollIntoView(); }, [show]);
  return <details id="method" className="methodology" open={show}>
    <summary><InfoIcon size={18} /> How the rankings work</summary>
    <div className="methodology-columns">
      <div><h3>What gets tested?</h3><p>Government and Opposition each receive just the motion. For rebuttals, models answer the same frozen Government case with access to their own Opposition case.</p>
        <p>Each base model uses one harness in a fresh session. Earlier product configurations have a separate leaderboard.</p></div>
      <div><h3>What counts as a win?</h3><p>A strong preference counts as a win, a slight preference as ¾ of a win, and a tie as half. Bradley–Terry scores account for opponent strength.</p>
        <p>Overall uses the judge’s final choice. Weighted scores use only the skills they rated, with weights adjusted for skipped skills.</p></div>
      <div><h3>How reliable is a rank?</h3><p>Wide 95% intervals, few votes or disconnected groups of opponents signal uncertainty. Small score gaps may disappear as more people vote.</p>
        <p>Votes measure usefulness for prep. They don’t verify the facts in a case or predict tournament wins.</p></div>
    </div>
  </details>;
}
