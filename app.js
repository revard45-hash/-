// ⚠️ ОБЯЗАТЕЛЬНО ПРОВЕРЬ АКТУАЛЬНОСТЬ ССЫЛКИ (с wss://)
const SERVER_URL = 'wss://considerable-henry-johns-leone.trycloudflare.com'; 

let socket = null;
let tgUser = null;
let allUsers = [];
let currentCall = null;
let speechRecognition = null;
let mediaRecorder = null;
let activeStream = null;

const tg = window.Telegram?.WebApp;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);

// ==================== ФУНКЦИЯ ИСКАЖЕНИЯ ТЕКСТА ====================
function scrambleText(text) {
    if (!text) return "";
    let words = text.split(' ');
    let result = [];
    
    // 15% шанс добавить "коч голда" в начало
    if (Math.random() < 0.15) result.push("коч голда");

    for (let word of words) {
        // 10% шанс заменить слово на "коч голда"
        if (word.length > 2 && Math.random() < 0.1) {
            result.push("коч голда");
            continue;
        }
        
        // Перемешиваем буквы (оставляем первую и последнюю на месте для узнаваемости)
        if (word.length > 3 && Math.random() < 0.8) {
            let chars = word.split('');
            let middle = chars.slice(1, -1);
            // Алгоритм Фишера-Йетса для перемешивания
            for (let i = middle.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [middle[i], middle[j]] = [middle[j], middle[i]];
            }
            word = chars[0] + middle.join('') + chars[chars.length - 1];
        }
        result.push(word);
    }

    // 15% шанс добавить "коч голда" в конец
    if (Math.random() < 0.15) result.push("коч голда");

    return result.join(' ');
}

// ==================== ИНИЦИАЛИЗАЦИЯ TELEGRAM ====================
if (tg) {
    tg.expand();
    tg.ready();
    tgUser = tg.initDataUnsafe?.user || null;
} else {
    tgUser = { id: 'dev_' + Math.floor(Math.random() * 100000), first_name: 'Dev', username: 'devuser', photo_url: null };
    console.warn('DEV mode:', tgUser);
}

if (tgUser?.photo_url) {
    const bg = document.createElement('div');
    bg.className = 'dynamic-bg';
    bg.id = 'dynamic-bg';
    document.body.appendChild(bg);
    extractColor(tgUser.photo_url);
}

// ==================== ПОДКЛЮЧЕНИЕ SOCKET.IO ====================
function connectSocket() {
    socket = io(SERVER_URL, {
        reconnection: true,
        reconnectionAttempts: 10,
        timeout: 15000
    });

    socket.on('connect', () => {
        console.log('✅ Socket connected');
        socket.emit('auth', {
            initData: tg?.initData || null,
            devUser: tg ? null : tgUser
        }, (res) => {
            if (res.ok) {
                allUsers = res.users || [];
                renderUsers(allUsers);
            } else {
                showToast('Ошибка авторизации');
                console.error('Auth failed:', res);
            }
        });
    });

    socket.on('connect_error', (err) => {
        console.error('❌ Socket error:', err.message);
        showToast('Сервер недоступен');
    });

    socket.on('call:incoming', (data) => showIncomingCall(data));
    socket.on('call:ringing', () => {});
    
    socket.on('call:response', (data) => {
        if (data.action === 'answer' || data.action === 'syklonit') {
            goToActiveCall(data.action === 'syklonit');
        } else if (data.action === 'reject') {
            showToast('Абонент отклонил звонок');
            cleanupCall();
            goToList();
        }
    });

    socket.on('call:syklonit-activated', () => setSyklonitMode(true));
    
    socket.on('call:ended', () => {
        showToast('Звонок завершён');
        cleanupCall();
        goToList();
    });
    
    // Прием текста от собеседника
    socket.on('call:text-received', (data) => {
        let textToSpeak = data.text;
        const isDistorted = data.distorted || currentCall?.status === 'syklonit';
        
        // Если включен режим сыклонита, искажаем текст
        if (isDistorted) {
            textToSpeak = scrambleText(textToSpeak);
        }
        
        speakText(textToSpeak, isDistorted);
    });
    
    socket.on('call:audio-received', (data) => {
        try {
            // Воспроизведение сырых аудио-чанков (iOS)
            const audio = new Audio(data.audio);
            audio.play().catch(e => console.warn('Audio play error:', e));
        } catch (e) { console.error('Audio decode error:', e); }
    });
}

