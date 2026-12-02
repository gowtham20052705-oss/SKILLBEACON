// ============================================================
// SKILLBEACON BACKEND SERVER
// Clean Phase-2 Version
// ============================================================

require('dotenv').config();

const express = require('express');
const http = require('http');
const cors = require('cors');
const { initSupabase, db: supabaseDb } = require('./supabaseDb');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const os = require('os');

// ============================================================
// APP + SOCKET.IO
// ============================================================

const app = express();

// Browsers may open the site from localhost or from the laptop's Wi-Fi address.
// Only local / private-network origins are accepted; the native Android app sends no Origin header.
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/;
function isAllowedOrigin(origin) {
  return !origin || LOCAL_ORIGIN.test(origin);
}
const corsOrigin = (origin, callback) => callback(null, isAllowedOrigin(origin));

app.use(
  cors({
    origin: corsOrigin,
    credentials: true,
  })
);

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: corsOrigin,
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

app.use(express.json({ limit: '100kb' }));

// Wi-Fi addresses of this computer, so the phone app can be pointed at the right one.
function getLanAddresses() {
  const found = [];
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const info of interfaces[name] || []) {
      if (info.family === 'IPv4' && !info.internal) found.push({ name, address: info.address });
    }
  }
  return found;
}

// Simple local health endpoint used during first-time setup.
app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    service: 'SkillBeacon API',
    databaseConfigured: Boolean(db),
    time: new Date().toISOString(),
    lan_addresses: getLanAddresses().map(item => item.address),
  });
});

// ============================================================
// CONFIG
// ============================================================

const PORT = process.env.PORT || 5000;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const JWT_SECRET = process.env.JWT_SECRET;

// ============================================================
// GLOBAL STATE
// ============================================================

let db = null;
let supabaseClient = null;

// Live presence exists in memory for the MVP.
const zonePresence = {
  LIBRARY_ZONE: [],
  LAB_ZONE: [],
  CANTEEN_ZONE: []
};

// Phone scanners have no socket, so they must send a heartbeat. If a phone dies or leaves Wi-Fi,
// its presence expires instead of leaving a "ghost" student in the zone forever.
const SCANNER_HEARTBEAT_TIMEOUT_MS = 75 * 1000;
const SCANNER_SWEEP_INTERVAL_MS = 15 * 1000;

// Simple in-memory brute-force protection for the login route.
const LOGIN_MAX_FAILURES = 10;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const loginFailures = new Map();

function loginKey(req, usn) {
  return `${req.ip || 'unknown'}|${usn}`;
}
function isLoginBlocked(key) {
  const record = loginFailures.get(key);
  if (!record) return false;
  if (Date.now() - record.first > LOGIN_WINDOW_MS) {
    loginFailures.delete(key);
    return false;
  }
  return record.count >= LOGIN_MAX_FAILURES;
}
function recordLoginFailure(key) {
  const record = loginFailures.get(key);
  if (!record || Date.now() - record.first > LOGIN_WINDOW_MS) {
    loginFailures.set(key, { count: 1, first: Date.now() });
  } else {
    record.count += 1;
  }
}

// ============================================================
// DATABASE CONNECTION
// ============================================================

async function connectToDatabase() {
  console.log('📡 Connecting to Supabase...');

  if (!SUPABASE_URL) {
    throw new Error('SUPABASE_URL is missing from skillbeacon-server/.env');
  }
  if (!SUPABASE_SECRET_KEY) {
    throw new Error('SUPABASE_SECRET_KEY is missing from skillbeacon-server/.env. Use a Supabase server-side secret key.');
  }
  if (!JWT_SECRET) {
    throw new Error('JWT_SECRET is missing from skillbeacon-server/.env');
  }

  supabaseClient = initSupabase(SUPABASE_URL, SUPABASE_SECRET_KEY);
  db = supabaseDb;
  await db.command({ ping: 1 });
  console.log('✅ Supabase connected!');
  console.log('✅ Database API check successful!');
}

// ============================================================
// DATABASE SETUP
// ============================================================

async function setupDatabase() {
  console.log('🗄️ Checking SkillBeacon Supabase tables...');

  // Tables are created by running supabase-setup.sql once in the Supabase SQL Editor.
  const existingZones = await db.collection('zones').find({}).toArray();
  if (existingZones.length === 0) {
    await db.collection('zones').insertMany([
      { name: 'LIBRARY_ZONE', display_name: 'Library', uuid: 'LIBRARY_ZONE', active: true },
      { name: 'LAB_ZONE', display_name: 'Computer Lab', uuid: 'LAB_ZONE', active: true },
      { name: 'CANTEEN_ZONE', display_name: 'Cafeteria', uuid: 'CANTEEN_ZONE', active: true }
    ]);
    console.log('✅ Inserted default zones');
  } else {
    console.log('ℹ️ Default zones already exist');
  }
  console.log('🎯 Supabase database setup complete!');
}

// ============================================================
// AUTH HELPERS
// ============================================================

