import { Link } from 'react-router-dom';
import NextRun from '../NextRun';
import { adminLink, SectionHead } from './ui';

export default function NextRunSection() {
  return <section>
    <SectionHead title="Run the benchmark" description="The local runner uses your signed-in Codex and Claude Code sessions. It skips answers already recorded or in progress." />
    <h3>Automatic runs</h3>
    <p className="page-description">Set PARLIBENCH_USER and PARLIBENCH_PIN in your terminal. The runner defaults to your local database.</p>
    {location.hostname === 'benchmarks.dwng.dev' && <p className="page-description">To record runs here, set <code style={{ overflowWrap: 'anywhere' }}>export PARLIBENCH_API=https://parlibench-api.danielruoqiao.workers.dev/debate/api</code></p>}
    <div className="notice"><code>dacq run -- npm run bench -- --run</code></div>
    <p className="page-description">With no base models registered, this starts the default pair. Omit <code>dacq run --</code> if the queue is unavailable. Add <code>--limit 2</code> for a short run. Follow progress in <Link to={adminLink('runs')}>Run history</Link>.</p>
    <details className="methodology"><summary>Use Parli Stack</summary>
      <p className="page-description">Add <code>--writers prep-settings.json</code> to use the dashboard’s GPT and Claude writers. Add <code>--parli fixture.json</code> to copy a motion. Only model IDs and motions are shared. Preview without <code>--run</code> first.</p>
    </details>
    <details className="methodology"><summary>Start or finish a run manually</summary><NextRun /></details>
  </section>;
}
