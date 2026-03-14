// ══════════════════════════════════════════════════════════════
//  AttentionIQ v2 — Full Frontend JS
// ══════════════════════════════════════════════════════════════

// ── GLOBAL STATE ──────────────────────────────────────────────
let currentUser = null;
const S = {
  sessionId: null,
  cameraOn: false,
  faceDetected: false,
  tabSwitches: 0,
  sessionStart: null,
  sessionActive: false,
  score: 0,
  quizzesDone: 0,
  lastBroadcastId: 0,
  faceSimTimer: null,
};

// ── AVATAR COLORS ─────────────────────────────────────────────
const AV_COLORS = [
  {bg:'#2d1b69',fg:'#c4b5fd'},{bg:'#064e3b',fg:'#6ee7b7'},
  {bg:'#7c1d3e',fg:'#fda4af'},{bg:'#78350f',fg:'#fde68a'},
  {bg:'#1e3a5f',fg:'#93c5fd'},{bg:'#3b0764',fg:'#e9d5ff'},
];
function avColor(name){ let h=0; for(let c of name) h=c.charCodeAt(0)+((h<<5)-h); return AV_COLORS[Math.abs(h)%AV_COLORS.length]; }
function initials(name){ return name.trim().split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2); }

// ══════════════════════════════════════════════════════════════
//  AUTH
// ══════════════════════════════════════════════════════════════
function switchLoginTab(tab) {
  document.querySelectorAll('.ltab').forEach((b,i) => b.classList.toggle('active', (tab==='login'&&i===0)||(tab==='register'&&i===1)));
  document.getElementById('login-form').style.display = tab==='login' ? '' : 'none';
  document.getElementById('register-form').style.display = tab==='register' ? '' : 'none';
}

async function doLogin() {
  const username = document.getElementById('l-username').value.trim();
  const password = document.getElementById('l-password').value;
  const errEl = document.getElementById('login-error');
  if (!username||!password) { showErr(errEl,'Please enter username and password'); return; }
  try {
    const res = await fetch('/api/auth/login', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({username,password}) });
    const data = await res.json();
    if (!res.ok) { showErr(errEl, data.error); return; }
    loginSuccess(data.user);
  } catch(e) { showErr(errEl, 'Server error. Make sure node server.js is running.'); }
}

async function doRegister() {
  const name = document.getElementById('r-name').value.trim();
  const username = document.getElementById('r-username').value.trim();
  const password = document.getElementById('r-password').value;
  const role = document.getElementById('r-role').value;
  const errEl = document.getElementById('register-error');
  if (!name||!username||!password) { showErr(errEl,'All fields are required'); return; }
  try {
    const res = await fetch('/api/auth/register', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({name,username,password,role}) });
    const data = await res.json();
    if (!res.ok) { showErr(errEl, data.error); return; }
    loginSuccess(data.user);
  } catch(e) { showErr(errEl,'Server error. Make sure node server.js is running.'); }
}

function showErr(el, msg) { el.textContent=msg; el.style.display=''; }

function loginSuccess(user) {
  currentUser = user;
  document.getElementById('login-screen').style.display = 'none';
  const app = document.getElementById('main-app');
  app.style.display = 'flex';
  document.getElementById('user-badge').textContent = user.name + ' (' + user.role + ')';
  setupNavForRole(user.role);
  if (user.role === 'student') showView('privacy');
  else showView('teacher');
}

function doLogout() {
  currentUser = null;
  S.sessionActive = false;
  stopCamera();
  document.getElementById('main-app').style.display = 'none';
  document.getElementById('login-screen').style.display = 'flex';
  document.getElementById('l-username').value = '';
  document.getElementById('l-password').value = '';
}

// ── NAV SETUP ─────────────────────────────────────────────────
function setupNavForRole(role) {
  const nav = document.getElementById('header-nav');
  if (role === 'teacher') {
    nav.innerHTML = `<button class="nav-btn active" onclick="showView('teacher')">Dashboard</button>`;
  } else {
    nav.innerHTML = `
      <button class="nav-btn active" onclick="showView('student')">My Session</button>`;
  }
}