function generateToken(userId) {
  return jwt.sign(
    { userId },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;

  if (
    !authHeader ||
    !authHeader.startsWith('Bearer ')
  ) {
    return res.status(401).json({
      success: false,
      error: 'No token provided'
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(
      token,
      JWT_SECRET
    );

    req.userId = decoded.userId;

    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      error: 'Invalid or expired token'
    });
  }
}

// Authenticate real-time connections with the same backend JWT as the REST API.
// This prevents a client from simply claiming another student's USN over Socket.IO.
io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));

    const decoded = jwt.verify(token, JWT_SECRET);
    if (typeof decoded.userId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(decoded.userId)) {
      return next(new Error('Invalid authentication token'));
    }

    const user = await db.collection('users').findOne({ _id: decoded.userId });
    if (!user || user.is_active === false) {
      return next(new Error('User account is unavailable'));
    }

    socket.data.userId = user._id;
    socket.data.usn = user.usn;
    return next();
  } catch (_error) {
    return next(new Error('Invalid or expired authentication token'));
  }
});

// ============================================================
// SKILL HELPERS
// ============================================================

const MAX_SKILLS_PER_LIST = 100;

function parseSkills(skills) {
  if (!skills) {
    return [];
  }

  const list = Array.isArray(skills)
    ? skills.map(skill => String(skill))
    : String(skills).split(',');

  // Trim, collapse spaces, and drop duplicates (case-insensitive) while keeping the first spelling.
  const seen = new Set();
  const cleaned = [];
  for (const raw of list) {
    const skill = raw.trim().replace(/\s+/g, ' ');
    const key = skill.toLowerCase();
    if (!skill || seen.has(key)) continue;
    seen.add(key);
    cleaned.push(skill);
  }
  return cleaned.slice(0, MAX_SKILLS_PER_LIST);
}

// Common short names / spellings that students use for the same skill.
const SKILL_ALIASES = {
  'js': 'javascript',
  'java script': 'javascript',
  'node': 'node.js',
  'nodejs': 'node.js',
  'node js': 'node.js',
  'reactjs': 'react',
  'react.js': 'react',
  'react js': 'react',
  'ml': 'machine learning',
  'ai': 'artificial intelligence',
  'dsa': 'data structures',
  'data structures and algorithms': 'data structures',
  'cpp': 'c++',
  'c plus plus': 'c++',
  'py': 'python',
  'python programming': 'python',
  'python3': 'python',
  'ui design': 'ui/ux design',
  'ux design': 'ui/ux design',
  'ui ux design': 'ui/ux design',
  'ui/ux': 'ui/ux design',
  'ui ux': 'ui/ux design',
  'ms excel': 'excel',
  'microsoft excel': 'excel',
  'ppt': 'microsoft powerpoint',
  'powerpoint': 'microsoft powerpoint',
  'web dev': 'web development',
  'mongo db': 'mongodb',
  'mongo': 'mongodb',
  'postgres': 'sql',
  'mysql': 'sql',
  'postgresql': 'sql',
  'networking': 'computer networks',
  'cyber security': 'cybersecurity',
  'video editing': 'video editing'
};

function normalizeSkill(skill) {
  const base = String(skill || '').toLowerCase().trim().replace(/\s+/g, ' ');
  return SKILL_ALIASES[base] || base;
}

// ============================================================
// MATCHING ALGORITHM
// ============================================================

function calculateMatchScore(user1, user2) {
  const toSet = list => new Set((list || []).map(normalizeSkill).filter(Boolean));

  const user1CanTeach = toSet(user1.can_teach);
  const user1WantsToLearn = toSet(user1.wants_to_learn);
  const user2CanTeach = toSet(user2.can_teach);
  const user2WantsToLearn = toSet(user2.wants_to_learn);

  // User 2 can teach User 1
  const teachMatches = [
    ...user1WantsToLearn
  ].filter(skill => user2CanTeach.has(skill));

  // User 1 can teach User 2
  const learnMatches = [
    ...user2WantsToLearn
  ].filter(skill => user1CanTeach.has(skill));

  let matchType = 'NO_MATCH';
  let score = 0;

  if (
    teachMatches.length > 0 &&
    learnMatches.length > 0
  ) {
    matchType = 'MUTUAL';

    score =
      (teachMatches.length * 100) +
      (learnMatches.length * 100) +
      ((user2.rating || 0) * 10);

  } else if (teachMatches.length > 0) {
    matchType = 'TEACH';

    score =
      (teachMatches.length * 60) +
      ((user2.rating || 0) * 10);

  } else if (learnMatches.length > 0) {
    matchType = 'LEARN';

    score =
      (learnMatches.length * 40) +
      ((user2.rating || 0) * 5);
  }

  return {
    user_id: user2._id
      ? user2._id.toString()
      : null,

    usn: user2.usn,
    name: user2.name,
    branch: user2.branch || null,
    year: user2.year || null,

    match_type: matchType,
    score,

    matched_skills: [
      ...new Set([
        ...teachMatches,
        ...learnMatches
      ])
    ],

    they_can_teach: user2.can_teach || [],
    they_want_to_learn: user2.wants_to_learn || [],

    rating: user2.rating || 0
  };
}

// ============================================================
// FIND MATCHES FOR A USER IN A ZONE
// ============================================================

