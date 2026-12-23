// ⚠️ ЗАМЕНИ НА ССЫЛКУ ИЗ КОНСОЛИ PTERODACTYL
const SERVER_URL = 'wss://needed-legislature-graph-acceptable.trycloudflare.com';

let socket = null;
let tgUser = null;
let allUsers = [];
let currentCall = null;
let audioContext = null;
let ringtoneInterval = null;

// Звук идёт через сервер
let micStream = null, micNodes = null, workletReady = null;
let playAt = 0, playing = [];

const tg = window.Telegram?.WebApp;
const mobileTelegram = !!(tg?.initData && (
    ['android', 'android_x', 'ios'].includes((tg.platform || '').toLowerCase()) ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
));

if (tg) {
    tg.ready();
    if (mobileTelegram) {
        tg.expand();
        // чтобы слайд вниз не сворачивал мини-приложение на телефоне
        try { tg.disableVerticalSwipes(); } catch (_) {}
    }
    tgUser = null;
}

function initAudioContext() {
    // чтобы iPhone играл звук даже с выключенным звонком
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (_) {}
    if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state !== 'running') audioContext.resume();
}
document.body.addEventListener('pointerdown', initAudioContext);
document.body.addEventListener('click', initAudioContext);

// --- ЗВУКИ ---
function playBeep(freq, duration) {
    if (!audioContext) return;
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    osc.connect(gain); gain.connect(audioContext.destination);
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.1, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
    osc.start(); osc.stop(audioContext.currentTime + duration);
}

function startRingtone(isCaller) {
    initAudioContext();
    stopRingtone();
    ringtoneInterval = setInterval(() => {
        if (isCaller) playBeep(425, 1.0);
        else { playBeep(800, 0.2); setTimeout(() => playBeep(1000, 0.2), 250); }
    }, isCaller ? 4000 : 1500);
}
function stopRingtone() { if (ringtoneInterval) clearInterval(ringtoneInterval); }

// --- МИКРОФОН И ДИНАМИК ---
async function startMic() {
    if (micStream) return true;
    try {
        initAudioContext();
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        workletReady = workletReady || audioContext.audioWorklet.addModule('pcm-worklet.js?v=1');
        await workletReady;
        // пока ждали разрешение, звонок могли отменить
        if (!currentCall || micStream) { stream.getTracks().forEach(t => t.stop()); return !!micStream; }
        micStream = stream;
        const source = audioContext.createMediaStreamSource(stream);
        const node = new AudioWorkletNode(audioContext, 'pcm');
        const mute = audioContext.createGain();
        mute.gain.value = 0;
        source.connect(node); node.connect(mute); mute.connect(audioContext.destination);
        node.port.onmessage = (e) => {
            if (currentCall && currentCall.status !== 'ringing' && socket.connected)
                socket.emit('audio', { callId: currentCall.callId, pcm: e.data });
        };
        micNodes = [source, node, mute];
        return true;
    } catch (err) {
        console.error(err);
        workletReady = null;
        showToast('РАЗРЕШИТЕ МИКРОФОН В БРАУЗЕРЕ!');
        return false;
    }
}

function stopAudio() {
    if (micNodes) { micNodes[1].port.onmessage = null; micNodes.forEach(n => n.disconnect()); micNodes = null; }
    if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
    playing.forEach(s => { try { s.stop(); } catch (_) {} });
    playing = []; playAt = 0;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
}

// Тупой голос: фразы играют по очереди и громче обычного
let sayChain = Promise.resolve();
function playSay({ audio, rate, text }) {
    const call = currentCall;
    if (!call || !audioContext) return;
    if (!audio) {
        if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(text); u.lang = 'ru-RU'; u.rate = rate; speechSynthesis.speak(u); }
        return;
    }
    sayChain = sayChain.then(() => new Promise((done) => audioContext.decodeAudioData(audio.slice(0), (buf) => {
        if (currentCall !== call) return done();
        const src = audioContext.createBufferSource(), gain = audioContext.createGain();
        src.buffer = buf; src.playbackRate.value = rate; gain.gain.value = 2;
        src.connect(gain); gain.connect(audioContext.destination);
        playAt = Math.max(playAt, audioContext.currentTime + 0.05);
        src.start(playAt);
        playAt += buf.duration / rate;
        playing.push(src);
        src.onended = () => { playing = playing.filter(s => s !== src); };
        done();
    }, done)));
}