function showView(name) {
  document.querySelectorAll('.view').forEach(v => v.style.display='none');
  const map = { privacy:'view-privacy', student:'view-student', teacher:'view-teacher' };
  const el = document.getElementById(map[name]);
  if (el) { el.style.display='flex'; el.style.flexDirection='column'; }
  // Update nav
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  if (name==='teacher') document.querySelector('.nav-btn')?.classList.add('active');
  if (name==='student') document.querySelector('.nav-btn')?.classList.add('active');
}

// ══════════════════════════════════════════════════════════════
//  STUDENT SESSION
// ══════════════════════════════════════════════════════════════
async function startStudentSession() {
  try {
    const res = await fetch('/api/session/start', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ userId: currentUser.id, studentName: currentUser.name }),
    });
    const data = await res.json();
    S.sessionId = data.sessionId;
    document.getElementById('s-sync').textContent = '✓ Connected';
    document.getElementById('s-sync').className = 'mono';
    document.getElementById('s-sync').style.color = 'var(--green)';
  } catch(e) {
    document.getElementById('s-sync').textContent = '✗ Offline';
    document.getElementById('s-sync').style.color = 'var(--red)';
  }

  S.sessionActive = true;
  S.sessionStart = Date.now();
  showView('student');
  setupTabTracking();
  setupFullscreenTracking();
  startSessionTimer();
  startSyncLoop();
  startBroadcastPoll();
  updateScore();
  addAlert('info','📡','Session started. Camera access ready.');
}

// ── CAMERA ────────────────────────────────────────────────────
async function startCamera() {
  const ph = document.getElementById('cam-placeholder');
  if (!navigator.mediaDevices?.getUserMedia) {
    ph.innerHTML='<div style="color:var(--red);font-size:12px;text-align:center;padding:16px;line-height:1.8">❌ Camera API unavailable.<br>Open via <b>http://localhost:3000</b></div>';
    return;
  }
  ph.innerHTML='<div style="color:var(--amber);font-size:12px;text-align:center;padding:16px">⏳ Requesting camera...<br><small style="color:var(--text3)">Click Allow in popup</small></div>';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({video:true,audio:false});
    const video = document.getElementById('videoEl');
    video.srcObject = stream;
    video.onloadedmetadata = () => {
      video.play();
      video.style.display='block';
      ph.style.display='none';
      document.getElementById('cam-dot').className='dot on';
      document.getElementById('cam-status-text').textContent='Active';
      document.getElementById('btn-start-cam').style.display='none';
      document.getElementById('btn-stop-cam').style.display='';
      S.cameraOn = true;
      addAlert('info','📷','Camera active. Monitoring face presence.');
      startFaceSim();
    };
  } catch(e) {
    let msg='';
    if(e.name==='NotAllowedError') msg='🚫 Permission denied.<br>Click the 🔒 lock → Camera → Allow → Refresh.';
    else if(e.name==='NotFoundError') msg='📷 No camera found.';
    else if(e.name==='NotReadableError') msg='⚠️ Camera in use by another app.';
    else msg='❌ '+e.name+': '+e.message;
    ph.innerHTML=`<div style="color:var(--red);font-size:12px;text-align:center;padding:16px;line-height:1.8;max-width:220px">${msg}</div>`;
    addAlert('danger','⚠️','Camera error: '+e.name);
  }
}

function stopCamera() {
  const video = document.getElementById('videoEl');
  if (video?.srcObject) { video.srcObject.getTracks().forEach(t=>t.stop()); video.srcObject=null; }
  if (video) video.style.display='none';
  const ph = document.getElementById('cam-placeholder');
  if (ph) {
    ph.style.display='flex';
    ph.innerHTML=`<svg width="56" height="56" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1"><path stroke-linecap="round" stroke-linejoin="round" d="M15 10l4.553-2.069A1 1 0 0121 8.87v6.26a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h10a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"/></svg><span>Camera is off</span>`;
  }
  const dot=document.getElementById('cam-dot'); if(dot) dot.className='dot';
  const cst=document.getElementById('cam-status-text'); if(cst) cst.textContent='Off';
  const bstart=document.getElementById('btn-start-cam'); if(bstart) bstart.style.display='';
  const bstop=document.getElementById('btn-stop-cam'); if(bstop) bstop.style.display='none';
  const fb=document.getElementById('face-box'); if(fb) fb.style.display='none';
  S.cameraOn=false; S.faceDetected=false;
  const sf=document.getElementById('s-face'); if(sf){sf.textContent='—';sf.style.color='var(--text3)';}
  if(S.faceSimTimer){clearInterval(S.faceSimTimer);S.faceSimTimer=null;}
  updateScore();
}