async function findMatchesInZone(
  currentUserUSN,
  zoneName
) {
  if (!zonePresence[zoneName]) {
    return [];
  }

  const currentUser = await db
    .collection('users')
    .findOne({
      usn: currentUserUSN
    });

  if (!currentUser) {
    return [];
  }

  const otherEntries = zonePresence[zoneName]
    .filter(entry =>
      entry.usn !== currentUserUSN
    );

  if (otherEntries.length === 0) {
    return [];
  }

  const otherUSNs = otherEntries.map(
    entry => entry.usn
  );

  const otherUsers = await db
    .collection('users')
    .find({
      usn: { $in: otherUSNs }
    })
    .toArray();

  return otherUsers
    .map(otherUser =>
      calculateMatchScore(
        currentUser,
        otherUser
      )
    )
    .filter(match =>
      match.match_type !== 'NO_MATCH'
    )
    .sort((a, b) =>
      b.score - a.score
    );
}

// ============================================================
// HEALTH CHECK
// ============================================================

app.get('/', (req, res) => {
  res.json({
    success: true,
    status: 'SkillBeacon Server is RUNNING!',
    database: db
      ? 'connected'
      : 'not connected',
    port: PORT
  });
});

// ============================================================
// ZONES
// ============================================================

app.get('/api/zones', async (req, res) => {
  try {
    const zones = await db
      .collection('zones')
      .find({})
      .toArray();

    const zonesWithPresence = zones.map(zone => ({
      ...zone,
      active_users_count:
        (zonePresence[zone.name] || []).length
    }));

    res.json({
      success: true,
      count: zonesWithPresence.length,
      zones: zonesWithPresence
    });

  } catch (error) {
    console.error(
      '❌ Zone query failed:',
      error.message
    );

    res.status(500).json({
      success: false,
      error: 'Failed to load zones'
    });
  }
});

// ============================================================
// REGISTER
// ============================================================

app.post(
  '/api/auth/register',
  async (req, res) => {
    try {
      const {
        usn,
        name,
        email,
        password,
        branch,
        year,
        can_teach,
        wants_to_learn
      } = req.body;

      if (
        !usn ||
        !name ||
        !email ||
        !password
      ) {
        return res.status(400).json({
          success: false,
          error:
            'USN, name, email and password are required'
        });
      }

      if (
        typeof usn !== 'string' ||
        typeof name !== 'string' ||
        typeof email !== 'string' ||
        typeof password !== 'string'
      ) {
        return res.status(400).json({
          success: false,
          error:
            'USN, name, email and password must be text'
        });
      }

      if (password.length < 6) {
        return res.status(400).json({
          success: false,
          error:
            'Password must be at least 6 characters'
        });
      }

      if (name.trim().length > 100 || usn.trim().length > 30) {
        return res.status(400).json({
          success: false,
          error:
            'Name must be 100 characters or fewer and USN 30 or fewer'
        });
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        return res.status(400).json({
          success: false,
          error:
            'Enter a valid email address'
        });
      }

      const normalizedUSN =
        usn.toUpperCase().trim();

      const normalizedEmail =
        email.toLowerCase().trim();

      const existingUser =
        await db.collection('users').findOne({
          $or: [
            { usn: normalizedUSN },
            { email: normalizedEmail }
          ]
        });

      if (existingUser) {
        return res.status(400).json({
          success: false,
          error:
            'USN or email already registered'
        });
      }

      const hashedPassword =
        await bcrypt.hash(
          password,
          10
        );

      const newUser = {
        usn: normalizedUSN,
        name: name.trim(),
        email: normalizedEmail,

        password: hashedPassword,

        branch: branch || 'CSE',
        year: parseInt(year, 10) || 4,

        can_teach:
          parseSkills(can_teach),

        wants_to_learn:
          parseSkills(wants_to_learn),

        rating: 0,
        rating_count: 0,

        total_sessions: 0,
        skill_coins: 50,

        current_zone: null,
        is_active: true,

        created_at: new Date(),
        updated_at: new Date()
      };

      const result =
        await db
          .collection('users')
          .insertOne(newUser);

      const {
        password: _password,
        ...safeUser
      } = newUser;

      console.log(
        `✅ User registered: ${newUser.name} (${newUser.usn})`
      );

      res.status(201).json({
        success: true,
        message:
          'Registration successful!',
        user: {
          _id: result.insertedId,
          ...safeUser
        }
      });

    } catch (error) {
      console.error(
        '❌ Registration failed:',
        error
      );

      res.status(500).json({
        success: false,
        error:
          'Server error during registration'
      });
    }
  }
);

// ============================================================
// LOGIN
// ============================================================

app.post(
  '/api/auth/login',
  async (req, res) => {
    try {
      const {
        usn,
        password
      } = req.body;

      if (!usn || !password) {
        return res.status(400).json({
          success: false,
          error:
            'USN and password are required'
        });
      }

      const normalizedUSN =
        String(usn).toUpperCase().trim();

      const attemptKey = loginKey(req, normalizedUSN);
      if (isLoginBlocked(attemptKey)) {
        return res.status(429).json({
          success: false,
          error:
            'Too many failed sign-in attempts. Wait a few minutes and try again.'
        });
      }

      const user =
        await db.collection('users').findOne({
          usn: normalizedUSN
        });

      if (!user) {
        recordLoginFailure(attemptKey);
        return res.status(401).json({
          success: false,
          error:
            'Invalid USN or password'
        });
      }

      const passwordValid =
        await bcrypt.compare(
          String(password),
          user.password
        );

      if (!passwordValid) {
        recordLoginFailure(attemptKey);
        return res.status(401).json({
          success: false,
          error:
            'Invalid USN or password'
        });
      }

      loginFailures.delete(attemptKey);

      const token =
        generateToken(
          user._id.toString()
        );

      const {
        password: _password,
        ...safeUser
      } = user;

      console.log(
        `✅ Login successful: ${user.name} (${user.usn})`
      );

      res.json({
        success: true,
        message:
          `Welcome back, ${user.name}!`,
        token,
        user: safeUser
      });

    } catch (error) {
      console.error(
        '❌ Login failed:',
        error
      );

      res.status(500).json({
        success: false,
        error:
          'Server error during login'
      });
    }
  }
);

