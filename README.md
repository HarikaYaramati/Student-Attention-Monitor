# AttentionIQ v2 — Setup Guide

## Project Structure
```
attention-iq-v2/
├── server.js           ← Node.js backend (Express API)
├── package.json        ← Dependencies
└── public/
    ├── index.html      ← Main frontend
    ├── style.css       ← Styles
    └── app.js          ← All frontend logic
```

## Setup Steps

### 1. Open in VS Code
Open the `attention-iq-v2` folder in VS Code.

### 2. Open Terminal
Press `Ctrl + `` ` `` (backtick) to open terminal.

### 3. Install dependencies
```bash
npm install
```

### 4. Start the server
```bash
node server.js
```

You'll see:
```
✅ AttentionIQ v2 running at: http://localhost:3000

📋 Demo Accounts:
   Teacher: teacher1 / teach123
   Teacher: teacher2 / teach456
   Student: student1 / stud123
   Student: student2 / stud456
   Student: student3 / stud789
```

### 5. Open browser
Go to: **http://localhost:3000**

---

## Features

### Login / Register
- Separate login for Students and Teachers
- Register new accounts with role selection
- Demo accounts pre-loaded

### Student Features
- Camera monitoring (face detection)
- Tab-switch detection & counting
- Real-time attention score (face + tab focus)
- Live alerts (face not detected, tab switch, teacher messages)
- Fullscreen enforcement warning
- Quiz popup (auto-appears when teacher activates a quiz)

### Teacher Features
- Live student dashboard (auto-updates every 3s)
- Attention score per student with bar chart
- Tab switch count, face status, quiz scores
- Broadcast alert to all students
- Create quizzes with multiple choice questions
- Send/stop quizzes live
- View quiz results with scores

---

## API Endpoints

| Method | URL | Description |
|--------|-----|-------------|
| POST | /api/auth/login | Login |
| POST | /api/auth/register | Register |
| POST | /api/session/start | Start student session |
| POST | /api/session/update | Sync student data |
| GET  | /api/sessions | All sessions (teacher) |
| POST | /api/quiz/create | Create a quiz |
| POST | /api/quiz/activate | Send quiz to students |
| GET  | /api/quiz/active | Get active quiz (student polls) |
| POST | /api/quiz/submit | Submit quiz answers |
| GET  | /api/quiz/:id/results | Quiz results |
| POST | /api/alert/broadcast | Send alert to all students |
| GET  | /api/alerts/broadcast | Poll for new alerts |