function playPcm({ pcm, rate, phrase }) {
    if (!audioContext || !currentCall) return;
    const ints = new Int16Array(pcm);
    const buf = audioContext.createBuffer(1, ints.length, rate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ints.length; i++) ch[i] = ints[i] / 32768;
    const now = audioContext.currentTime;
    if (playAt < now) playAt = now + 0.12;            // небольшой запас от рывков
    else if (!phrase && playAt > now + 0.8) return;   // не даём задержке копиться
    const src = audioContext.createBufferSource();
    src.buffer = buf;
    src.connect(audioContext.destination);
    src.start(playAt);
    playAt += buf.duration;
    playing.push(src);
    src.onended = () => { playing = playing.filter(s => s !== src); };
}

function connectSocket() {
    socket = io(SERVER_URL, { reconnection: true });

    socket.on('connect', () => {
        const browserSession = localStorage.getItem('bobozhir.browserSession');
        const initData = tg?.initData || null;
        socket.emit('auth', { initData, browserSession }, (res) => {
            if (res?.ok) return completeLogin(res);
            if (browserSession) localStorage.removeItem('bobozhir.browserSession');
            showLoginGate(initData ? 'Telegram не подтвердил вход. Попробуйте войти через бота.' : 'Войдите через Telegram, чтобы открыть игру.');
            resumeBrowserLogin();
        });
    });

    // без этого внутри Telegram при недоступном сервере остаётся просто пустой список
    socket.on('connect_error', () => showLoginGate('Нет соединения с сервером. Пробую снова…'));

    socket.on('disconnect', () => {
        socket.authenticated = false;
        if (currentCall) { showToast('Связь потеряна'); goToList(); }
    });

    socket.on('call:incoming', (data) => {
        currentCall = { callId: data.callId, peer: data.caller, role: 'callee', status: 'ringing' };
        setAvatar('in-avatar', 'in-avatar-ph', data.caller.photoUrl);
        document.getElementById('in-name').innerText = data.caller.username ? '@' + data.caller.username : data.caller.firstName;
        resetDrag(); showScreen('screen-incoming'); startRingtone(false);
    });

    socket.on('call:response', (data) => {
        if (!currentCall || data.callId !== currentCall.callId) return;
        stopRingtone();
        if (data.action === 'answer' || data.action === 'syklonit') goToActiveCall(data.action === 'syklonit');
        else { showToast(data.action === 'busy' ? 'Занято' : data.action === 'poor' ? 'Нет сыктелей! Заработай в игре' : 'Отклонен'); goToList(); }
    });

    socket.on('call:syklonit-activated', () => setSyklonitMode(true));
    socket.on('call:ended', () => { if (currentCall) { showToast('Звонок завершён'); goToList(); } });
    socket.on('audio', playPcm);
    socket.on('say', playSay);
    socket.on('voice:ready', voiceReady);
    socket.on('note', showToast);
}

const loginGate = document.getElementById('login-gate');
const loginStatus = document.getElementById('login-status');
const loginButton = document.getElementById('browser-login-btn');
const loginLink = document.getElementById('browser-login-link');
let loginPoll = null;

function showLoginGate(message) {
    window.bootDone?.();
    if (loginGate) loginGate.classList.add('visible');
    if (loginStatus && message) loginStatus.textContent = message;
}

