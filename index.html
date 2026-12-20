<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>Бобожир-связь</title>
    <script src="https://telegram.org/js/telegram-web-app.js"></script>
    <script src="https://cdn.socket.io/4.7.5/socket.io.min.js"></script>
    <link rel="stylesheet" href="style.css?v=6">
</head>
<body>

    <!-- ============ ЭКРАН 1: СПИСОК ПОЛЬЗОВАТЕЛЕЙ ============ -->
    <div id="screen-list" class="screen active">
        <div class="list-header">
            <h1 class="glitch" data-text="Бобожир-связь">Бобожир-связь</h1>
            <marquee>БОБОЖИР СМОТРИТ НА ТЕБЯ ★ не берите трубку после триана ★ вы посетитель №000666</marquee>
            <div class="search-box">
                <input type="text" id="search-input" placeholder="Поиск по имени...">
            </div>
        </div>
        <div class="users-list" id="users-list"></div>
        <div class="empty-state" id="empty-state" style="display:none;">
            <div class="empty-icon">📭</div>
            <p>Пока никого нет</p>
            <p class="hint">Отправь другу бота, чтобы он появился здесь</p>
        </div>
    </div>

    <!-- ============ ЭКРАН 2: ИСХОДЯЩИЙ ЗВОНОК ============ -->
    <div id="screen-outgoing" class="screen">
        <div class="caller-info">
            <div class="avatar-container">
                <img id="out-avatar" src="" style="display:none;">
                <div id="out-avatar-ph" class="avatar-placeholder">👤</div>
            </div>
            <div class="caller-name" id="out-name">...</div>
            <div class="caller-status">Вызов...</div>
        </div>
        <div class="outgoing-cancel">
            <button class="btn-round btn-danger" id="cancel-call-btn">
                <svg viewBox="0 0 24 24" fill="white"><path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08c-.18-.17-.29-.42-.29-.7 0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.7l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.1-.7-.28-.79-.73-1.68-1.36-2.66-1.85-.33-.16-.56-.51-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z"/></svg>
            </button>
            <span class="btn-label">Отменить</span>
        </div>
    </div>

    <!-- ============ ЭКРАН 3: ВХОДЯЩИЙ ЗВОНОК (DRAG) ============ -->
    <div id="screen-incoming" class="screen">
        <div class="caller-info">
            <div class="avatar-container">
                <img id="in-avatar" src="" style="display:none;">
                <div id="in-avatar-ph" class="avatar-placeholder">👤</div>
            </div>
            <div class="caller-name">Вам сыкнет <span id="in-name">...</span></div>
            <div class="caller-status">Входящий звонок...</div>
        </div>
        <div class="glass-shadow-wrapper">
            <div class="glass-container">
                <span class="zone-text text-reject" id="label-reject">Отклонить</span>
                <span class="zone-text text-answer" id="label-answer">Ответить</span>
                <span class="zone-text text-syklonit" id="label-syklonit">Сыклонить</span>
                <div class="draggable-btn" id="drag-btn">
                    <svg viewBox="0 0 24 24"><path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/></svg>
                </div>
            </div>
        </div>
    </div>

    <!-- ============ ЭКРАН 4: АКТИВНЫЙ ЗВОНОК ============ -->
    <div id="screen-active" class="screen">
        <div class="caller-info">
            <div class="avatar-container">
                <img id="active-avatar" src="" style="display:none;">
                <div id="active-avatar-ph" class="avatar-placeholder">👤</div>
            </div>
            <div class="caller-name" id="active-name">...</div>
            <div class="caller-status" id="active-status">В звонке</div>
        </div>
        <div id="linking" role="status">
            <div class="spin">👁️</div>
            <div>Настраиваю связь с Бобожиром<span class="dots"></span></div>
            <div class="bar"><i></i></div>
        </div>
        <div class="active-controls">
            <!-- Обычный режим: 2 кнопки -->
            <div class="dual-buttons" id="dual-buttons">
                <div class="action-btn-wrapper">
                    <button class="btn-round btn-danger" id="end-call-btn">
                        <svg viewBox="0 0 24 24" fill="white"><path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08c-.18-.17-.29-.42-.29-.7 0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.7l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.1-.7-.28-.79-.73-1.68-1.36-2.66-1.85-.33-.16-.56-.51-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z"/></svg>
                    </button>
                    <span class="btn-label">Сбросить</span>
                </div>
                <div class="action-btn-wrapper">
                    <button class="btn-round btn-warning" id="syklonit-active-btn">
                        <svg viewBox="0 0 24 24" fill="white"><path d="M12 2L1 21h22L12 2zm0 3.99L19.53 19H4.47L12 5.99zM13 16h-2v2h2v-2zm0-6h-2v4h2v-4z"/></svg>
                    </button>
                    <span class="btn-label">Сыклонить</span>
                </div>
            </div>
            <!-- Режим сыклонита: 1 кнопка -->
            <div class="single-button" id="single-button" style="display:none;">
                <div class="action-btn-wrapper">
                    <button class="btn-round btn-danger" id="liquidate-btn">
                        <svg viewBox="0 0 24 24" fill="white"><path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08c-.18-.17-.29-.42-.29-.7 0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.7l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.1-.7-.28-.79-.73-1.68-1.36-2.66-1.85-.33-.16-.56-.51-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z"/></svg>
                    </button>
                    <span class="btn-label">Ликвидировать звонок</span>
                </div>
            </div>
        </div>
    </div>

    <div id="screen-weather" class="screen">
        <h1 class="glitch" data-text="Росгидропордмет">Росгидропордмет</h1>
        <select id="city"></select>
        <div class="scroll" id="weather"></div>
    </div>
    <div id="screen-time" class="screen">
        <h1 class="glitch" data-text="Сыквремя">Сыквремя</h1>
        <div class="scroll">
            <div class="box center"><div id="clock"></div><div id="phase"></div><div id="left"></div></div>
            <table id="schedule"></table>
            <button class="old-btn" id="notify-btn">Уведомлять о смене времени</button>
        </div>
    </div>
    <div id="screen-bank" class="screen">
        <h1 class="glitch" data-text="Сыкбанк">Сыкбанк</h1>
        <div class="scroll">
            <div class="box center"><div id="syk">0</div>сыктелей<br><small>Звонок стоит 1 сыктель в минуту (платит тот, кто звонит). Дедушка Кочоз звонит бесплатно.</small></div>
            <button class="old-btn" id="skin-btn">Скин в игре</button>
            <button class="old-btn" id="play-btn">☠ Идти на Бобожир-погост (3D)</button>
            <small>Модели: Robot Expressive (CC0), лиса PixelMannen (CC0) и @tomkranis (CC-BY 4.0)</small>
            <div class="box">Наличка в карманах: <b id="pocket">0</b><br><small>Деньги, найденные в игре, попадут на баланс только через банкомат Сбербанка в игре.</small></div>
            <div class="box">Перевод: <select id="send-to"></select> <input id="send-n" type="number" min="1" placeholder="сколько"> <button class="old-btn" id="send-btn">Отслюнявить</button></div>
        </div>
    </div>
    <div id="screen-game" class="screen">
        <canvas id="gl"></canvas>
        <div id="hud"></div>
        <button id="g-exit">✖</button>
        <div id="g-hint"></div>
        <div id="g-dig"><i></i></div>
        <button class="old-btn" id="g-act"></button>
        <div id="joy"><i></i></div>
    </div>
    <nav id="tabs">
        <button data-screen="screen-list" class="on">☎ Связь</button>
        <button data-screen="screen-weather">☁ Погода</button>
        <button data-screen="screen-time">⌛ Время</button>
        <button data-screen="screen-bank">☠ Банк</button>
        <button data-screen="screen-game">🌑 Игра</button>
    </nav>
    <div id="toast" class="toast"></div>
    <script src="clock.js?v=2"></script>
    <script src="music.js?v=1"></script>
    <script src="app.js?v=24"></script>
    <script src="three.min.js?v=2"></script>
    <script src="GLTFLoader.js?v=1"></script>
    <script src="SkeletonUtils.js?v=1"></script>
    <script src="sections.js?v=7"></script>
    <script src="game.js?v=5"></script>
</body>
</html>
