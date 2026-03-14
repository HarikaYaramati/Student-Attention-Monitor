const express = require('express');
const path = require('path');
const app = express();
const PORT = 3000;

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// ── In-memory data stores ──────────────────────────────────────────────────
const users = {
  // Pre-seeded teacher accounts
  'teacher1': { password: 'teach123', role: 'teacher', name: 'Mr. Sharma', id: 'teacher1' },
  'teacher2': { password: 'teach456', role: 'teacher', name: 'Ms. Iyer', id: 'teacher2' },
  // Pre-seeded student accounts
  'student1': { password: 'stud123', role: 'student', name: 'Rahul Kumar', id: 'student1' },
  'student2': { password: 'stud456', role: 'student', name: 'Ananya Singh', id: 'student2' },
  'student3': { password: 'stud789', role: 'student', name: 'Kiran Patel', id: 'student3' },
};

const sessions = {};   // sessionId -> session data
const quizzes = {};    // quizId -> quiz data
const quizResults = []; // all quiz submissions

// ── AUTH ──────────────────────────────────────────────────────────────────
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  const user = users[username];
  if (!user || user.password !== password) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  res.json({ success: true, user: { id: user.id, name: user.name, role: user.role, username } });
});

app.post('/api/auth/register', (req, res) => {
  const { username, password, name, role } = req.body;
  if (users[username]) return res.status(400).json({ error: 'Username already exists' });
  if (!username || !password || !name || !role) return res.status(400).json({ error: 'All fields required' });
  users[username] = { password, role, name, id: username };
  res.json({ success: true, user: { id: username, name, role, username } });
});

// ── SESSIONS ──────────────────────────────────────────────────────────────
app.post('/api/session/start', (req, res) => {
  const { userId, studentName } = req.body;
  const id = userId || Date.now().toString();
  sessions[id] = {
    id, studentName: studentName || 'Student',
    startTime: Date.now(), lastUpdate: Date.now(),
    tabSwitches: 0, faceDetected: false, score: 100,
    alerts: [], quizzesTaken: 0, quizScore: 0, online: true,
  };
  res.json({ success: true, sessionId: id });
});

app.post('/api/session/update', (req, res) => {
  const { sessionId, tabSwitches, faceDetected, score } = req.body;
  if (!sessions[sessionId]) return res.status(404).json({ error: 'Session not found' });
  Object.assign(sessions[sessionId], { tabSwitches, faceDetected, score, lastUpdate: Date.now(), online: true });
  res.json({ success: true });
});

app.post('/api/session/alert', (req, res) => {
  const { sessionId, type, message } = req.body;
  if (!sessions[sessionId]) return res.status(404).json({ error: 'Not found' });
  sessions[sessionId].alerts.push({ type, message, time: new Date().toLocaleTimeString() });
  res.json({ success: true });
});

app.get('/api/sessions', (req, res) => {
  // Mark sessions offline if no update in 15s
  const now = Date.now();
  Object.values(sessions).forEach(s => { if (now - s.lastUpdate > 15000) s.online = false; });
  res.json(Object.values(sessions));
});

app.get('/api/session/:id', (req, res) => {
  const s = sessions[req.params.id];
  if (!s) return res.status(404).json({ error: 'Not found' });
  res.json(s);
});

// ── QUIZZES ───────────────────────────────────────────────────────────────
app.post('/api/quiz/create', (req, res) => {
  const { title, questions, createdBy } = req.body;
  const id = 'quiz_' + Date.now();
  quizzes[id] = { id, title, questions, createdBy, createdAt: Date.now(), active: false };
  res.json({ success: true, quizId: id });
});

app.post('/api/quiz/activate', (req, res) => {
  const { quizId } = req.body;
  // Deactivate all quizzes first
  Object.values(quizzes).forEach(q => q.active = false);
  if (quizzes[quizId]) { quizzes[quizId].active = true; quizzes[quizId].activatedAt = Date.now(); }
  res.json({ success: true });
});

app.post('/api/quiz/deactivate', (req, res) => {
  const { quizId } = req.body;
  if (quizzes[quizId]) quizzes[quizId].active = false;
  res.json({ success: true });
});

app.get('/api/quiz/active', (req, res) => {
  const active = Object.values(quizzes).find(q => q.active);
  if (!active) return res.json({ quiz: null });
  // Don't send correct answers to students
  const safe = { ...active, questions: active.questions.map(q => ({ ...q, correct: undefined })) };
  res.json({ quiz: safe });
});

app.get('/api/quizzes', (req, res) => {
  res.json(Object.values(quizzes));
});

app.post('/api/quiz/submit', (req, res) => {
  const { quizId, sessionId, studentName, answers } = req.body;
  const quiz = quizzes[quizId];
  if (!quiz) return res.status(404).json({ error: 'Quiz not found' });

  let correct = 0;
  quiz.questions.forEach((q, i) => { if (answers[i] === q.correct) correct++; });
  const score = Math.round((correct / quiz.questions.length) * 100);

  quizResults.push({ quizId, sessionId, studentName, answers, score, correct, total: quiz.questions.length, time: new Date().toLocaleTimeString() });

  if (sessions[sessionId]) {
    sessions[sessionId].quizzesTaken++;
    sessions[sessionId].quizScore = score;
  }

  res.json({ success: true, score, correct, total: quiz.questions.length });
});

app.get('/api/quiz/:id/results', (req, res) => {
  const results = quizResults.filter(r => r.quizId === req.params.id);
  res.json(results);
});

// ── BROADCAST ALERT (teacher → all students) ──────────────────────────────
app.post('/api/alert/broadcast', (req, res) => {
  const { message, type } = req.body;
  const broadcast = { message, type: type || 'info', time: new Date().toLocaleTimeString(), id: Date.now() };
  // Store globally so students can poll
  if (!global.broadcasts) global.broadcasts = [];
  global.broadcasts.push(broadcast);
  // Keep only last 20
  if (global.broadcasts.length > 20) global.broadcasts = global.broadcasts.slice(-20);
  res.json({ success: true });
});

app.get('/api/alerts/broadcast', (req, res) => {
  const since = parseInt(req.query.since || '0');
  const alerts = (global.broadcasts || []).filter(a => a.id > since);
  res.json(alerts);
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, () => {
  console.log(`\n✅ AttentionIQ v2 running at: http://localhost:${PORT}`);
  console.log(`\n📋 Demo Accounts:`);
  console.log(`   Teacher: teacher1 / teach123`);
  console.log(`   Teacher: teacher2 / teach456`);
  console.log(`   Student: student1 / stud123`);
  console.log(`   Student: student2 / stud456`);
  console.log(`   Student: student3 / stud789\n`);
});