function completeLogin(res) {
    socket.authenticated = true;
    tgUser = res.user || null;
    allUsers = res.users || [];
    renderUsers(allUsers);
    loginGate?.classList.remove('visible');
    window.bootDone?.();
    if (res.session) localStorage.setItem('bobozhir.browserSession', res.session);
    sessionStorage.removeItem('bobozhir.pendingAuthCode');
    if (loginPoll) { clearInterval(loginPoll); loginPoll = null; }
}

function resumeBrowserLogin() {
    const code = sessionStorage.getItem('bobozhir.pendingAuthCode');
    if (!code || loginPoll) return;
    loginStatus.textContent = 'Подтвердите вход в Telegram. Ожидаю подтверждение…';
    loginPoll = setInterval(() => {
        if (!socket?.connected) return;
        socket.emit('browser:auth:claim', { code }, (res) => {
            if (res?.ok) completeLogin(res);
            else if (!res?.pending) {
                clearInterval(loginPoll); loginPoll = null;
                sessionStorage.removeItem('bobozhir.pendingAuthCode');
                loginStatus.textContent = 'Ссылка истекла. Нажмите кнопку, чтобы создать новую.';
            }
        });
    }, 1500);
}

function beginBrowserLogin() {
    if (!socket?.connected) {
        loginStatus.textContent = 'Сервер пока недоступен. Подождите и попробуйте снова.';
        return;
    }
    loginButton.disabled = true;
    loginStatus.textContent = 'Создаю ссылку для подтверждения…';
    const telegramWindow = window.open('about:blank', '_blank');
    if (telegramWindow) telegramWindow.opener = null;
    socket.emit('browser:auth:create', null, (res) => {
        loginButton.disabled = false;
        if (!res?.ok || !res.url || !res.code) {
            if (telegramWindow && !telegramWindow.closed) telegramWindow.close();
            loginStatus.textContent = 'Не удалось создать ссылку. Попробуйте ещё раз.';
            return;
        }
        sessionStorage.setItem('bobozhir.pendingAuthCode', res.code);
        loginLink.href = res.url;
        loginLink.hidden = !!telegramWindow;
        if (telegramWindow && !telegramWindow.closed) telegramWindow.location.replace(res.url);
        loginStatus.textContent = 'Откройте бота и нажмите «Запустить». Ссылка действует 5 минут.';
        resumeBrowserLogin();
    });
}

loginButton?.addEventListener('click', beginBrowserLogin);
if (!tg?.initData) showLoginGate('Войдите через Telegram, чтобы открыть игру.');

function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
    document.body.classList.toggle('in-call', ['screen-outgoing', 'screen-incoming', 'screen-active'].includes(id));
    document.body.classList.toggle('in-game', id === 'screen-game');
}
function goToList() { showScreen('screen-list'); cleanupCall(); }

async function initiateCall(targetId, targetName) {
    initAudioContext();
    const callId = `call_${Date.now()}_${tgUser.id}`; 
    const target = allUsers.find(u => String(u.telegram_id) === String(targetId));
    
    currentCall = { callId, peer: { id: targetId, name: targetName, photoUrl: target?.photo_url, username: target?.username }, role: 'caller', status: 'ringing' };
    setAvatar('out-avatar', 'out-avatar-ph', target?.photo_url);
    document.getElementById('out-name').innerText = targetName;
    showScreen('screen-outgoing');
    
    const ok = await startMic();
    if (currentCall?.callId !== callId) return;
    if (!ok) { goToList(); return; }
    socket.emit('call:initiate', { targetId, callId });
    startRingtone(true);
}

async function goToActiveCall(isSyklonit) {
    stopRingtone();
    if (!currentCall) return;
    
    currentCall.status = isSyklonit ? 'syklonit' : 'active';
    setAvatar('active-avatar', 'active-avatar-ph', currentCall.peer.photoUrl);
    document.getElementById('active-name').innerText = currentCall.peer.name || currentCall.peer.firstName || 'Собеседник';
    showScreen('screen-active');
    
    initAudioContext();
    setSyklonitMode(isSyklonit);
}

