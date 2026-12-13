// Анимации фермы, болота и ритуала
let farm = [], farmSign = '', farmAt = 0;
const HEADS = {
    bobo: '<ellipse rx="13" ry="11" fill="#d9c27a"/><circle cx="-5" r="3" fill="#200"/><circle cx="5" r="3" fill="#200"/>',
    hren: '<path d="M-9-8H9L0 16Z" fill="#e8772e"/><path d="M-6-8l-4-9M0-8v-11M6-8l4-9" stroke="#3c3" stroke-width="3"/>',
    repa: '<circle r="13" fill="#b9a3d6"/><circle r="7" fill="#fff"/><circle r="3" fill="#c00"/>',
    gryb: '<rect x="-4" width="8" height="12" fill="#ddd"/><path d="M-16 2Q0-24 16 2Z" fill="#a11"/><circle cx="-6" cy="-5" r="2" fill="#fff"/><circle cx="6" cy="-6" r="3" fill="#fff"/>'
};
function paintFarm() {
    const passed = (Date.now() - farmAt) / 1000;
    farm.forEach((b, i) => {
        const el = document.querySelector(`.bed[data-i="${i}"]`);
        if (!el || !b) return;
        const left = Math.max(0, b.left - passed), p = 1 - left / b.total;
        const top = 66 - 40 * p;
        el.querySelector('.stem').setAttribute('d', `M40 68 Q${34 + 12 * p} ${(68 + top) / 2} 40 ${top}`);
        el.querySelector('.leaf').style.opacity = p > 0.35 ? 1 : 0;
        el.querySelector('.head').setAttribute('transform', `translate(40 ${top}) scale(${p < 0.6 ? 0 : p})`);
        el.querySelector('.bar i').style.width = `${p * 100}%`;
        el.querySelector('small').textContent = left ? clockText(Math.ceil(left)) : 'ВЫДРАТЬ!';
    });
}
function drawBeds(s) {
    farm = s.beds; farmAt = Date.now();
    const sign = JSON.stringify(farm.map((b) => b && [b.key, b.left === 0]));
    if (sign !== farmSign) {   // перерисовываем только когда что-то поменялось
        farmSign = sign;
        $('beds').innerHTML = farm.map((b, i) => !b
            ? `<button class="bed" data-i="${i}" data-do="farm:plant" data-bed="${i}"><svg viewBox="0 0 80 80"><ellipse cx="40" cy="70" rx="34" ry="8" fill="#4a2a10"/></svg><small>посадить</small></button>`
            : `<button class="bed ${b.left ? '' : 'ripe'}" data-i="${i}" ${b.left ? '' : `data-do="farm:harvest" data-bed="${i}"`}><svg viewBox="0 0 80 80"><ellipse cx="40" cy="70" rx="34" ry="8" fill="#4a2a10"/><path class="stem" fill="none" stroke="#3a3" stroke-width="4"/><path class="leaf" d="M40 56q-20-12-24 2q14 8 24-2q20-14 24-1q-12 10-24 1" fill="#2c7a2c"/><g class="head">${HEADS[b.key]}</g></svg><span class="bar"><i></i></span><small></small></button>`).join('');
    }
    paintFarm();
}
setInterval(paintFarm, 1000);
function drawGames(s) {
    const owned = (key) => s.shop.some((x) => x.key === key && x.price === null);
    $('machines').textContent = (owned('harvester') ? '🦾' : '') + (owned('seeder') ? '🤖' : '');
    $('beds').classList.toggle('lamp', owned('lamp'));
    if (!fishing) { $('cast-btn').disabled = s.swampWait > 0; $('cast-btn').textContent = s.swampWait ? `Болото отдыхает ${s.swampWait} с` : 'Закинуть в болото'; }
    if (!riting) $('rite-btn').disabled = !s.canRite;
}

// --- БОЛОТО ---
let fishing = false, biteTimers = [];
function endFishing() { fishing = false; biteTimers.forEach(clearTimeout); $('pond').className = ''; }
$('cast-btn').onclick = () => {
    if (!fishing) return ask('swamp:cast', null, (s) => {
        if (!s.biteIn) return;
        fishing = true; $('pond').className = 'wait';
        $('cast-btn').disabled = false; $('cast-btn').textContent = 'ТЯНУТЬ!';
        biteTimers = [setTimeout(() => { $('pond').className = 'bite'; tg?.HapticFeedback?.impactOccurred('heavy'); }, s.biteIn),
            setTimeout(() => { endFishing(); ask('swamp:pull'); }, s.biteIn + 2600)];
    });
    endFishing(); ask('swamp:pull');
};

// --- РИТУАЛ ---
let riting = false, typed = '';
const runes = () => document.querySelectorAll('#runes button');
$('rite-btn').onclick = () => ask('rite:start', null, (s) => {
    if (!s.seq) return;
    riting = true; typed = ''; $('rite-btn').disabled = true; $('rite-info').textContent = 'Запоминай...';
    s.seq.forEach((n, i) => {
        setTimeout(() => runes()[n].classList.add('flash'), i * 650 + 300);
        setTimeout(() => runes()[n].classList.remove('flash'), i * 650 + 700);
    });
    setTimeout(() => { $('rite-info').textContent = 'Повторяй!'; runes().forEach((b) => b.disabled = false); }, 4300);
});
runes().forEach((b, n) => b.onclick = () => {
    typed += n; $('rite-info').textContent = `Повторяй: ${typed.length} из 6`;
    if (typed.length < 6) return;
    riting = false; runes().forEach((x) => x.disabled = true); $('rite-info').textContent = '';
    ask('rite:answer', { seq: typed });
});
