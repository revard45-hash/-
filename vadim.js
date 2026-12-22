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
    return { create, fireStick };
})();
