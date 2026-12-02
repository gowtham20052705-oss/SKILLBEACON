import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getProfile, getZones, getZoneMatches, updateProfile, enterZoneApi, leaveZoneApi } from '../services/api';
import { getSocket, identifyUser, enterZone, leaveZone, requestMatches, disconnectSocket } from '../services/socket';
import SkillPicker from '../components/SkillPicker.jsx';

const ZONES = {
  LIBRARY_ZONE: { name: 'Library', short: 'Quiet focus, shared knowledge', symbol: '◫', description: 'Study sessions and focused peer help', color: 'violet', beacon: 'SkillBeacon-Library' },
  LAB_ZONE: { name: 'Computer lab', short: 'Build something together', symbol: '⌘', description: 'Code, projects, debugging and tools', color: 'blue', beacon: 'SkillBeacon-Lab' },
  CANTEEN_ZONE: { name: 'Cafeteria', short: 'Casual conversations, new ideas', symbol: '☼', description: 'Quick questions and informal learning', color: 'orange', beacon: 'SkillBeacon-Canteen' },
};
const SERVICE_UUID = '8c6f0001-8b7a-4c6d-9e1a-5b2d7f0a0001';
const CHARACTERISTIC_UUID = '8c6f0002-8b7a-4c6d-9e1a-5b2d7f0a0002';

const FALLBACK_MATCHES = [
  { usn: 'DEMO-001', name: 'Aarav Mehta', branch: 'CSE', year: 3, match_type: 'MUTUAL', matched_skills: ['React', 'UI/UX design'], they_can_teach: ['React', 'Figma', 'JavaScript'], they_want_to_learn: ['UI/UX design', 'Photography'], rating: 4.8, demo: true },
  { usn: 'DEMO-002', name: 'Diya Rao', branch: 'ISE', year: 2, match_type: 'TEACH', matched_skills: ['Python', 'Data analysis'], they_can_teach: ['Python', 'Data analysis', 'Excel'], they_want_to_learn: ['Machine learning'], rating: 4.7, demo: true },
  { usn: 'DEMO-003', name: 'Kabir Nair', branch: 'ECE', year: 3, match_type: 'LEARN', matched_skills: ['Arduino', 'C++'], they_can_teach: ['Arduino', 'Robotics'], they_want_to_learn: ['C++', 'Computer networks'], rating: 4.9, demo: true },
];

function normalizeSkills(skills) {
  if (Array.isArray(skills)) return [...new Map(skills.map((s) => [String(s).trim().toLowerCase(), String(s).trim()]).filter(([key, value]) => key && value)).values()];
  if (typeof skills === 'string') return normalizeSkills(skills.split(','));
  return [];
}

