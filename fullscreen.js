// Полный экран для Telegram Mini App (и обычного браузера) на вкладке игры
(() => {
    const tg = window.Telegram?.WebApp, screen = document.getElementById('screen-game'), root = document.documentElement;
    const tgOk = !!(tg?.initData && tg.requestFullscreen && tg.isVersionAtLeast?.('8.0'));
    const webOk = !tg?.initData && !!root.requestFullscreen;
    const isFull = () => (tgOk ? !!tg.isFullscreen : !!document.fullscreenElement);
    const top = (px) => `top:calc(${px}px + max(env(safe-area-inset-top), var(--tg-safe-area-inset-top, 0px)) + var(--tg-content-safe-area-inset-top, 0px))`;
    const style = document.createElement('style');
    style.textContent = `#hud{${top(10)}}#g-hint{${top(48)}}#g-exit{${top(56)}}#g-shader-toggle{${top(82)}}#g-full{position:absolute;right:10px;${top(108)};width:44px;height:44px;font-size:22px;background:#200;color:#fff;border:3px outset #888;z-index:6}`;
    document.head.append(style);
    if (!tgOk && !webOk) return;   // старый Telegram или iPhone Safari: полного экрана нет

    let turnedOff = false;   // игрок сам вышел из полного экрана
    const enter = () => {
        if (isFull()) return;
        try {
            if (tgOk) { tg.expand(); tg.disableVerticalSwipes?.(); tg.requestFullscreen(); }
            else root.requestFullscreen().catch(() => {});
        } catch (e) { console.warn('fullscreen', e); }
    };
    const button = document.createElement('button');
    button.id = 'g-full'; button.type = 'button'; button.textContent = '⛶'; button.title = 'Полный экран';
    button.onclick = () => {
        turnedOff = isFull();
        if (!turnedOff) enter(); else if (tgOk) tg.exitFullscreen(); else document.exitFullscreen();
    };
    screen.append(button);
    // первое касание игры разворачивает её, если автоматически не получилось
    screen.addEventListener('pointerup', (e) => { if (!turnedOff && e.target.id === 'gl' && e.pointerType === 'touch') enter(); });
    const refit = () => setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
    if (tgOk) tg.onEvent('fullscreenChanged', refit); else document.addEventListener('fullscreenchange', refit);
})();