// ============================================================
// GET ALL USERS - DEVELOPMENT ONLY
// ============================================================

app.get('/api/users', authMiddleware, async (req, res) => {
  try {
    const users =
      await db.collection('users')
        .find(
          {},
          {
            // Leaderboard is public within the authenticated app. Do not expose private email or password fields.
            projection: {
              usn: 1,
              name: 1,
              branch: 1,
              year: 1,
              can_teach: 1,
              rating: 1,
              total_sessions: 1,
              skill_coins: 1
            }
          }
        )
        .toArray();

    res.json({
      success: true,
      count: users.length,
      users
    });

  } catch (error) {
    console.error(
      '❌ User query failed:',
      error
    );

    res.status(500).json({
      success: false,
      error:
        'Failed to load users'
    });
  }
});

// ============================================================
// PROTECTED PROFILE
// ============================================================

app.get(
  '/api/user/profile',
  authMiddleware,
  async (req, res) => {
    try {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.userId)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid user ID'
        });
      }

      const user =
        await db.collection('users').findOne(
          {
            _id: req.userId
          },
          {
            projection: {
              password: 0
            }
          }
        );

      if (!user) {
        return res.status(404).json({
          success: false,
          error: 'User not found'
        });
      }

      res.json({
        success: true,
        user
      });

    } catch (error) {
      console.error(
        '❌ Profile error:',
        error
      );

      res.status(500).json({
        success: false,
        error:
          'Server error while loading profile'
      });
    }
  }
);

// ============================================================
// UPDATE PROTECTED PROFILE
// Only editable, non-sensitive profile fields are accepted.
// ============================================================

app.put('/api/user/profile', authMiddleware, async (req, res) => {
  try {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.userId)) {
      return res.status(400).json({ success: false, error: 'Invalid user ID' });
    }

    const { name, branch, year, can_teach, wants_to_learn } = req.body || {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName || cleanName.length > 100) {
      return res.status(400).json({ success: false, error: 'Name is required and must be 100 characters or fewer.' });
    }

    const cleanBranch = typeof branch === 'string' ? branch.trim().slice(0, 30) : 'CSE';
    const cleanYear = Number.parseInt(year, 10);
    if (!Number.isInteger(cleanYear) || cleanYear < 1 || cleanYear > 6) {
      return res.status(400).json({ success: false, error: 'Year must be between 1 and 6.' });
    }

    const cleanCanTeach = parseSkills(can_teach);
    const cleanWantsToLearn = parseSkills(wants_to_learn);
    // Skill lists are intentionally not capped at eight. The profile form accepts any useful skills.
    if ([...cleanCanTeach, ...cleanWantsToLearn].some(skill => skill.length > 60)) {
      return res.status(400).json({ success: false, error: 'Each skill must be 60 characters or fewer.' });
    }

    const updated = await db.collection('users').updateOne(
      { _id: req.userId },
      { $set: {
        name: cleanName,
        branch: cleanBranch || 'CSE',
        year: cleanYear,
        can_teach: cleanCanTeach,
        wants_to_learn: cleanWantsToLearn,
        updated_at: new Date()
      } }
    );

    if (!updated.matchedCount) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }

    const user = await db.collection('users').findOne(
      { _id: req.userId },
      { projection: { password: 0 } }
    );

    return res.json({ success: true, message: 'Profile updated successfully.', user });
  } catch (error) {
    console.error('❌ Profile update error:', error);
    return res.status(500).json({ success: false, error: 'Could not update profile.' });
  }
});

// ============================================================
// MATCH TEST - DEVELOPMENT ONLY
// ============================================================

app.get(
  '/api/match/test',
  authMiddleware,
  async (req, res) => {
    try {
      const {
        user1,
        user2
      } = req.query;

      if (!user1 || !user2) {
        return res.status(400).json({
          success: false,
          error:
            'Provide user1 and user2 USNs'
        });
      }

      const firstUser =
        await db.collection('users').findOne({
          usn: user1.toUpperCase().trim()
        });

      const secondUser =
        await db.collection('users').findOne({
          usn: user2.toUpperCase().trim()
        });

      if (!firstUser || !secondUser) {
        return res.status(404).json({
          success: false,
          error:
            'One or both users not found'
        });
      }

      const match =
        calculateMatchScore(
          firstUser,
          secondUser
        );

      res.json({
        success: true,

        user1: {
          usn: firstUser.usn,
          name: firstUser.name,
          can_teach:
            firstUser.can_teach,
          wants_to_learn:
            firstUser.wants_to_learn
        },

        user2: {
          usn: secondUser.usn,
          name: secondUser.name,
          can_teach:
            secondUser.can_teach,
          wants_to_learn:
            secondUser.wants_to_learn
        },

        match
      });

    } catch (error) {
      console.error(
        '❌ Match test failed:',
        error
      );

      res.status(500).json({
        success: false,
        error:
          'Match test failed'
      });
    }
  }
);

