// ⚠️ ЗАМЕНИ НА ССЫЛКУ ИЗ КОНСОЛИ PTERODACTYL
const SERVER_URL = 'wss://beneath-concluded-structures-liability.trycloudflare.com'; 

let socket = null;
let tgUser = null;
let allUsers = [];
let currentCall = null;
let speechRecognition = null; 
let audioContext = null;
let ringtoneInterval = null;

let pc = null;
let localStream = null;

const tg = window.Telegram?.WebApp;
const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

// Создаем аудио элемент
const remoteAudio = document.createElement('audio');
remoteAudio.id = 'remote-audio';
remoteAudio.autoplay = true;
remoteAudio.playsInline = true;
remoteAudio.volume = 1.0;
document.body.appendChild(remoteAudio);

if (tg) {
    tg.expand();
    tg.ready();
    if (isMobile) { try { tg.requestFullscreen(); } catch(e) {} }
    tgUser = tg.initDataUnsafe?.user || null;
} else {
    tgUser = { id: 'dev_123', first_name: 'Dev', username: 'devuser' };
}

function initAudioContext() {
    if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === 'suspended') audioContext.resume();
    // Разблокировка HTMLAudioElement
    if (remoteAudio) remoteAudio.play().catch(()=>{});
}

// Разблокируем звук при любом клике/тапе
document.body.addEventListener('pointerdown', initAudioContext);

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

// --- WEBRTC ---
async function setupWebRTC() {
    if (pc) return;
    console.log("⏳ setupWebRTC: init...");
    
    pc = new RTCPeerConnection({
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
            { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' }
        ]
    });
    
    try {
        if (!localStream) {
            localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
        localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
        console.log("🎤 Local stream added");
    } catch(e) {
        showToast('РАЗРЕШИТЕ МИКРОФОН В БРАУЗЕРЕ!');
        console.error("Mic Error:", e);
    }

    pc.ontrack = (event) => {
        console.log("🎤 WebRTC Track received!");
        if (remoteAudio.srcObject !== event.streams[0]) {
            remoteAudio.srcObject = event.streams[0];
            remoteAudio.play().catch(e => {
                console.error("Autoplay blocked, waiting for user interaction", e);
                // Fallback: try to play on next click
                document.body.addEventListener('pointerdown', () => remoteAudio.play(), { once: true });
            });
        }
    };

    pc.onicecandidate = (event) => {
        if (event.candidate && currentCall) {
            socket.emit('webrtc-ice', { callId: currentCall.callId, candidate: event.candidate });
        }
    };
    
    pc.oniceconnectionstatechange = () => {
        console.log("ICE State:", pc.iceConnectionState);
        if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
            showToast('Связь прервана');
        }
    };
}

function connectSocket() {
    socket = io(SERVER_URL, { reconnection: true });

    socket.on('connect', () => {
        socket.emit('auth', { initData: tg?.initData || null, devUser: tg ? null : tgUser }, (res) => {
            if (res.ok) { allUsers = res.users || []; renderUsers(allUsers); }
        });
    });

    socket.on('call:incoming', (data) => {
        console.log("📞 Incoming call!", data);
        currentCall = { callId: data.callId, peer: data.caller, role: 'callee', status: 'ringing' };
        setAvatar('in-avatar', 'in-avatar-ph', data.caller.photoUrl);
        document.getElementById('in-name').innerText = data.caller.username ? '@' + data.caller.username : data.caller.firstName;
        resetDrag(); showScreen('screen-incoming'); startRingtone(false);
    });

    socket.on('call:response', (data) => {
        stopRingtone();
        if (data.action === 'answer' || data.action === 'syklonit') goToActiveCall(data.action === 'syklonit');
        else if (data.action === 'reject') { showToast('Отклонен'); cleanupCall(); goToList(); }
    });

    socket.on('call:syklonit-activated', () => setSyklonitMode(true));
    socket.on('call:ended', () => { showToast('Звонок завершён'); cleanupCall(); goToList(); });

    socket.on('call:text-received', (data) => {
        let textToSpeak = data.distorted ? scrambleText(data.text) : data.text;
        speakText(textToSpeak, data.distorted);
    });

    socket.on('webrtc-offer', async (offer) => {
        console.log("📥 Received WebRTC Offer");
        if (!pc) await setupWebRTC(); // На всякий случай
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc-answer', { callId: currentCall.callId, answer });
    });

    socket.on('webrtc-answer', async (answer) => {
        console.log("📥 Received WebRTC Answer");
        if (pc) await pc.setRemoteDescription(new RTCSessionDescription(answer));
    });

    socket.on('webrtc-ice', async (candidate) => {
        if (pc) await pc.addIceCandidate(new RTCIceCandidate(candidate));
    });
}

