// Патрульный: отрисовка. Всё поведение считает сервер (world.js)
const Npc = (() => {
    let gltf = null, loading = null, scene = null, model = null, anim = null, group = null, bar = null, state = null, barHp = null;
    const buf = [], me = { m: null, buf };
    function load() {
        loading = loading || new Promise((ok) => new THREE.GLTFLoader().load('npc.glb?v=2', (g) => { gltf = g; ok(); }, undefined, () => ok()));
        return loading;
    }
    function sprite(w, h, sw, sh, y) {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
        s.scale.set(sw, sh, 1); s.position.y = y; group.add(s);
        return { s, x: c.getContext('2d') };
    }
    async function attach(target) {
        scene = target;
        await load();
        if (!gltf) return;
        if (!group) {
            group = new THREE.Group(); model = THREE.SkeletonUtils.clone(gltf.scene); model.scale.setScalar(2.6 / 1.8);
            model.traverse((o) => { if (o.isMesh && o.material.map) { o.material = o.material.clone(); o.material.emissive = new THREE.Color(0xffffff); o.material.emissiveMap = o.material.map; o.material.emissiveIntensity = 0.3; } });
            group.add(model);
            const name = sprite(256, 64, 2.6, 0.65, 3.5);
            name.x.font = 'bold 30px sans-serif'; name.x.textAlign = 'center'; name.x.fillStyle = '#ff6a5a'; name.x.fillText('Патрульный', 128, 42);
            bar = sprite(128, 14, 1.5, 0.165, 3.2);
            anim = Vadim.create(gltf, model, { rifle: true });
            me.m = group; group.visible = false;
        }
        scene.add(group);
    }
    function onState(n, stamp) {
        if (!n || !group) return;
        const [x, z, ry, hp, mode] = n;
        if (!state) group.position.set(x, 0, z);
        state = { ry, hp, mode };
        buf.push({ t: stamp, x, z }); if (buf.length > 30) buf.shift();
        if (hp !== barHp) {
            barHp = hp;
            bar.x.fillStyle = '#000'; bar.x.fillRect(0, 0, 128, 14); bar.x.fillStyle = '#c33'; bar.x.fillRect(2, 2, 124 * Math.max(0, hp) / 200, 10);
            bar.s.material.map.needsUpdate = true;
        }
    }
    function frame(now, dt) {
        if (!group || !state) return;
        const alive = state.hp > 0;
        const moving = alive && Vadim.follow(me, now, dt);
        group.visible = true;
        const diff = Math.atan2(Math.sin(state.ry - group.rotation.y), Math.cos(state.ry - group.rotation.y));
        if (alive) group.rotation.y += diff * (1 - Math.exp(-dt * 8));
        anim.setRun(state.mode === 2);
        anim.setLook(state.mode === 4);
        anim.update(dt, moving, state.mode === 3);
    }
    function event(d, fx) {
        if (!anim) return;
        if (d.e === 'shot') {
            anim.shoot();
            const from = anim.muzzle();
            if (from) fx.shot(from, new THREE.Vector3(d.tx, 1.7, d.tz), d.hit);
        } else if (d.e === 'reload') anim.gunReload();
        else if (d.e === 'hurt') { anim.hurt(d.yaw); fx.blood(new THREE.Vector3(group.position.x, 1.7, group.position.z), d.yaw); }
        else if (d.e === 'die') { fx.blood(new THREE.Vector3(group.position.x, 1.7, group.position.z), d.yaw); anim.die(d.clip); }
        else if (d.e === 'spawn') { anim.revive(); buf.length = 0; state = null; group.visible = false; }
    }
    // точка для прицеливания: null, пока мёртв
    const target = () => (state && state.hp > 0 ? group.position : null);
    function detach() { if (group && scene) scene.remove(group); state = null; buf.length = 0; }
    return { attach, detach, onState, frame, event, target };
})();