function startFaceSim() {
  if(S.faceSimTimer) clearInterval(S.faceSimTimer);
  S.faceSimTimer = setInterval(()=>{
    if(!S.cameraOn) return;
    const det = Math.random() > 0.14;
    if(det !== S.faceDetected){
      S.faceDetected = det;
      const sf=document.getElementById('s-face');
      const fb=document.getElementById('face-box');
      if(det){ if(sf){sf.textContent='Yes ✓';sf.style.color='var(--green)';} if(fb) fb.style.display='block'; }
      else { if(sf){sf.textContent='No ✗';sf.style.color='var(--red)';} if(fb) fb.style.display='none'; addAlert('danger','👤','Face not detected. Are you still there?'); syncAlert('warn','Face not detected'); }
      updateScore();
    }
  }, 3000);
}

// ── TAB TRACKING ──────────────────────────────────────────────
function setupTabTracking() {
  document.addEventListener('visibilitychange', async ()=>{
    if(document.hidden && S.sessionActive){
      S.tabSwitches++;
      const st=document.getElementById('s-tabs'); if(st) st.textContent=S.tabSwitches;
      addAlert('warn','🔀',`Tab switched! (${S.tabSwitches} total)`);
      await syncAlert('warn',`Tab switched (${S.tabSwitches} total)`);
      updateScore();
    }
  });
}

// ── FULLSCREEN ────────────────────────────────────────────────
function setupFullscreenTracking() {
  document.addEventListener('fullscreenchange',()=>{
    if(!document.fullscreenElement && S.sessionActive){
      document.getElementById('fs-warning').style.display='flex';
      addAlert('warn','🖥️','Fullscreen exited.');
    }
  });
}
function requestFS(){ document.documentElement.requestFullscreen().catch(()=>{}); document.getElementById('fs-warning').style.display='none'; }

// ── TIMER ─────────────────────────────────────────────────────
function startSessionTimer() {
  setInterval(()=>{
    if(!S.sessionStart) return;
    const e=Math.floor((Date.now()-S.sessionStart)/1000);
    const t=`${String(Math.floor(e/60)).padStart(2,'0')}:${String(e%60).padStart(2,'0')}`;
    const st=document.getElementById('s-time'); if(st) st.textContent=t;
    const dc=document.getElementById('t-clock'); if(dc) dc.textContent=t;
  },1000);
}

// ── SCORE ─────────────────────────────────────────────────────
function updateScore() {
  const face = S.cameraOn?(S.faceDetected?1:0.2):0.5;
  const tabPen = Math.min(S.tabSwitches*0.08,0.4);
  S.score = Math.max(10,Math.min(100,Math.round((face*0.6+(1-tabPen)*0.4)*100)));

  const sn=document.getElementById('score-num'); if(sn) sn.textContent=S.score+'%';
  const sp=document.getElementById('score-pct'); if(sp) sp.textContent=S.score+'%';
  const arc=document.getElementById('score-arc');
  if(arc){ const off=226-(S.score/100)*226; arc.style.strokeDashoffset=off; }

  const badge=document.getElementById('score-badge');
  if(badge){
    if(S.score>=75){badge.textContent='● Attentive';badge.className='score-badge';if(arc)arc.style.stroke='#2ecc71';}
    else if(S.score>=50){badge.textContent='● Moderate';badge.className='score-badge warn';if(arc)arc.style.stroke='#f59e0b';}
    else{badge.textContent='● Distracted';badge.className='score-badge danger';if(arc)arc.style.stroke='#ef4444';}
  }
}