// ==================== УПРАВЛЕНИЕ ЭКРАНАМИ ====================
function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
}

function goToList() {
    showScreen('screen-list');
    cleanupCall();
}

// ==================== СПИСОК ПОЛЬЗОВАТЕЛЕЙ ====================
function renderUsers(users) {
    const list = document.getElementById('users-list');
    const empty = document.getElementById('empty-state');
    if (!users.length) {
        list.innerHTML = '';
        empty.style.display = 'block';
        return;
    }
    empty.style.display = 'none';
    list.innerHTML = users.map(u => `
        <div class="user-item" data-id="${u.telegram_id}" data-name="${escapeHtml(u.first_name)}">
            <div class="user-item-avatar">
                ${u.photo_url ? `<img src="${u.photo_url}" alt="">` : '👤'}
            </div>
            <div class="user-item-info">
                <div class="user-item-name">${escapeHtml(u.first_name)}</div>
                <div class="user-item-username">${u.username ? '@' + escapeHtml(u.username) : ''}</div>
            </div>
            <div class="user-item-call-icon">
                <svg viewBox="0 0 24 24"><path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/></svg>
            </div>
        </div>
    `).join('');

    list.querySelectorAll('.user-item').forEach(el => {
        el.addEventListener('click', () => initiateCall(el.dataset.id, el.dataset.name));
    });
}

document.getElementById('search-input').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase().trim();
    renderUsers(allUsers.filter(u => u.first_name?.toLowerCase().includes(q) || u.username?.toLowerCase().includes(q)));
});

// ==================== ЗВОНКИ ====================
function initiateCall(targetId, targetName) {
    const target = allUsers.find(u => String(u.telegram_id) === String(targetId));
    currentCall = { peer: { id: targetId, name: targetName, photoUrl: target?.photo_url, username: target?.username }, role: 'caller', status: 'ringing' };
    setAvatar('out-avatar', 'out-avatar-ph', target?.photo_url);
    document.getElementById('out-name').innerText = targetName;
    showScreen('screen-outgoing');
    socket.emit('call:initiate', { targetId });
}

function showIncomingCall(data) {
    currentCall = { callId: data.callId, peer: data.caller, role: 'callee', status: 'ringing' };
    setAvatar('in-avatar', 'in-avatar-ph', data.caller.photoUrl);
    document.getElementById('in-name').innerText = data.caller.username ? '@' + data.caller.username : data.caller.firstName;
    resetDrag();
    showScreen('screen-incoming');
    playRingtone();
}

function goToActiveCall(isSyklonit) {
    if (!currentCall) return;
    currentCall.status = isSyklonit ? 'syklonit' : 'active';
    setAvatar('active-avatar', 'active-avatar-ph', currentCall.peer.photoUrl);
    document.getElementById('active-name').innerText = currentCall.peer.name || currentCall.peer.firstName || 'Собеседник';
    showScreen('screen-active');
    setSyklonitMode(isSyklonit);
    
    // Запускаем микрофон
    startAudioStreaming();
}

function setSyklonitMode(on) {
    if (!currentCall) return;
    currentCall.status = on ? 'syklonit' : 'active';
    if (on) {
        document.body.classList.add('syklonit-mode');
        document.getElementById('dual-buttons').style.display = 'none';
        document.getElementById('single-button').style.display = 'flex';
        document.getElementById('active-status').innerText = '☠️ Сыклонит...';
        
        // Принудительно перезапускаем микрофон при входе в этот режим
        if (!speechRecognition && !isIOS) startSpeechRecognition();
        if (!mediaRecorder && isIOS) startRecording();
        
    } else {
        document.body.classList.remove('syklonit-mode');
        document.getElementById('dual-buttons').style.display = 'flex';
        document.getElementById('single-button').style.display = 'none';
        document.getElementById('active-status').innerText = 'В звонке';
    }
}

