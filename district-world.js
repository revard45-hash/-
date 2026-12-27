// Загрузка плоской карты и переключение детализации гаражей.
const DistrictWorld = (() => {
    let loading = null, map = null, garages = [];
    function load() {
        if (loading) return loading;
        loading = new Promise((resolve, reject) => {
            new THREE.GLTFLoader().load('assets/rostov-garages.glb?v=1', gltf => {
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
