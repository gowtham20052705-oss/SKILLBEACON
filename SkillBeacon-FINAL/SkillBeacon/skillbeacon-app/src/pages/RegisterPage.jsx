import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { registerUser } from '../services/api';
import SkillPicker from '../components/SkillPicker.jsx';

export default function RegisterPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ usn: '', name: '', email: '', password: '', branch: 'CSE', year: '3', can_teach: [], wants_to_learn: [] });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const update = (field, value) => { setForm((old) => ({ ...old, [field]: value })); setError(''); };

  function nextStep() {
    if (!form.usn.trim() || !form.name.trim() || !form.email.trim() || !form.password) return setError('Complete the required details to continue.');
    if (form.password.length < 6) return setError('Use a password with at least 6 characters.');
    setError(''); setStep(2); window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSubmit(event) {
    event.preventDefault(); setLoading(true); setError('');
    try {
      await registerUser({ ...form, usn: form.usn.trim().toUpperCase(), name: form.name.trim(), email: form.email.trim().toLowerCase(), can_teach: form.can_teach, wants_to_learn: form.wants_to_learn });
      navigate('/login', { state: { registered: true } });
    } catch (err) {
      setError(err.response?.data?.error || 'Could not create account. Check the details and try again.');
    } finally { setLoading(false); }
  }

  return (
    <div className="auth-shell register-shell">
      <aside className="auth-story">
        <Link to="/login" className="brand-lockup"><span className="brand-symbol">S<span>•</span></span><span>skill<span>beacon</span></span></Link>
        <div className="story-content">
          <div className="eyebrow"><span className="eyebrow-dot" /> CAMPUS LEARNING, REIMAGINED</div>
          <h1>Your next<br /><em>aha moment</em><br />is nearby.</h1>
          <p>Meet the people who know what you want to learn—and the people who want to learn what you know.</p>
          <div className="story-metric-row"><div><strong>01</strong><span>Find your zone</span></div><div><strong>02</strong><span>Find your people</span></div><div><strong>03</strong><span>Trade knowledge</span></div></div>
        </div>
        <div className="auth-story-footer">A proximity-first peer-learning network <span>•</span> Built for campus life</div>
      </aside>

      <main className="auth-main">
        <div className="auth-mobile-brand"><Link to="/login" className="brand-lockup"><span className="brand-symbol">S<span>•</span></span><span>skill<span>beacon</span></span></Link></div>
        <div className="auth-form-wrap register-form-wrap">
          <div className="form-topline"><span className="form-kicker">CREATE YOUR PROFILE</span><span className="step-label">STEP {step} OF 2</span></div>
          <div className="step-track"><span className={step === 1 ? 'active' : 'complete'} /><span className={step === 2 ? 'active' : ''} /></div>
          {step === 1 ? <>
            <h2>Join your campus network.</h2><p className="form-intro">Set up your profile first. Your skills can be updated any time.</p>
            <form onSubmit={(e) => { e.preventDefault(); nextStep(); }} className="auth-form">
              <div className="field-grid two-up">
                <label className="field"><span>University seat number</span><input value={form.usn} onChange={(e) => update('usn', e.target.value)} placeholder="1XX23CS001" autoCapitalize="characters" required /></label>
                <label className="field"><span>Full name</span><input value={form.name} onChange={(e) => update('name', e.target.value)} placeholder="What should we call you?" required /></label>
              </div>
              <label className="field"><span>College email</span><input type="email" value={form.email} onChange={(e) => update('email', e.target.value)} placeholder="you@college.edu" required /></label>
              <label className="field"><span>Password</span><input type="password" value={form.password} onChange={(e) => update('password', e.target.value)} minLength={6} placeholder="At least 6 characters" required /></label>
              <div className="field-grid two-up">
                <label className="field"><span>Department</span><select value={form.branch} onChange={(e) => update('branch', e.target.value)}><option>CSE</option><option>ISE</option><option>ECE</option><option>EEE</option><option>ME</option><option>CIVIL</option><option>AIML</option><option>Other</option></select></label>
                <label className="field"><span>Current year</span><select value={form.year} onChange={(e) => update('year', e.target.value)}><option value="1">1st year</option><option value="2">2nd year</option><option value="3">3rd year</option><option value="4">4th year</option><option value="5">5th year</option><option value="6">Other</option></select></label>
              </div>
              {error && <div className="inline-error" role="alert">{error}</div>}
              <button className="button-primary full-width" type="submit">Build my skill profile <span>→</span></button>
            </form>
          </> : <>
            <button className="back-link" type="button" onClick={() => setStep(1)}>← Back to account details</button>
            <h2>Make your profile <em>you.</em></h2><p className="form-intro">Choose as many skills as you like. Nothing is locked in—you can edit this later.</p>
            <form onSubmit={handleSubmit} className="auth-form skill-onboarding-form">
              <SkillPicker title="I CAN TEACH" subtitle="Things you feel comfortable helping someone with." tone="teach" value={form.can_teach} onChange={(value) => update('can_teach', value)} />
              <SkillPicker title="I WANT TO LEARN" subtitle="Anything you are curious enough to explore." tone="learn" value={form.wants_to_learn} onChange={(value) => update('wants_to_learn', value)} />
              {error && <div className="inline-error" role="alert">{error}</div>}
              <button className="button-primary full-width" type="submit" disabled={loading}>{loading ? 'Creating your account…' : 'Create my account'} <span>→</span></button>
              <p className="fine-print">You can create an account with no skills selected and add them later from your profile.</p>
            </form>
          </>}
          <div className="auth-switch">Already part of the network? <Link to="/login">Sign in</Link></div>
        </div>
      </main>
    </div>
  );
}