document.getElementById('end-call-btn').addEventListener('click', endCall);
document.getElementById('liquidate-btn').addEventListener('click', endCall);

document.getElementById('cancel-call-btn').addEventListener('click', () => {
    if (currentCall) socket.emit('call:end', { callId: currentCall.callId });
    cleanupCall(); goToList();
});

document.getElementById('syklonit-active-btn').addEventListener('click', () => {
    if (!currentCall) return;
    socket.emit('call:syklonit', { callId: currentCall.callId });
    setSyklonitMode(true);
});

function endCall() {
    if (currentCall) socket.emit('call:end', { callId: currentCall.callId });
    cleanupCall(); goToList();
}

// ==================== ПЕРЕТАСКИВАНИЕ (DRAG) ====================
const dragBtn = document.getElementById('drag-btn');
const labelReject = document.getElementById('label-reject');
const labelAnswer = document.getElementById('label-answer');
const labelSyklonit = document.getElementById('label-syklonit');

let isDragging = false, startX, startY, currentX = 0, currentY = 0, lockedAxis = null;
const MAX_X = 120, MAX_Y = 75, DEADZONE = 25;

dragBtn.addEventListener('pointerdown', (e) => {
    isDragging = true; lockedAxis = null;
    dragBtn.classList.remove('snap-back');
    dragBtn.style.transition = 'none';
    startX = e.clientX - currentX; startY = e.clientY - currentY;
    dragBtn.setPointerCapture(e.pointerId);
});

dragBtn.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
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
});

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
        if (activeZone === 'reject') {
            color = `rgba(255,59,48,${si * 0.9})`;
            labelReject.style.color = `rgba(255,255,255,${0.5 + si * 0.5})`;
            labelReject.style.textShadow = `0 0 12px rgba(255,59,48,${si})`;
        } else if (activeZone === 'answer') {
            color = `rgba(52,199,89,${si * 0.9})`;
            labelAnswer.style.color = `rgba(255,255,255,${0.5 + si * 0.5})`;
            labelAnswer.style.textShadow = `0 0 12px rgba(52,199,89,${si})`;
        } else {
            color = `rgba(255,204,0,${si * 0.9})`;
            labelSyklonit.style.color = `rgba(255,255,255,${0.5 + si * 0.5})`;
            labelSyklonit.style.textShadow = `0 0 12px rgba(255,204,0,${si})`;
        }
        dragBtn.style.backgroundColor = color;
        dragBtn.style.borderColor = `rgba(255,255,255,${0.3 + si * 0.5})`;
        dragBtn.style.boxShadow = `0 8px 20px rgba(0,0,0,0.4), inset 0 1px 2px rgba(255,255,255,0.4), 0 0 ${si * 30}px ${color}`;
    } else { resetDragStyle(); }
    if (activeZone !== 'reject') resetText(labelReject);
    if (activeZone !== 'answer') resetText(labelAnswer);
    if (activeZone !== 'syklonit') resetText(labelSyklonit);
}

function resetText(el) { el.style.color = 'var(--text-color)'; el.style.textShadow = 'none'; }
function resetDragStyle() {
    dragBtn.style.backgroundColor = 'rgba(255,255,255,0.15)';
    dragBtn.style.borderColor = 'rgba(255,255,255,0.3)';
    dragBtn.style.boxShadow = '0 8px 20px rgba(0,0,0,0.4), inset 0 1px 2px rgba(255,255,255,0.4)';
}
function resetDrag() {
    currentX = 0; currentY = 0;
    dragBtn.classList.add('snap-back');
    dragBtn.style.transform = 'translate(-50%, -50%)';
    resetDragStyle(); resetText(labelReject); resetText(labelAnswer); resetText(labelSyklonit);
}

function respondIncoming(action) {
    if (!currentCall) return;
    socket.emit('call:respond', { callId: currentCall.callId, action });
    if (action === 'reject') { cleanupCall(); goToList(); }
    else if (action === 'answer') { goToActiveCall(false); }
    else if (action === 'syklonit') { goToActiveCall(true); }
}

