const SERVER_URL = 'wss://ТУТ_ТВОЯ_ССЫЛКА.trycloudflare.com'; // ⚠️ ЗАМЕНИ!

let socket = null;
let tgUser = null;
let allUsers = [];
let currentCall = null;
let mediaRecorder = null;
let activeStream = null;
let audioContext = null;
let ringtoneInterval = null;
let remoteAudioQueue = [];

const tg = window.Telegram?.WebApp;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);

// ==================== ИНИЦИАЛИЗАЦИЯ ====================
if (tg) {
    tg.expand();
    tg.ready();
    try { tg.requestFullscreen(); } catch(e) { console.log('Fullscreen err', e); }
    tgUser = tg.initDataUnsafe?.user || null;
}

// Блокируем скролл и жесты на iOS, чтобы свайп не закрывал окно
document.addEventListener('touchmove', function(e) {
    if (isDragging) e.preventDefault();
}, { passive: false });


// ==================== ЗВУКИ (Web Audio API) ====================
function initAudioContext() {
    if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === 'suspended') audioContext.resume();
}

function playBeep(freq, duration) {
    if (!audioContext) return;
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    osc.connect(gain);
    gain.connect(audioContext.destination);
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.1, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
    osc.start();
    osc.stop(audioContext.currentTime + duration);
}

function startRingtone(isCaller) {
    initAudioContext();
    stopRingtone();
    ringtoneInterval = setInterval(() => {
        if (isCaller) {
            // Гудки при исходящем (длинные)
            playBeep(425, 1.0);
        } else {
            // Входящий (трель)
            playBeep(800, 0.2);
            setTimeout(() => playBeep(1000, 0.2), 250);
            setTimeout(() => playBeep(800, 0.2), 500);
        }
    }, isCaller ? 4000 : 1500);
}

function stopRingtone() {
    if (ringtoneInterval) clearInterval(ringtoneInterval);
    ringtoneInterval = null;
}


// ==================== SOCKET.IO ====================
function connectSocket() {
    socket = io(SERVER_URL, { reconnection: true, reconnectionAttempts: 10 });

    socket.on('connect', () => {
        socket.emit('auth', {
            initData: tg?.initData || null, devUser: tg ? null : { id: '123', first_name: 'Dev' }
        }, (res) => {
            if (res.ok) { allUsers = res.users || []; renderUsers(allUsers); }
        });
    });

    socket.on('call:incoming', (data) => {
        currentCall = { callId: data.callId, peer: data.caller, role: 'callee', status: 'ringing' };
        setAvatar('in-avatar', 'in-avatar-ph', data.caller.photoUrl);
        document.getElementById('in-name').innerText = data.caller.username ? '@' + data.caller.username : data.caller.firstName;
        resetDrag();
        showScreen('screen-incoming');
        startRingtone(false);
    });

    socket.on('call:response', (data) => {
        stopRingtone();
        if (data.action === 'answer' || data.action === 'syklonit') {
            goToActiveCall(data.action === 'syklonit');
        } else if (data.action === 'reject') {
            showToast('Абонент отклонил');
            cleanupCall(); goToList();
        }
    });

    socket.on('call:syklonit-activated', () => {
        setSyklonitMode(true);
    });

    socket.on('call:ended', () => {
        showToast('Звонок завершён');
        cleanupCall(); goToList();
    });

    // Прием текста (Сыклонить)
    socket.on('call:text-received', (data) => {
        let textToSpeak = data.distorted ? scrambleText(data.text) : data.text;
        speakText(textToSpeak, data.distorted);
    });

    // Прием аудио (Обычный звонок)
    socket.on('call:audio-received', (data) => {
        if (currentCall?.status === 'syklonit') return; // Игнорируем звук в режиме сыклонита
        
        // Конвертируем base64 обратно в звук
        const audio = new Audio("data:" + data.mimeType + ";base64," + data.audio.split(',')[1]);
        audio.play().catch(e => console.warn('Audio play error:', e));
    });
}

