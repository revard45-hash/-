// Разделы: погода, время, банк
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// --- ПОГОДА (всё выдумано, но у всех одинаково) ---
const CITIES = { 'Москвабад': -6, 'Санкт-Пордобург': -3, 'Сыктывкряк': -13, 'Бобостов-на-Дону': -2, 'Казань-Бальна': -9, 'Екатерингрыж': -12, 'Нинадосибирск': -15, 'Сочи-Жмочи': 8, 'Якутск-Анукастой': -38, 'Мурмяурманск': -8, 'Владижировосток': -9 };
function dice(seed) {
    let h = 2166136261;
    for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
}
function forecast(city, date) {
    const key = city + date.toDateString();
    const summer = (1 - Math.cos((date.getMonth() / 12) * 2 * Math.PI)) / 2;
    const heat = dice(key + 'h') < 0.08 ? 35 : 0;   // аномалия
    const t = Math.round(CITIES[city] + summer * 28 + (dice(key) - 0.5) * 10 + heat);
    const p = Math.round(dice(key + 'p') * 100);
    const kind = p >= 72 ? ['pord', 'Пордично'] : t >= 20 ? ['hot', 'Жарко'] : t < 10 ? ['cold', 'Холодно'] : ['mild', 'Терпимо'];
    return { t: (t > 0 ? '+' : '') + t, p, kind, wind: 1 + Math.round(dice(key + 'w') * 11), hum: 40 + Math.round(dice(key + 'u') * 55), mm: 730 + Math.round(dice(key + 'm') * 35) };
}
function showWeather() {
    const city = $('city').value, today = new Date();
    const f = forecast(city, today);
    const days = [1, 2, 3, 4, 5].map((i) => {
        const d = new Date(today.getTime() + i * 86400e3), x = forecast(city, d);
        return `<tr class="${x.kind[0]}"><td>${d.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' })}</td><td>${x.t}°C</td><td>${x.p}°П</td><td>${x.kind[1]}</td></tr>`;
    }).join('');
    $('weather').innerHTML = `<div class="box center ${f.kind[0]}"><div class="big">${f.t}°C</div><div>${f.kind[1]}</div><div>Пордичность: ${f.p}°П</div></div>
        <div class="box">Ветер: ${f.wind} м/с, северо-пордовый<br>Влажность: ${f.hum}%<br>Давление: ${f.mm} мм рт. ст.</div>
        <table>${days}</table><p><small>Рассчитано по методу академика Коч Голды. Погрешность ±1 валенок.</small></p>`;
}
$('city').innerHTML = Object.keys(CITIES).map((c) => `<option>${c}</option>`).join('');
$('city').addEventListener('change', showWeather);

// --- ВРЕМЯ ---
const hh = (h) => String(Math.floor(h)).padStart(3, '0');
const real = (h) => `${String(Math.floor(h / 10) % 24).padStart(2, '0')}:00`;
$('schedule').innerHTML = Clock.PHASES.map((p) => `<tr data-from="${p.from}"><td>${p.icon} ${p.name}</td><td>${p.from}–${p.to} ч</td><td>${real(p.from)}–${real(p.to)} МСК</td></tr>`).join('');
function tick() {
    const t = Clock.now();
    $('clock').textContent = `${hh(t.hour)}:${String(Math.floor((t.hour % 1) * 60)).padStart(2, '0')}`;
    $('phase').textContent = `${t.phase.icon} ${t.phase.name}`;
    $('left').textContent = `до смены ${Math.floor(t.left / 3600)} ч ${Math.floor(t.left / 60) % 60} мин ${t.left % 60} с`;
    document.querySelectorAll('#schedule tr').forEach((r) => r.classList.toggle('now', Number(r.dataset.from) === t.phase.from));
}
tick(); setInterval(tick, 1000);

// --- БАНК ---
function render(s) {
    $('syk').textContent = s.syk;
    $('pocket').textContent = s.pocket;
    $('skin-btn').textContent = s.skin ? 'Скин в игре: Боец (сменить на Робота)' : 'Скин в игре: Робот (сменить на Бойца)';
    $('notify-btn').textContent = s.notify ? '🔔 Уведомления включены (выключить)' : 'Уведомлять о смене времени';
}
function ask(event, data) {
    if (!socket?.connected) return showToast('Нет связи с сервером');
    socket.emit(event, data || null, (s) => { render(s); if (s.msg) showToast(s.msg); });
}
$('skin-btn').onclick = () => ask('bank:skin');
$('notify-btn').onclick = () => ask('time:notify');
$('send-btn').onclick = () => ask('bank:send', { to: $('send-to').value, amount: Number($('send-n').value) });
$('play-btn').onclick = () => showScreen('screen-game');
setInterval(() => { if ($('screen-bank').classList.contains('active') && socket?.connected) ask('bank:get'); }, 5000);

document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
    showScreen(b.dataset.screen);
    if (b.dataset.screen === 'screen-weather') showWeather();
    if (b.dataset.screen === 'screen-time' || b.dataset.screen === 'screen-bank') {
        $('send-to').innerHTML = allUsers.map((u) => `<option value="${u.telegram_id}">${esc(u.first_name)}</option>`).join('');
        ask('bank:get');
    }
}));
// после звонка возвращаемся на вкладку «Звонки»
new MutationObserver(() => {
    if ($('screen-list').classList.contains('active')) document.querySelectorAll('#tabs button').forEach((b, i) => b.classList.toggle('on', i === 0));
}).observe($('screen-list'), { attributes: true });
