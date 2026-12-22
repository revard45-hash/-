// Полный экран Mini App при запуске и игровой экран в обычном браузере
(() => {
    const tg = window.Telegram?.WebApp, screen = document.getElementById('screen-game'), root = document.documentElement;
    const tgOk = !!(tg?.initData && typeof tg.requestFullscreen === 'function' && (!tg.isVersionAtLeast || tg.isVersionAtLeast('8.0')));
    const webOk = !tg?.initData && !!root.requestFullscreen;
    const isFull = () => (tgOk ? !!tg.isFullscreen : !!document.fullscreenElement);
    const top = (px) => `top:calc(${px}px + max(env(safe-area-inset-top), var(--tg-safe-area-inset-top, 0px)) + var(--tg-content-safe-area-inset-top, 0px))`;
    const style = document.createElement('style');
    style.textContent = `#hud{${top(10)}}#g-hint{${top(48)}}#g-exit{${top(56)}}#g-shader-toggle{${top(82)}}#g-full{position:absolute;right:10px;${top(108)};width:44px;height:44px;font-size:22px;background:#200;color:#fff;border:3px outset #888;z-index:6}`;
    document.head.append(style);
    if (!tgOk && !webOk) return;   // старый Telegram или iPhone Safari: полного экрана нет

    let turnedOff = false;   // игрок сам вышел из полного экрана
    let requestPending = false;
    const enter = () => {
        if (isFull() || requestPending) return;
        requestPending = true;
        try {
            if (tgOk) { tg.expand?.(); tg.disableVerticalSwipes?.(); tg.requestFullscreen(); }
            else root.requestFullscreen().catch(() => { requestPending = false; });
        } catch (e) { requestPending = false; console.warn('fullscreen', e); }
        setTimeout(() => { requestPending = false; }, 1500);
    };

    // Telegram поддерживает запрос полного экрана при запуске Mini App.
    // Если клиент отклонит запрос без пользовательского действия, повторим при первом касании.
    if (tg) {
        try { tg.expand?.(); tg.disableVerticalSwipes?.(); } catch (_) {}
    }
    if (tgOk) enter();
    else if (!webOk) return;

    const button = document.createElement('button');
    button.id = 'g-full'; button.type = 'button'; button.textContent = '⛶'; button.title = 'Полный экран';
    button.onclick = () => {
        turnedOff = isFull();
        if (!turnedOff) enter(); else if (tgOk) tg.exitFullscreen(); else document.exitFullscreen();
    };
    screen.append(button);
    // Повторный запрос из обработчика жеста работает и на клиентах, где автозапрос не сработал.
    document.addEventListener('pointerup', (e) => {
        if (!turnedOff && !isFull() && (tgOk || e.target.id === 'gl')) enter();
    }, { capture: true, passive: true });
    const refit = () => setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
    if (tgOk) {
        tg.onEvent('fullscreenChanged', () => { requestPending = false; refit(); });
        tg.onEvent('fullscreenFailed', (event) => { requestPending = false; console.warn('Telegram fullscreen request failed:', event?.error); });
        tg.onEvent?.('activated', () => { if (!turnedOff) enter(); });
    } else document.addEventListener('fullscreenchange', refit);
})();