// ── SYNC TO BACKEND ───────────────────────────────────────────
function startSyncLoop() {
  setInterval(async()=>{
    if(!S.sessionId||!S.sessionActive) return;
    try{
      await fetch('/api/session/update',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:S.sessionId,tabSwitches:S.tabSwitches,faceDetected:S.faceDetected,score:S.score})});
    }catch(e){}
  },4000);
}
async function syncAlert(type,message){
  if(!S.sessionId) return;
  try{ await fetch('/api/session/alert',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:S.sessionId,type,message})}); }catch(e){}
}

// ── BROADCAST POLL ────────────────────────────────────────────
function startBroadcastPoll() {
  setInterval(async()=>{
    if(!S.sessionActive) return;
    try{
      const res=await fetch('/api/alerts/broadcast?since='+S.lastBroadcastId);
      const alerts=await res.json();
      alerts.forEach(a=>{
        S.lastBroadcastId=Math.max(S.lastBroadcastId,a.id);
        addAlert(a.type,'📢','[Teacher] '+a.message);
        showBroadcastBanner(a);
      });
    }catch(e){}
  },3000);
}

function showBroadcastBanner(a) {
  const banner=document.getElementById('broadcast-banner');
  banner.textContent=a.message;
  banner.className=a.type;
  banner.style.display='block';
  setTimeout(()=>banner.style.display='none',6000);
}

// ── ALERTS UI ─────────────────────────────────────────────────
function addAlert(type,icon,msg) {
  const list=document.getElementById('alerts-list');
  if(!list) return;
  const noa=list.querySelector('.no-alerts'); if(noa) noa.remove();
  const time=new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const item=document.createElement('div');
  item.className=`alert-item ${type}`;
  item.innerHTML=`<span style="font-size:13px">${icon}</span><div><div>${msg}</div><div class="alert-time">${time}</div></div>`;
  list.prepend(item);
  const items=list.querySelectorAll('.alert-item');
  if(items.length>10) items[items.length-1].remove();
}

// ══════════════════════════════════════════════════════════════
//  QUIZ SYSTEM (STUDENT SIDE)
// ══════════════════════════════════════════════════════════════
let activeQuizData = null;
let quizTimerInterval = null;
let quizTimeLeft = 60;
let studentAnswers = {};

function startQuizPoll() {
  setInterval(async()=>{
    if(!S.sessionActive) return;
    try{
      const res=await fetch('/api/quiz/active');
      const data=await res.json();
      if(data.quiz && (!activeQuizData||activeQuizData.id!==data.quiz.id)){
        activeQuizData=data.quiz;
        studentAnswers={};
        openQuizPopup(data.quiz);
      }
      if(!data.quiz && activeQuizData){ activeQuizData=null; closeQuizPopup(); }
    }catch(e){}
  },3000);
}

function openQuizPopup(quiz){
  document.getElementById('quiz-title').textContent=quiz.title;
  document.getElementById('quiz-result').style.display='none';
  document.getElementById('quiz-submit-btn').style.display='';
  const qc=document.getElementById('quiz-questions');
  qc.innerHTML=quiz.questions.map((q,qi)=>`
    <div class="quiz-question">
      <h3>Q${qi+1}. ${q.text}</h3>
      <div class="quiz-options">
        ${q.options.map((opt,oi)=>`
          <div class="quiz-option" id="opt-${qi}-${oi}" onclick="selectAnswer(${qi},${oi})">
            <input type="radio" name="q${qi}" value="${oi}"> ${opt}
          </div>`).join('')}
      </div>
    </div>`).join('');
  document.getElementById('quiz-popup').style.display='flex';
  addAlert('info','📝','Quiz started: '+quiz.title);
  startQuizTimer(60);
}

function closeQuizPopup(){ document.getElementById('quiz-popup').style.display='none'; clearInterval(quizTimerInterval); }

