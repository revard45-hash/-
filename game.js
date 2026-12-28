// 3D-мир «Бобожир-погост». Роботы и лисы: бесплатные модели (см. CREDITS.txt), текстуры рисуются кодом
const Game = (() => {
    const showToast = () => {};   // внутри игры всплывающих сообщений и подсказок нет
    const screen = document.getElementById('screen-game');
    const hud = document.getElementById('hud'), hint = document.getElementById('g-hint');
    const staminaBar = document.getElementById('g-stamina'), staminaFill = staminaBar?.querySelector('i');
    const runButton = document.getElementById('g-run');
    const actBtn = document.getElementById('g-act'), digBar = document.getElementById('g-dig');
    const joy = document.getElementById('joy'), knob = joy.firstElementChild;
    const gameLoading = document.createElement('div');
    gameLoading.id = 'g-loading';
    gameLoading.setAttribute('role', 'status');
    gameLoading.setAttribute('aria-live', 'polite');
    gameLoading.innerHTML = '<div class="g-loading-card"><i></i><b>ЗАГРУЗКА ИГРЫ</b><span id="g-loading-text">Подключаемся к миру…</span></div>';
    gameLoading.hidden = true;
    const gameLoadingStyle = document.createElement('style');
    gameLoadingStyle.textContent = '#g-loading{position:absolute;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;background:rgba(5,0,0,.96);color:#e8e0c0;font:16px "Courier New",monospace}#g-loading[hidden]{display:none!important}.g-loading-card{display:flex;flex-direction:column;align-items:center;gap:18px;padding:24px;text-align:center}.g-loading-card i{width:48px;height:48px;border:5px solid #401010;border-top-color:#f22;border-right-color:#f22;border-radius:50%;animation:g-load-spin .8s linear infinite}.g-loading-card b{color:#f33}.g-loading-card span{color:#d8d0b0;font-size:13px}@keyframes g-load-spin{to{transform:rotate(360deg)}}';
    document.head.append(gameLoadingStyle);
    screen.append(gameLoading);
    const gameLoadingText = gameLoading.querySelector('#g-loading-text');
    let T, renderer, scene, camera, torch, world, mine, running = false, raf = 0;
    let obj = {}, others = new Map(), mushrooms = new Map(), picked = new Set(), graveMeshes = [], monster;
    let intro = 0, clock = null, fighterGltf = null, fighterImg = null, robot = null, fox = null, foxes = [], fdt = 0.016;
    let state = null, info = { pocket: 0, balance: 0 }, digEnd = 0, last = 0, sent = 0, walk = 0;
    let cameraYaw = 0, cameraPitch = 0.75, cameraDistance = 9.5, cameraDrag = null, lastShot = 0;
    const activePointers = new Map();
    let pinchStartDistance = 0, pinchStartCameraDistance = cameraDistance, jid = null;
    // Атмосферные эффекты карты всегда включены. Переключателя отключения в игре нет.
    let pixelShaderOn = true, cleanView = false, pixelShaderTarget = null, pixelShaderScene = null, pixelShaderCamera = null, pixelShaderMaterial = null;
    let hemiLight = null, sunLight = null, sky = null, clouds = null, mist = null;
    let skyAttribute = null, skyPosition = null, skyLastUpdate = -1, atmospherePhase = 0;
    let cloudLayers = [], mistLayers = [], mapMaterialBases = [];
    const nightTop = new THREE.Color(0x2b1015), dayTop = new THREE.Color(0x202329);
    const nightHorizon = new THREE.Color(0x653039), dayHorizon = new THREE.Color(0x303238);
    const nightFog = new THREE.Color(0x54272d), dayFog = new THREE.Color(0x333539);
    const nightLight = new THREE.Color(0xad8588), dayLight = new THREE.Color(0x686970);
    const nightGround = new THREE.Color(0x45343a), dayGround = new THREE.Color(0x343338);
    const nightTint = new THREE.Color(0xd2a9ad), dayTint = new THREE.Color(0x99999e);
    const atmosphereTmp = new THREE.Color(), atmosphereHorizon = new THREE.Color(), atmosphereTop = new THREE.Color(), atmosphereTint = new THREE.Color();
    const keys = {}, stick = { x: 0, z: 0 };
    let mouseAim = false, lastFacing = 0, faceUntil = 0;
    const STAMINA_MAX = 100, STAMINA_DRAIN = 16, STAMINA_RECOVER = 8;
    const WALK_SPEED = 5.2, RUN_SPEED = WALK_SPEED * 1.8;
    let stamina = STAMINA_MAX, sprintWanted = false, sprintCooldown = 0;
    const fire = Vadim.fireStick(screen, (dir) => shootMonster(dir));

    // ---------- текстуры (рисуются на лету) ----------
    function tex(w, h, draw, rep) {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d'); draw(g, w, h);
        const t = new THREE.CanvasTexture(c);
        t.magFilter = t.minFilter = THREE.NearestFilter;
        if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); }
        return t;
    }
    const noise = (g, w, h, n, colors) => { for (let i = 0; i < n; i++) { g.fillStyle = colors[i % colors.length]; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 3); } };
    const blood = (g, w, h, n) => { for (let i = 0; i < n; i++) { const x = Math.random() * w, y = Math.random() * h, r = 4 + Math.random() * 14; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(120,0,0,.85)'); gr.addColorStop(1, 'rgba(120,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); } };
    const cracks = (g, w, h, n) => { g.strokeStyle = '#111'; g.lineWidth = 1.5; for (let i = 0; i < n; i++) { let x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo(x += (Math.random() - .5) * 24, y += Math.random() * 16); g.stroke(); } };
    function makeTextures() {
        T = {
            mud: tex(128, 128, (g, w, h) => { g.fillStyle = '#1a120c'; g.fillRect(0, 0, w, h); noise(g, w, h, 900, ['#0d0806', '#2a1c12', '#33261a', '#0a0a0a']); blood(g, w, h, 3); }, 28),
            bark: tex(64, 128, (g, w, h) => { g.fillStyle = '#2b1e14'; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { g.fillStyle = i % 2 ? '#150e08' : '#3a2a1c'; g.fillRect(Math.random() * w, 0, 2, h); } cracks(g, w, h, 4); }),
            stone: tex(64, 96, (g, w, h) => { g.fillStyle = '#6b6a64'; g.fillRect(0, 0, w, h); noise(g, w, h, 300, ['#55554f', '#7d7c75', '#3f4a3a']); cracks(g, w, h, 3); g.fillStyle = '#222'; g.font = 'bold 14px serif'; g.textAlign = 'center'; g.fillText('R.I.P', w / 2, 36); g.fillText('БОБО', w / 2, 56); blood(g, w, h, 1); }),
            face: tex(64, 64, (g, w, h) => { g.fillStyle = '#cfc6b0'; g.fillRect(0, 0, w, h); noise(g, w, h, 80, ['#b5ab94']); g.fillStyle = '#000'; g.beginPath(); g.ellipse(20, 26, 8, 10, 0, 0, 7); g.ellipse(44, 26, 8, 10, 0, 0, 7); g.fill(); g.fillStyle = '#d00'; g.fillRect(19, 28, 3, 3); g.fillRect(43, 28, 3, 3); g.strokeStyle = '#300'; g.lineWidth = 2; g.beginPath(); g.moveTo(14, 48); g.lineTo(50, 46); g.stroke(); for (let x = 16; x < 50; x += 6) { g.beginPath(); g.moveTo(x, 42); g.lineTo(x + 1, 52); g.stroke(); } }),
            skin: tex(16, 16, (g, w, h) => { g.fillStyle = '#b9b09a'; g.fillRect(0, 0, w, h); noise(g, w, h, 20, ['#9a917c']); }),
            cloth: (hue) => tex(32, 32, (g, w, h) => { g.fillStyle = `hsl(${hue},45%,28%)`; g.fillRect(0, 0, w, h); noise(g, w, h, 90, [`hsl(${hue},40%,18%)`, `hsl(${hue},40%,36%)`]); blood(g, w, h, 1); }),
            dark: tex(32, 32, (g, w, h) => { g.fillStyle = '#050505'; g.fillRect(0, 0, w, h); noise(g, w, h, 60, ['#161616', '#0b0b0b']); }),
            atm: tex(128, 128, (g, w, h) => { g.fillStyle = '#0a3d1c'; g.fillRect(0, 0, w, h); g.fillStyle = '#21a038'; g.fillRect(0, 0, w, 36); g.fillStyle = '#fff'; g.font = 'bold 17px sans-serif'; g.textAlign = 'center'; g.fillText('СБЕРБАНК', w / 2, 24); g.fillStyle = '#9f9'; g.font = '12px monospace'; g.fillText('ВНЕСИТЕ', w / 2, 62); g.fillText('СЫКТЕЛИ', w / 2, 80); g.fillStyle = '#000'; g.fillRect(34, 98, 60, 8); }),
            rust: tex(64, 64, (g, w, h) => { g.fillStyle = '#5a3a2a'; g.fillRect(0, 0, w, h); noise(g, w, h, 400, ['#2a1a12', '#7a4a30', '#3a2a20', '#8a8a70']); cracks(g, w, h, 3); blood(g, w, h, 3); }),
            ring: tex(8, 8, (g) => { g.fillStyle = '#21a038'; g.fillRect(0, 0, 8, 8); })
        };
    }
    const mat = (map, extra) => new THREE.MeshLambertMaterial({ map, ...extra });

    function makeCloudTexture() {
        const size = 256, c = document.createElement('canvas'); c.width = c.height = size;
        const g = c.getContext('2d'), image = g.createImageData(size, size);
        const hash = (x, y) => {
            let n = Math.imul(x + 137, 374761393) ^ Math.imul(y + 59, 668265263);
            n = Math.imul(n ^ (n >>> 13), 1274126177);
            return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
        };
        const noise = (x, y, period) => {
            const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
            const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
            const h = (a, b) => hash((a % period + period) % period, (b % period + period) % period);
            return (h(ix, iy) * (1 - u) + h(ix + 1, iy) * u) * (1 - v) + (h(ix, iy + 1) * (1 - u) + h(ix + 1, iy + 1) * u) * v;
        };
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            let value = 0, weight = 0;
            for (const [frequency, amplitude] of [[4, .48], [8, .26], [16, .15], [32, .075]]) {
                value += noise(x / size * frequency, y / size * frequency, frequency) * amplitude;
                weight += amplitude;
            }
            const i = (y * size + x) * 4, alpha = Math.max(0, Math.min(1, (value / weight - .30) / .42));
            image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
            image.data[i + 3] = Math.round(255 * alpha);
        }
        g.putImageData(image, 0, 0);
        const texture = new THREE.CanvasTexture(c);
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(2, 2);
        return texture;
    }

    function registerMapMaterials(root) {
        mapMaterialBases = [];
        root.traverse((object) => {
            if (!object.isMesh) return;
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            for (const material of materials) {
                if (!material?.color || mapMaterialBases.some((entry) => entry.material === material)) continue;
                mapMaterialBases.push({ material, base: material.color.clone() });
            }
        });
    }

    function buildAtmosphere() {
        const skyGeometry = new THREE.SphereGeometry(900, 32, 16);
        const colors = new Float32Array(skyGeometry.attributes.position.count * 3);
        skyGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        sky = new THREE.Mesh(skyGeometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
        sky.renderOrder = -10;
        skyPosition = skyGeometry.attributes.position;
        skyAttribute = skyGeometry.attributes.color;
        scene.add(sky);

        const texture = makeCloudTexture();
        clouds = new THREE.Group();
        const cloudSphereTexture = texture.clone();
        cloudSphereTexture.repeat.set(4, 2); cloudSphereTexture.needsUpdate = true;
        const cloudSphere = new THREE.Mesh(new THREE.SphereGeometry(860, 32, 16), new THREE.MeshBasicMaterial({
            map: cloudSphereTexture, transparent: true, side: THREE.BackSide, depthWrite: false, fog: false, opacity: .48
        }));
        cloudSphere.renderOrder = -5; clouds.add(cloudSphere);
        for (let i = 0; i < 2; i++) {
            const layerTexture = texture.clone(); layerTexture.needsUpdate = true;
            const layer = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), new THREE.MeshBasicMaterial({
                map: layerTexture, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false
            }));
            layer.rotation.x = -Math.PI / 2; layer.position.y = 95 + i * 55; layer.renderOrder = 1 + i;
            clouds.add(layer); cloudLayers.push(layer);
        }
        scene.add(clouds);
        mist = new THREE.Group();
        for (let i = 0; i < 2; i++) {
            const layerTexture = texture.clone(); layerTexture.repeat.set(3, 3); layerTexture.needsUpdate = true;
            const layer = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({
                map: layerTexture, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false
            }));
            layer.rotation.x = -Math.PI / 2; layer.position.y = .38 + i * 2.8; layer.renderOrder = 3 + i;
            mist.add(layer); mistLayers.push(layer);
        }
        scene.add(mist);
    }

    function updateAtmosphere(now, dt) {
        atmospherePhase = (atmospherePhase + dt / 150) % 1;
        const day = atmospherePhase < .5 ? atmospherePhase * 2 : 2 - atmospherePhase * 2;
        const daylight = day * day * (3 - 2 * day);
        atmosphereHorizon.copy(nightHorizon).lerp(dayHorizon, daylight);
        atmosphereTop.copy(nightTop).lerp(dayTop, daylight);
        atmosphereTmp.copy(atmosphereHorizon).lerp(atmosphereTop, .25);
        scene.background.copy(atmosphereTmp);
        scene.fog.color.copy(nightFog).lerp(dayFog, daylight);
        scene.fog.density = .00145 + .00115 * (1 - daylight);
        hemiLight.color.copy(nightLight).lerp(dayLight, daylight);
        hemiLight.groundColor.copy(nightGround).lerp(dayGround, daylight);
        hemiLight.intensity = .9 + .55 * daylight;
        sunLight.color.copy(nightLight).lerp(dayLight, daylight);
        sunLight.intensity = .65 + 1.35 * daylight;
        if (sky) {
            sky.position.copy(camera.position);
            if (now - skyLastUpdate > 140 || skyLastUpdate < 0) {
                skyLastUpdate = now;
                for (let i = 0; i < skyPosition.count; i++) {
                    const y = skyPosition.getY(i) / 900;
                    atmosphereTmp.copy(atmosphereHorizon).lerp(y > 0 ? atmosphereTop : scene.fog.color, Math.max(0, Math.min(1, Math.abs(y))));
                    skyAttribute.setXYZ(i, atmosphereTmp.r, atmosphereTmp.g, atmosphereTmp.b);
                }
                skyAttribute.needsUpdate = true;
                atmosphereTint.copy(nightTint).lerp(dayTint, daylight);
                for (const { material, base } of mapMaterialBases) material.color.copy(base).multiply(atmosphereTint);
            }
        }
        if (clouds) {
            clouds.children[0].position.copy(camera.position);
            clouds.children[0].material.color.copy(new THREE.Color(0x28151a)).lerp(new THREE.Color(0x373940), daylight);
            cloudLayers.forEach((layer, i) => {
                layer.position.x = now * .001 * (i ? 1.7 : 1.1);
                layer.position.z = now * .001 * (i ? .65 : -.45);
                layer.material.color.copy(scene.fog.color).lerp(dayLight, .12 + .32 * daylight);
                layer.material.opacity = (i ? .40 : .54) * (1 - Math.max(0, Math.min(1, (camera.position.y - 45) / 100)));
            });
        }
        if (mist) {
            mist.visible = true;
            mistLayers.forEach((layer, i) => {
                layer.position.x = now * .001 * (i ? .5 : -.35);
                layer.material.color.copy(scene.fog.color);
                layer.material.opacity = (i ? .055 : .08) * (1 - daylight * .65);
            });
        }
    }

    // ---------- модели ----------
    function loadModels() {
        const photo = new Promise((ok) => { const i = new Image(); i.onload = () => { fighterImg = i; ok(); }; i.onerror = ok; i.src = 'fighter.jpg'; });
        return Promise.all([photo, loadGltf()]);
    }
    function loadGltf() {
        return new Promise((resolve) => {
            if (!THREE.GLTFLoader || !THREE.SkeletonUtils) return resolve();
            const loader = new THREE.GLTFLoader();
            loader.load('vadim.glb?v=5', (g) => { fighterGltf = g; resolve(); }, undefined, (e) => { console.error('Не загрузился vadim.glb', e); resolve(); });
        });
    }
    // страшная окраска: ржавая текстура плюс цвет игрока
    function dirty(model, color, mix) {
        model.traverse((o) => {
            if (!o.isMesh) return;
            o.material = o.material.clone();
            if (o.geometry.attributes.uv) o.material.map = T.rust;
            o.material.color.lerp(color, mix);
        });
    }
    function fitHeight(model, h) {
        const box = new THREE.Box3().setFromObject(model), s = h / (box.max.y - box.min.y || 1);
        model.scale.setScalar(s);
    }
    function robotHuman(hue, name) {
        const g = new THREE.Group(), m = THREE.SkeletonUtils.clone(robot.scene);
        fitHeight(m, 2.6); dirty(m, new THREE.Color().setHSL(hue / 360, 0.7, 0.28), 0.6); g.add(m);
        const mixer = new THREE.AnimationMixer(m), clip = (n) => mixer.clipAction(THREE.AnimationClip.findByName(robot.animations, n));
        const actions = { idle: clip('Idle'), walk: clip('Running') };
        actions.idle.play();
        const lb = label(name); lb.position.y = 3.5; g.add(lb);
        g.userData = { mixer, actions, cur: 'idle', lb, name };
        return g;
    }
    function makeFox(i) {
        const m = THREE.SkeletonUtils.clone(fox.scene);
        fitHeight(m, 1.6); dirty(m, new THREE.Color(0x990000), 0.5);
        const mixer = new THREE.AnimationMixer(m);
        mixer.clipAction(THREE.AnimationClip.findByName(fox.animations, 'Walk')).play();
        const a = i * 1.7 + 0.5;
        return { m, mixer, cx: Math.cos(a) * 25, cz: Math.sin(a) * 25, r: 6 + i * 2, sp: 0.15 + i * 0.03, ph: i * 2 };
    }
    function label(text) {
        const c = document.createElement('canvas'); c.width = 256; c.height = 64;
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
        sp.scale.set(2.8, 0.7, 1); sp.userData = { c, text: '' };
        setLabel(sp, text); return sp;
    }
    function setLabel(sp, text) {
        if (sp.userData.text === text) return;
        sp.userData.text = text;
        const g = sp.userData.c.getContext('2d'); g.clearRect(0, 0, 256, 64);
        g.font = 'bold 26px "Times New Roman"'; g.textAlign = 'center'; g.lineWidth = 5; g.strokeStyle = '#000'; g.fillStyle = '#e8e0c0';
        g.strokeText(text, 128, 40); g.fillText(text, 128, 40);
        sp.material.map.needsUpdate = true;
    }
    // Боец: низкополигональный персонаж в стиле старой GTA, текстуры вырезаны из фотографии
    function crop(r, w, h, tan) {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
        g.drawImage(fighterImg, r[0], r[1], r[2] - r[0], r[3] - r[1], 0, 0, w, h);
        if (tan) {   // белый фон снимка заменяем цветом подошвы
            const d = g.getImageData(0, 0, w, h), p = d.data, t = new THREE.Color(tan);
            for (let i = 0; i < p.length; i += 4) if (p[i] > 205 && p[i + 1] > 205 && p[i + 2] > 205 && Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]) < 25) { p[i] = t.r * 255; p[i + 1] = t.g * 255; p[i + 2] = t.b * 255; }
            g.putImageData(d, 0, 0);
        }
        const tx = new THREE.CanvasTexture(c); tx.magFilter = THREE.NearestFilter;   // пиксели, как в старых играх
        return new THREE.MeshLambertMaterial({ map: tx, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.5 });   // чуть светится, чтобы фото было видно в темноте
    }
    // рука: белый рукав и цвет кожи, взятый прямо с фото
    function armMat() {
        const p = document.createElement('canvas'); p.width = p.height = 1;
        const pg = p.getContext('2d'); pg.drawImage(fighterImg, 282, 560, 20, 40, 0, 0, 1, 1);
        let [r, gg, b] = pg.getImageData(0, 0, 1, 1).data;
        if (r > 235 && gg > 225) [r, gg, b] = [222, 176, 150];   // попали в фон снимка: берём обычный тон кожи
        const c = document.createElement('canvas'); c.width = 8; c.height = 32;
        const g = c.getContext('2d'); g.fillStyle = `rgb(${r},${gg},${b})`; g.fillRect(0, 0, 8, 32);
        g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, 8, 9);
        const tx = new THREE.CanvasTexture(c); tx.magFilter = THREE.NearestFilter;
        return new THREE.MeshLambertMaterial({ map: tx, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.5 });
    }
    const flat = (color) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.3 });
    function fighterHuman(name) {
        const g = new THREE.Group(), part = (w, h, d, m, x, y, z) => { const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); p.position.set(x, y, z); return p; };
        const black = flat(0x15151a), tee = flat(0xe8e8e8), jeans = crop([470, 620, 545, 880], 32, 64), skin = flat(0xd9a98a);
        const body = part(0.84, 1.0, 0.44, [black, black, tee, black, crop([340, 275, 550, 590], 84, 126), crop([375, 455, 520, 585], 40, 40)], 0, 1.5, 0);
        const head = part(0.62, 0.66, 0.6, [flat(0x1b1510), flat(0x1b1510), flat(0x18181a), skin, crop([385, 190, 492, 296], 64, 64), flat(0x1b1510)], 0, 2.3, 0.05);
        const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), flat(0x1c1d20));
        helmet.scale.set(1.0, 0.7, 1.0); helmet.position.set(0, 2.6, 0.0);
        const rail = part(0.26, 0.16, 0.05, crop([405, 120, 470, 175], 32, 24), 0, 2.78, 0.38);
        const limb = (w, h, mats, x, y) => { const pv = new THREE.Group(); pv.position.set(x, y, 0); pv.add(part(w, h, w, mats, 0, -h / 2, 0)); return pv; };
        const armL = limb(0.28, 1.0, armMat(), -0.58, 1.95), armR = limb(0.28, 1.0, armMat(), 0.58, 1.95);
        const patch = crop([330, 595, 385, 985], 32, 128);
        const legL = limb(0.36, 1.0, [jeans, jeans, jeans, jeans, patch, jeans], -0.21, 1.0), legR = limb(0.36, 1.0, jeans, 0.21, 1.0);
        const shoe = (r, x) => { const s = part(0.4, 0.24, 0.6, [flat(0xc4b794), flat(0xc4b794), crop(r, 32, 32, '#c4b794'), flat(0x6a6350), crop(r, 32, 32, '#c4b794'), flat(0xc4b794)], x, -0.9, 0.1); return s; };
        legL.add(shoe([285, 1000, 378, 1092], 0)); legR.add(shoe([520, 1005, 610, 1100], 0));
        g.add(body, head, helmet, rail, armL, armR, legL, legR);
        const lb = label(name); lb.position.y = 3.4; g.add(lb);
        g.userData = { armL, armR, legL, legR, lb, name };
        return g;
    }

    // Боец Вадим: модель, дробовик и все анимации в vadim.glb
    function setHp(g, hp) {
        const u = g.userData;
        if (!u.hb || u.hp === hp || !Number.isFinite(hp)) return;
        u.hp = hp;
        const x = u.bar.getContext('2d');
        x.fillStyle = '#000'; x.fillRect(0, 0, 128, 14);
        x.fillStyle = '#3a0d0d'; x.fillRect(2, 2, 124, 10);
        x.fillStyle = hp > 60 ? '#3ecf4a' : hp > 30 ? '#e6b422' : '#e23b2e'; x.fillRect(2, 2, 124 * Math.max(0, hp) / 100, 10);
        u.hb.material.map.needsUpdate = true;
    }
    // значок микрофона над ником: виден у тех, кто включил голос, и пульсирует от речи
    let micTexture = null;
    function setMic(g, on, level) {
        const u = g.userData;
        if (!on) { if (u.mic) u.mic.visible = false; return; }
        if (!u.mic) {
            if (!micTexture) {
                const c = document.createElement('canvas'); c.width = c.height = 64;
                const x = c.getContext('2d');
                x.fillStyle = 'rgba(32,0,0,0.85)'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill();
                x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = 4; x.lineCap = 'round';
                x.beginPath(); x.moveTo(27, 20); x.arc(32, 20, 5, Math.PI, 0); x.lineTo(37, 31); x.arc(32, 31, 5, 0, Math.PI); x.closePath(); x.fill();
                x.beginPath(); x.arc(32, 31, 12, 0, Math.PI); x.moveTo(32, 43); x.lineTo(32, 49); x.moveTo(25, 49); x.lineTo(39, 49); x.stroke();
                micTexture = new THREE.CanvasTexture(c);
            }
            u.mic = new THREE.Sprite(new THREE.SpriteMaterial({ map: micTexture, depthTest: false, transparent: true }));
            u.mic.position.y = 4.05; g.add(u.mic);
        }
        u.mic.visible = true;
        u.micSize = (u.micSize || 0.42) + (0.42 + 0.3 * level - (u.micSize || 0.42)) * 0.35;
        u.mic.scale.setScalar(u.micSize);
    }
    function fighterModel(name) {
        const g = new THREE.Group(), inner = new THREE.Group(), m = THREE.SkeletonUtils.clone(fighterGltf.scene);
        m.scale.setScalar(2.6 / 1.8);
        m.traverse((o) => {
            if (!o.isMesh) return;
            o.material = o.material.clone();
            if (o.material.map) { o.material.emissive = new THREE.Color(0xffffff); o.material.emissiveMap = o.material.map; o.material.emissiveIntensity = 0.3; }
        });
        inner.add(m); g.add(inner);
        const lb = label(name); lb.position.y = 3.5; g.add(lb);
        const bar = document.createElement('canvas'); bar.width = 128; bar.height = 14;
        const hb = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(bar), depthTest: false, transparent: true }));
        hb.scale.set(1.5, 0.165, 1); hb.position.y = 3.2; g.add(hb);
        g.userData = { glb: inner, anim: Vadim.create(fighterGltf, m), aiming: false, lb, name, hb, bar, hp: null };
        setHp(g, 100);
        return g;
    }

    function human(hue, name, look) {
        if (fighterGltf) return fighterModel(name);
        if (look === 1 && fighterImg) return fighterHuman(name);
        if (robot) return robotHuman(hue, name);
        const g = new THREE.Group(), cloth = mat(T.cloth(hue)), skin = mat(T.skin);
        const part = (w, h, d, m, x, y, z) => { const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); p.position.set(x, y, z); return p; };
        const body = part(0.8, 1.0, 0.4, cloth, 0, 1.5, 0); body.rotation.x = 0.15;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.66, 0.6), [skin, skin, skin, skin, mat(T.face), skin]); head.position.set(0, 2.3, 0.08); head.rotation.z = 0.08;
        const limb = (w, h, m, x, y) => { const pv = new THREE.Group(); pv.position.set(x, y, 0); const b = part(w, h, w, m, 0, -h / 2, 0); pv.add(b); return pv; };
        const armL = limb(0.24, 1.0, skin, -0.55, 1.95), armR = limb(0.24, 1.0, skin, 0.55, 1.95);
        const legL = limb(0.3, 1.0, cloth, -0.2, 1.0), legR = limb(0.3, 1.0, cloth, 0.2, 1.0);
        g.add(body, head, armL, armR, legL, legR);
        const lb = label(name); lb.position.y = 3.2; g.add(lb);
        g.userData = { armL, armR, legL, legR, lb, name };
        return g;
    }
    function animateHuman(g, moving, t, sprinting = false) {
        const u = g.userData;
        if (u.anim) {
            // плавный разворот по кратчайшей дуге, не быстрее ~430° в секунду
            const prev = u.yaw ?? g.rotation.y, diff = Math.atan2(Math.sin(g.rotation.y - prev), Math.cos(g.rotation.y - prev));
            const turn = diff * (1 - Math.exp(-fdt * 12)), max = 7.5 * fdt;
            u.yaw = prev + Math.max(-max, Math.min(max, turn));
            g.rotation.y = u.yaw;
            // в клипе прицеливания ствол смотрит чуть левее, доворачиваем
            u.glb.rotation.y += ((u.aiming ? -0.22 : 0) - u.glb.rotation.y) * 0.2;
            u.anim.setRun?.(sprinting);
            u.anim.update(fdt, moving, u.aiming);
            return;
        }
        if (u.mixer) {
            const want = moving ? 'walk' : 'idle';
            if (u.cur !== want) { u.actions[want].reset().fadeIn(0.2).play(); u.actions[u.cur].fadeOut(0.2); u.cur = want; }
            u.mixer.update(fdt);
            return;
        }
        const s = moving ? Math.sin(t * 9) * 0.8 : 0;
        u.armL.rotation.x = s; u.armR.rotation.x = -s; u.legL.rotation.x = -s; u.legR.rotation.x = s;
        if (!moving) { u.armL.rotation.x = u.armR.rotation.x = -1.3 + Math.sin(t * 2) * 0.05; }   // руки вперёд, как зомби
    }

    function paintStamina() {
        const value = Math.max(0, Math.min(STAMINA_MAX, stamina));
        if (staminaFill) staminaFill.style.width = `${value}%`;
        if (staminaBar) {
            staminaBar.setAttribute('aria-valuenow', value.toFixed(0));
            staminaBar.dataset.empty = value <= 0 ? 'true' : 'false';
            staminaBar.dataset.locked = sprintCooldown > 0 ? 'true' : 'false';
        }
    }
    function paintRunButton(active = false) {
        if (!runButton) return;
        runButton.classList.toggle('active', active);
        runButton.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    function setSprintWanted(value) {
        sprintWanted = !!value;
        paintRunButton(sprintWanted && !downed);
    }
    function resetStamina() {
        stamina = STAMINA_MAX;
        sprintWanted = false;
        sprintCooldown = 0;
        paintStamina();
        paintRunButton(false);
    }
    function updateSprint(dt, moving, requested) {
        sprintCooldown = Math.max(0, sprintCooldown - dt);
        let sprinting = requested && moving && !downed && sprintCooldown <= 0;
        if (sprinting) {
            stamina = Math.max(0, stamina - STAMINA_DRAIN * dt);
            if (stamina <= 0) {
                sprintCooldown = 15;
                sprinting = false;
            }
        } else {
            stamina = Math.min(STAMINA_MAX, stamina + STAMINA_RECOVER * dt);
        }
        paintStamina();
        paintRunButton(sprintWanted && !downed);
        return sprinting;
    }
    function makeMonster() {
        const g = new THREE.Group(), black = mat(T.dark);
        const add = (geo, m, x, y, z) => { const p = new THREE.Mesh(geo, m); p.position.set(x, y, z); g.add(p); return p; };
        add(new THREE.CylinderGeometry(0.22, 0.3, 2.2, 6), black, 0, 2.2, 0);
        const head = add(new THREE.SphereGeometry(0.4, 8, 6), black, 0, 3.7, 0); head.scale.set(0.8, 1.5, 0.8);
        const eye = new THREE.MeshBasicMaterial({ color: 0xff0000 });
        add(new THREE.BoxGeometry(0.12, 0.06, 0.05), eye, -0.14, 3.75, 0.28); add(new THREE.BoxGeometry(0.12, 0.06, 0.05), eye, 0.14, 3.75, 0.28);
        add(new THREE.BoxGeometry(0.1, 2.6, 0.1), black, -0.45, 2.6, 0.2).rotation.x = -0.25; add(new THREE.BoxGeometry(0.1, 2.6, 0.1), black, 0.45, 2.6, 0.2).rotation.x = -0.25;
        add(new THREE.BoxGeometry(0.14, 1.9, 0.14), black, -0.15, 0.95, 0); add(new THREE.BoxGeometry(0.14, 1.9, 0.14), black, 0.15, 0.95, 0);
        const l = new THREE.PointLight(0xff0000, 1.2, 9); l.position.y = 3; g.add(l);
        g.userData.health = 5;
        return g;
    }
    // куда смотрит персонаж при стрельбе: по джойстику атаки или туда же, куда камера
    function aimFacing(dir) {
        if (!dir) return cameraYaw + Math.PI;
        return Math.atan2(dir.x * Math.cos(cameraYaw) + dir.z * Math.sin(cameraYaw), -dir.x * Math.sin(cameraYaw) + dir.z * Math.cos(cameraYaw));
    }
    let shakeAt = -1e9;
    function shootMonster(dir) {
        const now = performance.now();
        if (!running || !mine || downed || now - lastShot < 1450) return;   // пока идёт перезарядка
        lastShot = now;
        obj.ry = aimFacing(dir);
        // помощь прицеливания: если Бобожир почти на линии огня, доворачиваем на него
        if (monster?.visible) {
            const to = Math.atan2(monster.position.x - obj.x, monster.position.z - obj.z);
            const off = Math.atan2(Math.sin(to - obj.ry), Math.cos(to - obj.ry));
            if (Math.abs(off) < 0.6 && Math.hypot(monster.position.x - obj.x, monster.position.z - obj.z) < 28) obj.ry = to;
        }
        const targets = [...others.values()].filter((o) => (o.m.userData.hp ?? 100) > 0).map((o) => o.m.position);
        targets.push(...Npc.targets());
        let bestOff = 0.2;
        for (const q of targets) {
            const to = Math.atan2(q.x - obj.x, q.z - obj.z), off = Math.abs(Math.atan2(Math.sin(to - obj.ry), Math.cos(to - obj.ry)));
            if (off < bestOff && Math.hypot(q.x - obj.x, q.z - obj.z) < 28) { bestOff = off; obj.ry = to; }
        }
        mine.rotation.y = obj.ry;
        mine.userData.yaw = obj.ry; mine.userData.glb && (mine.userData.glb.rotation.y = -0.22);
        mine.userData.anim?.shoot();
        const from = mine.userData.anim?.muzzle() || new THREE.Vector3(obj.x, 1.9, obj.z);
        const ahead = new THREE.Vector3(Math.sin(obj.ry), 0, Math.cos(obj.ry));
        const dx = monster ? monster.position.x - obj.x : 0, dz = monster ? monster.position.z - obj.z : 0, far = Math.hypot(dx, dz);
        const hit = !!monster?.visible && far <= 28 && (dx * ahead.x + dz * ahead.z) / (far || 1) >= 0.88;
        let victim = null, near = hit ? far : 28;
        for (const q of targets) {
            const qx = q.x - obj.x, qz = q.z - obj.z, along = qx * ahead.x + qz * ahead.z;
            if (along > 0 && along <= near && Math.abs(qx * ahead.z - qz * ahead.x) < 0.9) { victim = q; near = along; }
        }
        Vadim.shotFx(scene, from, victim ? new THREE.Vector3(victim.x, 1.7, victim.z) : hit ? new THREE.Vector3(monster.position.x, 1.9, monster.position.z) : new THREE.Vector3(obj.x + ahead.x * 22, from.y, obj.z + ahead.z * 22), hit && !victim);
        shakeAt = now;
        const haptic = window.Telegram?.WebApp?.initData && window.Telegram.WebApp.HapticFeedback;
        if (haptic) haptic.impactOccurred('heavy'); else navigator.vibrate?.(70);
        lastFacing = obj.ry; faceUntil = now + 1200;
        socket.emit('world:move', { x: obj.x, z: obj.z, ry: obj.ry, aim: 1 });
        // сервер ждёт направление, куда смотрит персонаж
        socket.emit('world:shoot', { yaw: obj.ry }, (result) => {
            if (result?.dead) showToast('Бобожир пока повержен.');
        });
    }
    function onMonsterShot(d) {
        if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.z) || !Number.isFinite(d.yaw)) return;
        const end = Number.isFinite(d.tx) ? new THREE.Vector3(d.tx, 1.7, d.tz) : d.hit
            ? new THREE.Vector3(d.monsterX, 1.9, d.monsterZ)
            : new THREE.Vector3(d.x + Math.sin(d.yaw) * 22, 1.9, d.z + Math.cos(d.yaw) * 22);
        const own = d.shooter === tgUser?.id;
        if (d.victim) {
            const body = modelOf(d.victim);
            const at = new THREE.Vector3(body ? body.position.x : d.tx, 1.7, body ? body.position.z : d.tz);
            setTimeout(() => { if (running) Vadim.blood(scene, at, d.yaw); }, Math.hypot(d.tx - d.x, d.tz - d.z) / 92 * 1000);
        }
        if (!own) {
            const model = others.get(d.shooter)?.m;
            model?.userData.anim?.shoot();
            Vadim.shotFx(scene, model?.userData.anim?.muzzle() || new THREE.Vector3(d.x, 1.9, d.z), end, !!d.hit && !d.victim);
        }
        if (d.shooter !== tgUser?.id) return;
        if (!d.hit && monster?.visible) showToast('Выстрел мимо. Поверни камеру к Бобожиру.');
        else if (d.killed) showToast('Бобожир повержен! Он вернётся через 5 секунд.');
        else showToast(`Попадание! Осталось попаданий: ${d.health}`);
    }
    function tree(rand) {
        const g = new THREE.Group(), bark = mat(T.bark), h = 4 + rand() * 3;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.35, h, 6), bark); trunk.position.y = h / 2; g.add(trunk);
        for (let i = 0; i < 4; i++) {
            const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.12, 2.2, 5), bark);
            b.position.set(Math.cos(i * 1.6) * 0.8, h * (0.55 + i * 0.1), Math.sin(i * 1.6) * 0.8);
            b.rotation.set(Math.sin(i * 1.6) * 1.0, 0, -Math.cos(i * 1.6) * 1.0); g.add(b);
        }
        return g;
    }
    function mushroomMesh() {
        const g = new THREE.Group();
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.35, 6), new THREE.MeshLambertMaterial({ color: 0xd8d0b0 })); stem.position.y = 0.17;
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 5, 0, 7, 0, 1.6), new THREE.MeshBasicMaterial({ color: 0x55ff99 })); cap.position.y = 0.33;
        g.add(stem, cap); return g;
    }
    function makePixelShaderPass() {
        const button = document.getElementById('g-shader-toggle');
        if (button) { button.hidden = true; button.disabled = true; }
        if (!document.getElementById('game-clean-view-style')) {
            const cleanStyle = document.createElement('style');
            cleanStyle.id = 'game-clean-view-style';
            cleanStyle.textContent = `
                body.game-clean-view::before, body.game-clean-view::after { display: none !important; content: none !important; }
                body.game-clean-view #screen-game, body.game-clean-view #screen-game * { animation: none !important; filter: none !important; }
            `;
            document.head.append(cleanStyle);
        }
        pixelShaderTarget = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
        pixelShaderMaterial = new THREE.ShaderMaterial({
            uniforms: { tDiffuse: { value: null }, uResolution: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 } },
            vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position, 1.0); }',
            fragmentShader: `
                precision mediump float;
                uniform sampler2D tDiffuse;
                uniform vec2 uResolution;
                uniform float uTime;
                varying vec2 vUv;
                float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
                void main() {
                    vec2 uv = vUv;
                    float row = floor(uv.y * uResolution.y / 8.0);
                    float tear = step(0.972, hash(vec2(row, floor(uTime * 11.0))));
                    float tearOffset = (hash(vec2(row, floor(uTime * 23.0))) - 0.5) * 0.055 * tear;
                    uv.x = clamp(uv.x + tearOffset, 0.0, 1.0);
                    vec2 cell = vec2(4.0) / uResolution;
                    uv = (floor(uv / cell) + 0.5) * cell;
                    vec4 color = texture2D(tDiffuse, uv);
                    float speck = step(0.997, hash(floor(vUv * uResolution / 2.0) + floor(uTime * 31.0)));
                    float scan = 0.92 + 0.08 * step(0.5, fract(vUv.y * uResolution.y * 0.5));
                    color.rgb *= scan;
                    color.rgb = mix(color.rgb, vec3(0.32, 1.0, 0.42), speck * 0.75 + tear * 0.12);
                    gl_FragColor = color;
                }
            `,
            depthTest: false,
            depthWrite: false
        });
        pixelShaderScene = new THREE.Scene();
        pixelShaderCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pixelShaderMaterial);
        quad.frustumCulled = false;
        pixelShaderScene.add(quad);
    }
    function renderGame(now) {
        if (!pixelShaderOn || !pixelShaderMaterial) { renderer.render(scene, camera); return; }
        pixelShaderMaterial.uniforms.uTime.value = now * 0.001;
        pixelShaderMaterial.uniforms.tDiffuse.value = pixelShaderTarget.texture;
        renderer.setRenderTarget(pixelShaderTarget);
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        renderer.render(pixelShaderScene, pixelShaderCamera);
    }

    // ---------- мир ----------
    let DistrictWorldScene;
    function build(init) {
        world = init;
        renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('gl'), antialias: false });
        renderer.outputEncoding = THREE.sRGBEncoding;
        makePixelShaderPass();
        scene = new THREE.Scene();
        scene.background = nightFog.clone();
        scene.fog = new THREE.FogExp2(nightFog.clone(), 0.0026);
        camera = new THREE.PerspectiveCamera(58, 1, 0.1, 1100);
        hemiLight = new THREE.HemisphereLight(nightLight, nightGround, .9);
        sunLight = new THREE.DirectionalLight(nightLight, .65);
        sunLight.position.set(-100, 180, 90);
        scene.add(hemiLight, sunLight);
        torch = new THREE.PointLight(0xffaa66, 0.15, 15); scene.add(torch);
        scene.add(DistrictWorldScene);
        registerMapMaterials(DistrictWorldScene);
        buildAtmosphere();
        // банкомат Сбербанка и безопасный круг
        const [ax, az] = world.atm, atm = new THREE.Group();
        const box = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.6, 1.1), [mat(null, { color: 0x14612b }), mat(null, { color: 0x14612b }), mat(null, { color: 0x14612b }), mat(null, { color: 0x14612b }), new THREE.MeshBasicMaterial({ map: T.atm }), mat(null, { color: 0x14612b })]);
        box.position.y = 1.3; atm.add(box); atm.position.set(ax, 0, az);
        const glow = new THREE.PointLight(0x33ff66, 1.4, 12); glow.position.set(0, 2.5, 1.5); atm.add(glow); scene.add(atm);
        const ring = new THREE.Mesh(new THREE.RingGeometry(world.safe - 0.3, world.safe, 40), new THREE.MeshBasicMaterial({ map: T.ring, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2; ring.position.set(ax, 0.05, az); scene.add(ring);
        monster = new THREE.Group(); monster.visible = false;   // чудище убрано
        mine = human(0, 'Я', init.skin); scene.add(mine);
        obj = { x: world.spawn[0], z: world.spawn[1], ry: 0 };
        addEventListener('resize', resize); resize();
    }
    function resize() {
        if (!renderer) return;
        const w = screen.clientWidth || innerWidth, h = screen.clientHeight || innerHeight, k = 0.62;   // лёгкая пиксельность
        const rw = Math.max(1, Math.round(w * k)), rh = Math.max(1, Math.round(h * k));
        renderer.setSize(rw, rh, false); camera.aspect = w / h; camera.updateProjectionMatrix();
        if (pixelShaderTarget) { pixelShaderTarget.setSize(rw, rh); pixelShaderMaterial.uniforms.uResolution.value.set(rw, rh); }
    }

    // ---------- сеть ----------
    let downed = false;   // свой персонаж убит
    const modelOf = (id) => (id === tgUser?.id ? mine : others.get(id)?.m);
    function onHurt(d) { const m = modelOf(d.id); if (!m) return; setHp(m, d.hp); m.userData.anim?.hurt(d.yaw);
        if (m === mine && Number.isFinite(d.yaw)) lastShot = Math.max(lastShot, performance.now() - 950);   // 0.5 с без стрельбы
        if (m === mine) { shakeAt = performance.now(); navigator.vibrate?.(120); window.Telegram?.WebApp?.initData && window.Telegram.WebApp.HapticFeedback?.notificationOccurred('error'); } }
    function onDied(d) {
        const m = modelOf(d.id);
        if (!m) return;
        setHp(m, 0); m.userData.anim?.die(d.clip);
        if (m === mine) { downed = true; setSprintWanted(false); stopStick(); fire.reset(); mouseAim = false; }
    }
    function onRespawn(d) {
        const m = modelOf(d.id);
        if (!m) return;
        setHp(m, 100); m.userData.anim?.revive();
        if (m === mine) { downed = false; resetStamina(); intro = performance.now(); }
        else { m.visible = false; others.get(d.id).snap = true; }   // тело пропадает, потом собирается из песка на точке возрождения
    }
    function onNpc(d) {
        Npc.event(d, {
            blood: (at, yaw) => Vadim.blood(scene, at, yaw),
            shot: (from, to, hit) => { Vadim.shotFx(scene, from, to, false); if (hit) Vadim.blood(scene, to, Math.atan2(to.x - from.x, to.z - from.z)); },
        });
    }
    const joined = new Set();   // кто только что вошёл: им проигрываем появление из песка
    function onJoined(d) { const o = others.get(d.id); if (o) o.spawn = true; else joined.add(d.id); }
    function onState(s) {
        state = s;
        // время сервера в местных часах: убирает дрожание от неровной доставки пакетов
        const arrived = performance.now(), lag = arrived - (s.t ?? arrived);
        clock = clock === null || Math.abs(lag - clock) > 1500 ? lag : Math.min(lag, clock + 2);
        const stamp = s.t ? s.t + clock : arrived;
        const seen = new Set();
        for (const [id, x, z, ry, name, hue, dig, pocket, skin, aim, hp, mic, run] of s.p) {
            seen.add(id);
            if (id === tgUser?.id) continue;
            let o = others.get(id);
            if (!o) { o = { m: human(hue, name, skin), buf: [], spawn: joined.delete(id) }; o.m.position.set(x, 0, z); scene.add(o.m); others.set(id, o); }
            o.buf.push({ t: stamp, x, z });
            if (o.buf.length > 30) o.buf.shift();
            Object.assign(o, { try: ry, dig, pocket, name, sprinting: !!run });
            o.m.userData.aiming = !!aim;
            setHp(o.m, hp ?? 100);
            o.mic = !!mic;
            if (o.snap) { o.snap = false; o.m.position.set(x, 0, z); o.buf = [{ t: stamp, x, z }]; o.spawn = true; }
        }
        Npc.onState(s.n, stamp);
        for (const [id, o] of others) if (!seen.has(id)) { Vadim.crumble(scene, o.m, true); others.delete(id); }
        const ids = new Set(s.u.map((u) => u[0]));
        for (const [id, m] of mushrooms) if (!ids.has(id)) { scene.remove(m); mushrooms.delete(id); picked.delete(id); }
        for (const [id, x, z] of s.u) if (!mushrooms.has(id)) { const m = mushroomMesh(); m.position.set(x, 0, z); scene.add(m); mushrooms.set(id, m); }
        s.g.forEach((ready, i) => graveMeshes[i].material.color.setHex(ready ? 0xffffff : 0x552222));
        monster.userData.t = s.m;
        if (Array.isArray(s.m)) {
            monster.userData.health = s.m[2] ?? 5;
            monster.userData.deadUntil = s.m[3] ?? 0;
            monster.userData.hitUntil = s.m[4] ?? 0;
            monster.visible = false;
        }
    }
    function onMe(m) {
        info = { ...info, ...m };
        if (Number.isFinite(m.hp) && mine) setHp(mine, m.hp);
        if (m.tp) { obj.x = m.tp[0]; obj.z = m.tp[1]; }
        if (m.msg) showToast(m.msg);
        hud.innerHTML = `Карманы: <b>${info.pocket}</b> &nbsp; Банк: <b>${info.balance}</b>`;
    }
    const handlers = { 'world:state': onState, 'world:joined': onJoined, 'world:npc': onNpc, 'world:hurt': onHurt, 'world:died': onDied, 'world:respawn': onRespawn, 'world:shot': onMonsterShot, 'world:me': onMe, 'world:msg': (m) => showToast(m),
        'world:dig': (d) => { digEnd = Date.now() + d.ms; },
        'world:digend': (d) => { digEnd = 0; if (d.msg) showToast(d.msg); if (d.cancelled) showToast('Ушёл от могилы, копание сорвано'); } };

    // ---------- цикл ----------
    function frame(now) {
        raf = requestAnimationFrame(frame);
        const elapsed = (now - last) / 1000;
        const dt = elapsed > 0 ? Math.min(0.1, elapsed) : 0.016; last = now; walk += dt; fdt = dt;
        let ix = stick.x + (keys.d || keys.ArrowRight ? 1 : 0) - (keys.a || keys.ArrowLeft ? 1 : 0);
        let iz = stick.z + (keys.s || keys.ArrowDown ? 1 : 0) - (keys.w || keys.ArrowUp ? 1 : 0);
        if (downed) ix = iz = 0;   // убитый не двигается
        const len = Math.hypot(ix, iz), moving = len > 0.15;
        const sprintRequested = sprintWanted || keys.shift || keys.Shift;
        const sprinting = updateSprint(dt, moving, sprintRequested);
        if (moving) {
            const moveX = ix * Math.cos(cameraYaw) + iz * Math.sin(cameraYaw);
            const moveZ = -ix * Math.sin(cameraYaw) + iz * Math.cos(cameraYaw);
            const k = Math.min(1, len) / len * (sprinting ? RUN_SPEED : WALK_SPEED) * dt;
            [obj.x, obj.z] = DistrictRules.move(obj.x, obj.z, obj.x + moveX * k, obj.z + moveZ * k);
            obj.ry = Math.atan2(moveX, moveZ);
        }
        const aiming = !downed && (fire.aiming || mouseAim);
        if (aiming) { obj.ry = aimFacing(fire.aiming ? fire : null); lastFacing = obj.ry; }
        else if (!downed && now < faceUntil) obj.ry = lastFacing;
        mine.userData.aiming = aiming;
        mine.position.set(obj.x, 0, obj.z); mine.rotation.y = obj.ry; animateHuman(mine, moving, walk, sprinting);
        setLabel(mine.userData.lb, `${tgUser?.first_name || 'Я'}${info.pocket ? ' · ' + info.pocket : ''}`);
        if (now - sent > 60) { sent = now; socket.volatile.emit('world:move', { x: obj.x, z: obj.z, ry: obj.ry, aim: mine.userData.aiming || now < faceUntil ? 1 : 0, run: sprinting ? 1 : 0 }); }
        for (const [id, o] of others) {
            const mv = Vadim.follow(o, now, dt);
            setMic(o.m, o.mic, window.Voice?.level(id) || 0);
            o.m.rotation.y = o.try; animateHuman(o.m, mv, walk, o.sprinting);
            if (o.spawn) { o.spawn = false; Vadim.assemble(scene, o.m); }
            setLabel(o.m.userData.lb, `${o.name}${o.pocket ? ' · ' + o.pocket : ''}`);
        }
        if (monster.userData.t) {
            const [mx, mz, health = 5, deadUntil = 0, hitUntil = 0] = monster.userData.t;
            const dx = mx - monster.position.x, dz = mz - monster.position.z;
            monster.position.x += dx * 0.2; monster.position.z += dz * 0.2;
            if (Math.hypot(dx, dz) > 0.02) monster.rotation.y = Math.atan2(dx, dz);
            monster.userData.health = health;
            monster.userData.deadUntil = deadUntil;
            monster.userData.hitUntil = hitUntil;
            monster.visible = false;
            const hitPulse = Date.now() < hitUntil ? 1.12 : 1;
            monster.scale.set(hitPulse, 1 + Math.sin(now / 120) * 0.02, hitPulse);
        }
        for (const f of foxes) {   // лисы бродят кругами
            const a = walk * f.sp + f.ph;
            f.m.position.set(f.cx + Math.cos(a) * f.r, 0, f.cz + Math.sin(a) * f.r);
            f.m.rotation.y = -a; f.mixer.update(dt);
        }
        for (const m of mushrooms.values()) m.children[1].position.y = 0.33 + Math.sin(now / 300 + m.position.x) * 0.03;
        // грибы подбираются сами
        for (const [id, m] of mushrooms) if (!picked.has(id) && Math.hypot(m.position.x - obj.x, m.position.z - obj.z) < 1.8) { picked.add(id); socket.emit('world:pick', { id }); }
        // что можно сделать рядом
        let act = null;
        if (Math.hypot(obj.x - world.atm[0], obj.z - world.atm[1]) < 3.4) act = { text: `В банкомат Сбербанка (${info.pocket || 0})`, run: () => socket.emit('world:deposit') };
        else world.graves.forEach(([x, z], i) => { if (!act && Math.hypot(obj.x - x, obj.z - z) < 3) act = { text: state?.g[i] ? 'Копать могилу (6 с)' : 'Могила пуста', run: () => socket.emit('world:dig', { i }) }; });
        actBtn.style.display = act ? 'block' : 'none';
        if (act) { actBtn.textContent = act.text; actBtn.onclick = act.run; }
        digBar.style.display = digEnd ? 'block' : 'none';
        if (digEnd) digBar.firstElementChild.style.width = `${Math.min(100, 100 - (digEnd - Date.now()) / 60)}%`;
        const md = Math.hypot(monster.position.x - obj.x, monster.position.z - obj.z);
        hint.textContent = 'Банкомат находится у входа в лицей 102.';
        // камера и фонарь
        const shake = cleanView ? 0 : (md < 9 ? (9 - md) * 0.02 : 0);
        const orbitX = Math.sin(cameraYaw) * cameraDistance, orbitZ = Math.cos(cameraYaw) * cameraDistance;
        const cameraHeight = 1 + Math.tan(cameraPitch) * cameraDistance;
        camera.position.x += (obj.x + orbitX - camera.position.x) * 0.12 + (Math.random() - .5) * shake;
        camera.position.z += (obj.z + orbitZ - camera.position.z) * 0.12;
        camera.position.y += (cameraHeight - camera.position.y) * 0.12 + (Math.random() - .5) * shake;
        camera.lookAt(obj.x, 1, obj.z);
        Npc.frame(now, dt);
        setMic(mine, !!window.Voice?.on, window.Voice?.level('me') || 0);
        const jolt = 1 - (now - shakeAt) / 220;
        if (jolt > 0) { camera.position.x += (Math.random() - 0.5) * 0.3 * jolt; camera.position.y += (Math.random() - 0.5) * 0.3 * jolt; }
        if (intro) {
            if (matchMedia('(orientation: portrait) and (pointer: coarse)').matches) intro = now;   // ждём, пока повернут телефон
            // камера висит над персонажем и опускается к нему без поворота; темнота — тот же туман игры
            if (!mine) intro = now;
            // как на видео: 0,8 с камера висит высоко в темноте, затем за 0,55 с ныряет к персонажу и тормозит
            const x = Math.min(1, Math.max(0, (now - intro - 800) / 550)), e = 1 - Math.pow(1 - x, 3);
            const dist = 9 + (cameraDistance - 9) * e;
            camera.position.set(obj.x + Math.sin(cameraYaw) * dist, 46 + (cameraHeight - 46) * e, obj.z + Math.cos(cameraYaw) * dist);
            camera.lookAt(obj.x, e, obj.z);
            if (x >= 1) intro = 0;
        }
        torch.position.set(obj.x, 4, obj.z + 1); torch.intensity = cleanView ? 1.0 : 1.0 + Math.random() * 0.25;
        DistrictWorld.update(camera.position);
        updateAtmosphere(now, dt);
        renderGame(now);
    }

    // ---------- управление ----------
    const wasdByCode = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd' };
    addEventListener('keydown', (e) => {
        if (!screen.classList.contains('active') || !controlsMenu.hidden || (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]'))) return;
        const wasd = wasdByCode[e.code];
        if (wasd) keys[wasd] = true;
        keys[e.key.toLowerCase()] = true; keys[e.key] = true;
        if (wasd || e.key.startsWith('Arrow')) e.preventDefault();
        if (!e.repeat && (e.code === 'KeyF' || e.code === 'Space')) { e.preventDefault(); shootMonster(); }
        if (!e.repeat && e.code === 'KeyE' && actBtn.style.display !== 'none') { e.preventDefault(); actBtn.click(); }
    });
    addEventListener('keyup', (e) => {
        const wasd = wasdByCode[e.code];
        if (wasd) keys[wasd] = false;
        keys[e.key.toLowerCase()] = false; keys[e.key] = false;
    });
    addEventListener('blur', () => { mouseAim = false; });
    addEventListener('blur', () => Object.keys(keys).forEach((key) => { keys[key] = false; }));
    document.getElementById('g-shoot').addEventListener('click', () => shootMonster());
    runButton?.addEventListener('click', () => setSprintWanted(!sprintWanted));
    const canvas = document.getElementById('gl');
    const desktop = matchMedia('(hover: hover) and (pointer: fine)').matches;
    let desktopApproved = false, hadLock = false, menuLeaving = false, lockUnavailable = !canvas.requestPointerLock;
    const controlsStyle = document.createElement('style');
    controlsStyle.textContent = `#g-controls[hidden]{display:none!important}#g-controls{position:absolute;inset:0;z-index:100;display:grid;place-items:center;background:rgba(5,0,0,.88);padding:16px;color:#e8dfc5;font:16px/1.35 'Times New Roman',serif}#g-controls .gc-card{width:min(440px,100%);max-height:100%;overflow:auto;border:4px ridge #800;background:#130909;padding:18px;box-shadow:0 0 24px #400}#g-controls h2{margin:0 0 12px;color:#f33;text-align:center;font-size:23px}#g-controls dl{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin:0 0 16px}#g-controls dt{font:bold 13px 'Courier New',monospace;color:#f5c98f}#g-controls dd{margin:0}#g-controls .gc-actions{display:flex;gap:8px}#g-controls button{flex:1;padding:9px;border:3px outset #eee;background:#bdb8a8;color:#200;font:bold 15px 'Times New Roman',serif;cursor:pointer}#g-controls button:active{border-style:inset}#g-controls .gc-note{font:12px 'Courier New',monospace;color:#d8b799;margin:0 0 12px}`;
    document.head.append(controlsStyle);
    const controlsMenu = document.createElement('div');
    controlsMenu.id = 'g-controls'; controlsMenu.hidden = true;
    controlsMenu.setAttribute('role', 'dialog'); controlsMenu.setAttribute('aria-modal', 'true');
    controlsMenu.setAttribute('aria-labelledby', 'g-controls-title');
    controlsMenu.innerHTML = `<div class="gc-card"><h2 id="g-controls-title">УПРАВЛЕНИЕ</h2><dl>
        <dt>WASD / стрелки</dt><dd>Движение</dd>
        <dt>Shift</dt><dd>Бег, пока есть выносливость</dd>
        <dt>Мышь</dt><dd>Поворот камеры</dd>
        <dt>ЛКМ / F / пробел</dt><dd>Выстрел</dd>
        <dt>ПКМ (держать)</dt><dd>Прицеливание</dd>
        <dt>E</dt><dd>Взаимодействие</dd>
        <dt>Колесо</dt><dd>Расстояние камеры</dd>
        <dt>M</dt><dd>Микрофон</dd>
        <dt>Esc</dt><dd>Освободить мышь и открыть меню</dd>
        </dl><p class="gc-note">В меню можно продолжить игру или выйти.</p>
        <div class="gc-actions"><button type="button" data-continue>НАЧАТЬ</button><button type="button" data-exit>ВЫЙТИ</button></div></div>`;
    screen.append(controlsMenu);
    const showControls = () => {
        if (!desktop || menuLeaving) return;
        controlsMenu.hidden = false; mouseAim = false;
        Object.keys(keys).forEach(key => { keys[key] = false; });
        controlsMenu.querySelector('[data-continue]').textContent = running ? 'ПРОДОЛЖИТЬ' : 'НАЧАТЬ';
        controlsMenu.querySelector('[data-continue]').focus();
    };
    const requestLook = () => {
        if (!desktop || document.pointerLockElement === canvas || !canvas.requestPointerLock) return;
        try { const request = canvas.requestPointerLock(); if (request?.catch) request.catch(() => { lockUnavailable = true; }); } catch (_) { lockUnavailable = true; }
    };
    controlsMenu.querySelector('[data-continue]').onclick = () => {
        if (!screen.classList.contains('active') || !socket?.connected || !socket.authenticated) return;
        desktopApproved = true; controlsMenu.hidden = true;
        requestLook();
        if (!running) start();
    };
    controlsMenu.querySelector('[data-exit]').onclick = () => {
        menuLeaving = true; controlsMenu.hidden = true;
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        if (running) document.getElementById('g-exit').click();
        else document.querySelector('#tabs button').click();
    };
    document.addEventListener('pointerlockerror', () => { lockUnavailable = true; });
    document.addEventListener('pointerlockchange', () => {
        const locked = document.pointerLockElement === canvas;
        if (hadLock && !locked) { mouseAim = false; if (running) showControls(); }
        hadLock = locked;
    });
    document.addEventListener('mousemove', (e) => {
        if (!desktop || !running || !controlsMenu.hidden) return;
        if (document.pointerLockElement !== canvas && e.target !== canvas) return;
        cameraYaw -= e.movementX * 0.008;
        cameraPitch = Math.max(0.18, Math.min(1.35, cameraPitch + e.movementY * 0.008));
    });
    canvas.addEventListener('mousedown', (e) => {
        if (!running || !controlsMenu.hidden) return;
        if (desktop && !lockUnavailable && document.pointerLockElement !== canvas) { requestLook(); return; }
        if (e.button === 0) shootMonster();
        if (e.button === 2) mouseAim = true;
    });
    addEventListener('mouseup', (e) => { if (e.button === 2) mouseAim = false; });
    addEventListener('keydown', (e) => {
        if (!desktop || !running || !controlsMenu.hidden || e.repeat || (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]'))) return;
        if (e.code === 'KeyM') { e.preventDefault(); document.getElementById('g-mic')?.click(); }
        if (e.key === 'Escape') { if (document.pointerLockElement === canvas) document.exitPointerLock(); showControls(); }
    });
    const coarsePointer = matchMedia('(pointer: coarse)').matches;
    const positionJoystick = () => {
        if (!coarsePointer) { joy.classList.remove('visible'); return; }
        const bounds = screen.getBoundingClientRect();
        const w = bounds.width || innerWidth, h = bounds.height || innerHeight;
        const safe = (side) => parseFloat(getComputedStyle(screen).getPropertyValue(side)) || 0;
        joy.style.left = `${85 + safe('--safe-l')}px`;
        joy.style.top = `${h - 89 - safe('--safe-b')}px`;
        joy.style.bottom = 'auto';
        joy.style.transform = 'translate(-50%, -50%)';
        joy.classList.add('visible');
    };
    const getJoyCenter = () => {
        const bounds = joy.getBoundingClientRect();
        return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
    };
    addEventListener('resize', positionJoystick);
    const clampCameraDistance = (distance) => Math.max(5, Math.min(18, distance));
    const setStick = (e) => {
        if (!coarsePointer) return;
        const center = getJoyCenter();
        const radius = 55;
        let dx = e.clientX - center.x, dy = e.clientY - center.y;
        const distance = Math.hypot(dx, dy);
        if (distance > radius) { dx *= radius / distance; dy *= radius / distance; }
        stick.x = dx / radius; stick.z = dy / radius;
        knob.style.transform = `translate(${dx}px,${dy}px)`;
    };
    const stopStick = () => {
        jid = null; stick.x = stick.z = 0;
        knob.style.transform = '';
    };
    const pointerDistance = () => {
        const points = [...activePointers.values()].slice(0, 2);
        return points.length < 2 ? 0 : Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
    };
    canvas.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        // палец на джойстике ходьбы не участвует в управлении камерой
        if (coarsePointer && e.pointerType === 'touch' && jid === null) {
            const center = getJoyCenter();
            if (Math.hypot(e.clientX - center.x, e.clientY - center.y) <= 92) {
                jid = e.pointerId;
                setStick(e);
                return;
            }
        }
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activePointers.size >= 2) {
            cameraDrag = null;
            pinchStartDistance = pointerDistance();
            pinchStartCameraDistance = cameraDistance;
            return;
        }
        cameraDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    });
    canvas.addEventListener('pointermove', (e) => {
        if (jid === e.pointerId) { setStick(e); return; }
        const point = activePointers.get(e.pointerId);
        if (!point) return;
        if (e.pointerType === 'mouse') {
            mouseAim = !!(e.buttons & 2);
        }
        point.x = e.clientX; point.y = e.clientY;
        if (activePointers.size >= 2) {
            const distance = pointerDistance();
            if (pinchStartDistance > 0 && distance > 0) cameraDistance = clampCameraDistance(pinchStartCameraDistance * pinchStartDistance / distance);
            return;
        }
        if (!cameraDrag || cameraDrag.id !== e.pointerId) return;
        const dx = e.clientX - cameraDrag.x, dy = e.clientY - cameraDrag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) cameraDrag.moved = true;
        if (cameraDrag.moved) {
            cameraYaw -= dx * 0.008;
            cameraPitch = Math.max(0.18, Math.min(1.35, cameraPitch + dy * 0.008));
        }
        cameraDrag.x = e.clientX; cameraDrag.y = e.clientY;
    });
    const endPointerGesture = (e) => {
        if (jid === e.pointerId) { stopStick(); return; }
        if (e.type === 'pointercancel' && e.pointerType === 'mouse') mouseAim = false;
        activePointers.delete(e.pointerId);
        if (cameraDrag?.id === e.pointerId) cameraDrag = null;
        if (activePointers.size < 2) pinchStartDistance = 0;
    };
    canvas.addEventListener('pointerup', endPointerGesture); canvas.addEventListener('pointercancel', endPointerGesture);
    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        cameraDistance = clampCameraDistance(cameraDistance + Math.sign(e.deltaY) * 0.9);
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    let exiting = false;
    document.getElementById('g-exit').onclick = () => {
        const out = () => { exiting = false; document.querySelector('#tabs button').click(); };
        if (exiting) return;
        if (!running || !mine) return out();
        exiting = true;
        Vadim.crumble(scene, mine);
        socket.emit('world:leave');   // остальные видят рассыпание сразу
        setTimeout(() => { mine.visible = true; out(); }, 2300);
    };

    function start() {
        if (running || !socket?.connected || !socket.authenticated) return;
        if (desktop && !desktopApproved) { showControls(); return; }
        menuLeaving = false;
        resetStamina();
        running = true;
        gameLoading.hidden = false;
        gameLoadingText.textContent = 'Подключаемся к миру…';
        positionJoystick();
        if (cleanView) document.body.classList.add('game-clean-view');
        if (!T) makeTextures();
        window.Voice?.attach(socket);
        socket.emit('world:join', null, (init) => {
            if (window.Voice?.on) socket.emit('world:mic', { on: true });
            gameLoadingText.textContent = 'Загружаем 3D-модели…';
            Promise.all([world ? Promise.resolve() : loadModels(), DistrictWorld.load()]).then(([, map]) => {
                DistrictWorldScene = map;
                if (!running) return socket.emit('world:leave');
                if (!world) build(init); else resize();
                Object.entries(handlers).forEach(([e, f]) => socket.on(e, f));
                socket.emit('world:sync');
                last = performance.now(); intro = last; cameraYaw = 0; cameraPitch = 0.28; cameraDistance = 7.5;
                clock = null; raf = requestAnimationFrame(frame);
                gameLoading.hidden = true;
            }).catch((error) => {
                console.error('Ошибка загрузки игры:', error);
                running = false;
                socket.emit('world:leave');
                gameLoadingText.textContent = 'Не удалось загрузить игру. Обнови страницу и попробуй снова.';
            });
        });
    }
    function leave() {
        desktopApproved = false; menuLeaving = false; controlsMenu.hidden = true;
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        if (!running) return;
        running = false; cancelAnimationFrame(raf);
        gameLoading.hidden = true;
        document.body.classList.remove('game-clean-view');
        Object.entries(handlers).forEach(([e, f]) => socket.off(e, f));
        socket.emit('world:leave'); stopStick(); Npc.detach(); fire.reset(); mouseAim = false;
        resetStamina();
        activePointers.clear(); cameraDrag = null; pinchStartDistance = 0;
        Object.keys(keys).forEach((key) => { keys[key] = false; });
        if (monster) monster.userData.t = null;
    }
    new MutationObserver(() => (screen.classList.contains('active') ? start() : leave())).observe(screen, { attributes: true, attributeFilter: ['class'] });
    return { start, leave };
})();
