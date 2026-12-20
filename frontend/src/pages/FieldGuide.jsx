import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FiArrowLeft, FiArrowRight, FiArrowUpRight, FiCamera, FiCheckCircle, FiChevronsLeft,
  FiChevronsRight, FiCpu, FiImage, FiMapPin, FiPlus, FiShield, FiUsers, FiWind,
} from 'react-icons/fi';
import api from '../utils/api';
import './FieldGuide.css';

// Public report permalinks only. Never embed photo URLs or display unverified fallback examples.
const features = [
  ['69eba0ee5bd859b2f490cc52', 'Along the shoreline'],
  ['6a09afe15393f8a3690e97dc', 'On the riverbank'],
  ['69e3586ff7aadf01e29bb632', 'Beneath the trees'],
  ['69ed04ea685ca0d588d0ac2f', 'On the beach'],
];
const roles = [
  [FiMapPin, 'As a citizen', 'Spot litter on your walk? Add a photo and a map pin so others can find the right place.', 'Report an issue', '/report'],
  [FiWind, 'As a volunteer', 'Find an open report, claim the cleanup and take a second photo from the same angle.', 'Find a cleanup', '/issues'],
  [FiUsers, 'As a community', 'Bring neighbours together, organise a cleanup and track the work your group completes.', 'Join a community', '/communities'],
];
const steps = [
  [FiCamera, 'Report', 'A resident shares a photo and location.'],
  [FiWind, 'Clean up', 'A volunteer clears the site and uploads a new photo.'],
  [FiImage, 'Compare', 'DISHA pairs the photos and checks for duplicates.'],
  [FiCpu, 'AI advice', 'When available, Gemma 4 checks for remaining waste and scene changes.'],
  [FiShield, 'Admin review', 'An administrator reviews the evidence and approves or rejects the cleanup.'],
];
const questions = [
  ['What can I report?', 'Report litter, illegal dumping and other environmental issues you can photograph safely. Include a location and a short description to help volunteers find the site.'],
  ['Do I need an account to help?', 'Anyone can browse public reports. Sign in to submit a report, join a community or claim a cleanup.'],
  ['How do I claim a cleanup?', 'Open a report and check its status and tagged communities. If you belong to a tagged group and the task is available, use the claim action before starting work.'],
  ['What makes a useful after photo?', 'Stand where the first photo was taken. Include recognisable landmarks, keep the full area in view and use good light. Upload the new photo to the original report.'],
  ['Can AI approve a cleanup?', 'No. Gemma 4 can flag visible waste or a possible mismatch between photos. It cannot prove the location. If a comparison is uncertain or unavailable, the report still goes to an administrator for a decision.'],
  ['When do I earn cleanup points?', 'Cleanup points are credited after approval. You can review your rewards in your dashboard and see how your score compares on the leaderboard.'],
];

function Action({ to, children }) {
  return <Link className="fg-action" to={to}>{children}<FiArrowRight /></Link>;
}

function Comparison({ entries }) {
  const [index, select] = useState(0);
  const [position, move] = useState(50);
  const [failed, fail] = useState(false);
  const { report, caption } = entries[index];
  const change = (step) => {
    select((index + step + entries.length) % entries.length);
    move(50);
    fail(false);
  };
  return (
    <div className="fg-story">
      <div className="fg-photo" key={report._id} style={{ '--split': position + '%' }}>
        {failed ? <span>Photos unavailable. Open the report for details.</span> : <>
          <img src={report.afterImages.at(-1).url} alt={caption + ' after cleanup'} loading="lazy" decoding="async" onError={() => fail(true)} />
          <img className="fg-before" src={report.beforeImage.url} alt={caption + ' before cleanup'} loading="lazy" decoding="async" onError={() => fail(true)} />
          <span className="fg-tag" hidden={position < 20}>Before</span>
          <span className="fg-tag right" hidden={position > 80}>After</span>
          <input aria-label="Compare before and after photos" type="range" min="0" max="100" value={position}
            aria-valuetext={position + '% before, ' + (100 - position) + '% after'} onChange={e => move(Number(e.target.value))} />
          <div className="fg-handle" aria-hidden="true"><span><FiChevronsLeft /><FiChevronsRight /></span></div>
        </>}
      </div>
      <div className="fg-detail">
        <span className="fg-label">Real cleanup impact</span>
        <div aria-live="polite">
          <h2>{caption}</h2>
          <div className="fg-location"><FiMapPin /> {report.location?.city || 'View location in report'} <span>·</span> <FiCheckCircle /> Verified</div>
        </div>
        <p>Slide across the photographs to see what changed between the original report and the cleanup submission.</p>
        <Action to={'/issues/' + report._id}>View full report</Action>
        {entries.length > 1 && <div className="fg-controls">
          <button type="button" aria-label="Previous cleanup" onClick={() => change(-1)}><FiArrowLeft /></button>
          <button type="button" aria-label="Next cleanup" onClick={() => change(1)}><FiArrowRight /></button>
          <span>0{index + 1} <i /> 0{entries.length}</span>
        </div>}
      </div>
    </div>
  );
}

