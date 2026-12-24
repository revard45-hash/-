// Микрофон (разрешение спрашивается один раз) и голосовой чат в игре
(() => {
    let stream = null, asking = null;
    // один общий поток на всё приложение: звонки и игра берут его отсюда
    window.getMic = () => {
        if (stream && stream.getAudioTracks()[0]?.readyState === 'live') { stream.getAudioTracks()[0].enabled = true; return Promise.resolve(stream); }
        asking = asking || navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
            .then((s) => (stream = s)).finally(() => { asking = null; });
        return asking;
    };

    const screen = document.getElementById('screen-game'), voices = new Map();
    const loud = new Map();   // кто сейчас говорит и насколько громко
    const hear = (id, ints) => {
        let sum = 0;
        for (let i = 0; i < ints.length; i += 8) sum += (ints[i] / 32768) ** 2;
        loud.set(id, { v: Math.min(1, Math.sqrt(sum / (ints.length / 8)) * 9), t: performance.now() });
    };
    let ctx = null, node = null, sock = null, on = false, busy = false;
    const audio = () => {
        ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();
        return ctx;
    };
    function play({ id, pcm }) {
        if (!ctx || !document.body.classList.contains('in-game')) return;
        const ints = new Int16Array(pcm);
        hear(id, ints);
        const buf = ctx.createBuffer(1, ints.length, 16000), ch = buf.getChannelData(0);
        for (let i = 0; i < ints.length; i++) ch[i] = ints[i] / 32768;
        let at = voices.get(id) || 0;
        if (at < ctx.currentTime) at = ctx.currentTime + 0.12;
        else if (at > ctx.currentTime + 0.6) return;   // не даём задержке копиться
        const src = ctx.createBufferSource();
        src.buffer = buf; src.connect(ctx.destination); src.start(at);
        voices.set(id, at + buf.duration);
    }
    async function capture() {
        const mic = await window.getMic();
        if (node) return;
        const c = audio();
        await c.audioWorklet.addModule('pcm-worklet.js?v=1');
        const source = c.createMediaStreamSource(mic), mute = c.createGain();
        node = new AudioWorkletNode(c, 'pcm');
        mute.gain.value = 0;
        source.connect(node); node.connect(mute); mute.connect(c.destination);
        node.port.onmessage = (e) => { if (on) hear('me', new Int16Array(e.data)); if (on && sock?.connected && document.body.classList.contains('in-game')) sock.volatile.emit('world:voice', e.data); };
    }

    const style = document.createElement('style');
    style.textContent = `#g-mic{position:absolute;right:64px;top:calc(6px + max(env(safe-area-inset-top), var(--tg-safe-area-inset-top, 0px)) + var(--tg-content-safe-area-inset-top, 0px));width:44px;height:44px;padding:8px;background:#200;color:#fff;border:3px outset #888;z-index:7}#g-mic svg{width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}#g-mic .slash{stroke:#ff2a2a;stroke-width:2.6;display:none}#g-mic.off{background:#0a0000;color:#777;border-color:#333}#g-mic.off .slash{display:inline}`;
    document.head.append(style);
    const button = document.createElement('button');
    button.id = 'g-mic'; button.type = 'button'; button.className = 'off'; button.title = 'Микрофон';
    button.innerHTML = '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/><path class="slash" d="M4 3l16 18"/></svg>';
    button.onclick = async () => {
        if (busy) return;
        busy = true;
        try {
            if (!on) await capture();
            on = !on;
            window.getMicTrack = on;
        } catch (e) { console.warn('mic', e); window.showToast?.('Нет доступа к микрофону'); }
        busy = false;
        button.classList.toggle('off', !on);
        sock?.emit('world:mic', { on });
    };
    screen.append(button);
    screen.addEventListener('pointerdown', audio);   // без касания браузер не даёт воспроизводить звук
    window.Voice = {
        get on() { return on; },
        level(id) { const x = loud.get(id); return x && performance.now() - x.t < 220 && x.v > 0.06 ? x.v : 0; },
        attach(socket) { if (sock === socket) return; sock = socket; socket.on('world:voice', play); } };
})();
