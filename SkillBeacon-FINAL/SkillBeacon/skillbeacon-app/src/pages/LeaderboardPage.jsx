import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getLeaderboard } from '../services/api';

export default function LeaderboardPage() {
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const response = await getLeaderboard();
        if (!mounted) return;
        setUsers([...(response.data.users || [])].sort((a, b) => (b.skill_coins || 0) - (a.skill_coins || 0)));
      } catch (err) {
        if (mounted) setError(err.response?.data?.error || 'Could not load the leaderboard.');
      } finally { if (mounted) setLoading(false); }
    }
    load();
    return () => { mounted = false; };
  }, []);

  return (
    <div className="leaderboard-page-modern">
      <header className="topbar-modern"><button className="button-secondary" type="button" onClick={() => navigate('/dashboard')}>← Back to workspace</button><div className="topbar-actions"><span className="system-status online"><i /> Student community</span></div></header>
      <main className="leaderboard-main">
        <div className="leaderboard-header"><div><div className="section-kicker">THE KNOWLEDGE COMMUNITY</div><h1>Campus skill leaders.</h1><p>Students who keep the learning loop moving forward.</p></div><button className="button-secondary" type="button" onClick={() => navigate('/dashboard')}>Find a learning partner <span>→</span></button></div>
        <div className="leader-list-modern">
          {loading ? <div className="leaderboard-empty">Loading the campus community…</div> : error ? <div className="leaderboard-empty">{error}</div> : users.length === 0 ? <div className="leaderboard-empty">No student profiles yet. Be the first to join the network.</div> : users.map((user, index) => (
            <article className="leader-row-modern" key={user.usn || user._id || index}>
              <div className="leader-rank">{String(index + 1).padStart(2, '0')}</div>
              <div className="leader-avatar">{(user.name || '?').slice(0, 1).toUpperCase()}</div>
              <div className="leader-details"><strong>{user.name || 'Campus student'}</strong><small>{user.branch || 'Student'}{user.year ? ` · Year ${user.year}` : ''}{user.usn ? ` · ${user.usn}` : ''}</small><p>{(user.can_teach || []).slice(0, 5).join('  ·  ') || 'Ready to share something new'}</p></div>
              <div className="leader-stats-modern"><strong>✧ {user.skill_coins || 0}</strong><small>{user.total_sessions || 0} learning sessions</small><small>★ {Number(user.rating || 0).toFixed(1)} rating</small></div>
            </article>
          ))}
        </div>
        <p className="ble-note">Prototype note: SkillCoins and session counts are community signals. Verified session completion and peer reviews are planned for the next phase.</p>
      </main>
    </div>
  );
}