// ============================================================
// ENTER ZONE - DEVELOPMENT SIMULATION
// ============================================================

app.post(
  '/api/zones/enter',
  authMiddleware,
  async (req, res) => {
    try {
      const {
        usn,
        zone,
        source
      } = req.body;

      if (!usn || !zone) {
        return res.status(400).json({
          success: false,
          error:
            'USN and zone are required'
        });
      }

      const normalizedUSN =
        String(usn).toUpperCase().trim();

      // 'scanner' = native Android app (must send heartbeats). Anything else behaves like the website.
      const entrySource = source === 'scanner' ? 'scanner' : 'web';

      const authenticatedUser = await db.collection('users').findOne({ _id: req.userId });
      if (!authenticatedUser || authenticatedUser.usn !== normalizedUSN) {
        return res.status(403).json({ success: false, error: 'You can only update your own zone.' });
      }

      if (!zonePresence[zone]) {
        return res.status(400).json({
          success: false,
          error: 'Invalid zone'
        });
      }

      const user =
        await db.collection('users').findOne({
          usn: normalizedUSN
        });

      if (!user) {
        return res.status(404).json({
          success: false,
          error: 'User not found'
        });
      }

      // Remove user from all other zones.
      Object.keys(zonePresence)
        .forEach(zoneName => {
          zonePresence[zoneName] =
            zonePresence[zoneName].filter(
              entry =>
                entry.usn !== normalizedUSN
            );
        });

      // Add user to new zone.
      zonePresence[zone].push({
        usn: user.usn,
        name: user.name,
        entered_at: new Date(),
        source: entrySource,
        last_heartbeat: Date.now()
      });

      // Save current zone in Supabase.
      await db.collection('users').updateOne(
        {
          _id: user._id
        },
        {
          $set: {
            current_zone: zone,
            last_seen: new Date()
          }
        }
      );

      console.log(
        `📍 ${user.name} (${user.usn}) entered ${zone}`
      );

      // Automatically calculate matches.
      const matches =
        await findMatchesInZone(
          user.usn,
          zone
        );

      // Return REST response.
      res.json({
        success: true,

        message:
          `${user.name} entered ${zone}`,

        zone,

        user: {
          usn: user.usn,
          name: user.name
        },

        users_in_zone:
          zonePresence[zone].length,

        matches
      });

      // Also push real-time event.
      const socketId =
        socketByUser.get(user.usn);

      if (socketId) {
        const socket =
          io.sockets.sockets.get(socketId);

        if (socket) {
          socket.emit(
            'zone_confirmed',
            {
              zone,
              user: {
                usn: user.usn,
                name: user.name
              },
              users_in_zone:
                zonePresence[zone].length
            }
          );

          socket.emit(
            'matches_found',
            {
              zone,
              matches
            }
          );
        }
      }

      // Notify browser-connected peers when a native BLE scanner enters through the REST API.
      // This keeps Android foreground scanning and the web dashboard in sync. Notification failure
      // must not invalidate the already-sent API response.
      try {
        for (const peer of zonePresence[zone]) {
          if (peer.usn === normalizedUSN) continue;
          const peerSocketId = socketByUser.get(peer.usn);
          const peerSocket = peerSocketId ? io.sockets.sockets.get(peerSocketId) : null;
          if (!peerSocket) continue;
          const peerMatches = await findMatchesInZone(peer.usn, zone);
          const thisUserMatch = peerMatches.find(item => item.usn === user.usn);
          if (thisUserMatch) {
            peerSocket.emit('new_match_arrived', {
              message: `${user.name} is now nearby in ${zone}`,
              match: thisUserMatch
            });
          }
          peerSocket.emit('matches_found', { zone, matches: peerMatches });
        }
      } catch (notifyError) {
        console.error('Peer live-update notification failed:', notifyError.message);
      }

    } catch (error) {
      console.error(
        '❌ Zone entry failed:',
        error
      );

      res.status(500).json({
        success: false,
        error:
          'Zone entry failed'
      });
    }
  }
);

// ============================================================
// HEARTBEAT - the native phone scanner calls this every ~25 s while it still sees its beacon.
// It keeps presence alive and returns the current matches without spamming other users.
// ============================================================

app.post('/api/zones/heartbeat', authMiddleware, async (req, res) => {
  try {
    const requestedUSN = String(req.body?.usn || '').toUpperCase().trim();
    const zone = req.body?.zone;

    const user = await db.collection('users').findOne({ _id: req.userId });
    if (!user || user.usn !== requestedUSN) {
      return res.status(403).json({ success: false, error: 'You can only refresh your own presence.' });
    }
    if (!zonePresence[zone]) {
      return res.status(400).json({ success: false, error: 'Invalid zone' });
    }

    const entry = zonePresence[zone].find(item => item.usn === requestedUSN);
    if (!entry) {
      // Server restarted or the entry expired. The scanner should call /api/zones/enter again.
      return res.status(409).json({ success: false, error: 'not_in_zone' });
    }

    entry.last_heartbeat = Date.now();
    const matches = await findMatchesInZone(requestedUSN, zone);
    return res.json({ success: true, zone, matches });
  } catch (error) {
    console.error('Heartbeat failed:', error.message);
    return res.status(500).json({ success: false, error: 'Heartbeat failed' });
  }
});

