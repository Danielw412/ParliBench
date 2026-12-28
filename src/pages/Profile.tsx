import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/csr/ArrowUpRight';
import { useResource } from '../api';
import { useAuth } from '../auth';
import { PageHeader, Loading, ErrorState, RankingTable, Select } from '../components';
import { METRIC_LABELS, TASK_LABELS, type Leaderboard } from '../../shared/domain';
interface ProfileData { username: string; user_type: string; created_at: string; judgment_count: number; counts: { category: string; task: string; count: number }[]; }
const views: [string, string][] = [
  ['Overall Preference','metric=overall'], ['Weighted Benchmark','metric=weighted'], ...Object.entries(TASK_LABELS).map(([k,v]) => [v,`task=${k}`] as [string,string]),
  ['Serious','category=Serious'], ['Informal','category=Informal'], ...Object.entries(METRIC_LABELS).map(([k,v]) => [v,`metric=${k}`] as [string,string]),
];
export default function Profile() {
  const { username } = useParams(), { user } = useAuth();
  const profile = useResource<ProfileData>(`/profiles/${encodeURIComponent(username || '')}`);
  const [view, setView] = useState('metric=overall');
  const [archive, setArchive] = useState(false);
  const rank = useResource<Leaderboard>(`/profiles/${encodeURIComponent(username || '')}/leaderboard?scope=${archive ? 'archive' : 'current'}&${view}`);
  if (profile.loading) return <Loading />;
  if (profile.error || !profile.data) return <ErrorState message={profile.error || 'Profile not found'} />;
  const p = profile.data;
  return <div className="page">
    <PageHeader title={p.username} description={p.user_type} action={user?.username.toLowerCase() === p.username.toLowerCase() && <Link className="button" to="/profile/me/judgments">Review my judgments <ArrowUpRightIcon /></Link>} />
    <div className="profile-stats"><div><strong>{p.judgment_count}</strong><span>Judgments</span></div><div><strong>{p.counts.filter(c => c.category === 'Serious').reduce((s,c) => s+c.count,0)}</strong><span>Serious motions</span></div><div><strong>{p.counts.filter(c => c.category === 'Informal').reduce((s,c) => s+c.count,0)}</strong><span>Informal motions</span></div><div><strong>{new Date(p.created_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</strong><span>Joined</span></div></div>
    <div className="profile-task-counts">{Object.entries(TASK_LABELS).map(([task,label]) => <span key={task}>{label}<strong>{p.counts.filter(c => c.task === task).reduce((s,c) => s+c.count,0)}</strong></span>)}</div>
    <section className="profile-personal">
      <h2>Personal leaderboard</h2>
      <p className="page-description">Based only on {p.username}’s judgments. Profile totals above include previous configurations.</p>
      <div className="filter-row profile-views">
        <Select label="Ranking" value={view} onChange={setView} options={views.map(([label,q]) => [q,label])} />
        <label className="check-setting"><input type="checkbox" checked={archive} onChange={e => setArchive(e.target.checked)} />Show previous configurations</label>
      </div>
      {rank.loading ? <Loading /> : rank.error ? <ErrorState message={rank.error} retry={rank.reload} /> : rank.data && <RankingTable rows={rank.data.rows} />}
      <p className="caption">Sparse results stay visible with wider intervals and a low confidence flag.</p>
    </section>
  </div>;
}