// ==================== АВТОСБРОС ПРИ СВОРАЧИВАНИИ ====================
document.addEventListener('visibilitychange', () => {
    if (document.hidden && currentCall) {
        if (currentCall.callId) socket.emit('call:end', { callId: currentCall.callId });
        cleanupCall();
        goToList();
    }
});

// ==================== ПЕРЕМЕШИВАНИЕ ====================
function scrambleText(text) {
    if (!text) return '';
    if (Math.random() < 0.15) return 'Коч Голда';
    let words = text.split(' ');
    let result = words.map(word => {
        if (word.length < 3) return word;
        let letters = word.split('');
        for (let i = letters.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [letters[i], letters[j]] = [letters[j], letters[i]];
        }
        return letters.join('');
    });
    if (Math.random() < 0.20) result.push('Коч Голда');
    return result.join(' ');
}

// ==================== ЭКРАНЫ И ЗВОНКИ ====================
function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
}

function goToList() {
    showScreen('screen-list');
    cleanupCall();
}

function initiateCall(targetId, targetName) {
    initAudioContext(); // Разблокируем звук по клику
    const target = allUsers.find(u => String(u.telegram_id) === String(targetId));
    currentCall = { peer: { id: targetId, name: targetName, photoUrl: target?.photo_url, username: target?.username }, role: 'caller', status: 'ringing' };
    setAvatar('out-avatar', 'out-avatar-ph', target?.photo_url);
    document.getElementById('out-name').innerText = targetName;
    showScreen('screen-outgoing');
    socket.emit('call:initiate', { targetId });
    startRingtone(true);
}

function goToActiveCall(isSyklonit) {
    stopRingtone();
    if (!currentCall) return;
    currentCall.status = isSyklonit ? 'syklonit' : 'active';
    setAvatar('active-avatar', 'active-avatar-ph', currentCall.peer.photoUrl);
    document.getElementById('active-name').innerText = currentCall.peer.name || currentCall.peer.firstName || 'Собеседник';
    showScreen('screen-active');
    setSyklonitMode(isSyklonit);
    startAudioSystem();
}

function setSyklonitMode(on) {
    if (!currentCall) return;
    currentCall.status = on ? 'syklonit' : 'active';
    if (on) {
        document.body.classList.add('syklonit-mode');
        document.getElementById('dual-buttons').style.display = 'none';
        document.getElementById('single-button').style.display = 'flex';
        document.getElementById('active-status').innerText = '☠️ Сыклонит...';
    } else {
        document.body.classList.remove('syklonit-mode');
        document.getElementById('dual-buttons').style.display = 'flex';
        document.getElementById('single-button').style.display = 'none';
        document.getElementById('active-status').innerText = 'В звонке';
    }
    restartMic(); // Перезапускаем микрофон под новый режим
}

function endCall() {
    if (currentCall) socket.emit('call:end', { callId: currentCall.callId });
    cleanupCall(); goToList();
}

document.getElementById('end-call-btn').addEventListener('click', endCall);
document.getElementById('liquidate-btn').addEventListener('click', endCall);
document.getElementById('cancel-call-btn').addEventListener('click', endCall);
document.getElementById('syklonit-active-btn').addEventListener('click', () => {
    if (!currentCall) return;
    socket.emit('call:syklonit', { callId: currentCall.callId });
    setSyklonitMode(true);
});

// ==================== АУДИО СИСТЕМА ====================
function startAudioSystem() {
    if (currentCall.status === 'syklonit') {
        // В режиме сыклонита используем только распознавание речи (STT)
        if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
        startSpeechRecognition();
    } else {
        // В обычном звонке используем запись голоса (MediaRecorder)
        if (speechRecognition) { try { speechRecognition.stop(); } catch(_){} }
        startMediaRecorder();
    }
}

function restartMic() {
    if (currentCall) startAudioSystem();
}

