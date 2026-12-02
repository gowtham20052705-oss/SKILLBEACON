import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { loginUser } from '../services/api';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [usn, setUsn] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault(); setError(''); setLoading(true);
    try {
      const response = await loginUser({ usn: usn.trim().toUpperCase(), password });
      const { token, user } = response.data;
      localStorage.setItem('skillbeacon_token', token);
      localStorage.setItem('skillbeacon_user', JSON.stringify(user));
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || 'Sign-in failed. Check your seat number and password.');
    } finally { setLoading(false); }
  }

  return (
    <div className="auth-shell">
      <aside className="auth-story">
        <Link to="/login" className="brand-lockup"><span className="brand-symbol">S<span>•</span></span><span>skill<span>beacon</span></span></Link>
        <div className="story-content">
          <div className="eyebrow"><span className="eyebrow-dot" /> LEARN BETTER, TOGETHER</div>
          <h1>Good people.<br /><em>Shared skills.</em><br />Real proximity.</h1>
          <p>SkillBeacon helps students turn the people around them into their next learning opportunity.</p>
          <div className="story-preview">
            <div className="preview-orbit"><span className="orbit-dot orbit-a" /><span className="orbit-dot orbit-b" /><span className="orbit-dot orbit-c" /><div className="orbit-core">S<span>•</span></div></div>
            <div className="preview-copy"><span className="preview-status"><i /> LIVE ZONE DISCOVERY</span><strong>Knowledge is closer<br />than you think.</strong><small>Library · Labs · Cafeteria</small></div>
          </div>
        </div>
        <div className="auth-story-footer">A proximity-first peer-learning network <span>•</span> Built for campus life</div>
      </aside>
      <main className="auth-main">
        <div className="auth-mobile-brand"><Link to="/login" className="brand-lockup"><span className="brand-symbol">S<span>•</span></span><span>skill<span>beacon</span></span></Link></div>
        <div className="auth-form-wrap login-form-wrap">
          <div className="form-topline"><span className="form-kicker">YOUR CAMPUS, CONNECTED</span><span className="secure-label"><span>✓</span> Student access</span></div>
          <h2>Welcome back.</h2><p className="form-intro">Sign in to discover who is around and what you can learn from each other.</p>
          {location.state?.registered && <div className="success-banner"><span>✓</span> Account created. Sign in to continue.</div>}
          <form onSubmit={handleSubmit} className="auth-form">
            <label className="field"><span>University seat number</span><input value={usn} onChange={(e) => { setUsn(e.target.value); setError(''); }} placeholder="Enter your USN" autoCapitalize="characters" autoComplete="username" required /></label>
            <label className="field"><span>Password</span><input type="password" value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} placeholder="Enter your password" autoComplete="current-password" required /></label>
            {error && <div className="inline-error" role="alert">{error}</div>}
            <button className="button-primary full-width" type="submit" disabled={loading}>{loading ? 'Signing you in…' : 'Sign in to SkillBeacon'} <span>→</span></button>
          </form>
          <div className="auth-switch">New to SkillBeacon? <Link to="/register">Create an account <span>↗</span></Link></div>
          <div className="privacy-note"><span className="lock-mark">⌑</span><span><strong>Your profile, your choice.</strong><small>Only the skills you choose to share power your matches.</small></span></div>
        </div>
      </main>
    </div>
  );
}
