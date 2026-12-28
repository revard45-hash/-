// Загрузка полной карты Ростова и переключение детализации гаражей.
const DistrictWorld = (() => {
    let loading = null, map = null, garages = [];
    const targetFootprint = [
        [-27.64, 23.67], [-21.65, 26.94], [-23.26, 29.9], [-4.33, 40.23], [2.98, 26.83],
        [-0.79, 24.78], [0.37, 22.66], [-20.8, 11.12], [-37.95, 1.77], [-45.42, 15.46],
        [-49.19, 13.4], [-48.06, 11.34], [-69.36, -0.28], [-76.19, 12.26], [-70.07, 15.58],
        [-71.68, 18.53], [-52.73, 28.87], [-49.92, 23.71], [-37.24, 30.62], [-32.11, 21.23]
    ];
    const buildingPlacement = {scale: [80.48, 71.2, 53.8], yaw: -0.23716};
    function contains(x, z) {
        let inside = false;
        for (let i = 0, j = targetFootprint.length - 1; i < targetFootprint.length; j = i++) {
            const a = targetFootprint[i], b = targetFootprint[j];
            if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
        }
        return inside;
    }
    function centroid(polygon) {
        let area = 0, x = 0, z = 0;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
            const a = polygon[j], b = polygon[i], cross = a[0] * b[1] - b[0] * a[1];
            area += cross; x += (a[0] + b[0]) * cross; z += (a[1] + b[1]) * cross;
        }
        return {x: x / (3 * area), z: z / (3 * area)};
    }
    function removeOldBuilding(root) {
        root.updateMatrixWorld(true);
        let removed = 0;
        const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
        root.traverse(object => {
            if (!object.isMesh || !object.geometry?.attributes?.position) return;
            const geometry = object.geometry, position = geometry.attributes.position;
            geometry.computeBoundingBox();
            const bounds = geometry.boundingBox.clone().applyMatrix4(object.matrixWorld);
            if (bounds.max.y < 5 || bounds.max.x < -77 || bounds.min.x > 4 || bounds.max.z < -1 || bounds.min.z > 41) return;
            const index = geometry.index, count = index ? index.count : position.count;
            if (count % 3) return;
            const kept = [];
            for (let i = 0; i < count; i += 3) {
                const ia = index ? index.getX(i) : i;
                const ib = index ? index.getX(i + 1) : i + 1;
                const ic = index ? index.getX(i + 2) : i + 2;
                a.fromBufferAttribute(position, ia).applyMatrix4(object.matrixWorld);
                b.fromBufferAttribute(position, ib).applyMatrix4(object.matrixWorld);
                c.fromBufferAttribute(position, ic).applyMatrix4(object.matrixWorld);
                const centerX = (a.x + b.x + c.x) / 3, centerZ = (a.z + b.z + c.z) / 3;
                if (contains(centerX, centerZ)) { removed++; continue; }
                kept.push(ia, ib, ic);
            }
            if (kept.length === count) return;
            const replacement = geometry.clone();
            replacement.setIndex(kept);
            replacement.computeBoundingBox(); replacement.computeBoundingSphere();
            object.geometry = replacement;
            geometry.dispose();
        });
        console.info(`Заменён старый корпус здания, очищено треугольников: ${removed}`);
    }
    const loadAsset = url => new Promise((resolve, reject) => {
        new THREE.GLTFLoader().load(url, resolve, undefined, reject);
    });
    function load() {
        if (loading) return loading;
        loading = Promise.all([
            loadAsset('assets/rostov-map.glb?v=2'),
            loadAsset('assets/rostov-towers-equal.glb?v=1')
        ]).then(([gltf, buildingGltf]) => {
                map = gltf.scene;
                removeOldBuilding(map);
                const location = centroid(targetFootprint), building = buildingGltf.scene;
                building.name = 'equal-tower-building';
                building.scale.set(...buildingPlacement.scale);
                building.rotation.y = buildingPlacement.yaw;
                building.position.set(location.x, 24.6, location.z);
                map.add(building);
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
                return map;
            }).catch(error => { loading = null; throw error; });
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
