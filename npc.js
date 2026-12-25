// Патрульные: отдельная модель и анимация для каждого серверного NPC.
const Npc = (() => {
    let gltf = null, loading = null, scene = null, latest = null;
    const instances = new Map();

    function load() {
        return loading || (loading = new Promise((resolve) => {
            new THREE.GLTFLoader().load('npc.glb?v=2', (g) => { gltf = g; resolve(); }, undefined, () => resolve());
        }));
    }

    function create(id) {
        const group = new THREE.Group();
        const model = THREE.SkeletonUtils.clone(gltf.scene);
        const materials = new Set();
        model.scale.setScalar(2.6 / 1.8);
        model.traverse((o) => {
            if (o.isMesh && o.material.map) {
                o.material = o.material.clone();
                materials.add(o.material);
                o.material.emissive = new THREE.Color(0xffffff);
                o.material.emissiveMap = o.material.map;
                o.material.emissiveIntensity = 0.3;
            }
        });
        group.add(model);
        group.visible = false;
        const anim = Vadim.create(gltf, model, { rifle: true });
        const follow = { m: group, buf: [] };
        const instance = { id, group, anim, follow, materials, state: null };
        scene.add(group);
        instances.set(id, instance);
        return instance;
    }

    function remove(npc) {
        scene.remove(npc.group);
        for (const material of npc.materials) material.dispose();
        instances.delete(npc.id);
    }

    async function attach(target) {
        scene = target;
        await load();
        if (scene !== target || !gltf) return;
        if (latest) applyState(latest.rows, latest.stamp);
    }

    function applyState(rows, stamp) {
        const seen = new Set();
        for (const [id, x, z, ry, hp, mode] of rows) {
            seen.add(id);
            const npc = instances.get(id) || create(id);
            if (!npc.state) npc.group.position.set(x, 0, z);
            npc.state = { ry, hp, mode };
            npc.follow.buf.push({ t: stamp, x, z });
            if (npc.follow.buf.length > 30) npc.follow.buf.shift();
        }
        for (const [id, npc] of instances) {
            if (!seen.has(id)) remove(npc);
        }
    }

    function onState(rows, stamp) {
        if (!Array.isArray(rows)) return;
        latest = { rows, stamp };
        if (scene && gltf) applyState(rows, stamp);
    }

    function frame(now, dt) {
        for (const npc of instances.values()) {
            const { group, anim, follow, state } = npc;
            if (!state) continue;
            const alive = state.hp > 0;
            const moving = alive && Vadim.follow(follow, now, dt);
            group.visible = true;
            const diff = Math.atan2(Math.sin(state.ry - group.rotation.y), Math.cos(state.ry - group.rotation.y));
            if (alive) group.rotation.y += diff * (1 - Math.exp(-dt * 8));
            anim.setRun(state.mode === 2);
            anim.setLook(state.mode === 4);
            anim.update(dt, moving, state.mode === 3);
        }
    }

    function event(d, fx) {
        const npc = instances.get(d.id);
        if (!npc) return;
        const { anim, group, follow } = npc;
        if (d.e === 'shot') {
            anim.shoot();
            const from = anim.muzzle();
            if (from) fx.shot(from, new THREE.Vector3(d.tx, 1.7, d.tz), d.hit);
        } else if (d.e === 'reload') anim.gunReload();
        else if (d.e === 'hurt') { anim.hurt(d.yaw); fx.blood(new THREE.Vector3(group.position.x, 1.7, group.position.z), d.yaw); }
        else if (d.e === 'die') { fx.blood(new THREE.Vector3(group.position.x, 1.7, group.position.z), d.yaw); anim.die(d.clip); }
        else if (d.e === 'spawn') { anim.revive(); follow.buf.length = 0; npc.state = null; group.visible = false; }
    }

    function targets() {
        return [...instances.values()].filter((npc) => npc.state && npc.state.hp > 0).map((npc) => npc.group.position);
    }

    function detach() {
        if (scene) for (const npc of instances.values()) remove(npc);
        instances.clear(); scene = null; latest = null;
    }

    return { attach, detach, onState, frame, event, targets };
})();