// Remove scanner entries whose phone stopped sending heartbeats, then refresh the peers' match lists.
async function sweepExpiredScanners() {
  const now = Date.now();
  const touchedZones = new Set();
  const expired = [];

  for (const zoneName of Object.keys(zonePresence)) {
    zonePresence[zoneName] = zonePresence[zoneName].filter(entry => {
      const stale = entry.source === 'scanner' && now - (entry.last_heartbeat || 0) > SCANNER_HEARTBEAT_TIMEOUT_MS;
      if (stale) {
        touchedZones.add(zoneName);
        expired.push(entry.usn);
      }
      return !stale;
    });
  }

  for (const usn of expired) {
    console.log(`⌛ Presence expired (no heartbeat): ${usn}`);
    try {
      await db.collection('users').updateOne({ usn }, { $set: { current_zone: null, last_seen: new Date() } });
    } catch (error) {
      console.error('Expiry DB update failed:', error.message);
    }
  }

  for (const zoneName of touchedZones) {
    for (const peer of zonePresence[zoneName]) {
      try {
        const peerSocketId = socketByUser.get(peer.usn);
        const peerSocket = peerSocketId ? io.sockets.sockets.get(peerSocketId) : null;
        if (!peerSocket) continue;
        const peerMatches = await findMatchesInZone(peer.usn, zoneName);
        peerSocket.emit('matches_found', { zone: zoneName, matches: peerMatches });
      } catch (error) {
        console.error('Peer refresh after expiry failed:', error.message);
      }
    }
  }
}

// ============================================================
// LEAVE ZONE - used by the native phone scanner when a beacon is lost
// ============================================================

app.post('/api/zones/leave', authMiddleware, async (req, res) => {
  try {
    const requestedUSN = String(req.body?.usn || '').toUpperCase().trim();
    const user = await db.collection('users').findOne({ _id: req.userId });
    if (!user || user.usn !== requestedUSN) {
      return res.status(403).json({ success: false, error: 'You can only clear your own zone presence.' });
    }

    const affectedZones = [];
    for (const zoneName of Object.keys(zonePresence)) {
      if (zonePresence[zoneName].some(entry => entry.usn === requestedUSN)) affectedZones.push(zoneName);
      zonePresence[zoneName] = zonePresence[zoneName].filter(entry => entry.usn !== requestedUSN);
    }

    await db.collection('users').updateOne(
      { _id: req.userId },
      { $set: { current_zone: null, last_seen: new Date() } }
    );

    res.json({ success: true, message: 'Zone presence cleared.', affected_zones: affectedZones });

    // Refresh browser-connected peers so a departed student is removed from live match lists.
    try {
      for (const zoneName of affectedZones) {
        for (const peer of zonePresence[zoneName]) {
          const peerSocketId = socketByUser.get(peer.usn);
          const peerSocket = peerSocketId ? io.sockets.sockets.get(peerSocketId) : null;
          if (peerSocket) {
            const peerMatches = await findMatchesInZone(peer.usn, zoneName);
            peerSocket.emit('matches_found', { zone: zoneName, matches: peerMatches });
          }
        }
      }
    } catch (notifyError) {
      console.error('Peer refresh after zone exit failed:', notifyError.message);
    }
  } catch (error) {
    console.error('Zone leave API failed:', error.message);
    if (!res.headersSent) res.status(500).json({ success: false, error: 'Could not clear zone presence.' });
  }
});

// ============================================================
// USERS CURRENTLY IN A ZONE
// ============================================================

app.get(
  '/api/zones/:zoneName/users',
  authMiddleware,
  async (req, res) => {
    try {
      const zoneName =
        req.params.zoneName;

      if (!zonePresence[zoneName]) {
        return res.status(400).json({
          success: false,
          error: 'Invalid zone'
        });
      }

      // Privacy: only students who are currently in this zone may see who else is here.
      const requester = await db.collection('users').findOne({ _id: req.userId });
      const requesterIsHere =
        Boolean(requester) &&
        zonePresence[zoneName].some(entry => entry.usn === requester.usn);

      if (!requesterIsHere) {
        return res.status(403).json({
          success: false,
          error: 'Join this zone to see who is here.'
        });
      }

      res.json({
        success: true,
        zone: zoneName,
        count:
          zonePresence[zoneName].length,
        // Only public fields; never expose internal socket ids or timers.
        users:
          zonePresence[zoneName].map(entry => ({
            usn: entry.usn,
            name: entry.name,
            entered_at: entry.entered_at
          }))
      });

    } catch (error) {
      console.error(
        '❌ Zone users query failed:',
        error
      );

      res.status(500).json({
        success: false,
        error:
          'Failed to retrieve zone users'
      });
    }
  }
);

// ============================================================
// FIND MATCHES IN A ZONE
// ============================================================