function Impact() {
  const ref = useRef(null);
  const [result, setResult] = useState();
  useEffect(() => {
    const controller = new AbortController();
    const load = () => api.get('/issues?status=verified&limit=24', { signal: controller.signal })
      .then(({ data }) => setResult(data)).catch(() => { if (!controller.signal.aborted) setResult(null); });
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { observer.disconnect(); load(); }
    }, { rootMargin: '700px' });
    observer.observe(ref.current);
    return () => { observer.disconnect(); controller.abort(); };
  }, []);
  const reports = (result?.data || []).filter(r => r.isPublic && !r.isDeleted && r.status === 'verified');
  const entries = features.map(([id, caption]) => ({ report: reports.find(r => r._id === id), caption }))
    .filter(({ report: r }) => r && [r.beforeImage, r.afterImages?.at(-1)].every(photo =>
      photo?.url?.startsWith('https://res.cloudinary.com/')) && r.beforeImage.url !== r.afterImages.at(-1).url);
  const cities = new Set(reports.map(r => r.location?.city?.trim().toLowerCase()).filter(Boolean));
  const categories = new Set(reports.map(r => r.category).filter(Boolean));
  return (
    <section ref={ref} className="fg-wrap fg-impact" id="impact" aria-label="Real cleanup impact">
      {entries.length ? <Comparison entries={entries} /> : <div className="fg-empty">
        <h2>Verified cleanups</h2>
        <p>{result === undefined ? 'Loading public reports…' : 'Browse the latest public reports for cleanup photos and review decisions.'}</p>
        <Action to="/issues">Explore issues</Action>
      </div>}
      {reports.length > 0 && <div className="fg-metrics">
        <div><h3>Environmental impact</h3><p>{reports.length === result.total ? 'Across verified public reports' : 'Across the latest ' + reports.length + ' verified public reports'}</p></div>
        {[[reports.length, 'Verified cleanups'], [cities.size, 'Cities listed'], [categories.size, 'Issue categories']].map(([n, title]) =>
          <div key={title}><strong>{n}</strong><span>{title}</span></div>)}
      </div>}
    </section>
  );
}

function Spotlight({ groups, leaders }) {
  return (
    <section className="fg-wrap fg-spot" id="spotlight">
      <span className="fg-label">Community spotlight</span>
      <h2>Meet the people behind the work</h2>
      <div className="fg-columns">
        <div><h3>Local communities</h3>
          {groups?.map(g => <Link className="fg-entry" key={g._id} to={'/communities/' + g._id}>
            <span className="fg-monogram">{g.name.slice(0, 1)}</span>
            <div><b>{g.name}</b><small>{g.stats.totalMembers} members · {g.stats.cleanupsCompleted} cleanups</small></div>
            <FiArrowUpRight />
          </Link>)}
          {!groups?.length && <p>{groups ? 'No public groups to show right now.' : 'Loading groups…'}</p>}
          <Action to="/communities">All communities</Action>
        </div>
        <div><h3>Top contributors</h3>
          {leaders?.filter(l => l.entityId?._id).map(({ entityId: u, globalRank, scores }) =>
            <Link className="fg-entry" key={u._id} to={'/profile/' + encodeURIComponent(u.username || u._id)}>
              <span className="fg-rank">{String(globalRank).padStart(2, '0')}</span>
              <b>{u.name}</b><small>{scores.totalScore} pts</small><FiArrowUpRight />
            </Link>)}
          {!leaders?.length && <p>{leaders ? 'No rankings available right now.' : 'Loading rankings…'}</p>}
          <Action to="/leaderboard">Full leaderboard</Action>
        </div>
      </div>
    </section>
  );
}

export default function FieldGuide({ groups, leaders }) {
  const [open, setOpen] = useState(0);
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (['impact', 'contribute', 'spotlight', 'faq'].includes(id)) {
      document.getElementById(id)?.scrollIntoView({ behavior: 'instant' });
    }
  }, []);
  return (
    <div className="field-guide">
      <Impact />
      <section className="fg-roles" id="contribute">
        <div className="fg-wrap">
          <span className="fg-label">Get involved</span>
          <h2>How you can contribute</h2>
          <div className="fg-three">{roles.map(([Icon, title, text, label, to]) =>
            <div key={title}><Icon size={30} /><h3>{title}</h3><p>{text}</p><Action to={to}>{label}</Action></div>)}</div>
        </div>
      </section>
      <section className="fg-flow">
        <div className="fg-wrap">
          <span className="fg-label">AI-powered verification</span>
          <h2>From first photo to final review</h2>
          <ol>{steps.map(([Icon, title, text]) => <li key={title}><Icon size={25}/><h3>{title}</h3><p>{text}</p></li>)}</ol>
          <p className="fg-note"><FiCheckCircle /> If the photos are unclear or AI is unavailable, the report stays in the manual review queue.</p>
        </div>
      </section>
      <Spotlight groups={groups} leaders={leaders} />
      <section className="fg-faq" id="faq">
        <div className="fg-wrap">
          <div><span className="fg-label">Field guide</span><h2>Frequently asked questions</h2>
            <p>From your first report to the final review.</p>
          </div>
          <div>{questions.map(([q, a], i) => <div className="fg-answer" key={q}>
            <h3><button aria-expanded={open === i} aria-controls={'answer-' + i} onClick={() => setOpen(open === i ? -1 : i)}>{q}<FiPlus /></button></h3>
            <div id={'answer-' + i} aria-hidden={open !== i}><div><p>{a}</p></div></div>
          </div>)}</div>
        </div>
      </section>
      <section className="fg-cta">
        <div className="fg-wrap">
          <div><h2>Start on your street.</h2>
            <p>Show your neighbours where help is needed, or join a group already caring for your area.</p>
            <div className="fg-buttons"><Link to="/report"><FiMapPin /> Report an Issue</Link><Link to="/communities"><FiUsers /> Join Community</Link></div>
          </div>
          <img loading="lazy" src="/neighbourhood.svg" alt="" width="760" height="410" />
        </div>
      </section>
    </div>
  );
}
