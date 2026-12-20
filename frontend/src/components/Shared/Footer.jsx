import Brand from './Brand';
import React from 'react';
import { Link } from 'react-router-dom';
import { FiArrowUpRight, FiMail } from 'react-icons/fi';
import { FaGithub, FaInstagram, FaLinkedin } from 'react-icons/fa6';
import './Footer.css';

const repository = 'https://github.com/amankr421/disha-cleanup-verification-system';
const profiles = [
  ['GitHub', FaGithub, 'https://github.com/amankr421'],
  ['LinkedIn', FaLinkedin, 'https://www.linkedin.com/in/aman-kumar-216bbb255/'],
  ['Instagram', FaInstagram, 'https://www.instagram.com/mr_aman421/'],
  ['Email', FiMail, 'mailto:aman06052004@gmail.com'],
];

export default function Footer() {
  return (
    <footer className="disha-end">
      <div className="end-wrap">
        <div className="end-links">
          <div className="end-brand">
            <Link className="end-logo" to="/"><Brand dark size={40} /></Link>
            <p>Report local waste, organise cleanups and share the difference through before and after photos.</p>
            <a className="end-repo" href={repository} target="_blank" rel="noopener noreferrer">
              <FaGithub aria-hidden="true" /> DISHA repository <FiArrowUpRight aria-hidden="true" />
            </a>
          </div>
          <nav aria-label="Explore DISHA">
            <h3>Explore</h3>
            <Link to="/issues">Browse issues</Link>
            <Link to="/communities">Communities</Link>
            <Link to="/leaderboard">Leaderboard</Link>
            <a href="/#faq">FAQs</a>
          </nav>
          <nav aria-label="Participate">
            <h3>Participate</h3>
            <Link to="/report">Report an issue</Link>
            <Link to="/communities/new">Start a community</Link>
            <Link to="/dashboard">My dashboard</Link>
            <Link to="/ngo">NGO dashboard</Link>
          </nav>
          <div className="end-developer">
            <p>Developed &amp; Maintained by <strong>Aman Kumar</strong></p>
            <div className="end-social">
              {profiles.map(([label, Icon, href]) => (
                <a key={label} href={href} aria-label={label + ' — Aman Kumar'} title={label}
                  target={href.startsWith('https:') ? '_blank' : undefined} rel="noopener noreferrer">
                  <Icon aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>
        </div>
        <div className="end-line">
          <span>© {new Date().getFullYear()} DISHA</span>
          <a href={repository + '#credits'} target="_blank" rel="noopener noreferrer">
            Original academic project team <FiArrowUpRight aria-hidden="true" />
          </a>
          <Link to="/admin-login">Admin sign in</Link>
        </div>
      </div>
    </footer>
  );
}