// Заставка «настраиваю связь»: висит, пока сервер не готов, но не меньше 1,5 с
const linking = document.getElementById('linking');
let linkingSince = 0, linkingTimer = null;
function showLinking(on) {
    clearTimeout(linkingTimer);
    if (on) linkingSince = Date.now();
    linking.classList.toggle('show', on);
}
function voiceReady(ok) {
    if (!linking.classList.contains('show')) return;
    linkingTimer = setTimeout(() => {
        showLinking(false);
        if (!ok) showToast('Тупой голос не загрузился');
    }, Math.max(0, 1500 - (Date.now() - linkingSince)));
}

function setSyklonitMode(on) {
    if (!currentCall) return;
    showLinking(on);
    currentCall.status = on ? 'syklonit' : 'active';
    
    if (on) {
        document.body.classList.add('syklonit-mode');
        Spooky.start();
        document.getElementById('dual-buttons').style.display = 'none';
        document.getElementById('single-button').style.display = 'flex';
        document.getElementById('active-status').innerText = '☠️ Сыклонит...';
        
    } else {
        document.body.classList.remove('syklonit-mode');
        Spooky.stop();
        document.getElementById('dual-buttons').style.display = 'flex';
        document.getElementById('single-button').style.display = 'none';
        document.getElementById('active-status').innerText = 'В звонке';
        
    }
}

function endCall() { if (currentCall) socket.emit('call:end', { callId: currentCall.callId }); cleanupCall(); goToList(); }
document.getElementById('end-call-btn').addEventListener('click', endCall);
document.getElementById('liquidate-btn').addEventListener('click', endCall);
document.getElementById('cancel-call-btn').addEventListener('click', endCall);
document.getElementById('syklonit-active-btn').addEventListener('click', () => {
    if (!currentCall) return;
    socket.emit('call:syklonit', { callId: currentCall.callId });
});

async function respondIncoming(action) {
    if (!currentCall) return;
    const callId = currentCall.callId;
    if (action !== 'reject') {
        stopRingtone();
        const ok = await startMic();
        if (currentCall?.callId !== callId) return;
        if (!ok) { resetDrag(); return; }
    }
    socket.emit('call:respond', { callId, action });
    if (action === 'reject') goToList();
    else goToActiveCall(action === 'syklonit');
}

function cleanupCall() {
    showLinking(false);
    stopRingtone();
    stopAudio();
    Spooky.stop();
    document.body.classList.remove('syklonit-mode');
    currentCall = null;
}

// --- DRAG UI ---
const dragBtn = document.getElementById('drag-btn');
const labelReject = document.getElementById('label-reject');
const labelAnswer = document.getElementById('label-answer');
const labelSyklonit = document.getElementById('label-syklonit');

let isDragging = false, startX, startY, currentX = 0, currentY = 0, lockedAxis = null;
const MAX_X = 120, MAX_Y = 75, DEADZONE = 25;

// iOS: не отдаём жест перетаскивания самому Telegram
const incoming = document.getElementById('screen-incoming');
['touchstart', 'touchmove'].forEach(t => incoming.addEventListener(t, (e) => e.preventDefault(), { passive: false }));

dragBtn.addEventListener('pointerdown', (e) => {
    initAudioContext();
    isDragging = true; lockedAxis = null;
    dragBtn.classList.remove('snap-back'); dragBtn.style.transition = 'none';
    startX = e.clientX - currentX; startY = e.clientY - currentY;
    dragBtn.setPointerCapture(e.pointerId);
});