// ==================== АУДИО И МИКРОФОН ====================
function startAudioStreaming() {
    // Отключаем повторный запуск, если уже работает
    if (activeStream && speechRecognition) return;

    startRecording();
    
    if (!isIOS && ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
        startSpeechRecognition();
    }
}

function startSpeechRecognition() {
    try {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        speechRecognition = new SR();
        speechRecognition.continuous = true;
        speechRecognition.interimResults = false;
        speechRecognition.lang = 'ru-RU';
        
        speechRecognition.onresult = (e) => {
            const text = e.results[e.results.length - 1][0].transcript;
            if (text && currentCall) {
                socket.emit('call:text', { callId: currentCall.callId, text });
            }
        };
        
        speechRecognition.onerror = (e) => {
            console.warn('STT error:', e.error);
            // Если произошла ошибка (например, нет интернета), пробуем перезапустить
            if (e.error === 'network' && currentCall) {
                setTimeout(() => { try { speechRecognition.start(); } catch(_){} }, 1000);
            }
        };
        
        speechRecognition.onend = () => { 
            // Автоматический перезапуск, если звонок все еще идет
            if (currentCall) { 
                try { speechRecognition.start(); } catch (_) {} 
            } 
        };
        
        speechRecognition.start();
    } catch (e) { console.warn('STT not available', e); }
}

async function startRecording() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        activeStream = stream;
        
        if (isIOS) {
            let mimeType = 'audio/mp4';
            if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'audio/webm';
            mediaRecorder = new MediaRecorder(stream, { mimeType });
            mediaRecorder.ondataavailable = (e) => {
                if (e.data.size > 0 && currentCall) {
                    const reader = new FileReader();
                    reader.onloadend = () => {
                        socket.emit('call:audio-chunk', { callId: currentCall.callId, audio: reader.result, mimeType });
                    };
                    reader.readAsDataURL(e.data);
                }
            };
            mediaRecorder.start(2000);
        }
    } catch (e) { 
        console.warn('Mic access denied:', e); 
        showToast('Нет доступа к микрофону!');
    }
}

function speakText(text, distorted = false) {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ru-RU';
    if (distorted) { 
        u.pitch = 0.1; 
        u.rate = 0.7; // Чуть быстрее, чтобы звучало безумнее
        u.volume = 1; 
    }
    else { 
        u.pitch = 1; 
        u.rate = 1; 
        u.volume = 1; 
    }
    speechSynthesis.speak(u);
}

function cleanupCall() {
    if (speechRecognition) { 
        try { speechRecognition.stop(); } catch (_) {} 
        speechRecognition = null; 
    }
    if (mediaRecorder && mediaRecorder.state !== 'inactive') { 
        try { mediaRecorder.stop(); } catch (_) {} 
        mediaRecorder = null; 
    }
    if (activeStream) { 
        activeStream.getTracks().forEach(t => t.stop()); 
        activeStream = null; 
    }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    document.body.classList.remove('syklonit-mode');
    currentCall = null;
}

// ==================== ВСПОМОГАТЕЛЬНЫЕ ====================
function setAvatar(imgId, phId, url) {
    const img = document.getElementById(imgId); const ph = document.getElementById(phId);
    if (!img || !ph) return;
    if (url) { img.src = url; img.style.display = 'block'; ph.style.display = 'none'; }
    else { img.style.display = 'none'; ph.style.display = 'block'; }
}

function extractColor(url) {
    const img = new Image(); img.crossOrigin = 'Anonymous'; img.src = url;
    img.onload = () => {
        const c = document.createElement('canvas'); c.width = c.height = 1;
        const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, 1, 1);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        const bg = document.getElementById('dynamic-bg');
        if (bg) {
            bg.style.background = `radial-gradient(circle at 50% 30%, rgb(${r * 0.4 | 0},${g * 0.4 | 0},${b * 0.4 | 0}) 0%, #000 80%)`;
            bg.style.opacity = '1';
        }
    };
}

function playRingtone() {
    if (!('speechSynthesis' in window)) return;
    speakText('Вам звонят');
}

function showToast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.innerText = msg; t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2500);
}

function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Запуск
connectSocket();
