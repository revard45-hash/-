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
        const cur = {};
        const find = (re) => { let b = null; root.traverse((o) => { if (re.test(o.name)) b = o; }); return b; };
        const feet = ['Left', 'Right'].map((side) => ({ up: find(new RegExp(side + 'UpLeg$')), low: find(new RegExp(side + 'Leg$')), foot: find(new RegExp(side + 'Foot$')), plant: null, step: 1 }));
        // кости, которые правим поверх анимации: перед каждым кадром возвращаем им значения клипа
        const touched = [spine, hipsBone, ...feet.flatMap((f) => [f.up, f.low, f.foot])].map((b) => ({ b, q: b.quaternion.clone() }));
        const turnBone = (bone, delta) => {   // повернуть кость в мировых координатах
            const world = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(delta);
            bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
            bone.updateWorldMatrix(false, true);
        };
        const at = (o) => o.getWorldPosition(new THREE.Vector3());
        function legIK(f, target, rot) {
            const S = at(f.up), E = at(f.low), H = at(f.foot);
            const a = E.distanceTo(S), b = H.distanceTo(E), dir = target.clone().sub(S);
            const len = Math.min(dir.length(), (a + b) * 0.999);
            dir.normalize();
            const x = (a * a - b * b + len * len) / (2 * len), h = Math.sqrt(Math.max(a * a - x * x, 0));
            const knee = E.clone().sub(S);
            knee.addScaledVector(dir, -knee.dot(dir)).normalize();
            const E2 = S.clone().addScaledVector(dir, x).addScaledVector(knee, h);
            turnBone(f.up, new THREE.Quaternion().setFromUnitVectors(E.sub(S).normalize(), E2.sub(S).normalize()));
            const E3 = at(f.low);
            turnBone(f.low, new THREE.Quaternion().setFromUnitVectors(at(f.foot).sub(E3).normalize(), S.addScaledVector(dir, len).sub(E3).normalize()));
            turnBone(f.foot, rot.clone().multiply(f.foot.getWorldQuaternion(new THREE.Quaternion()).invert()));
        }
        // поворот на месте: стопа стоит на земле, пока не отстанет, затем переставляется шагом по дуге
        const UP = new THREE.Vector3(0, 1, 0), MIN_SIDE = 0.15;
        const bodyYaw = () => { const d = new THREE.Vector3(0, 0, 1).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())); return Math.atan2(d.x, d.z); };
        const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
        function plantFeet(dt, standing) {
            if (!standing) { feet.forEach((f) => { f.plant = null; f.step = 1; }); return; }
            root.updateWorldMatrix(true, true);
            const hips = at(hipsBone), yaw = bodyYaw(), left = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
            const side = (p, i) => ((p.x - hips.x) * left.x + (p.z - hips.z) * left.z) * (i ? -1 : 1);   // >0: стопа на своей стороне
            const keepSide = (p, i) => { const d = side(p, i); if (d < MIN_SIDE) p.addScaledVector(left, (MIN_SIDE - d) * (i ? -1 : 1)); return p; };
            feet.forEach((f, i) => {
                f.home = keepSide(at(f.foot), i); f.homeRot = f.foot.getWorldQuaternion(new THREE.Quaternion());
                if (!f.plant || f.plant.distanceTo(f.home) > 1.2) { f.plant = f.home.clone(); f.rot = f.homeRot.clone(); f.step = 1; }
                f.error = f.plant.distanceTo(f.home) + f.rot.angleTo(f.homeRot) * 0.3 + Math.max(0, MIN_SIDE - side(f.plant, i)) * 4;
            });
            const order = feet[0].error >= feet[1].error ? [0, 1] : [1, 0];
            order.forEach((i) => {
                const f = feet[i], other = feet[1 - i];
                // при быстром повороте вторая нога шагает, не дожидаясь конца первого шага
                if (f.step >= 1 && f.error > 0.11 && (other.step >= 1 || (other.step > 0.65 && f.error > 0.3))) { f.step = 0; f.from = f.plant.clone(); f.fromRot = f.rot.clone(); }
            });
            feet.forEach((f, i) => {
                if (f.step < 1) {
                    f.step = Math.min(1, f.step + dt / 0.14);
                    const t = f.step * f.step * (3 - 2 * f.step);
                    const a0 = Math.atan2(f.from.x - hips.x, f.from.z - hips.z), a1 = Math.atan2(f.home.x - hips.x, f.home.z - hips.z);
                    const r0 = Math.hypot(f.from.x - hips.x, f.from.z - hips.z), r1 = Math.hypot(f.home.x - hips.x, f.home.z - hips.z);
                    const a = a0 + wrap(a1 - a0) * t, r = r0 + (r1 - r0) * t;
                    f.plant.set(hips.x + Math.sin(a) * r, f.from.y + (f.home.y - f.from.y) * t, hips.z + Math.cos(a) * r);
                    f.rot.copy(f.fromRot).slerp(f.homeRot, t);
                }
                const target = keepSide(f.plant.clone(), i);
                if (f.step < 1) target.y += Math.sin(Math.PI * f.step) * 0.17;
                legIK(f, target, f.rot);
            });
        }
        // ноги шагают туда, куда реально движется персонаж; корпус смотрит, куда смотрел
        let last = null, legsYaw = 0, rel = 0, back = false;
        function steerLegs(dt, moving) {
            root.updateWorldMatrix(true, false);
            const p = at(root);
            if (last && moving && dt > 0 && Math.hypot(p.x - last.x, p.z - last.z) / dt > 0.6) rel = wrap(Math.atan2(p.x - last.x, p.z - last.z) - bodyYaw());
            last = p;
            back = moving && Math.abs(rel) > (back ? 1.6 : 1.95);   // назад: шаг проигрывается задом наперёд
            const goal = moving ? Math.max(-1.3, Math.min(1.3, back ? wrap(rel - Math.PI) : rel)) : 0;
            legsYaw += (goal - legsYaw) * (1 - Math.exp(-dt * 9));
        }
        function twist() {
            if (Math.abs(legsYaw) < 0.001) return;
            hipsBone.updateWorldMatrix(true, true);
            turnBone(hipsBone, new THREE.Quaternion().setFromAxisAngle(UP, legsYaw));
            turnBone(spine, new THREE.Quaternion().setFromAxisAngle(UP, -legsYaw));
        }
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
            steerLegs(dt, moving);
            legs.Walk_With_Rifle.timeScale = back ? -1.8 : 1.8; top.Walk_With_Rifle.timeScale = 1.8;   // темп шагов под скорость игрока
            touched.forEach((x) => x.b.quaternion.copy(x.q));
            mixer.update(dt);
            touched.forEach((x) => x.q.copy(x.b.quaternion));
            // корпус целится прямо, даже когда бёдра крутятся от шага
            if (aim && ref[topName]) spine.quaternion.premultiply(hipsBone.quaternion.clone().invert().multiply(ref[topName]));
            twist();
            plantFeet(dt, !moving && !stop);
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
        let id = null, pulled = false, centered = true;
        const MAGNET = 30;   // радиус притяжения к центру, px
        const buzz = () => {
            const haptic = window.Telegram?.WebApp?.HapticFeedback;
            if (haptic && window.Telegram.WebApp.initData) haptic.impactOccurred('heavy'); else navigator.vibrate?.(35);
        };
        const move = (e) => {
            if (e.pointerId !== id) return;
            const b = el.getBoundingClientRect(), R = 55;
            let dx = e.clientX - b.left - b.width / 2, dy = e.clientY - b.top - b.height / 2;
            const d = Math.hypot(dx, dy);
            if (d > R) { dx *= R / d; dy *= R / d; }
            const inside = d < MAGNET;
            if (inside) { dx = 0; dy = 0; if (!centered) buzz(); }
            centered = inside;
            state.x = dx / R; state.z = dy / R; state.aiming = !inside;
            pulled = pulled || state.aiming;
            knob.style.transform = `translate(${dx}px,${dy}px)`;
        };
        const reset = () => { id = null; state.active = state.aiming = false; state.x = state.z = 0; knob.style.transform = ''; };
        el.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id !== null) return; id = e.pointerId; pulled = false; centered = true; state.active = true; el.setPointerCapture(id); move(e); });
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
    // выход из игры: модель осыпается песком своих же цветов и ложится кучкой
    function crumble(scene, root) {
        root.updateMatrixWorld(true);
        const GRAINS = 14000, CELL = 0.07, ADD = 0.011, floor = root.position.y + 0.02, cache = new Map();
        const pixels = (img) => {
            if (!cache.has(img)) {
                const c = document.createElement('canvas'); c.width = c.height = 512;
                const g = c.getContext('2d'); g.drawImage(img, 0, 0, 512, 512);
                cache.set(img, g.getImageData(0, 0, 512, 512).data);
            }
            return cache.get(img);
        };
        // все треугольники модели в текущей позе
        const tris = [];
        let area = 0;
        root.traverse((o) => {
            if (!o.isMesh || !o.visible) return;
            const p = o.geometry.attributes.position, uv = o.geometry.attributes.uv, index = o.geometry.index, m = [].concat(o.material)[0];
            let data = null;
            try { if (m.map?.image && uv) data = pixels(m.map.image); } catch (e) { data = null; }
            const verts = [];
            for (let i = 0; i < p.count; i++) {
                const v = new THREE.Vector3().fromBufferAttribute(p, i);
                if (o.isSkinnedMesh) { if (o.applyBoneTransform) o.applyBoneTransform(i, v); else o.boneTransform?.(i, v); }
                verts.push(v.applyMatrix4(o.matrixWorld));
            }
            const n = index ? index.count : p.count, tri = new THREE.Triangle();
            for (let i = 0; i + 2 < n; i += 3) {
                const ids = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
                tri.set(verts[ids[0]], verts[ids[1]], verts[ids[2]]);
                area += tri.getArea();
                tris.push({ end: area, ids, verts, uv, data, color: m.color });
            }
        });
        if (!area) return;
        const pos = new Float32Array(GRAINS * 3), col = new Float32Array(GRAINS * 3);
        // крупинки равномерно по поверхности, цвет берётся из текстуры в этой точке
        for (let i = 0, t = 0; i < GRAINS; i++) {
            const at = (i + Math.random()) / GRAINS * area;
            while (t < tris.length - 1 && tris[t].end < at) t++;
            const { ids, verts, uv, data, color } = tris[t];
            const s = Math.sqrt(Math.random()), r = Math.random(), w = [1 - s, s * (1 - r), s * r];
            for (let k = 0; k < 3; k++) {
                pos[i * 3] += verts[ids[k]].x * w[k]; pos[i * 3 + 1] += verts[ids[k]].y * w[k]; pos[i * 3 + 2] += verts[ids[k]].z * w[k];
            }
            let c = [color?.r ?? 0.7, color?.g ?? 0.6, color?.b ?? 0.4];
            if (data) {
                const wrap = (x) => Math.floor((x - Math.floor(x)) * 511);
                const u = wrap(ids.reduce((a, id, k) => a + uv.getX(id) * w[k], 0)), v = wrap(ids.reduce((a, id, k) => a + uv.getY(id) * w[k], 0));
                const p = (v * 512 + u) * 4;
                c = [data[p] / 255, data[p + 1] / 255, data[p + 2] / 255];
            }
            col.set(c, i * 3);
        }
        let top = floor;
        for (let i = 0; i < GRAINS; i++) top = Math.max(top, pos[i * 3 + 1]);
        // сыпаться начинает снизу вверх: опора рушится, верх оседает следом
        const wait = new Float32Array(GRAINS), vel = new Float32Array(GRAINS * 3), done = new Uint8Array(GRAINS);
        for (let i = 0; i < GRAINS; i++) {
            wait[i] = (pos[i * 3 + 1] - floor) / (top - floor || 1) * 0.9 + Math.random() * 0.15;
            vel[i * 3] = (Math.random() - 0.5) * 0.5; vel[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        const mat = new THREE.PointsMaterial({ size: 0.045, vertexColors: true, transparent: true });
        const cloud = new THREE.Points(geo, mat); cloud.frustumCulled = false; scene.add(cloud);
        const heap = new Map(), key = (x, z) => x * 4096 + z, height = (x, z) => heap.get(key(x, z)) || 0;
        const settle = (i) => {
            let x = Math.round(pos[i * 3] / CELL), z = Math.round(pos[i * 3 + 2] / CELL);
            // песчинка скатывается, пока склон круче угла осыпания
            for (let step = 0; step < 12; step++) {
                let best = null, low = height(x, z) - 0.035;
                const turn = Math.floor(Math.random() * 4);
                for (let k = 0; k < 4; k++) {
                    const [dx, dz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][(k + turn) % 4];
                    if (height(x + dx, z + dz) < low) { low = height(x + dx, z + dz); best = [x + dx, z + dz]; }
                }
                if (!best) break;
                [x, z] = best;
            }
            const h = height(x, z);
            pos[i * 3] = (x + Math.random() - 0.5) * CELL; pos[i * 3 + 2] = (z + Math.random() - 0.5) * CELL;
            pos[i * 3 + 1] = floor + h;
            heap.set(key(x, z), h + ADD);
            done[i] = 1;
        };
        const start = performance.now();
        let last = start;
        const tick = (now) => {
            const t = (now - start) / 1000, dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
            last = now;
            for (let i = 0; i < GRAINS; i++) {
                if (done[i] || t < wait[i]) continue;
                const k = i * 3;
                vel[k + 1] -= 9.8 * dt;
                pos[k] += vel[k] * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += vel[k + 2] * dt;
                if (pos[k + 1] <= floor + height(Math.round(pos[k] / CELL), Math.round(pos[k + 2] / CELL))) settle(i);
            }
            geo.attributes.position.needsUpdate = true;
            mat.opacity = Math.min(1, Math.max(0, 4 - t));
            if (t < 4) requestAnimationFrame(tick); else { scene.remove(cloud); geo.dispose(); mat.dispose(); }
        };
        requestAnimationFrame(tick);
    }
    return { create, fireStick, crumble };
})();