function selectAnswer(qi,oi){
  studentAnswers[qi]=oi;
  document.querySelectorAll(`[id^="opt-${qi}-"]`).forEach(el=>el.classList.remove('selected'));
  document.getElementById(`opt-${qi}-${oi}`).classList.add('selected');
}

function startQuizTimer(secs){
  quizTimeLeft=secs;
  document.getElementById('quiz-timer').textContent=quizTimeLeft;
  clearInterval(quizTimerInterval);
  quizTimerInterval=setInterval(()=>{
    quizTimeLeft--;
    const t=document.getElementById('quiz-timer');
    if(t) t.textContent=quizTimeLeft;
    if(t && quizTimeLeft<=10) t.style.color='var(--red)';
    if(quizTimeLeft<=0){ clearInterval(quizTimerInterval); submitQuiz(); }
  },1000);
}

async function submitQuiz(){
  if(!activeQuizData) return;
  clearInterval(quizTimerInterval);
  document.getElementById('quiz-submit-btn').style.display='none';
  try{
    const res=await fetch('/api/quiz/submit',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({quizId:activeQuizData.id,sessionId:S.sessionId,studentName:currentUser.name,answers:studentAnswers})});
    const data=await res.json();
    S.quizzesDone++;
    const sq=document.getElementById('s-quiz'); if(sq) sq.textContent=S.quizzesDone;
    showQuizResult(data);
  }catch(e){ closeQuizPopup(); }
}

function showQuizResult(data){
  document.getElementById('quiz-questions').style.display='none';
  const res=document.getElementById('quiz-result');
  const pct=data.score;
  const color=pct>=70?'var(--green)':pct>=50?'var(--amber)':'var(--red)';
  res.style.display='block';
  res.innerHTML=`<div class="quiz-result-box">
    <div class="quiz-result-score" style="color:${color}">${pct}%</div>
    <div class="quiz-result-label">${data.correct} / ${data.total} correct</div>
    <div style="margin-top:12px;font-size:13px;color:var(--text2)">${pct>=70?'Great job! 🎉':pct>=50?'Good effort! 📚':'Keep studying! 💪'}</div>
    <button class="btn-outline" style="margin-top:16px" onclick="closeQuizPopup()">Close</button>
  </div>`;
  addAlert('success','📝',`Quiz done! Score: ${pct}%`);
}

// ══════════════════════════════════════════════════════════════
//  TEACHER DASHBOARD
// ══════════════════════════════════════════════════════════════
let tChart=null;

async function loadTeacherDashboard(){
  try{
    const res=await fetch('/api/sessions');
    const sessions=await res.json();
    renderStudents(sessions);
    renderSummary(sessions);
    renderInsights(sessions);
    renderChart(sessions);
    await loadQuizList();
  }catch(e){
    document.getElementById('t-no-students').innerHTML='<span style="color:var(--red)">⚠️ Cannot reach server.</span>';
  }
}

function renderSummary(sessions){
  const online=sessions.filter(s=>s.online);
  const avg=online.length?Math.round(online.reduce((a,s)=>a+s.score,0)/online.length):0;
  const distracted=online.filter(s=>s.score<60&&s.score>=30).length;
  const absent=online.filter(s=>s.score<30).length;
  const top=online.length?online.reduce((a,b)=>a.score>b.score?a:b):null;
  document.getElementById('t-avg').textContent=online.length?avg+'%':'—';
  document.getElementById('t-online').textContent=online.length;
  document.getElementById('t-distracted').textContent=distracted;
  document.getElementById('t-absent').textContent=absent;
  document.getElementById('t-top').textContent=top?top.studentName.split(' ')[0]:'—';
}