dragBtn.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    e.preventDefault();
    let dx = e.clientX - startX, dy = e.clientY - startY;
    let distance = Math.sqrt(dx * dx + dy * dy);

    if (distance < DEADZONE) { lockedAxis = null; currentX = dx; currentY = dy; }
    else {
        if (!lockedAxis) lockedAxis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        if (lockedAxis === 'x') { currentX = Math.max(-MAX_X, Math.min(MAX_X, dx)); currentY = 0; }
        else { currentX = 0; currentY = Math.max(0, Math.min(MAX_Y, dy)); }
    }
    dragBtn.style.transform = `translate(calc(-50% + ${currentX}px), calc(-50% + ${currentY}px))`;
    updateDragColors();
}, { passive: false });

dragBtn.addEventListener('pointercancel', () => { isDragging = false; resetDrag(); });

dragBtn.addEventListener('pointerup', (e) => {
    if (!isDragging) return;
    isDragging = false; lockedAxis = null;
    dragBtn.releasePointerCapture(e.pointerId);
    if (currentX < -MAX_X * 0.8) respondIncoming('reject');
    else if (currentX > MAX_X * 0.8) respondIncoming('answer');
    else if (currentY > MAX_Y * 0.8) respondIncoming('syklonit');
    else resetDrag();
});

function updateDragColors() {
    let intensity = 0, color = '', activeZone = null;
    if (currentX < 0) { activeZone = 'reject'; intensity = Math.abs(currentX) / MAX_X; }
    else if (currentX > 0) { activeZone = 'answer'; intensity = currentX / MAX_X; }
    else if (currentY > 0) { activeZone = 'syklonit'; intensity = currentY / MAX_Y; }
    const si = Math.pow(intensity, 3);
    if (si > 0.001) {
        if (activeZone === 'reject') color = `rgba(255,59,48,${si * 0.9})`;
        else if (activeZone === 'answer') color = `rgba(52,199,89,${si * 0.9})`;
        else color = `rgba(255,204,0,${si * 0.9})`;
        dragBtn.style.backgroundColor = color;
        dragBtn.style.borderColor = `rgba(255,255,255,${0.3 + si * 0.5})`;
        dragBtn.style.boxShadow = `0 8px 20px rgba(0,0,0,0.4), inset 0 1px 2px rgba(255,255,255,0.4), 0 0 ${si * 30}px ${color}`;
    } else { resetDragStyle(); }
}

function resetDragStyle() {
    dragBtn.style.backgroundColor = 'rgba(255,255,255,0.15)';
    dragBtn.style.borderColor = 'rgba(255,255,255,0.3)';
    dragBtn.style.boxShadow = '0 8px 20px rgba(0,0,0,0.4), inset 0 1px 2px rgba(255,255,255,0.4)';
}
function resetDrag() {
    currentX = 0; currentY = 0; dragBtn.classList.add('snap-back');
    dragBtn.style.transform = 'translate(-50%, -50%)'; resetDragStyle();
}

function setAvatar(imgId, phId, url) {
    const img = document.getElementById(imgId); const ph = document.getElementById(phId);
    if (url) { img.src = url; img.style.display = 'block'; ph.style.display = 'none'; }
    else { img.style.display = 'none'; ph.style.display = 'block'; }
}

function renderUsers(users) {
    const list = document.getElementById('users-list');
    if (!users.length) return;
    list.innerHTML = users.map(u => `
        <div class="user-item" data-id="${u.telegram_id}" data-name="${u.first_name}">
            <div class="user-item-avatar">${u.photo_url ? `<img src="${u.photo_url}">` : '👤'}</div>
            <div class="user-item-info">
                <div class="user-item-name">${u.first_name}</div>
                <div class="user-item-username">${u.username ? '@' + u.username : ''}</div>
            </div>
        </div>
    `).join('');
    list.querySelectorAll('.user-item').forEach(el => el.addEventListener('click', () => initiateCall(el.dataset.id, el.dataset.name)));
}

document.getElementById('search-input').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase();
    renderUsers(allUsers.filter(u => u.first_name?.toLowerCase().includes(q) || u.username?.toLowerCase().includes(q)));
});

function showToast(msg) {
    const t = document.getElementById('toast'); t.innerText = msg; t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2500);
}
connectSocket();