async function startMediaRecorder() {
    try {
        if (!activeStream) {
            activeStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        }
        
        let mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
        
        mediaRecorder = new MediaRecorder(activeStream, { mimeType });
        mediaRecorder.ondataavailable = (e) => {
            if (e.data.size > 0 && currentCall && currentCall.status === 'active') {
                const reader = new FileReader();
                reader.onloadend = () => {
                    socket.emit('call:audio-chunk', { 
                        callId: currentCall.callId, 
                        audio: reader.result, 
                        mimeType 
                    });
                };
                reader.readAsDataURL(e.data);
            }
        };
        mediaRecorder.start(1000); // Отправляем чанки раз в секунду
    } catch(e) { showToast('Ошибка микрофона'); }
}

function startSpeechRecognition() {
    try {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) return showToast('Ваш браузер не поддерживает микрофон');
        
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
    } catch (e) { showToast('Ошибка распознавания'); }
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
    if (mediaRecorder && mediaRecorder.state !== 'inactive') { try { mediaRecorder.stop(); } catch (_) {} mediaRecorder = null; }
    if (activeStream) { activeStream.getTracks().forEach(t => t.stop()); activeStream = null; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    document.body.classList.remove('syklonit-mode');
    currentCall = null;
}

// ==================== DRAG И ОСТАЛЬНОЕ ====================
const dragBtn = document.getElementById('drag-btn');
const labelReject = document.getElementById('label-reject');
const labelAnswer = document.getElementById('label-answer');
const labelSyklonit = document.getElementById('label-syklonit');

let isDragging = false, startX, startY, currentX = 0, currentY = 0, lockedAxis = null;
const MAX_X = 120, MAX_Y = 75, DEADZONE = 25;

dragBtn.addEventListener('pointerdown', (e) => {
    initAudioContext(); // Разблокировка звука
    isDragging = true; lockedAxis = null;
    dragBtn.classList.remove('snap-back');
    dragBtn.style.transition = 'none';
    startX = e.clientX - currentX; startY = e.clientY - currentY;
    dragBtn.setPointerCapture(e.pointerId);
});

dragBtn.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    e.preventDefault(); // Блокируем свайп вниз на iOS
    let dx = e.clientX - startX, dy = e.clientY - startY;
    let distance = Math.sqrt(dx * dx + dy * dy);

    if (distance < DEADZONE) {
        lockedAxis = null; currentX = dx; currentY = dy;
    } else {
        if (!lockedAxis) lockedAxis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        if (lockedAxis === 'x') {
            currentX = Math.max(-MAX_X, Math.min(MAX_X, dx)); currentY = 0;
        } else {
            currentX = 0; currentY = Math.max(0, Math.min(MAX_Y, dy));
        }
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
    currentX = 0; currentY = 0;
    dragBtn.classList.add('snap-back');
    dragBtn.style.transform = 'translate(-50%, -50%)';
    resetDragStyle();
}

function respondIncoming(action) {
    if (!currentCall) return;
    socket.emit('call:respond', { callId: currentCall.callId, action });
    if (action === 'reject') { cleanupCall(); goToList(); }
    else if (action === 'answer') { goToActiveCall(false); }
    else if (action === 'syklonit') { goToActiveCall(true); }
}

function setAvatar(imgId, phId, url) {
    const img = document.getElementById(imgId); const ph = document.getElementById(phId);
    if (!img || !ph) return;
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
    list.querySelectorAll('.user-item').forEach(el => {
        el.addEventListener('click', () => initiateCall(el.dataset.id, el.dataset.name));
    });
}

document.getElementById('search-input').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase();
    renderUsers(allUsers.filter(u => u.first_name?.toLowerCase().includes(q) || u.username?.toLowerCase().includes(q)));
});

function showToast(msg) {
    const t = document.getElementById('toast');
    t.innerText = msg; t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2500);
}

connectSocket();
