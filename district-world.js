// Загрузка полной карты Ростова и переключение детализации гаражей.
const DistrictWorld = (() => {
    let loading = null, map = null, garages = [];
    function load() {
        if (loading) return loading;
        loading = new Promise((resolve, reject) => {
            new THREE.GLTFLoader().load('assets/rostov-map.glb?v=1', gltf => {
                map = gltf.scene;
                function extract(name) {
                    const template = map.getObjectByName(name);
                    let geometry = null;
                    if (template) {
                        template.traverse(o => { if (o.isMesh && !geometry) geometry = o.geometry; });
                        template.removeFromParent();
                    }
                    return geometry;
                }
                const medium = extract('garage_lod_template'), far = extract('garage_far_template');
                map.updateMatrixWorld(true);
                garages = [];
                if (medium && far) map.traverse(o => {
                    if (!/^garage_(left|long|short)_/.test(o.name)) return;
                    const center = new THREE.Vector3();
                    o.getWorldPosition(center);
                    o.traverse(m => {
                        if (m.isMesh) garages.push({m, levels: [m.geometry, medium, far], center, level: 0});
                    });
                });
                // Мягкая тень в месте примыкания гаражного комплекса к земле.
                const canvas = document.createElement('canvas');
                canvas.width = 256; canvas.height = 64;
                const ctx = canvas.getContext('2d'), pixels = ctx.createImageData(256, 64);
                for (let y = 0; y < 64; y++) for (let x = 0; x < 256; x++) {
                    const dx = Math.max(0, Math.abs(x - 127.5) - 119);
                    const dy = Math.max(0, Math.abs(y - 31.5) - 24);
                    const a = Math.max(0, 1 - Math.hypot(dx / 9, dy / 8));
                    const i = (y * 256 + x) * 4;
                    pixels.data[i] = 27; pixels.data[i + 1] = 19; pixels.data[i + 2] = 20;
                    pixels.data[i + 3] = Math.round(255 * a * a * (3 - 2 * a));
                }
                ctx.putImageData(pixels, 0, 0);
                const shadow = new THREE.Mesh(new THREE.PlaneGeometry(214, 34),
                    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true,
                        opacity: 0.48, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
                shadow.rotation.x = -Math.PI / 2;
                const contact = new THREE.Group();
                contact.rotation.y = -0.12465;
                contact.position.set(-183.9416, 0.045, 283.9059);
                contact.add(shadow);
                map.add(contact);
                resolve(map);
            }, undefined, error => { loading = null; reject(error); });
        });
        return loading;
    }
    function update(position) {
        for (const g of garages) {
            const d = Math.hypot(position.x-g.center.x, position.z-g.center.z);
            const level = d < (g.level === 0 ? 20 : 16) ? 0 : d < (g.level < 2 ? 55 : 45) ? 1 : 2;
            if (level !== g.level) {
                g.m.geometry = g.levels[level];
                g.level = level;
            }
        }
    }
    return {load, update};
})();