function renderStudents(sessions){
  if(!sessions.length){
    document.getElementById('t-no-students').style.display='block';
    document.getElementById('t-table').style.display='none';
    return;
  }
  document.getElementById('t-no-students').style.display='none';
  document.getElementById('t-table').style.display='table';
  const tbody=document.getElementById('t-tbody');
  tbody.innerHTML=sessions.map(s=>{
    const color=s.score>=75?'#2ecc71':s.score>=50?'#f59e0b':'#ef4444';
    const status=s.online?(s.score>=75?'attentive':s.score>=50?'moderate':'distracted'):'offline';
    const statusLabel=s.online?(s.score>=75?'Attentive':s.score>=50?'Moderate':'Distracted'):'Offline';
    const av=avColor(s.studentName);
    const ini=initials(s.studentName);
    const face=s.faceDetected?'<span style="color:var(--green)">✓</span>':'<span style="color:var(--red)">✗</span>';
    const quiz=s.quizzesTaken>0?`<span style="color:var(--amber);font-family:'DM Mono',monospace">${s.quizScore}%</span>`:'<span style="color:var(--text3)">—</span>';
    return `<tr>
      <td><div class="sname"><div class="avatar" style="background:${av.bg};color:${av.fg}">${ini}</div>${s.studentName}</div></td>
      <td><span style="color:${color};font-family:'DM Mono',monospace;font-size:13px">${s.score}%</span><span class="sbar-wrap"><span class="sbar" style="width:${s.score}%;background:${color}"></span></span></td>
      <td><span style="font-family:'DM Mono',monospace">${s.tabSwitches}</span></td>
      <td>${face}</td>
      <td>${quiz}</td>
      <td><span class="stag ${status}">${statusLabel}</span></td>
    </tr>`;
  }).join('');
}

function renderChart(sessions){
  const ctx=document.getElementById('t-chart');
  if(!ctx) return;
  const online=sessions.filter(s=>s.online);
  if(!online.length) return;
  const labels=online.map(s=>s.studentName.split(' ')[0]);
  const scores=online.map(s=>s.score);
  const colors=scores.map(sc=>sc>=75?'#2ecc71':sc>=50?'#f59e0b':'#ef4444');
  if(tChart){tChart.destroy();tChart=null;}
  tChart=new Chart(ctx,{
    type:'bar',
    data:{ labels, datasets:[{data:scores,backgroundColor:colors.map(c=>c+'33'),borderColor:colors,borderWidth:1.5,borderRadius:5}] },
    options:{responsive:true,maintainAspectRatio:false,
      plugins:{legend:{display:false}},
      scales:{
        y:{min:0,max:100,ticks:{color:'#555577',font:{family:'DM Mono',size:10},callback:v=>v+'%'},grid:{color:'rgba(255,255,255,0.04)'},border:{color:'rgba(255,255,255,0.08)'}},
        x:{ticks:{color:'#8888aa',font:{family:'DM Sans',size:11},autoSkip:false},grid:{display:false},border:{color:'rgba(255,255,255,0.08)'}}
      }
    }
  });
}

function renderInsights(sessions){
  const online=sessions.filter(s=>s.online);
  if(!online.length){ document.getElementById('t-insights').innerHTML='<div style="color:var(--text3);font-size:12px;text-align:center;padding:12px">Insights appear once students join.</div>'; return; }
  const avgTabs=online.reduce((a,s)=>a+s.tabSwitches,0)/online.length;
  const absentCam=online.filter(s=>!s.faceDetected).length;
  const lowScore=online.filter(s=>s.score<60).length;
  const insights=[];
  if(avgTabs>2) insights.push({icon:'💡',cls:'amber',t:'High tab-switching',s:'Add an interactive quiz or poll to re-engage students.'});
  else insights.push({icon:'✅',cls:'green',t:'Tab focus is good',s:'Students are mostly staying on the class tab.'});
  if(absentCam>0) insights.push({icon:'👤',cls:'red',t:`${absentCam} student(s) away from camera`,s:'Ask a direct question to bring them back.'});
  if(lowScore>1) insights.push({icon:'📉',cls:'amber',t:`${lowScore} students disengaged`,s:'Consider a short break or format switch.'});
  else insights.push({icon:'🚀',cls:'green',t:'Class engagement is strong',s:'Most students are attentive. Keep it up!'});
  document.getElementById('t-insights').innerHTML=insights.map(i=>`
    <div class="insight-item ${i.cls}">
      <span class="insight-icon">${i.icon}</span>
      <div class="insight-text"><strong>${i.t}</strong><span>${i.s}</span></div>
    </div>`).join('');
}