function greetingForNow() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function friendlyError(error, fallback) {
  return error?.response?.data?.error || error?.message || fallback;
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [zones, setZones] = useState([]);
  const [currentZone, setCurrentZone] = useState(null);
  const [matches, setMatches] = useState([]);
  const [connected, setConnected] = useState(false);
  const [notification, setNotification] = useState('');
  const [loading, setLoading] = useState(true);
  const [bleStatus, setBleStatus] = useState('Ready to connect to a powered ESP32 beacon.');
  const [profileEditing, setProfileEditing] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileForm, setProfileForm] = useState({ name: '', branch: 'CSE', year: '3', can_teach: [], wants_to_learn: [] });
  const [showDemo, setShowDemo] = useState(false);
  const [showingMore, setShowingMore] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState(typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported');
  const beaconDeviceRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message) => {
    setNotification(message);
    // If the browser tab is hidden and the user already granted permission, mirror live events to a browser notification.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('SkillBeacon', { body: message }); } catch { /* The in-app toast remains the fallback. */ }
    }
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setNotification(''), 4200);
  }, []);

  const syncUser = useCallback((nextUser) => {
    const safe = { ...nextUser, can_teach: normalizeSkills(nextUser?.can_teach), wants_to_learn: normalizeSkills(nextUser?.wants_to_learn) };
    setUser(safe);
    localStorage.setItem('skillbeacon_user', JSON.stringify(safe));
    return safe;
  }, []);

  useEffect(() => {
    let mounted = true;
    const socket = getSocket();
    const onConnect = () => {
      if (!mounted) return;
      setConnected(true);
      try {
        const saved = JSON.parse(localStorage.getItem('skillbeacon_user') || 'null');
        if (saved?.usn) identifyUser(saved.usn);
      } catch { /* Ignore malformed local cache; server profile is the source of truth. */ }
    };
    const onDisconnect = () => mounted && setConnected(false);
    const onZone = (data) => {
      if (!mounted) return;
      setCurrentZone(data?.zone || null);
      showToast(`Zone detected · ${ZONES[data?.zone]?.name || 'Campus zone'}`);
    };
    const onMatches = (data) => {
      if (!mounted) return;
      const incoming = Array.isArray(data?.matches) ? data.matches : [];
      setMatches(incoming);
      if (incoming.length) showToast(`${incoming.length} learning ${incoming.length === 1 ? 'partner' : 'partners'} found nearby`);
    };
    const onNewMatch = (data) => {
      if (!mounted) return;
      if (data?.match) setMatches((old) => [data.match, ...old.filter((item) => item.usn !== data.match.usn)]);
      showToast(data?.message || 'A new learning partner is nearby');
    };
    const onSocketError = (data) => mounted && showToast(data?.message || 'Live connection issue. Try reconnecting.');
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('zone_confirmed', onZone);
    socket.on('matches_found', onMatches);
    socket.on('new_match_arrived', onNewMatch);
    socket.on('socket_error', onSocketError);

    async function load() {
      try {
        const [profileResponse, zonesResponse] = await Promise.all([getProfile(), getZones()]);
        if (!mounted) return;
        const currentUser = syncUser(profileResponse.data.user);
        setZones(zonesResponse.data.zones || []);
        if (socket.connected) { setConnected(true); if (currentUser?.usn) identifyUser(currentUser.usn); }
        // Do not restore current_zone from the database: live zone presence is in-memory and may be stale after a reload/server restart.
      } catch (error) {
        if (error.response?.status === 401) {
          localStorage.removeItem('skillbeacon_token'); localStorage.removeItem('skillbeacon_user'); navigate('/login');
        } else showToast(friendlyError(error, 'Could not load your profile. Check that the backend is running.'));
      } finally { if (mounted) setLoading(false); }
    }
    load();
    return () => {
      mounted = false;
      socket.off('connect', onConnect); socket.off('disconnect', onDisconnect); socket.off('zone_confirmed', onZone); socket.off('matches_found', onMatches); socket.off('new_match_arrived', onNewMatch); socket.off('socket_error', onSocketError);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [navigate, showToast, syncUser]);

  const profileCompleteness = useMemo(() => {
    if (!user) return 0;
    const pieces = [Boolean(user.name), Boolean(user.branch), normalizeSkills(user.can_teach).length > 0, normalizeSkills(user.wants_to_learn).length > 0];
    return Math.round(pieces.filter(Boolean).length / pieces.length * 100);
  }, [user]);

  async function handleEnterZone(zone) {
    if (!user) return;
    setMatches([]); setShowDemo(false); setCurrentZone(zone);
    if (connected) {
      enterZone(zone);
    } else {
      try {
        const entered = await enterZoneApi(user.usn, zone);
        setMatches(entered.data.matches || []);
      } catch (error) {
        showToast(friendlyError(error, 'Could not enter this zone. Check that the backend is running.'));
      }
    }
    // REST fallback validates presence on the server and returns current matches too.
    window.setTimeout(async () => {
      try {
        const response = await getZoneMatches(zone, user.usn);
        setMatches(response.data.matches || []);
      } catch (error) {
        // The initial REST read may race the Socket.IO zone event. Retry once after the server has processed it.
        window.setTimeout(async () => {
          try { const response = await getZoneMatches(zone, user.usn); setMatches(response.data.matches || []); }
          catch { console.info('Waiting for another student to arrive in this zone.'); }
        }, 900);
      }
    }, 450);
    showToast(`${ZONES[zone]?.name || 'Campus zone'} selected. Looking for compatible students…`);
  }

  async function connectPhysicalBeacon() {
    if (!navigator.bluetooth) {
      const message = 'Web Bluetooth is not available here. Use Chrome or Edge on a supported device, or choose a zone manually for the demo.';
      setBleStatus(message); showToast(message); return;
    }
    try {
      setBleStatus('Choose a powered SkillBeacon device in the browser Bluetooth prompt…');
      const device = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'SkillBeacon-' }], optionalServices: [SERVICE_UUID] });
      if (!device.gatt) throw new Error('The selected device does not support a GATT connection. Check that the SkillBeacon firmware is uploaded.');
      setBleStatus(`Connecting to ${device.name || 'SkillBeacon'}…`);
      const gatt = await device.gatt.connect();
      const service = await gatt.getPrimaryService(SERVICE_UUID);
      const characteristic = await service.getCharacteristic(CHARACTERISTIC_UUID);
      const value = await characteristic.readValue();
      const zone = new TextDecoder().decode(value).trim();
      if (!ZONES[zone]) throw new Error(`Unknown zone value “${zone}”. Upload the correct firmware to that ESP32.`);
      const previous = beaconDeviceRef.current;
      if (previous?.gatt?.connected && previous.id !== device.id) previous.gatt.disconnect();
      beaconDeviceRef.current = device;
      device.addEventListener('gattserverdisconnected', () => setBleStatus(`${device.name || 'Beacon'} disconnected. The board may still be advertising; reconnect from the button when needed.`), { once: true });
      await handleEnterZone(zone);
      setBleStatus(`Physical beacon verified · ${ZONES[zone].name}. ESP32 is connected wirelessly over Bluetooth.`);
      showToast(`Physical beacon verified · ${ZONES[zone].name}`);
    } catch (error) {
      const message = error?.name === 'NotFoundError' ? 'No beacon selected. Make sure a board is powered and try again.' : friendlyError(error, 'Could not connect to the beacon.');
      setBleStatus(message); showToast(`Bluetooth · ${message}`);
    }
  }

  async function handleLeaveZone() {
    if (connected) leaveZone();
    else if (user?.usn) {
      try { await leaveZoneApi(user.usn); }
      catch (error) { showToast(friendlyError(error, 'Zone exit could not be synced.')); }
    }
    const device = beaconDeviceRef.current;
    if (device?.gatt?.connected) device.gatt.disconnect();
    beaconDeviceRef.current = null;
    setCurrentZone(null); setMatches([]); setShowDemo(false);
    setBleStatus('Ready to connect to a powered ESP32 beacon.');
    showToast('You left the current zone.');
  }

  async function refreshMatches() {
    if (!currentZone || !user) return;
    if (connected) requestMatches(currentZone);
    try {
      const response = await getZoneMatches(currentZone, user.usn);
      setMatches(response.data.matches || []); setShowDemo(false);
    } catch (error) { showToast(friendlyError(error, 'Could not refresh matches. Make sure you are still in this zone.')); }
  }

  async function openEditor() {
    setProfileError('');
    setProfileForm({ name: user?.name || '', branch: user?.branch || 'CSE', year: String(user?.year || 3), can_teach: normalizeSkills(user?.can_teach), wants_to_learn: normalizeSkills(user?.wants_to_learn) });
    setProfileEditing(true);
  }

  async function saveProfile(event) {
    event.preventDefault(); setProfileSaving(true); setProfileError('');
    try {
      const response = await updateProfile({ ...profileForm, name: profileForm.name.trim(), can_teach: normalizeSkills(profileForm.can_teach), wants_to_learn: normalizeSkills(profileForm.wants_to_learn) });
      syncUser(response.data.user || { ...user, ...profileForm });
      setProfileEditing(false); showToast('Profile saved. Your matching preferences are up to date.');
      if (currentZone) window.setTimeout(refreshMatches, 250);
    } catch (error) { setProfileError(friendlyError(error, 'Could not save the profile. Check your connection and retry.')); }
    finally { setProfileSaving(false); }
  }

  async function enableNotifications() {
    if (!('Notification' in window)) { showToast('This browser does not support desktop notifications.'); return; }
    try {
      const permission = await Notification.requestPermission(); setNotificationPermission(permission);
      if (permission === 'granted') { new Notification('SkillBeacon notifications enabled', { body: 'Live alerts may appear while the browser keeps this page running.' }); showToast('Browser notifications enabled. Browser/OS background limits still apply.'); }
      else showToast('Notifications were not enabled. You can still use the live dashboard.');
    } catch { showToast('This browser did not allow notifications.'); }
  }

  function toggleDemoPreview() {
    if (showDemo) {
      setShowDemo(false);
      setMatches([]);
      if (currentZone) window.setTimeout(refreshMatches, 0);
      return;
    }
    setMatches(FALLBACK_MATCHES);
    setShowDemo(true);
    showToast('Demo preview enabled. These sample profiles are simulated, not database users.');
  }

  function logout() {
    try { leaveZone(); } catch { /* Session cleanup is best effort. */ }
    if (beaconDeviceRef.current?.gatt?.connected) beaconDeviceRef.current.gatt.disconnect();
    disconnectSocket(); localStorage.removeItem('skillbeacon_token'); localStorage.removeItem('skillbeacon_user'); navigate('/login');
  }

  if (loading) return <div className="loading-screen"><div className="loading-brand"><span className="brand-symbol">S<span>•</span></span><span>skill<span>beacon</span></span></div><div className="loader-line" /><p>Connecting your campus network…</p></div>;

  const displayMatches = showDemo ? FALLBACK_MATCHES : matches;
  const allSkillCount = normalizeSkills(user?.can_teach).length + normalizeSkills(user?.wants_to_learn).length;

  return (
    <div className="app-shell">
      {notification && <div className="toast-message" role="status"><span className="toast-mark">✦</span>{notification}<button type="button" onClick={() => setNotification('')} aria-label="Dismiss notification">×</button></div>}
      <aside className="sidebar">
        <Link to="/dashboard" className="brand-lockup"><span className="brand-symbol">S<span>•</span></span><span>skill<span>beacon</span></span></Link>
        <div className="sidebar-caption">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <button className="side-link active" type="button"><span className="nav-icon">▦</span> Overview <span className="side-active-dot" /></button>
          <button className="side-link" type="button" onClick={() => { if (!currentZone) showToast('Connect to a zone to see nearby matches.'); else document.getElementById('nearby-matches')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}><span className="nav-icon">⌁</span> Nearby matches {currentZone && <span className="nav-count">{matches.length}</span>}</button>
          <button className="side-link" type="button" onClick={() => document.getElementById('campus-zones')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><span className="nav-icon">◎</span> Campus zones</button>
          <button className="side-link" type="button" onClick={() => navigate('/leaderboard')}><span className="nav-icon">↗</span> Skill leaderboard</button>
        </nav>
        <div className="sidebar-caption sidebar-caption-spaced">YOUR PROFILE</div>
        <button className="side-link" type="button" onClick={openEditor}><span className="nav-icon">◉</span> Skills & interests</button>
        <div className="sidebar-spacer" />
        <div className="sidebar-help"><div className="help-icon">✳</div><strong>Learning is better together.</strong><p>Meet someone nearby. Teach one thing. Learn one thing.</p><button type="button" onClick={() => showToast('Tip: choose a live zone, then refresh matches after the other student enters the same zone.')}>How it works <span>→</span></button></div>
        <div className="sidebar-profile"><div className="avatar-circle">{(user?.name || '?').slice(0, 1).toUpperCase()}</div><div className="sidebar-profile-copy"><strong>{user?.name || 'Student'}</strong><small>{user?.usn || 'Campus member'}</small></div><button type="button" className="more-button" onClick={logout} title="Sign out" aria-label="Sign out">↗</button></div>
      </aside>

      <main className="main-stage">
        <header className="topbar-modern"><div className="breadcrumb"><span>Workspace</span><span>/</span><strong>Overview</strong></div><div className="topbar-actions"><span className={`system-status ${connected ? 'online' : ''}`}><i />{connected ? 'Live sync connected' : 'Connecting to live sync'}</span><button type="button" className="icon-button" onClick={enableNotifications} title="Enable browser notifications" aria-label="Enable browser notifications">♧{notificationPermission === 'granted' && <b />}</button><button className="topbar-avatar" type="button" onClick={openEditor} title="Edit profile">{(user?.name || '?').slice(0, 1).toUpperCase()}</button></div></header>

        <div className="page-content">
          <section className="welcome-row"><div><div className="eyebrow small-eyebrow"><span className="eyebrow-dot" /> YOUR CAMPUS, IN SYNC</div><h1>{greetingForNow()}, <em>{(user?.name || 'student').split(' ')[0]}.</em></h1><p>Discover a skill you need. Share one you know. Start with who's nearby.</p></div><button className="button-secondary profile-edit-button" onClick={openEditor} type="button"><span>✎</span> Edit profile</button></section>

          <section className="hero-panel">
            <div className="hero-copy"><div className="hero-pill"><span className="pulse-dot" /> PROXIMITY-BASED LEARNING</div><h2>Your next study<br />partner is <em>closer.</em></h2><p>When students share a campus zone, SkillBeacon finds the skills that connect them—without endless searching.</p><div className="hero-cta-row"><button type="button" className="button-light" onClick={connectPhysicalBeacon}><span className="bluetooth-glyph">ᛒ</span> Connect a physical beacon <span>→</span></button><span className="hero-hint">ESP32 · Bluetooth LE</span></div></div>
            <div className="hero-visual" aria-hidden="true"><div className="radar-ring ring-one" /><div className="radar-ring ring-two" /><div className="radar-ring ring-three" /><div className="radar-center"><span>S</span><i>•</i></div><div className="radar-node node-one"><span>✦</span></div><div className="radar-node node-two"><span>⌘</span></div><div className="radar-node node-three"><span>◉</span></div><div className="radar-label radar-label-one">Skills align</div><div className="radar-label radar-label-two">People nearby</div></div>
            <div className="hero-bottomline"><span><i className={connected ? 'status-green' : ''} /> {connected ? 'Realtime service connected' : 'Connecting to realtime service'}</span><span>DESIGNED FOR CAMPUS ZONES</span></div>
          </section>
          <div className="ble-status-strip" role="status"><span className="ble-status-mark">ᛒ</span><div><strong>BLUETOOTH STATUS</strong><p>{bleStatus}</p></div><button type="button" onClick={connectPhysicalBeacon}>Connect / retry <span>↗</span></button></div>

          <section className="stats-grid" aria-label="Your progress">
            <article className="stat-panel"><div className="stat-label">SKILLS ON YOUR PROFILE <span className="stat-icon mint">✳</span></div><div className="stat-value">{allSkillCount}<span className="stat-unit"> skills</span></div><div className="stat-foot">{normalizeSkills(user?.can_teach).length} teach · {normalizeSkills(user?.wants_to_learn).length} learn <button onClick={openEditor} type="button">Manage →</button></div><div className="stat-progress"><span style={{ width: `${Math.min(profileCompleteness, 100)}%` }} /></div></article>
            <article className="stat-panel"><div className="stat-label">LEARNING SESSIONS <span className="stat-icon lilac">↗</span></div><div className="stat-value">{user?.total_sessions || 0}<span className="stat-unit"> sessions</span></div><div className="stat-foot">Your campus learning journey</div><div className="stat-foot muted-foot">Keep showing up and sharing knowledge.</div></article>
            <article className="stat-panel"><div className="stat-label">SKILLCOINS <span className="stat-icon amber">✧</span></div><div className="stat-value">{user?.skill_coins ?? 50}<span className="stat-unit"> coins</span></div><div className="stat-foot">Earned by contributing to the community</div><div className="stat-foot muted-foot">Every useful explanation counts.</div></article>
          </section>

          <section className="zone-section-modern" id="campus-zones"><div className="section-heading"><div><div className="section-kicker">STEP 01 · FIND YOUR SPACE</div><h2>Campus zones</h2><p>Choose the room you're in, or verify one of the physical ESP32 beacons over Bluetooth.</p></div><span className="live-tag"><i /> 3 ZONES CONFIGURED</span></div>
            <div className="zone-grid-modern">{Object.entries(ZONES).map(([key, zone]) => { const backendZone = zones.find((item) => item.name === key); const active = currentZone === key; return <button key={key} className={`zone-card ${zone.color} ${active ? 'selected' : ''}`} type="button" onClick={() => active ? handleLeaveZone() : handleEnterZone(key)}><div className="zone-card-top"><span className="zone-symbol">{zone.symbol}</span><span className={`zone-state ${active ? 'is-active' : ''}`}>{active ? 'CURRENT ZONE' : 'AVAILABLE ZONE'}</span></div><div className="zone-name">{zone.name}</div><p>{zone.description}</p><div className="zone-card-bottom"><span className="presence-indicator"><i />{backendZone?.active_users_count || 0} active now</span><span className="zone-arrow">{active ? '✓' : '↗'}</span></div></button>; })}</div>
            {currentZone && <div className="current-zone-bar"><span className="current-zone-pulse" /><div><strong>You're in {ZONES[currentZone]?.name || 'a campus zone'}</strong><small>Looking for other students with complementary skills.</small></div><button type="button" className="text-action" onClick={handleLeaveZone}>Leave zone <span>×</span></button></div>}
          </section>

          <section className="matches-section-modern" id="nearby-matches"><div className="section-heading match-head"><div><div className="section-kicker">STEP 02 · TURN PROXIMITY INTO PROGRESS</div><h2>People you could learn from</h2><p>{currentZone ? `Students detected in ${ZONES[currentZone]?.name || 'your current zone'}. Matches update when peers join.` : 'Connect to a campus zone to discover compatible people nearby.'}</p></div><div className="match-actions">{currentZone && <button className="button-secondary" type="button" onClick={refreshMatches}>↻ Refresh</button>}<button className="text-action demo-action" type="button" onClick={toggleDemoPreview}>{showDemo ? 'Exit demo preview' : 'Preview demo'} <span>↗</span></button></div></div>
            {showDemo && <div className="demo-banner"><span>DEMO MODE</span> Sample profiles below are simulated for presentations. They are not real student accounts.</div>}
            {!currentZone && !showDemo ? <div className="match-empty-state"><div className="empty-orbit"><span>⌁</span></div><div><strong>Your next connection starts nearby.</strong><p>Select a campus zone above or connect a powered ESP32 beacon. We'll compare skills once students share the same zone.</p></div><button type="button" className="button-secondary" onClick={() => document.getElementById('campus-zones')?.scrollIntoView({ behavior: 'smooth' })}>Choose a zone <span>↓</span></button></div> : displayMatches.length === 0 ? <div className="match-empty-state"><div className="empty-orbit"><span>⌁</span></div><div><strong>You're early. That's a good thing.</strong><p>No compatible students have appeared in this zone yet. Ask your demo partner to join the same zone, then refresh.</p></div><button type="button" className="button-secondary" onClick={refreshMatches}>Check again <span>↻</span></button></div> : <div className="match-grid-modern">{displayMatches.map((match, index) => <MatchCard key={match.usn || match.user_id || index} match={match} />)}</div>}
          </section>

          <section className="profile-summary-row"><div className="profile-summary-card"><div className="profile-summary-main"><div className="summary-avatar">{(user?.name || '?').slice(0, 1).toUpperCase()}</div><div><div className="section-kicker">YOUR LEARNING IDENTITY</div><h3>{user?.name || 'Student profile'}</h3><p>{user?.branch || 'Campus'} · Year {user?.year || '—'} · {user?.usn || 'Seat number'}</p></div></div><button className="button-secondary" onClick={openEditor} type="button">Edit skills <span>↗</span></button></div><div className="profile-skill-columns"><div><div className="skill-section-label teach-label"><span>↗</span> I CAN TEACH</div><div className="profile-tags">{normalizeSkills(user?.can_teach).length ? normalizeSkills(user?.can_teach).slice(0, showingMore ? undefined : 8).map((skill) => <span key={skill} className="profile-tag teach-tag">{skill}</span>) : <span className="profile-empty">Add a skill you can share.</span>}</div></div><div><div className="skill-section-label learn-label"><span>⌁</span> I WANT TO LEARN</div><div className="profile-tags">{normalizeSkills(user?.wants_to_learn).length ? normalizeSkills(user?.wants_to_learn).slice(0, showingMore ? undefined : 8).map((skill) => <span key={skill} className="profile-tag learn-tag">{skill}</span>) : <span className="profile-empty">Add something you're curious about.</span>}</div></div></div>{(normalizeSkills(user?.can_teach).length > 8 || normalizeSkills(user?.wants_to_learn).length > 8) && <button type="button" className="show-more-link" onClick={() => setShowingMore((value) => !value)}>{showingMore ? 'Show less' : 'Show all skills'} <span>{showingMore ? '↑' : '↓'}</span></button>}</section>

          <footer className="dashboard-footer"><span>SKILLBEACON <i>•</i> KNOWLEDGE, IN THE SAME ROOM.</span><span><button type="button" onClick={enableNotifications}>Notifications</button><button type="button" onClick={() => navigate('/leaderboard')}>Leaderboard</button><button type="button" onClick={logout}>Sign out</button></span></footer>
        </div>
      </main>

      {profileEditing && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setProfileEditing(false); }}><section className="profile-modal" role="dialog" aria-modal="true" aria-labelledby="profile-modal-title"><div className="modal-header"><div><div className="section-kicker">YOUR PROFILE · EDIT MODE</div><h2 id="profile-modal-title">Make it yours.</h2><p>Your skills shape who SkillBeacon introduces you to.</p></div><button type="button" className="modal-close" onClick={() => setProfileEditing(false)} aria-label="Close editor">×</button></div><form onSubmit={saveProfile}><div className="field-grid two-up modal-fields"><label className="field"><span>Display name</span><input value={profileForm.name} onChange={(e) => setProfileForm((old) => ({ ...old, name: e.target.value }))} required maxLength={100} /></label><label className="field"><span>Department</span><select value={profileForm.branch} onChange={(e) => setProfileForm((old) => ({ ...old, branch: e.target.value }))}><option>CSE</option><option>ISE</option><option>ECE</option><option>EEE</option><option>ME</option><option>CIVIL</option><option>AIML</option><option>Other</option></select></label><label className="field"><span>Year</span><select value={profileForm.year} onChange={(e) => setProfileForm((old) => ({ ...old, year: e.target.value }))}><option value="1">1st year</option><option value="2">2nd year</option><option value="3">3rd year</option><option value="4">4th year</option><option value="5">5th year</option><option value="6">Other</option></select></label></div><SkillPicker title="I CAN TEACH" subtitle="Remove or add any number of skills." tone="teach" value={profileForm.can_teach} onChange={(value) => setProfileForm((old) => ({ ...old, can_teach: value }))} /><SkillPicker title="I WANT TO LEARN" subtitle="Your curiosity is allowed to change." tone="learn" value={profileForm.wants_to_learn} onChange={(value) => setProfileForm((old) => ({ ...old, wants_to_learn: value }))} />{profileError && <div className="inline-error" role="alert">{profileError}</div>}<div className="modal-actions"><button type="button" className="button-secondary" onClick={() => setProfileEditing(false)}>Cancel</button><button type="submit" className="button-primary" disabled={profileSaving}>{profileSaving ? 'Saving…' : 'Save profile'} <span>→</span></button></div></form></section></div>}

      <div className="mobile-bottom-nav"><button className="active" type="button">▦<span>Home</span></button><button type="button" onClick={() => document.getElementById('campus-zones')?.scrollIntoView({ behavior: 'smooth' })}>◎<span>Zones</span></button><button type="button" onClick={() => document.getElementById('nearby-matches')?.scrollIntoView({ behavior: 'smooth' })}>⌁<span>Matches</span></button><button type="button" onClick={openEditor}>◉<span>Profile</span></button></div>
    </div>
  );
}


function MatchCard({ match }) {
  const type = match.match_type || 'MATCH';
  const mutual = type === 'MUTUAL';
  const label = mutual ? 'TWO-WAY SKILL SWAP' : type === 'TEACH' ? 'THEY CAN TEACH YOU' : type === 'LEARN' ? 'YOU CAN TEACH THEM' : 'SKILL COMPATIBILITY';
  const skills = Array.isArray(match.matched_skills) ? match.matched_skills : [];
  return <article className="match-card-modern"><div className="match-card-top"><span className={`match-type ${mutual ? 'mutual-type' : type === 'TEACH' ? 'teach-type' : 'learn-type'}`}><i />{match.demo ? 'DEMO PROFILE' : label}</span><button className="match-menu" type="button" title="Match info" onClick={() => window.alert('SkillBeacon matches people who share a zone and have complementary skills. Contact and session scheduling are planned next steps for this prototype.')}>···</button></div><div className="match-person"><div className={`match-avatar-modern ${mutual ? 'avatar-mint' : ''}`}>{String(match.name || 'S').trim().slice(0, 1).toUpperCase()}</div><div><h3>{match.name || 'Campus student'}</h3><p>{match.branch || 'Student'}{match.year ? ` · Year ${match.year}` : ''}{match.usn?.startsWith('DEMO-') ? '' : match.usn ? ` · ${match.usn}` : ''}</p></div><div className="match-rating"><span>★</span> {Number(match.rating || 0).toFixed(1)}</div></div><div className="match-skills-heading">WHY YOU CONNECT</div><div className="match-skill-tags">{skills.length ? skills.slice(0, 5).map((skill) => <span key={skill}>{skill}</span>) : <span className="soft-tag">Complementary skill profile</span>}</div><div className="match-card-footer"><span>{mutual ? 'Knowledge goes both ways' : type === 'TEACH' ? 'Learn from their experience' : 'Share what you know'}</span><button type="button" onClick={() => window.alert(match.demo ? 'This is a sample presentation profile. Live messaging is not implemented yet.' : 'This prototype currently demonstrates proximity and skill matching. In-app chat/session booking is a next phase.')}>View profile <span>↗</span></button></div></article>;
}