app.get(
  '/api/zones/:zoneName/matches/:usn',
  authMiddleware,
  async (req, res) => {
    try {
      const zoneName =
        req.params.zoneName;

      const currentUSN =
        req.params.usn
          .toUpperCase()
          .trim();

      const authenticatedUser = await db.collection('users').findOne({ _id: req.userId });
      if (!authenticatedUser || authenticatedUser.usn !== currentUSN) {
        return res.status(403).json({ success: false, error: 'You can only view your own match list.' });
      }

      if (!zonePresence[zoneName]) {
        return res.status(400).json({
          success: false,
          error: 'Invalid zone'
        });
      }

      const isPresent =
        zonePresence[zoneName].some(
          entry =>
            entry.usn === currentUSN
        );

      if (!isPresent) {
        return res.status(400).json({
          success: false,
          error:
            'User is not currently in this zone'
        });
      }

      const matches =
        await findMatchesInZone(
          currentUSN,
          zoneName
        );

      res.json({
        success: true,
        zone: zoneName,
        user: currentUSN,
        total_people_in_zone:
          zonePresence[zoneName].length,
        matches
      });

    } catch (error) {
      console.error(
        '❌ Zone matching failed:',
        error
      );

      res.status(500).json({
        success: false,
        error:
          'Zone matching failed'
      });
    }
  }
);

// ============================================================
// REAL-TIME SOCKET.IO
// ============================================================

// Keep track of which Socket.IO connection
// belongs to which user.
const socketByUser = new Map();
const userBySocket = new Map();

io.on('connection', socket => {
  console.log(
    `🟢 Socket connected: ${socket.id}`
  );

  socket.emit(
    'server_message',
    {
      message:
        'Connected to SkillBeacon real-time server!'
    }
  );

  // Client identifies itself.
  socket.on(
    'identify',
    ({ usn } = {}) => {
      if (!usn) {
        return;
      }

      const normalizedUSN = String(socket.data.usn || '').toUpperCase().trim();
      const requestedUSN = String(usn).toUpperCase().trim();
      if (!normalizedUSN || requestedUSN !== normalizedUSN) {
        socket.emit('socket_error', { message: 'Authenticated user does not match the requested USN.' });
        return;
      }

      socketByUser.set(
        normalizedUSN,
        socket.id
      );

      userBySocket.set(
        socket.id,
        normalizedUSN
      );

      console.log(
        `👤 Socket identified: ${normalizedUSN}`
      );
    }
  );

  // Client sends zone update.
  socket.on(
    'update_location',
    async ({ zone } = {}) => {
      try {
        const usn =
          userBySocket.get(socket.id);

        if (!usn) {
          socket.emit(
            'socket_error',
            {
              message:
                'Identify your user before updating location.'
            }
          );

          return;
        }

        if (!zonePresence[zone]) {
          socket.emit(
            'socket_error',
            {
              message:
                'Invalid zone.'
            }
          );

          return;
        }

        const user =
          await db.collection('users')
            .findOne({ usn });

        if (!user) {
          socket.emit(
            'socket_error',
            {
              message:
                'User not found.'
            }
          );

          return;
        }

        // Remove from previous zones.
        Object.keys(zonePresence)
          .forEach(zoneName => {
            zonePresence[zoneName] =
              zonePresence[zoneName].filter(
                entry =>
                  entry.usn !== usn
              );
          });

        // Add to new zone.
        zonePresence[zone].push({
          usn: user.usn,
          name: user.name,
          entered_at: new Date(),
          socket_id: socket.id,
          source: 'web',
          last_heartbeat: Date.now()
        });

        // Update Supabase.
        await db.collection('users')
          .updateOne(
            { _id: user._id },
            {
              $set: {
                current_zone: zone,
                last_seen: new Date()
              }
            }
          );

        const matches =
          await findMatchesInZone(
            usn,
            zone
          );

        console.log(
          `📍 Socket location update: ${usn} -> ${zone}`
        );

        socket.emit(
          'zone_confirmed',
          {
            zone,
            users_in_zone:
              zonePresence[zone].length
          }
        );

        socket.emit(
          'matches_found',
          {
            zone,
            matches
          }
        );

        // Notify existing users in that zone.
        for (
          const entry of zonePresence[zone]
        ) {
          if (entry.usn === usn) {
            continue;
          }

          // Students who joined through the phone scanner have no socket_id on their entry,
          // but may still have the website open; look their socket up by USN.
          const otherSocketId =
            entry.socket_id || socketByUser.get(entry.usn);

          if (!otherSocketId) {
            continue;
          }

          const otherSocket =
            io.sockets.sockets.get(
              otherSocketId
            );

          if (!otherSocket) {
            continue;
          }

          const otherUser =
            await db
              .collection('users')
              .findOne({
                usn: entry.usn
              });

          if (!otherUser) {
            continue;
          }

          const reverseMatch =
            calculateMatchScore(
              otherUser,
              user
            );

          if (
            reverseMatch.match_type !==
            'NO_MATCH'
          ) {
            otherSocket.emit(
              'new_match_arrived',
              {
                message:
                  `${user.name} just entered ${zone}!`,
                new_user: {
                  usn: user.usn,
                  name: user.name
                },
                match:
                  reverseMatch
              }
            );
          }
        }

      } catch (error) {
        console.error(
          '❌ Socket location error:',
          error
        );

        socket.emit(
          'socket_error',
          {
            message:
              'Failed to update location.'
          }
        );
      }
    }
  );

  // Manual request for latest matches.
  socket.on(
    'request_matches',
    async ({ zone } = {}) => {
      try {
        const usn =
          userBySocket.get(socket.id);

        if (!usn || !zone) {
          return;
        }

        const matches =
          await findMatchesInZone(
            usn,
            zone
          );

        socket.emit(
          'matches_found',
          {
            zone,
            matches
          }
        );

      } catch (error) {
        console.error(
          '❌ Socket match request failed:',
          error
        );
      }
    }
  );

  // Leave current zone.
  socket.on(
    'leave_zone',
    async () => {
      try {
        const usn =
          userBySocket.get(socket.id);

        if (!usn) {
          return;
        }

        Object.keys(zonePresence)
          .forEach(zoneName => {
            zonePresence[zoneName] =
              zonePresence[zoneName].filter(
                entry =>
                  entry.usn !== usn
              );
          });

        await db.collection('users')
          .updateOne(
            { usn },
            {
              $set: {
                current_zone: null,
                last_seen: new Date()
              }
            }
          );

        socket.emit(
          'zone_left',
          {
            message:
              'You have left the zone.'
          }
        );

      } catch (error) {
        console.error(
          '❌ Leave zone error:',
          error
        );
      }
    }
  );

  // Disconnect.
  socket.on(
    'disconnect',
    async () => {
      const usn =
        userBySocket.get(socket.id);

      if (!usn) {
        console.log(
          `🔴 Socket disconnected: ${socket.id}`
        );
        return;
      }

      let removedWebPresence = false;
      Object.keys(zonePresence)
        .forEach(zoneName => {
          zonePresence[zoneName] =
            zonePresence[zoneName].filter(
              entry => {
                const isThisWebSession =
                  entry.usn === usn &&
                  entry.source !== 'scanner';
                if (isThisWebSession) {
                  removedWebPresence = true;
                }
                return !isThisWebSession;
              }
            );
        });

      try {
        if (removedWebPresence) {
          await db.collection('users')
            .updateOne(
              { usn },
              {
                $set: {
                  current_zone: null,
                  last_seen: new Date()
                }
              }
            );
        }
      } catch (error) {
        console.error(
          '❌ Disconnect DB update failed:',
          error.message
        );
      }

      socketByUser.delete(usn);
      userBySocket.delete(socket.id);

      console.log(
        `🔴 ${usn} disconnected`
      );
    }
  );
});