document.addEventListener('visibilitychange', () => {
    if (document.hidden && currentCall) {
        if (currentCall.callId) socket.emit('call:end', { callId: currentCall.callId });
        cleanupCall(); goToList();
    }
});

function scrambleText(text) {
    if (!text) return '';
    if (Math.random() < 0.15) return 'Коч Голда';
    let words = text.split(' ');
    let result = words.map(w => {
        if (w.length < 3) return w;
        let l = w.split('');
        for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
        return l.join('');
    });
    if (Math.random() < 0.20) result.push('Коч Голда');
    return result.join(' ');
}

function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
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
    
    await setupWebRTC();
    if (!localStream) { showToast('Нет доступа к микрофону!'); goToList(); return; }

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    socket.emit('call:initiate', { targetId, callId, offer });
    startRingtone(true);
}

async function goToActiveCall(isSyklonit) {
    stopRingtone();
    if (!currentCall) return;
    
    currentCall.status = isSyklonit ? 'syklonit' : 'active';
    setAvatar('active-avatar', 'active-avatar-ph', currentCall.peer.photoUrl);
    document.getElementById('active-name').innerText = currentCall.peer.name || currentCall.peer.firstName || 'Собеседник';
    showScreen('screen-active');
    
    initAudioContext(); // Принудительно запускаем звук
    if (remoteAudio) remoteAudio.play().catch(()=>{});

    setSyklonitMode(isSyklonit);
}

function setSyklonitMode(on) {
    if (!currentCall) return;
    currentCall.status = on ? 'syklonit' : 'active';
    
    if (on) {
        document.body.classList.add('syklonit-mode');
        document.getElementById('dual-buttons').style.display = 'none';
        document.getElementById('single-button').style.display = 'flex';
        document.getElementById('active-status').innerText = '☠️ Сыклонит...';
        
        if (localStream) localStream.getAudioTracks().forEach(t => t.enabled = false);
        startSpeechRecognition();
    } else {
        document.body.classList.remove('syklonit-mode');
        document.getElementById('dual-buttons').style.display = 'flex';
        document.getElementById('single-button').style.display = 'none';
        document.getElementById('active-status').innerText = 'В звонке';
        
        if (localStream) localStream.getAudioTracks().forEach(t => t.enabled = true);
        if (speechRecognition) { try { speechRecognition.stop(); } catch (_) {} speechRecognition = null; }
    }
}

function endCall() { if (currentCall) socket.emit('call:end', { callId: currentCall.callId }); cleanupCall(); goToList(); }
document.getElementById('end-call-btn').addEventListener('click', endCall);
document.getElementById('liquidate-btn').addEventListener('click', endCall);
document.getElementById('cancel-call-btn').addEventListener('click', endCall);
document.getElementById('syklonit-active-btn').addEventListener('click', () => {
    if (!currentCall) return;
    socket.emit('call:syklonit', { callId: currentCall.callId });
    setSyklonitMode(true);
});

async function respondIncoming(action) {
    if (!currentCall) return;
    
    if (action === 'answer' || action === 'syklonit') {
        initAudioContext();
        remoteAudio.play().catch(()=>{}); // Разблокировка аудио на свайпе
        await setupWebRTC(); // Синхронный запрос микро на iOS
    }
    
    socket.emit('call:respond', { callId: currentCall.callId, action });
    if (action === 'reject') { cleanupCall(); goToList(); }
    else if (action === 'answer') goToActiveCall(false);
    else if (action === 'syklonit') goToActiveCall(true);
}

function startSpeechRecognition() {
    try {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) return showToast('Нет поддержки распознавания речи!');
        
        speechRecognition = new SR();
        speechRecognition.continuous = true;
        speechRecognition.interimResults = false;
        speechRecognition.lang = 'ru-RU';
        
        speechRecognition.onresult = (e) => {
            const text = e.results[e.results.length - 1][0].transcript;
            if (text && currentCall && currentCall.status === 'syklonit') {
                socket.emit('call:text', { callId: currentCall.callId, text });
            }
        };
        speechRecognition.onend = () => { 
            if (currentCall && currentCall.status === 'syklonit') {
                try { speechRecognition.start(); } catch (_) {} 
            }
        };
        speechRecognition.start();
    } catch (e) {}
}

function speakText(text, distorted) {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ru-RU';
    if (distorted) { u.pitch = 0.1; u.rate = 0.6; }
    speechSynthesis.speak(u);
}

function cleanupCall() {
    stopRingtone();
    if (speechRecognition) { try { speechRecognition.stop(); } catch (_) {} speechRecognition = null; }
    if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
    if (pc) { pc.close(); pc = null; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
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
