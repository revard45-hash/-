// Полный экран только в мобильном Telegram Mini App
(() => {
    const tg = window.Telegram?.WebApp, screen = document.getElementById('screen-game');
    const mobileTelegram = !!(tg?.initData && (
        ['android', 'android_x', 'ios'].includes((tg.platform || '').toLowerCase()) ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    ));
    const tgOk = !!(mobileTelegram && typeof tg.requestFullscreen === 'function' && (!tg.isVersionAtLeast || tg.isVersionAtLeast('8.0')));
    const isFull = () => !!tg?.isFullscreen;
    const top = (px) => `top:calc(${px}px + max(env(safe-area-inset-top), var(--tg-safe-area-inset-top, 0px)) + var(--tg-content-safe-area-inset-top, 0px))`;
    const style = document.createElement('style');
    style.textContent = `#g-exit{${top(6)}}#g-shader-toggle{${top(82)}}#g-full{position:absolute;right:10px;${top(56)};width:44px;height:44px;font-size:22px;background:#200;color:#fff;border:3px outset #888;z-index:6}`;
    document.head.append(style);
    const inTelegram = !!tg && (!!tg.initData || (tg.platform || 'unknown') !== 'unknown');
    // обычный браузер на телефоне: только здесь нужна кнопка полного экрана
    const root = document.documentElement;
    if (!inTelegram && root.requestFullscreen && matchMedia('(pointer: coarse)').matches) {
        const button = document.createElement('button');
        button.id = 'g-full'; button.type = 'button'; button.textContent = '⛶'; button.title = 'Полный экран';
        button.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(() => {});
        screen.append(button);
    }
    if (!mobileTelegram) {
        // на ПК ссылка с mode=fullscreen тоже разворачивает окно, поэтому сразу выходим
        if (tg?.initData && tg.exitFullscreen) {
            const leave = () => { if (tg.isFullscreen) tg.exitFullscreen(); };
            tg.onEvent?.('fullscreenChanged', leave);
            leave();
            setTimeout(leave, 500);
        }
        return;
    }
    try { tg.ready?.(); tg.expand?.(); } catch (_) {}
    if (!tgOk) return; // Старый мобильный Telegram разворачиваем на максимальную высоту через expand().

    const turnedOff = false;
    let requestPending = false;
    const enter = () => {
        if (isFull() || requestPending) return;
        requestPending = true;
        try {
            tg.expand?.();
            tg.disableVerticalSwipes?.();
            tg.requestFullscreen();
        } catch (e) { requestPending = false; console.warn('fullscreen', e); }
        setTimeout(() => { requestPending = false; }, 1500);
    };

    // Открываем Mini App сразу; если Telegram отклонит запрос, повторяем его при касании.
    enter();

    // Повторный запрос из обработчика жеста помогает мобильным клиентам, где автозапрос не сработал.
    document.addEventListener('pointerup', (e) => {
        if (!turnedOff && !isFull()) enter();
    }, { capture: true, passive: true });
    const refit = () => setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
    tg.onEvent?.('fullscreenChanged', () => { requestPending = false; refit(); });
    tg.onEvent?.('fullscreenFailed', (event) => { requestPending = false; console.warn('Telegram fullscreen request failed:', event?.error); });
    tg.onEvent?.('activated', () => { if (!turnedOff) enter(); });
})();
