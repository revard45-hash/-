// ⚠️ ЗАМЕНИ НА ССЫЛКУ ИЗ КОНСОЛИ PTERODACTYL
const SERVER_URL = 'wss://sagem-parent-reports-actual.trycloudflare.com';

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
