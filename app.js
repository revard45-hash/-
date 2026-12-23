// ⚠️ ЗАМЕНИ НА ССЫЛКУ ИЗ КОНСОЛИ PTERODACTYL
const SERVER_URL = 'wss://careers-plains-blink-has.trycloudflare.com';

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

if (tg) {
    tg.ready();
    if (['android', 'android_x', 'ios'].includes((tg.platform || '').toLowerCase())) {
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
