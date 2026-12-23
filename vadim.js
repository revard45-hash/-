// Вадим: анимации (ноги и верх тела отдельно) и джойстик стрельбы
const Vadim = (() => {
    const LEGS = /(Hips|UpLeg|Leg|Foot|ToeBase|Toe_End)$/;
    const boneOf = (track) => track.name.split('.')[0];
    function create(gltf, root) {
        const mixer = new THREE.AnimationMixer(root), legs = {}, top = {}, ref = {};
        gltf.animations.forEach((clip) => {
            const part = (name, test) => mixer.clipAction(new THREE.AnimationClip(clip.name + name, clip.duration, clip.tracks.filter(test)));
            legs[clip.name] = part('_legs', (t) => LEGS.test(boneOf(t)));
            top[clip.name] = part('_top', (t) => !LEGS.test(boneOf(t)));
            const hips = clip.tracks.find((t) => /Hips\.quaternion$/.test(t.name));
            if (hips) ref[clip.name] = new THREE.Quaternion().fromArray(hips.values, 0);
        });
        let spine = null, hipsBone = null;
        root.traverse((o) => { if (/Spine$/.test(o.name)) spine = o; if (/Hips$/.test(o.name)) hipsBone = o; if (o.isMesh) o.frustumCulled = false; });
        const clean = spine.quaternion.clone(), cur = {};
        const play = (slot, action, once) => {
            if (cur[slot] === action) return;
            action.reset().setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity).fadeIn(0.15).play();
            action.clampWhenFinished = !!once;
            if (cur[slot]) cur[slot].fadeOut(0.15);
            cur[slot] = action;
        };
        let shot = 0, hold = 0, stop = 0, wasAimWalk = false;
        function update(dt, moving, aiming) {
            shot = Math.max(0, shot - dt); hold = Math.max(0, hold - dt); stop = Math.max(0, stop - dt);
            const aim = aiming || hold > 0;
            if (wasAimWalk && !moving && aim) stop = 0.9;   // остановка из прицельной ходьбы
            if (moving || !aim) stop = 0;
            wasAimWalk = moving && aim;
            const legName = moving ? 'Walk_With_Rifle' : stop ? 'Stop_Walking' : aim ? 'Rifle_Aiming_Idle' : 'Rifle_Idle';
            const topName = shot ? 'Shot_Recoil' : stop ? 'Stop_Walking' : aim ? 'Rifle_Aiming_Idle' : moving ? 'Walk_With_Rifle' : 'Rifle_Idle';
            const startStop = stop > 0 && cur.legs !== legs.Stop_Walking;
            play('legs', legs[legName], legName === 'Stop_Walking');
            play('top', top[topName], topName === 'Shot_Recoil' || topName === 'Stop_Walking');
            if (startStop) { legs.Stop_Walking.time = 1.8; top.Stop_Walking.time = 1.8; }
            legs.Walk_With_Rifle.timeScale = top.Walk_With_Rifle.timeScale = 1.8;   // темп шагов под скорость игрока
            spine.quaternion.copy(clean);
            mixer.update(dt);
            clean.copy(spine.quaternion);
            // корпус целится прямо, даже когда бёдра крутятся от шага
            if (aim && ref[topName]) spine.quaternion.premultiply(hipsBone.quaternion.clone().invert().multiply(ref[topName]));
        }
        function shoot() {
            shot = 0.7; hold = 1.2; stop = 0;
            if (cur.top === top.Shot_Recoil) cur.top.reset().play();
        }
        update(0, false, false);
        return { update, shoot };
    }

    // джойстик атаки: потянул - целишься, отпустил - выстрел; короткий тап - выстрел по камере
    // onFire(dir), где dir = {x, z} от -1 до 1 или null
    function fireStick(parent, onFire) {
        const state = { active: false, aiming: false, x: 0, z: 0 };
        const style = document.createElement('style');
        style.textContent = '#joy-fire{position:absolute;right:20px;bottom:calc(95px + env(safe-area-inset-bottom));width:130px;height:130px;border-radius:50%;border:3px ridge #c60;background:rgba(60,20,0,.4);display:none;align-items:center;justify-content:center;touch-action:none;z-index:6}#joy-fire i{width:60px;height:60px;border-radius:50%;background:rgba(255,140,40,.75);pointer-events:none;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:28px}@media (pointer:coarse){#joy-fire{display:flex}#g-shoot{display:none!important}#g-act{bottom:calc(240px + env(safe-area-inset-bottom))!important}}';
        document.head.append(style);
        const el = document.createElement('div'); el.id = 'joy-fire';
        const knob = document.createElement('i'); knob.textContent = '🔥'; el.append(knob); parent.append(el);
        let id = null, pulled = false;
        const move = (e) => {
            if (e.pointerId !== id) return;
            const b = el.getBoundingClientRect(), R = 55;
            let dx = e.clientX - b.left - b.width / 2, dy = e.clientY - b.top - b.height / 2;
            const d = Math.hypot(dx, dy);
            if (d > R) { dx *= R / d; dy *= R / d; }
            state.x = dx / R; state.z = dy / R; state.aiming = d > 18;
            pulled = pulled || state.aiming;
            knob.style.transform = `translate(${dx}px,${dy}px)`;
        };
        const reset = () => { id = null; state.active = state.aiming = false; state.x = state.z = 0; knob.style.transform = ''; };
        el.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id !== null) return; id = e.pointerId; pulled = false; state.active = true; el.setPointerCapture(id); move(e); });
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', (e) => {
            if (e.pointerId !== id) return;
            // вернул в центр после оттягивания = отмена
            if (state.aiming) onFire({ x: state.x, z: state.z }); else if (!pulled) onFire(null);
            reset();
        });
        el.addEventListener('pointercancel', reset);
        state.reset = reset;
        return state;
    }
    // выход из игры: модель рассыпается в песок
    function crumble(scene, root) {
        root.updateMatrixWorld(true);
        const pos = [], col = [], sand = new THREE.Color(0xc2a36b), v = new THREE.Vector3(), cache = new Map();
        const pixels = (img) => {
            if (!cache.has(img)) {
                const c = document.createElement('canvas'); c.width = c.height = 128;
                const g = c.getContext('2d'); g.drawImage(img, 0, 0, 128, 128);
                cache.set(img, g.getImageData(0, 0, 128, 128).data);
            }
            return cache.get(img);
        };
        root.traverse((o) => {
            if (!o.isMesh || !o.visible) return;
            const p = o.geometry.attributes.position, uv = o.geometry.attributes.uv, m = [].concat(o.material)[0];
            const step = Math.max(1, Math.floor(p.count / 2500));
            let data = null;
            try { if (m.map?.image && uv) data = pixels(m.map.image); } catch (e) { data = null; }
            for (let i = 0; i < p.count; i += step) {
                v.fromBufferAttribute(p, i);
                if (o.isSkinnedMesh) { if (o.applyBoneTransform) o.applyBoneTransform(i, v); else o.boneTransform?.(i, v); }
                v.applyMatrix4(o.matrixWorld);
                pos.push(v.x, v.y, v.z);
                const c = (m.color || sand).clone();
                if (data) {
                    const k = (Math.floor((((uv.getY(i) % 1) + 1) % 1 * 127)) * 128 + Math.floor(((uv.getX(i) % 1) + 1) % 1 * 127)) * 4;
                    c.setRGB(data[k] / 255, data[k + 1] / 255, data[k + 2] / 255);
                }
                c.lerp(sand, 0.55);
                col.push(c.r, c.g, c.b);
            }
        });
        if (!pos.length) return;
        const n = pos.length / 3, top = Math.max(...pos.filter((_, i) => i % 3 === 1));
        const parts = Array.from({ length: n }, (_, i) => ({ wait: (1 - pos[i * 3 + 1] / top) * 0.8 + Math.random() * 0.2, vx: (Math.random() - 0.3) * 0.9, vy: 0, vz: (Math.random() - 0.5) * 0.6 }));
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        const mat = new THREE.PointsMaterial({ size: 0.07, vertexColors: true, transparent: true });
        const cloud = new THREE.Points(geo, mat); cloud.frustumCulled = false; scene.add(cloud);
        const start = performance.now();
        let last = start;
        const tick = (now) => {
            const t = (now - start) / 1000, dt = Math.min(0.05, Math.max(0, (now - last) / 1000)), a = geo.attributes.position;
            last = now;
            parts.forEach((q, i) => {
                if (t < q.wait || a.getY(i) <= 0.04) return;
                q.vy -= 6 * dt;
                a.setXYZ(i, a.getX(i) + q.vx * dt, Math.max(0.04, a.getY(i) + q.vy * dt), a.getZ(i) + q.vz * dt);
            });
            a.needsUpdate = true;
            mat.opacity = Math.min(1, Math.max(0, 2.4 - t));
            if (t < 2.4) requestAnimationFrame(tick); else { scene.remove(cloud); geo.dispose(); mat.dispose(); }
        };
        requestAnimationFrame(tick);
    }
    return { create, fireStick, crumble };
})();
