import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FiActivity, FiArrowRight, FiArrowUpRight, FiAward, FiBarChart2, FiCamera, FiCheckCircle,
  FiChevronLeft, FiChevronRight, FiCpu, FiHeart, FiMessageCircle, FiShield, FiUsers,
} from 'react-icons/fi';
import './Platform.css';

const tools = [
  [FiCamera, 'Photo-based reporting', 'Capture the scene', 'Add a photo, a map pin and a short description so volunteers can find the spot and see what needs attention.', '/report', 'Report an issue'],
  [FiCpu, 'AI-assisted verification', 'Compare the evidence', 'Gemma 4 can flag visible waste and differences between photos. Its advice helps an administrator decide. Uncertain results go to manual review.', '/issues', 'Browse reports'],
  [FiUsers, 'Community response', 'Bring a group together', 'Tag a local group when you report a site. Eligible members can claim the work and share a photo when the cleanup is complete.', '/communities', 'Explore communities'],
  [FiAward, 'Points and badges', 'Recognise the effort', 'Earn cleanup points after approval. Follow your progress, collect badges and see how your contributions add up on the leaderboard.', '/leaderboard', 'See the leaderboard'],
  [FiShield, 'Admin and NGO review', 'Keep decisions accountable', 'NGOs can monitor local issues and verified outcomes. Platform administrators review the photos and make the final approval or rejection decision.', '/issues', 'Browse issues'],
  [FiBarChart2, 'Impact dashboard', 'See your progress', 'Your dashboard brings your reports, completed cleanups, points and notifications together. Return to a task or check its review status.', '/dashboard', 'Open my dashboard'],
];

function ProfilePreview({ leaders }) {
  const people = leaders?.map(row => row.entityId).filter(person => person?._id && person.name) || [];
  const [index, select] = useState(0);
  const person = people[index % people.length];
  const path = person && '/profile/' + encodeURIComponent(person.username || person._id);
  const change = delta => select(current => (current + delta + people.length) % people.length);
  return (
    <div className="network-preview">
      <div className="network-cover" />
      {person ? <>
        <div className="network-person" aria-live="polite">
          <div className="network-initial" aria-hidden="true">
            {person.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('')}
          </div>
          <h3>{person.name}</h3>
          {person.username && <p>@{person.username}</p>}
          <dl>
            {[[person.stats?.issuesReported, 'Reports'], [person.stats?.cleanupsDone, 'Cleanups'], [person.stats?.totalPoints, 'Points']]
              .filter(([value]) => Number.isFinite(value)).map(([value, label]) =>
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </div>
        <div className="network-links">
          <Link to={path}>View public profile <FiArrowUpRight /></Link>
          {people.length > 1 && <div>
            <button type="button" onClick={() => change(-1)} aria-label="Previous profile"><FiChevronLeft /></button>
            <button type="button" onClick={() => change(1)} aria-label="Next profile"><FiChevronRight /></button>
          </div>}
        </div>
      </> : <div className="network-links"><Link to="/leaderboard">Explore contributors <FiArrowRight /></Link></div>}
    </div>
  );
}

function PlatformTools() {
  const [selected, choose] = useState(0);
  const [Icon, label, heading, copy, path, action] = tools[selected];
  return (
    <section className="tools-section" aria-labelledby="tools-title">
      <div className="platform-width">
        <span className="platform-label">Platform features</span>
        <h2 id="tools-title">Tools for every stage of a cleanup</h2>
        <div className="tools-grid">
          <div className="tools-list" role="group" aria-label="Explore platform features">
            {tools.map(([Symbol, name], i) => <button type="button" key={name}
              aria-pressed={i === selected} aria-controls="feature-story" onClick={() => choose(i)}>
              <Symbol /><span>{name}</span><FiArrowRight />
            </button>)}
          </div>
          <div id="feature-story" aria-live="polite">
            <div key={label} className="tools-story">
              <div className="tools-picture" aria-hidden="true">
                <div className="tools-focus"><Icon /></div>
              </div>
              <div className="tools-text">
                <h3>{heading}</h3><p>{copy}</p>
                <Link to={path}>{action} <FiArrowRight /></Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Platform({ leaders }) {
  return (
    <div className="platform">
      <section className="platform-width network" aria-labelledby="network-title">
        <div className="network-copy">
          <span className="platform-label">The DISHA community</span>
          <h2 id="network-title">Connect. Contribute.<br /><em>Create impact.</em></h2>
          <ul>
            <li><FiActivity /><p><strong>Follow local contributors.</strong> Open a public profile and explore reports and cleanups in the activity feed.</p></li>
            <li><FiMessageCircle /><p><strong>Bring attention to a site.</strong> Like a report or add a comment with details that could help the next volunteer.</p></li>
            <li><FiCheckCircle /><p><strong>See how decisions are made.</strong> Check the review outcome on a report. AI offers advice and an administrator makes the final call.</p></li>
          </ul>
          <div className="network-actions">
            <Link to="/profile">My profile <FiArrowRight /></Link>
            <Link to="/issues">Explore issues <FiArrowUpRight /></Link>
          </div>
        </div>
        <div className="network-scene">
          <svg aria-hidden="true" viewBox="0 0 540 440" preserveAspectRatio="none">
            <path d="M-5 285C115 412 208 440 405 378S573 98 422 44S83 76 31 160 18 280 95 319" />
          </svg>
          <ProfilePreview leaders={leaders} />
          <div className="network-heart" aria-hidden="true"><FiHeart /></div>
          <div className="network-chat" aria-hidden="true"><FiMessageCircle /></div>
        </div>
      </section>
      <PlatformTools />
    </div>
  );
}
