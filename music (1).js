// Жуткая музыка для сыклонита: рисуется на лету, файлы и память сервера не нужны
const Spooky = (() => {
    let out = null, timer = null, drones = [];
    const R = (a, b) => a + Math.random() * (b - a);
    function note(freq, at, len, type = 'sine', vol = 0.5, slideTo) {
        const o = audioContext.createOscillator(), g = audioContext.createGain();
        const t = audioContext.currentTime + at;
        o.type = type; o.frequency.setValueAtTime(freq, t);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + len);
        g.gain.setValueAtTime(0.001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, t + len);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + len);
    }
    const EVENTS = [
        () => [0, 1, 6, 7].forEach((s) => note(220 * 2 ** (s / 12), 0, 3, 'sine', 0.25)),           // злой колокол
        () => [0, 0.3, 1.1, 1.4].forEach((t) => note(70, t, 0.25, 'sine', 1, 35)),                  // сердце
        () => note(R(300, 600), 0, 2.5, 'sawtooth', 0.12, R(1500, 2500)),                            // визг
        () => [0, 3, 6, 3, 1, 0].forEach((s, i) => note(880 * 2 ** ((s + R(-0.4, 0.4)) / 12), i * R(0.35, 0.45), 0.9, 'triangle', 0.3)), // сломанная шкатулка
        () => note(110, 0, 3, 'square', 0.15, 40)                                                     // стон
    ];
    function next() {
        EVENTS[Math.floor(Math.random() * EVENTS.length)]();
        timer = setTimeout(next, R(2500, 6000));
    }
    return {
        start() {
            if (out || !audioContext) return;
            out = audioContext.createGain();
            out.gain.value = 0.13;            // тише голоса
            out.connect(audioContext.destination);
            const base = R(45, 65);
            drones = [base, base * 1.06].map((f) => {
                const o = audioContext.createOscillator(), g = audioContext.createGain();
                o.type = 'sawtooth'; o.frequency.value = f; g.gain.value = 0.2;
                o.connect(g); g.connect(out); o.start();
                return o;
            });
            next();
        },
        stop() {
            clearTimeout(timer);
            drones.forEach((o) => o.stop()); drones = [];
            if (out) { out.disconnect(); out = null; }
        }
    };
})();
