// Вадим: анимации (ноги и верх тела отдельно) и джойстик стрельбы
const Vadim = (() => {
    const LEGS = /(Hips|UpLeg|Leg|Foot|ToeBase|Toe_End)$/;
    const boneOf = (track) => track.name.split('.')[0];
    // ---- хитбоксы трупов: капсулы вдоль костей, по ним можно топтаться
    const bodies = new Set();
    const PARTS = [['Hips', 'Spine2', 0.34], ['Spine2', 'Head', 0.24], ['LeftUpLeg', 'LeftLeg', 0.2], ['RightUpLeg', 'RightLeg', 0.2],
        ['LeftLeg', 'LeftFoot', 0.14], ['RightLeg', 'RightFoot', 0.14], ['LeftArm', 'LeftHand', 0.11], ['RightArm', 'RightHand', 0.11]];
    const pa = new THREE.Vector3(), pb = new THREE.Vector3();
    function ground(x, z) {
        let best = 0;
        bodies.forEach((body) => {
            let top = body.root;
            while (top.parent) { if (!top.visible) return; top = top.parent; }
            if (!top.isScene) return;
            body.parts.forEach(([a, b, r]) => {
                a.getWorldPosition(pa); b.getWorldPosition(pb);
                const dx = pb.x - pa.x, dz = pb.z - pa.z, k = Math.max(0, Math.min(1, ((x - pa.x) * dx + (z - pa.z) * dz) / (dx * dx + dz * dz || 1)));
                const d = Math.hypot(x - pa.x - dx * k, z - pa.z - dz * k);
                if (d >= r) return;
                const h = pa.y + (pb.y - pa.y) * k + r * Math.sqrt(1 - (d / r) ** 2) - 0.06;
                if (h < 0.85) best = Math.max(best, h);   // пока тело ещё падает, по нему не ходят
            });
        });
        return best;
    }
    function create(gltf, root, opts = {}) {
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
        // цевьё слито с ружьём: отделяем его треугольники в свой меш, чтобы передёргивать
        let gun = null;
        root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) gun = o; });
        const forend = !opts.rifle && gun && splitForend(gun);
        let running = false, looking = false, reloading = 0;
        const find = (re) => { let b = null; root.traverse((o) => { if (re.test(o.name)) b = o; }); return b; };
        const feet = ['Left', 'Right'].map((side) => ({ up: find(new RegExp(side + 'UpLeg$')), low: find(new RegExp(side + 'Leg$')), foot: find(new RegExp(side + 'Foot$')), plant: null, step: 1 }));
        // кости, которые правим поверх анимации: перед каждым кадром возвращаем им значения клипа
        const armR = find(/RightArm$/), handR = find(/RightHand$/), left = { up: find(/LeftArm$/), low: find(/LeftForeArm$/), foot: find(/LeftHand$/) };
        const headBone = find(/Head$/), hipsRest = hipsBone.position.clone();
        const touched = [spine, headBone, hipsBone, armR, left.up, left.low, left.foot, ...feet.flatMap((f) => [f.up, f.low, f.foot])].map((b) => ({ b, q: b.quaternion.clone() }));
        const turnBone = (bone, delta) => {   // повернуть кость в мировых координатах
            const world = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(delta);
            bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
            bone.updateWorldMatrix(false, true);
        };
        const at = (o) => o.getWorldPosition(new THREE.Vector3());
        // В исходном GLB дробовик был дочерним узлом Weapon с неверным
        // локальным трансформом и оказывался далеко от кистей. Перепривязываем
        // его к RightHand и каждый кадр ориентируем по направлению к LeftHand.
        let gunAttached = false;
        const gunRight = new THREE.Vector3(), gunLeft = new THREE.Vector3();
        const gunDirection = new THREE.Vector3(), gunUp = new THREE.Vector3(), gunSide = new THREE.Vector3();
        const gunWorld = new THREE.Matrix4(), gunWorldQ = new THREE.Quaternion();
        const gunParentQ = new THREE.Quaternion(), gunGrip = new THREE.Vector3(0, 0.05, 0.1);
        function alignGun() {
            if (!gun || !handR || !left.foot) return;
            if (!gunAttached) {
                gun.parent?.remove(gun);
                handR.add(gun);
                gun.scale.setScalar(100);
                gunAttached = true;
            }
            root.updateWorldMatrix(true, true);
            handR.getWorldPosition(gunRight);
            left.foot.getWorldPosition(gunLeft);
            gunDirection.copy(gunLeft).sub(gunRight);
            if (gunDirection.lengthSq() < 1e-6) return;
            gunDirection.normalize();
            gunUp.set(0, 1, 0).addScaledVector(gunDirection, -gunDirection.y).normalize();
            gunSide.crossVectors(gunUp, gunDirection).normalize();
            gunUp.crossVectors(gunDirection, gunSide).normalize();
            gunWorld.makeBasis(gunSide, gunUp, gunDirection);
            gunWorldQ.setFromRotationMatrix(gunWorld);
            gunParentQ.copy(handR.getWorldQuaternion(new THREE.Quaternion())).invert();
            gun.quaternion.copy(gunParentQ.multiply(gunWorldQ));
            const grip = gunGrip.clone().applyQuaternion(gunWorldQ);
            gun.position.copy(handR.worldToLocal(gunRight.clone().sub(grip)));
        }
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
        let last = null, legsYaw = 0, rel = 0;
        function steerLegs(dt, moving) {
            root.updateWorldMatrix(true, false);
            const p = at(root);
            if (last && moving && dt > 0) {
                const dx = p.x - last.x, dz = p.z - last.z;
                if (Math.hypot(dx, dz) / dt > 0.25) rel = wrap(Math.atan2(dx, dz) - bodyYaw());
            }
            last = p;
            const goal = moving ? rel : 0;
            legsYaw = wrap(legsYaw + wrap(goal - legsYaw) * (1 - Math.exp(-dt * 11)));
        }
        function twist() {
            if (Math.abs(legsYaw) < 0.001) return;
            hipsBone.updateWorldMatrix(true, true);
            turnBone(hipsBone, new THREE.Quaternion().setFromAxisAngle(UP, legsYaw));
            turnBone(spine, new THREE.Quaternion().setFromAxisAngle(UP, -legsYaw));
        }
        let swayPhase = 0, swayAmount = 0;
        function aimRunSway(dt, moving, aiming) {
            const active = moving && running && aiming;
            const target = active ? 1 : 0;
            swayAmount += (target - swayAmount) * (1 - Math.exp(-dt * 10));
            if (active) swayPhase += dt * 10.5;
            if (swayAmount < 0.001) return;
            const yaw = bodyYaw();
            const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
            const ahead = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
            const q = (axis, angle) => new THREE.Quaternion().setFromAxisAngle(axis, angle);
            const roll = Math.sin(swayPhase) * 0.055 * swayAmount;
            const pitch = Math.cos(swayPhase * 2) * 0.028 * swayAmount;
            const yawSway = Math.sin(swayPhase + Math.PI / 2) * 0.035 * swayAmount;
            turnBone(spine, q(ahead, roll).premultiply(q(side, pitch)).premultiply(q(UP, yawSway)));
            turnBone(headBone, q(ahead, -roll * 0.35).premultiply(q(UP, -yawSway * 0.45)));
        }
        // отдача и перезарядка: вскинуть ружьё, отвести цевьё левой рукой назад и вернуть
        let since = 9;
        const ramp = (t, a, b) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
        function reload(dt) {
            since += dt;
            if (forend) forend.position.z = 0;
            if (since > 1.45) return;
            const kick = ramp(since, 0, 0.04) * (1 - ramp(since, 0.06, 0.3)) * (opts.rifle ? 0.3 : 1);
            if (opts.rifle && since > 0.35) return;
            const raise = opts.rifle ? 0 : ramp(since, 0.6, 0.8) * (1 - ramp(since, 1.18, 1.42));
            const pump = ramp(since, 0.82, 0.94) * (1 - ramp(since, 1.0, 1.14));
            root.updateWorldMatrix(true, true);
            const yaw = bodyYaw(), side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), ahead = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
            const q = (axis, angle) => new THREE.Quaternion().setFromAxisAngle(axis, angle);
            // где левая кисть держится за ружьё, пока его не сдвинули
            const grip = gun && gun.worldToLocal(at(left.foot)), rot = left.foot.getWorldQuaternion(new THREE.Quaternion());
            const before = gun && gun.getWorldQuaternion(new THREE.Quaternion());
            turnBone(spine, q(side, -0.22 * kick));
            turnBone(armR, q(side, -0.42 * kick - 0.5 * raise));   // ствол вверх
            turnBone(armR, q(ahead, -0.18 * raise));
            if (!gun) return;
            if (forend) forend.position.z = -0.075 * pump;
            root.updateWorldMatrix(true, true);
            rot.premultiply(gun.getWorldQuaternion(new THREE.Quaternion()).multiply(before.invert()));
            grip.z -= 0.075 * pump;
            legIK(left, gun.localToWorld(grip), rot);
        }
        const play = (slot, action, once) => {
            if (cur[slot] === action) return;
            if (instant) {   // в момент выстрела поза прицеливания нужна сразу
                if (cur[slot]) cur[slot].stop();
                action.reset().setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity).play();
                action.clampWhenFinished = !!once; cur[slot] = action; return;
            }
            action.reset().setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity).fadeIn(0.15).play();
            action.clampWhenFinished = !!once;
            if (cur[slot]) cur[slot].fadeOut(0.15);
            cur[slot] = action;
        };
        let instant = false;
        let shot = 0, hold = 0, stop = 0, wasAimWalk = false;
        // ранение: рывок корпуса и головы поверх любой позы, руки остаются на дробовике
        const flinch = {};
        ['Hit_Stand', 'Hit_Walk'].forEach((name) => {
            const clip = gltf.animations.find((a) => a.name === name);
            if (!clip) return;
            const part = new THREE.AnimationClip(name + '_add', clip.duration, clip.tracks.filter((t) => /(Spine|Spine1|Spine2|Neck|Head)\.quaternion$/.test(t.name)).map((t) => t.clone()));
            flinch[name] = mixer.clipAction(THREE.AnimationUtils.makeClipAdditive(part));
            flinch[name].setLoop(THREE.LoopOnce, 1);
        });
        let dead = false;
        // back: назад(+)/вперёд(-), twist: разворот плеч, roll: крен, head/tilt: голова, dip: присед
        const HITS = [
            { back: 0.38, twist: 0, roll: 0, head: 0.3, tilt: 0, dip: 0.07, time: 0.55 },       // в грудь
            { back: 0.12, twist: 0.55, roll: -0.14, head: 0.1, tilt: 0.2, dip: 0.04, time: 0.6 },    // в левое плечо
            { back: 0.12, twist: -0.55, roll: 0.14, head: 0.1, tilt: -0.2, dip: 0.04, time: 0.6 },   // в правое плечо
            { back: -0.5, twist: 0, roll: 0.06, head: -0.3, tilt: 0, dip: 0.22, time: 0.85 },        // в живот
            { back: 0.14, twist: 0.12, roll: 0, head: 0.75, tilt: 0.35, dip: 0.02, time: 0.5 },      // в голову
        ];
        let proc = null, procT = 0, lastHit = -1;
        function hurt(yaw) {
            if (dead) return;
            if (Number.isFinite(yaw)) {   // пуля: удар по направлению полёта с отдачей и раскачиванием
                Object.values(flinch).forEach((a) => a.stop());
                proc = { impact: true, dir: yaw, time: 0.9, twist: Math.random() < 0.5 ? -0.35 : 0.35 }; procT = 0;
                return;
            }
            // пять своих реакций и клип из Mixamo, без повторов подряд
            let n;
            do { n = Math.floor(Math.random() * 6); } while (n === lastHit);
            lastHit = n;
            const action = flinch[walking ? 'Hit_Walk' : 'Hit_Stand'];
            if (n === 5 && action) { action.reset().play(); proc = null; } else { proc = HITS[n % 5]; procT = 0; }
        }
        const envelope = () => { const x = procT / proc.time;
            if (proc.impact) return x < 0.08 ? x / 0.08 : Math.exp(-4.2 * (x - 0.08)) * Math.cos(8.5 * (x - 0.08)) * (1 - x * x);
            return x < 0.14 ? Math.sin((x / 0.14) * Math.PI / 2) : Math.pow(1 - (x - 0.14) / 0.86, 2); };
        function bendBody() {
            const k = envelope(), yaw = bodyYaw();
            const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), ahead = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
            const q = (axis, angle) => new THREE.Quaternion().setFromAxisAngle(axis, angle * k);
            root.updateWorldMatrix(true, true);
            if (proc.impact) {
                const axis = new THREE.Vector3(Math.cos(proc.dir), 0, -Math.sin(proc.dir));   // наклон в сторону полёта пули
                turnBone(spine, q(axis, 0.62).premultiply(q(UP, proc.twist)));
                turnBone(headBone, q(axis, 0.5));
                return;
            }
            turnBone(spine, q(side, -proc.back).premultiply(q(UP, proc.twist)).premultiply(q(ahead, proc.roll)));
            turnBone(headBone, q(side, -proc.head).premultiply(q(ahead, proc.tilt)));
        }
        function buckle() {   // колени подгибаются, стопы остаются на месте
            const k = envelope();
            root.updateWorldMatrix(true, true);
            const keep = feet.map((f) => ({ p: at(f.foot), r: f.foot.getWorldQuaternion(new THREE.Quaternion()) }));
            const p = at(hipsBone);
            if (proc.impact) { p.x += Math.sin(proc.dir) * 0.26 * k; p.z += Math.cos(proc.dir) * 0.26 * k; p.y -= 0.12 * Math.abs(k); }
            else p.y -= proc.dip * k;
            hipsBone.position.copy(hipsBone.parent.worldToLocal(p));
            hipsBone.updateWorldMatrix(false, true);
            feet.forEach((f, i) => legIK(f, keep[i].p, keep[i].r));
        }
        const body = { root, parts: PARTS.map(([a, b, r]) => [find(new RegExp(a + '$')), find(new RegExp(b + '$')), r]).filter(([a, b]) => a && b) };
        function stepOnBodies(dt) {
            if (!bodies.size && !feet[0].h && !feet[1].h) return;
            root.updateWorldMatrix(true, true);
            const marks = feet.map((f) => {
                const p = at(f.foot), goal = ground(p.x, p.z);
                f.h = (f.h || 0) + (goal - (f.h || 0)) * Math.min(1, dt * 14);
                if (f.h < 0.005) f.h = 0;
                return { p, r: f.foot.getWorldQuaternion(new THREE.Quaternion()) };
            });
            const lift = Math.max(feet[0].h, feet[1].h) * 0.7;
            if (!lift) return;
            const hips = at(hipsBone); hips.y += lift;
            hipsBone.position.copy(hipsBone.parent.worldToLocal(hips));
            hipsBone.updateWorldMatrix(false, true);
            feet.forEach((f, i) => { marks[i].p.y += f.h; legIK(f, marks[i].p, marks[i].r); });
        }
        function die(name) {
            if (dead || !legs[name]) return;
            dead = true; bodies.add(body); proc = null; since = 9; shot = hold = stop = 0; legsYaw = rel = 0; last = null;
            if (forend) forend.position.z = 0;
            Object.values(flinch).forEach((a) => a.stop());
            feet.forEach((f) => { f.plant = null; f.step = 1; });
            play('legs', legs[name], true); play('top', top[name], true);
        }
        function revive() { if (!dead) return; dead = false; bodies.delete(body); mixer.stopAllAction(); delete cur.legs; delete cur.top; update(0, false, false); }
        let walking = false;
        function update(dt, moving, aiming) {
            walking = moving;
            if (dead) {
                touched.forEach((x) => x.b.quaternion.copy(x.q));
                hipsBone.position.copy(hipsRest);
                mixer.update(dt);
                touched.forEach((x) => x.q.copy(x.b.quaternion));
                hipsRest.copy(hipsBone.position);
                return;
            }
            shot = Math.max(0, shot - dt); hold = Math.max(0, hold - dt); stop = Math.max(0, stop - dt);
            const aim = aiming || hold > 0 || shot > 0;
            if (wasAimWalk && !moving && aim) stop = 0.9;   // остановка из прицельной ходьбы
            if (moving || !aim) stop = 0;
            wasAimWalk = moving && aim;
            reloading = Math.max(0, reloading - dt);
            const legName = moving ? (running ? 'Rifle_Run' : 'Walk_With_Rifle') : looking && !aim ? 'Look' : stop ? 'Stop_Walking' : aim ? 'Rifle_Aiming_Idle' : 'Rifle_Idle';
            const topName = reloading ? 'Reload' : looking && !aim && !moving ? 'Look' : aim ? 'Rifle_Aiming_Idle' : moving && running ? 'Rifle_Run' : stop ? 'Stop_Walking' : moving ? 'Walk_With_Rifle' : 'Rifle_Idle';
            const startStop = stop > 0 && cur.legs !== legs.Stop_Walking;
            play('legs', legs[legName], legName === 'Stop_Walking');
            play('top', top[topName], topName === 'Shot_Recoil' || topName === 'Stop_Walking' || topName === 'Reload');
            if (startStop) { legs.Stop_Walking.time = 1.8; top.Stop_Walking.time = 1.8; }
            steerLegs(dt, moving);
            legs.Walk_With_Rifle.timeScale = 1.8; top.Walk_With_Rifle.timeScale = 1.8;   // темп шагов под скорость игрока
            legs.Rifle_Run.timeScale = 1.0; top.Rifle_Run.timeScale = 1.0;
            touched.forEach((x) => x.b.quaternion.copy(x.q));
                hipsBone.position.copy(hipsRest);
            mixer.update(dt);
            touched.forEach((x) => x.q.copy(x.b.quaternion));
                hipsRest.copy(hipsBone.position);
            // корпус целится прямо, даже когда бёдра крутятся от шага
            if ((aim || reloading) && ref[topName]) spine.quaternion.premultiply(hipsBone.quaternion.clone().invert().multiply(ref[topName]));
            twist();
            aimRunSway(dt, moving, aim);
            alignGun();
            if (proc && (procT += dt) >= proc.time) proc = null;
            if (proc) bendBody();
            plantFeet(dt, !moving && !stop);
            if (proc && !moving) buckle();
            stepOnBodies(dt);
            reload(dt);
        }
        function shoot() {
            shot = 0.7; hold = 2.0; stop = 0; since = 0;
            if (dead) return;
            instant = true; mixer.stopAllAction(); delete cur.legs; delete cur.top;
            update(0, walking, true);   // ствол поднят до вспышки
            instant = false;
        }
        update(0, false, false);
        const muzzle = () => {
            if (opts.rifle) { root.updateWorldMatrix(true, true); const w = find(/Weapon$/); if (!w) return null; const h = find(/RightHand$/), l = find(/LeftHand$/); const a = at(h), d = at(l).sub(a).normalize(); return a.addScaledVector(d, 0.85); }
            return gun ? (root.updateWorldMatrix(true, true), gun.localToWorld(new THREE.Vector3(0, 0.083, 0.565))) : null;
        };
        const setRun = (v) => { running = v; }, setLook = (v) => { looking = v; };
        const gunReload = () => { reloading = 2.8; };
        return { update, shoot, hurt, die, revive, muzzle, setRun, setLook, gunReload };
    }

    // джойстик атаки: потянул - целишься, отпустил - выстрел; короткий тап - выстрел по камере
    // onFire(dir), где dir = {x, z} от -1 до 1 или null
    function fireStick(parent, onFire) {
        const state = { active: false, aiming: false, x: 0, z: 0 };
        const style = document.createElement('style');
        style.textContent = '#joy-fire{position:absolute;right:calc(13px + env(safe-area-inset-right));bottom:calc(13px + env(safe-area-inset-bottom));width:150px;height:150px;border-radius:50%;border:3px ridge #c60;background:rgba(60,20,0,.4);display:none;align-items:center;justify-content:center;touch-action:none;z-index:6}#joy-fire i{width:60px;height:60px;border-radius:50%;background:rgba(255,140,40,.75);pointer-events:none;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:28px}@media (pointer:coarse){#joy-fire{display:flex}#g-shoot{display:none!important}}';
        document.head.append(style);
        const el = document.createElement('div'); el.id = 'joy-fire';
        const knob = document.createElement('i'); knob.innerHTML = '<svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="7"/><path d="M12 1v6M12 17v6M1 12h6M17 12h6"/></svg>'; el.append(knob); parent.append(el);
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
    const splits = new WeakMap();
    function splitForend(gun) {
        const source = gun.geometry, index = source.index;
        if (!index) return null;
        if (!splits.has(source)) {
            const p = source.attributes.position, body = [], grip = [];
            for (let i = 0; i < index.count; i += 3) {
                const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
                const y = (p.getY(ids[0]) + p.getY(ids[1]) + p.getY(ids[2])) / 3, z = (p.getZ(ids[0]) + p.getZ(ids[1]) + p.getZ(ids[2])) / 3;
                (z > 0.262 && z < 0.456 && y > 0.026 && y < 0.074 ? grip : body).push(...ids);
            }
            const part = (list) => { const g = new THREE.BufferGeometry(); Object.entries(source.attributes).forEach(([n, a]) => g.setAttribute(n, a)); g.setIndex(list); return g; };
            splits.set(source, [part(body), part(grip)]);
        }
        const [body, grip] = splits.get(source);
        gun.geometry = body;
        const forend = new THREE.Mesh(grip, gun.material);
        // трубка магазина, чтобы под отведённым цевьём не было дыры
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 10), new THREE.MeshLambertMaterial({ color: 0x151515 }));
        tube.rotation.x = Math.PI / 2; tube.position.set(0, 0.056, 0.36);
        forend.frustumCulled = tube.frustumCulled = false;
        gun.add(forend, tube);
        return forend;
    }
    // точки по поверхности модели с цветами её текстур
    function sample(root, GRAINS) {
        root.updateMatrixWorld(true);
        const cache = new Map(), tris = [];
        let area = 0;
        const pixels = (img) => {
            if (!cache.has(img)) {
                const c = document.createElement('canvas'); c.width = c.height = 512;
                const g = c.getContext('2d'); g.drawImage(img, 0, 0, 512, 512);
                cache.set(img, g.getImageData(0, 0, 512, 512).data);
            }
            return cache.get(img);
        };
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
        if (!area) return null;
        const pos = new Float32Array(GRAINS * 3), col = new Float32Array(GRAINS * 3);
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
                const mix = (get) => { const x = ids.reduce((a, id, k) => a + get(id) * w[k], 0); return Math.floor((x - Math.floor(x)) * 511); };
                const p = (mix((id) => uv.getY(id)) * 512 + mix((id) => uv.getX(id))) * 4;
                c = [data[p] / 255, data[p + 1] / 255, data[p + 2] / 255];
            }
            col.set(c, i * 3);   // песок темнее, под ночное освещение
        }
        return { pos, col };
    }
    function cloudFrom(scene, pos, col) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        const cloud = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.045, vertexColors: true }));
        cloud.frustumCulled = false; scene.add(cloud);
        return cloud;
    }
    const drop = (scene, cloud) => { scene.remove(cloud); cloud.geometry.dispose(); cloud.material.dispose(); };
    const LIT = 0.55, DARK = 0.15;   // яркость крупинок: как у модели -> тёмный песок
    const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
    function fade(root, v) {   // прозрачность всей модели
        root.traverse((o) => {
            if (!o.isMesh) return;
            [].concat(o.material).forEach((m) => {
                if (m.transparent !== v < 1) { m.transparent = v < 1; m.needsUpdate = true; }
                m.opacity = v;
            });
        });
    }
    // уход: песок осыпается и проваливается под землю
    function crumble(scene, root, remove) {
        const data = sample(root, 12000);
        if (!data) return;
        const { pos, col } = data, n = pos.length / 3, floor = root.position.y;
        const wait = new Float32Array(n), vel = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
            wait[i] = Math.max(0, pos[i * 3 + 1] - floor) / 2.8 * 0.8 + Math.random() * 0.2;
            vel[i * 3] = (Math.random() - 0.5) * 0.6; vel[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
        }
        const base = col.slice();
        for (let i = 0; i < n * 3; i++) col[i] = base[i] * LIT;
        const cloud = cloudFrom(scene, pos, col), start = performance.now();
        cloud.material.transparent = true; cloud.material.opacity = 0;
        let gone = false;
        let last = start;
        const tick = (now) => {
            const t = (now - start) / 1000, dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
            last = now;
            for (let i = 0; i < n; i++) {
                const k = i * 3;
                const f = LIT + (DARK - LIT) * smooth((t - wait[i] * 0.6) / 0.7);
                col[k] = base[k] * f; col[k + 1] = base[k + 1] * f; col[k + 2] = base[k + 2] * f;
                if (t < wait[i] || pos[k + 1] < floor - 2) continue;
                vel[k + 1] -= 7 * dt;
                pos[k] += vel[k] * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += vel[k + 2] * dt;
            }
            cloud.geometry.attributes.position.needsUpdate = true;
            cloud.geometry.attributes.color.needsUpdate = true;
            // модель растворяется, пока проступают крупинки
            cloud.material.opacity = smooth(t / 0.25);
            if (!gone) {
                fade(root, 1 - smooth(t / 0.45));
                if (t >= 0.45) { gone = true; if (remove) scene.remove(root); else root.visible = false; fade(root, 1); }
            }
            if (t < 2.3) requestAnimationFrame(tick); else drop(scene, cloud);
        };
        requestAnimationFrame(tick);
    }
    // появление: песок поднимается из-под земли и складывается в игрока
    function assemble(scene, root) {
        const data = sample(root, 12000);
        if (!data) return;
        const end = data.pos, pos = end.slice(), n = pos.length / 3, floor = root.position.y, origin = root.position.clone();
        const from = new Float32Array(n * 3), wait = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            from.set([end[i * 3] + (Math.random() - 0.5) * 1.4, floor - 0.2 - Math.random() * 1.2, end[i * 3 + 2] + (Math.random() - 0.5) * 1.4], i * 3);
            wait[i] = Math.max(0, end[i * 3 + 1] - floor) / 2.8 * 0.9 + Math.random() * 0.2;
        }
        pos.set(from);
        root.visible = false;
        const base = data.col.slice(), col = data.col;
        for (let i = 0; i < n * 3; i++) col[i] = base[i] * DARK;
        const cloud = cloudFrom(scene, pos, col), start = performance.now();
        cloud.material.transparent = true;
        const tick = (now) => {
            const t = (now - start) / 1000;
            for (let i = 0; i < n * 3; i++) {
                const p = Math.min(1, Math.max(0, (t - wait[(i / 3) | 0]) / 0.8));
                pos[i] = from[i] + (end[i] - from[i]) * (1 - (1 - p) * (1 - p));
                col[i] = base[i] * (DARK + (LIT - DARK) * smooth((p - 0.4) / 0.6));
            }
            cloud.geometry.attributes.position.needsUpdate = true;
            cloud.geometry.attributes.color.needsUpdate = true;
            cloud.position.copy(root.position).sub(origin);   // если игрок уже идёт
            const show = smooth((t - 1.6) / 0.5);
            if (show > 0) { root.visible = true; fade(root, show); }
            cloud.material.opacity = 1 - smooth((t - 1.8) / 0.4);
            if (t < 2.2) requestAnimationFrame(tick); else { root.visible = true; fade(root, 1); drop(scene, cloud); }
        };
        requestAnimationFrame(tick);
    }
    // выстрел: вспышка у дула, дробь, дым и пыль в точке попадания
    let puffTex = null, lamp = null;
    function puffTexture() {
        if (puffTex) return puffTex;
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = r; g.fillRect(0, 0, 64, 64);
        return (puffTex = new THREE.CanvasTexture(c));
    }
    function animate(life, step, done) {
        const start = performance.now();
        const tick = (now) => { const t = Math.max(0, (now - start) / 1000); if (t < life) { step(t); requestAnimationFrame(tick); } else done(); };
        requestAnimationFrame(tick);
    }
    function puff(scene, at, color, size, grow, life, velocity, additive) {
        const mat = new THREE.SpriteMaterial({ map: puffTexture(), color, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
        const sp = new THREE.Sprite(mat); sp.position.copy(at); sp.scale.setScalar(size); scene.add(sp);
        mat.rotation = Math.random() * 6.28;
        animate(life, (t) => {
            const k = t / life, slow = (1 - Math.exp(-4 * t)) / 4;   // дым быстро вылетает и тормозит
            sp.position.copy(at).addScaledVector(velocity, slow); sp.position.y += 0.35 * t * (additive ? 0 : 1);
            sp.scale.setScalar(size + grow * Math.sqrt(k)); mat.opacity = (additive ? 1 : 0.6) * (1 - k);
        }, () => { scene.remove(sp); mat.dispose(); });
    }
    function shotFx(scene, from, to, hit) {
        const dir = to.clone().sub(from).normalize(), length = from.distanceTo(to);
        const jitter = (s) => new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
        // вспышка: ядро, язык пламени и искры
        puff(scene, from, 0xfff1c0, 0.55, 0.5, 0.09, jitter(0), true);
        puff(scene, from.clone().addScaledVector(dir, 0.3), 0xff8a20, 0.45, 0.6, 0.11, dir.clone().multiplyScalar(5), true);
        for (let i = 0; i < 9; i++) puff(scene, from, 0xffb040, 0.09, 0, 0.14 + Math.random() * 0.12, dir.clone().multiplyScalar(16 + Math.random() * 14).add(jitter(14)), true);
        for (let i = 0; i < 10; i++) puff(scene, from.clone().addScaledVector(dir, Math.random() * 0.3), 0x8f8a84, 0.15, 0.6 + Math.random() * 0.7, 0.7 + Math.random() * 0.8, dir.clone().multiplyScalar(2 + Math.random() * 7).add(jitter(2)), false);
        // свет вспышки: одна лампа на сцену, чтобы не пересобирать шейдеры
        if (!lamp || lamp.parent !== scene) { lamp = new THREE.PointLight(0xffa040, 0, 9); scene.add(lamp); }
        lamp.position.copy(from);
        animate(0.12, (t) => { lamp.intensity = 2.5 * (1 - t / 0.12); }, () => { lamp.intensity = 0; });
        // дробь: короткие светящиеся росчерки с разбросом
        for (let i = 0; i < 7; i++) {
            const end = to.clone().add(jitter(i ? length * 0.07 : 0)), path = end.clone().sub(from), d = path.length();
            path.normalize();
            const geo = new THREE.BufferGeometry().setFromPoints([from, from]);
            const mat = new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
            const line = new THREE.Line(geo, mat); line.frustumCulled = false; scene.add(line);
            const speed = 80 + Math.random() * 25, p = geo.attributes.position;
            animate((d + 1.6) / speed, (t) => {
                const head = Math.min(d, t * speed), tail = Math.max(0, Math.min(d, t * speed - 1.6));
                p.setXYZ(0, from.x + path.x * tail, from.y + path.y * tail, from.z + path.z * tail);
                p.setXYZ(1, from.x + path.x * head, from.y + path.y * head, from.z + path.z * head);
                p.needsUpdate = true;
            }, () => { scene.remove(line); geo.dispose(); mat.dispose(); });
        }
        if (hit) setTimeout(() => {
            for (let i = 0; i < 7; i++) puff(scene, to, i < 3 ? 0xffc060 : 0x5a1010, 0.2, 0.7, 0.25 + Math.random() * 0.35, jitter(7), i < 3);
        }, length / 92 * 1000);
    }
    // кровь от пули: облачко, капли по ходу выстрела и пятна на земле
    let dotTex = null;
    function blood(scene, at, yaw) {
        if (!dotTex) {
            const c = document.createElement('canvas'); c.width = c.height = 32;
            const g = c.getContext('2d'); g.fillStyle = '#fff'; g.beginPath(); g.arc(16, 16, 14, 0, 7); g.fill();
            dotTex = new THREE.CanvasTexture(c);
        }
        const dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), N = 70;
        const pos = new Float32Array(N * 3), vel = [], landed = new Uint8Array(N), stains = [];
        for (let i = 0; i < N; i++) {
            pos.set([at.x, at.y, at.z], i * 3);
            const forward = i < 50 ? 1.5 + Math.random() * 5 : -(0.5 + Math.random() * 2);   // выход пули и брызги назад
            vel.push(new THREE.Vector3((Math.random() - 0.5) * 2.4, Math.random() * 3 - 0.6, (Math.random() - 0.5) * 2.4).addScaledVector(dir, forward));
        }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const mat = new THREE.PointsMaterial({ color: 0x8a0303, size: 0.085, map: dotTex, alphaTest: 0.5, transparent: true });
        const drops = new THREE.Points(geo, mat); drops.frustumCulled = false; scene.add(drops);
        for (let i = 0; i < 6; i++) puff(scene, at, 0x6e0202, 0.14, 0.5 + Math.random() * 0.4, 0.22 + Math.random() * 0.25, dir.clone().multiplyScalar(1 + Math.random() * 3), false);
        let last = 0;
        animate(7, (t) => {
            const dt = Math.min(0.033, t - last); last = t;
            for (let i = 0; i < N; i++) {
                if (landed[i]) continue;
                vel[i].y -= 9.8 * dt;
                pos[i * 3] += vel[i].x * dt; pos[i * 3 + 1] += vel[i].y * dt; pos[i * 3 + 2] += vel[i].z * dt;
                if (pos[i * 3 + 1] > 0.03) continue;
                landed[i] = 1; pos[i * 3 + 1] = -1;
                if (i % 3) continue;
                const stain = new THREE.Mesh(new THREE.CircleGeometry(0.05 + Math.random() * 0.11, 9), new THREE.MeshBasicMaterial({ color: 0x4a0101, transparent: true, opacity: 0.85, depthWrite: false }));
                stain.rotation.x = -Math.PI / 2; stain.rotation.z = Math.atan2(vel[i].z, vel[i].x);
                stain.scale.x = 1.6; stain.position.set(pos[i * 3], 0.025 + Math.random() * 0.004, pos[i * 3 + 2]);
                scene.add(stain); stains.push(stain);
            }
            geo.attributes.position.needsUpdate = true;
            stains.forEach((m) => { m.material.opacity = 0.85 * Math.min(1, (7 - t) / 2); });
        }, () => { scene.remove(drops); geo.dispose(); mat.dispose(); stains.forEach((m) => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }); });
    }
    // плавное движение чужих игроков: показываем с задержкой 200 мс между принятыми точками
    function follow(o, now, dt) {
        const b = o.buf, at = now - 200, p = o.m.position;
        while (b.length > 2 && b[1].t <= at) b.shift();
        const a = b[0], c = b[1] || a, k = c.t > a.t ? Math.min(1, Math.max(0, (at - a.t) / (c.t - a.t))) : 1;
        const dx = a.x + (c.x - a.x) * k - p.x, dz = a.z + (c.z - a.z) * k - p.z, d = Math.hypot(dx, dz);
        // после зависания догоняет бегом, а не телепортируется (кроме очень больших разрывов)
        const step = d > 25 ? d : Math.min(d, 8.5 * dt), s = d > 1e-4 ? step / d : 0;
        p.x += dx * s; p.z += dz * s;
        o.speed = (o.speed || 0) + (step / Math.max(dt, 0.001) - (o.speed || 0)) * Math.min(1, dt * 8);
        return (o.moving = o.speed > (o.moving ? 0.5 : 1.3));
    }
    return { create, fireStick, crumble, assemble, follow, shotFx, blood, ground };
})();