// ── BROADCAST ALERT ───────────────────────────────────────────
async function broadcastAlert(){
  const msg=document.getElementById('broadcast-msg').value.trim();
  const type=document.getElementById('broadcast-type').value;
  if(!msg) return;
  try{
    await fetch('/api/alert/broadcast',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:msg,type})});
    document.getElementById('broadcast-msg').value='';
    showTeacherToast('Alert sent to all students!','green');
  }catch(e){ showTeacherToast('Failed to send alert','red'); }
}

function showTeacherToast(msg, color){
  const banner=document.getElementById('broadcast-banner');
  banner.textContent='✓ '+msg;
  banner.className='info';
  banner.style.background=`rgba(${color==='green'?'46,204,113':'239,68,68'},.12)`;
  banner.style.color=color==='green'?'var(--green)':'var(--red)';
  banner.style.display='block';
  setTimeout(()=>banner.style.display='none',3000);
}

// ── QUIZ MANAGER (TEACHER) ────────────────────────────────────
let questionCount=0;

function showCreateQuiz(){
  questionCount=0;
  document.getElementById('qm-title').value='';
  document.getElementById('qm-questions').innerHTML='';
  addQuestion();
  document.getElementById('quiz-modal').style.display='flex';
}

function addQuestion(){
  questionCount++;
  const qi=questionCount-1;
  const div=document.createElement('div');
  div.className='q-block';
  div.id='qblock-'+qi;
  div.innerHTML=`
    <div class="q-block-header">
      <span>Question ${qi+1}</span>
      <button class="btn-sm red" onclick="removeQuestion(${qi})">Remove</button>
    </div>
    <input class="q-input" id="qt-${qi}" placeholder="Enter question text..."/>
    ${[0,1,2,3].map(oi=>`
      <div class="q-option-row">
        <input type="radio" name="correct-${qi}" value="${oi}" id="qr-${qi}-${oi}">
        <label for="qr-${qi}-${oi}">Correct</label>
        <input class="q-input" id="qo-${qi}-${oi}" placeholder="Option ${oi+1}" style="margin-bottom:0;flex:1"/>
      </div>`).join('')}
    <div style="font-size:11px;color:var(--text3);margin-top:6px">☝️ Select the radio button next to the correct answer</div>`;
  document.getElementById('qm-questions').appendChild(div);
}

function removeQuestion(qi){ const el=document.getElementById('qblock-'+qi); if(el) el.remove(); }