// ============================================================
// ERROR HANDLING - always answer with JSON, never an HTML stack trace
// ============================================================

app.use((req, res) => {
  res.status(404).json({ success: false, error: `Route not found: ${req.method} ${req.path}` });
});

app.use((error, _req, res, _next) => {
  if (error && (error.type === 'entity.parse.failed' || error instanceof SyntaxError)) {
    return res.status(400).json({ success: false, error: 'Request body is not valid JSON.' });
  }
  if (error && error.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: 'Request body is too large.' });
  }
  console.error('❌ Unhandled error:', error);
  return res.status(500).json({ success: false, error: 'Unexpected server error.' });
});

process.on('unhandledRejection', reason => {
  console.error('⚠️ Unhandled promise rejection:', reason);
});

// ============================================================
// START SERVER
// ============================================================

async function startServer() {
  try {
    await connectToDatabase();
    await setupDatabase();

    // No host argument: Node listens on every network interface (IPv4 and IPv6),
    // so both http://localhost:5000 and the laptop's Wi-Fi address work.
    server.listen(
      PORT,
      () => {
        console.log('');
        console.log(
          '================================'
        );
        console.log(
          '🚀 SKILLBEACON SERVER READY'
        );
        console.log(
          '================================'
        );
        console.log(
          `🌐 http://localhost:${PORT}`
        );
        const lan = getLanAddresses();
        if (lan.length === 0) {
          console.log('📱 Phone app URL: no Wi-Fi/LAN address found. Connect the laptop to Wi-Fi.');
        } else {
          for (const item of lan) {
            console.log(`📱 Phone app URL: http://${item.address}:${PORT}   (${item.name})`);
          }
        }
        console.log(
          '🗄️ Supabase: CONNECTED'
        );
        console.log(
          '📚 Zones: READY'
        );
        console.log(
          '🔐 Authentication: READY'
        );
        console.log(
          '👤 Profile API: READY'
        );
        console.log(
          '⚡ Socket.IO: READY'
        );
        console.log(
          '🤖 Matching Engine: READY'
        );
        console.log(
          '================================'
        );
        setInterval(() => {
          sweepExpiredScanners().catch(error =>
            console.error('Sweep failed:', error.message)
          );
        }, SCANNER_SWEEP_INTERVAL_MS);
      }
    );

  } catch (error) {
    console.error('');
    console.error(
      '❌ STARTUP FAILED'
    );
    console.error(
      error.message
    );

    process.exit(1);
  }
}

startServer();

// ============================================================
// GRACEFUL SHUTDOWN
// ============================================================

async function shutdown() {
  console.log('');
  console.log(
    '🛑 Shutting down SkillBeacon...'
  );

  try {
    // Supabase client uses HTTPS requests; there is no persistent DB socket to close.
    if (supabaseClient) console.log('✅ Supabase client stopped');
  } catch (error) {
    console.error(
      '❌ Shutdown error:',
      error.message
    );
  }

  process.exit(0);
}

process.on(
  'SIGINT',
  shutdown
);

process.on(
  'SIGTERM',
  shutdown
);