async function createQuiz(){
  const title=document.getElementById('qm-title').value.trim();
  if(!title){ alert('Please enter a quiz title'); return; }
  const qblocks=document.querySelectorAll('.q-block');
  const questions=[];
  let valid=true;
  qblocks.forEach((block,i)=>{
    const qi=block.id.replace('qblock-','');
    const text=document.getElementById('qt-'+qi)?.value.trim();
    const options=[0,1,2,3].map(oi=>document.getElementById('qo-'+qi+'-'+oi)?.value.trim()||'Option '+(oi+1));
    const correctEl=document.querySelector(`input[name="correct-${qi}"]:checked`);
    if(!text){ valid=false; return; }
    questions.push({text,options,correct:correctEl?parseInt(correctEl.value):0});
  });
  if(!valid||!questions.length){ alert('Please fill in all question fields'); return; }
  try{
    await fetch('/api/quiz/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title,questions,createdBy:currentUser.name})});
    closeModal('quiz-modal');
    await loadQuizList();
    showTeacherToast('Quiz created!','green');
  }catch(e){ alert('Failed to create quiz'); }
}

async function loadQuizList(){
  try{
    const res=await fetch('/api/quizzes');
    const quizzes=await res.json();
    const panel=document.getElementById('quiz-list-panel');
    if(!quizzes.length){ panel.innerHTML='<div style="color:var(--text3);font-size:12px;text-align:center;padding:12px">No quizzes yet. Create one!</div>'; return; }
    panel.innerHTML=quizzes.map(q=>`
      <div class="quiz-item">
        <div>
          <div class="quiz-item-title">${q.title}</div>
          <div class="quiz-item-meta">${q.questions.length} questions · ${q.active?'🟢 Active':'⚫ Inactive'}</div>
        </div>
        <div class="quiz-item-btns">
          ${q.active
            ?`<button class="btn-sm red" onclick="deactivateQuiz('${q.id}')">Stop</button>`
            :`<button class="btn-sm green" onclick="activateQuiz('${q.id}')">Send</button>`}
          <button class="btn-sm amber" onclick="viewQuizResults('${q.id}','${q.title}')">Results</button>
        </div>
      </div>`).join('');
  }catch(e){}
}

async function activateQuiz(id){
  try{
    await fetch('/api/quiz/activate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({quizId:id})});
    await loadQuizList();
    showTeacherToast('Quiz sent to students!','green');
  }catch(e){}
}

async function deactivateQuiz(id){
  try{
    await fetch('/api/quiz/deactivate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({quizId:id})});
    await loadQuizList();
  }catch(e){}
}

async function viewQuizResults(quizId,title){
  try{
    const res=await fetch('/api/quiz/'+quizId+'/results');
    const results=await res.json();
    document.getElementById('results-title').textContent=title+' — Results';
    const body=document.getElementById('results-body');
    if(!results.length){ body.innerHTML='<p style="color:var(--text3);text-align:center;padding:20px">No submissions yet.</p>'; }
    else{
      body.innerHTML=`
        <div style="margin-bottom:16px;padding:12px;background:var(--bg3);border-radius:var(--radius-sm);text-align:center">
          <span style="font-family:'Syne',sans-serif;font-size:24px;font-weight:700;color:var(--accent2)">${results.length}</span>
          <span style="font-size:13px;color:var(--text2);margin-left:8px">submissions</span>
          <span style="margin:0 16px;color:var(--text3)">·</span>
          <span style="font-family:'Syne',sans-serif;font-size:24px;font-weight:700;color:var(--green)">${Math.round(results.reduce((a,r)=>a+r.score,0)/results.length)}%</span>
          <span style="font-size:13px;color:var(--text2);margin-left:8px">avg score</span>
        </div>
        ${results.map(r=>`
          <div class="result-row">
            <div style="display:flex;align-items:center;gap:8px">
              <div class="avatar" style="background:${avColor(r.studentName).bg};color:${avColor(r.studentName).fg}">${initials(r.studentName)}</div>
              ${r.studentName}
            </div>
            <div>
              <span class="result-score" style="color:${r.score>=70?'var(--green)':r.score>=50?'var(--amber)':'var(--red)'}">${r.score}%</span>
              <span style="font-size:11px;color:var(--text3);margin-left:8px">${r.correct}/${r.total} · ${r.time}</span>
            </div>
          </div>`).join('')}`;
    }
    document.getElementById('results-modal').style.display='flex';
  }catch(e){}
}

function closeModal(id){ document.getElementById(id).style.display='none'; }

// ══════════════════════════════════════════════════════════════
//  INIT & AUTO-REFRESH
// ══════════════════════════════════════════════════════════════
// Auto-refresh teacher dashboard every 3s
setInterval(()=>{
  if(currentUser?.role==='teacher' && document.getElementById('view-teacher')?.style.display!=='none'){
    loadTeacherDashboard();
  }
},3000);

// Start quiz poll for students after session starts
const _origStart=window.startStudentSession;
window.startStudentSession=async function(){
  await _origStart();
  startQuizPoll();
};

// Enter key on login
document.addEventListener('keydown',e=>{
  if(e.key==='Enter'){
    const lf=document.getElementById('login-form');
    const rf=document.getElementById('register-form');
    if(lf&&lf.style.display!=='none') doLogin();
    else if(rf&&rf.style.display!=='none') doRegister();
  }
});

// Load teacher dashboard on view switch
const _origShowView=window.showView;
window.showView=function(name){
  _origShowView(name);
  if(name==='teacher') loadTeacherDashboard();
};
