import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ViewHullGeometry } from './ViewHullGeometry.js';
import { drawHousing } from '../examples/housing.js';
import { drawFigure } from '../examples/figure.js';

const SIZE = 256;
// Phones get fewer voxels: same shape, a quarter of the triangles, and it still builds in one frame.
const isMobile = matchMedia('(pointer: coarse)').matches || innerWidth < 820;
const cvs = { front: document.getElementById('cv-front'), side: document.getElementById('cv-side'), top: document.getElementById('cv-top') };


const presets = { housing: drawHousing, figure: drawFigure };
let preset = 'figure';
new URLSearchParams(location.search).get('view') === 'housing' && (preset = 'housing');
presets[preset](cvs, SIZE);

for (const btn of document.querySelectorAll('[data-preset]')) {
	btn.addEventListener('click', () => {
		preset = btn.dataset.preset;
		presets[preset](cvs, SIZE);
		for (const b of document.querySelectorAll('[data-preset]')) b.classList.toggle('on', b.dataset.preset === preset);
		queue();
	});
}

// --- three.js scene -------------------------------------------------------
const host = document.getElementById('view3d');
let renderer;
try {
	renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (err) {
	host.innerHTML = '<div style="padding:24px;color:#8ba0ba">This browser has no WebGL, so the 3D preview stays empty. The silhouettes on the left still work.</div>';
	throw err;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.5 : 2));
renderer.setSize(host.clientWidth, host.clientHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e13);
const camera = new THREE.PerspectiveCamera(38, host.clientWidth / host.clientHeight, 0.05, 100);
camera.position.set(2.1, 1.5, 2.4);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0, 0);

scene.add(new THREE.HemisphereLight(0xbcd4ff, 0x141a24, 1.1));
const key = new THREE.DirectionalLight(0xffffff, 2.0);
key.position.set(3, 5, 4);
scene.add(key);
const rim = new THREE.DirectionalLight(0x6fa8ff, 1.2);
rim.position.set(-4, -1, -3);
scene.add(rim);

const grid = new THREE.GridHelper(4, 20, 0x1d2836, 0x141c27);
grid.position.y = -1.05;
scene.add(grid);

const material = new THREE.MeshStandardMaterial({ color: 0x8fa6c4, metalness: 0.85, roughness: 0.32, flatShading: false, side: THREE.DoubleSide });
let mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
scene.add(mesh);

document.getElementById('res').value = isMobile ? 64 : 96;
document.getElementById('o-res').value = String(isMobile ? 64 : 96);
const state = { resolution: isMobile ? 64 : 96, smooth: 2, threshold: 0.5, shell: 0 };
const clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
renderer.localClippingEnabled = true;
material.clippingPlanes = [];
let latest = null;

function rebuild() {
	const t0 = performance.now();
	const geo = new ViewHullGeometry(cvs, { resolution: state.resolution, smooth: state.smooth, threshold: state.threshold, size: 1.9, shell: state.shell });
	const ms = Math.round(performance.now() - t0);
	mesh.geometry.dispose();
	mesh.geometry = geo;
	latest = geo;
	const u = geo.userData;
	document.getElementById('stats').textContent = u.triangles
		? `${u.triangles.toLocaleString()} tris · ${u.vertices.toLocaleString()} verts · ${u.width.toFixed(2)}×${u.height.toFixed(2)}×${u.depth.toFixed(2)} · ${ms} ms`
		: 'empty result — the three silhouettes do not overlap';
}

const busy = document.getElementById('busy');
let timer = 0;
function queue() {
	busy.style.opacity = 1;
	clearTimeout(timer);
	timer = setTimeout(() => { rebuild(); busy.style.opacity = 0; }, 30);
}

for (const [id, keyName, out, fmt] of [['res', 'resolution', 'o-res', v => v], ['smooth', 'smooth', 'o-smooth', v => v], ['wall', 'shell', 'o-wall', v => v.toFixed(2)], ['thr', 'threshold', 'o-thr', v => v.toFixed(2)]]) {
	const el = document.getElementById(id);
	el.addEventListener('input', () => {
		state[keyName] = keyName === 'resolution' || keyName === 'smooth' ? parseInt(el.value, 10) : parseFloat(el.value);
		document.getElementById(out).value = fmt(state[keyName]);
		queue();
	});
}

// Any image works as a view: drop it into the canvas, keeping its aspect inside the square.
for (const input of document.querySelectorAll('.pick input')) {
	input.addEventListener('change', () => {
		const file = input.files && input.files[0];
		if (!file) return;
		const target = input.dataset.target;
		const img = new Image();
		img.onload = () => {
			const ctx = cvs[target].getContext('2d');
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.globalCompositeOperation = 'source-over';
			ctx.clearRect(0, 0, SIZE, SIZE);
			const k = Math.min(SIZE / img.width, SIZE / img.height);
			const w = img.width * k, h = img.height * k;
			ctx.drawImage(img, (SIZE - w) / 2, (SIZE - h) / 2, w, h);
			queue();
		};
		img.src = URL.createObjectURL(file);
	});
}

document.getElementById('rebuild').addEventListener('click', queue);
document.getElementById('cut').addEventListener('change', e => {
	material.clippingPlanes = e.target.checked ? [clipPlane] : [];
	material.side = THREE.DoubleSide;
	material.needsUpdate = true;
});

function stl() {
	if (!latest || !latest.userData.triangles) return;
	const pos = latest.getAttribute('position').array;
	const idx = latest.getIndex().array;
	const out = ['solid hull'];
	for (let i = 0; i < idx.length; i += 3) {
		const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
		const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
		const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
		const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
		const l = Math.hypot(nx, ny, nz) || 1;
		out.push(` facet normal ${nx / l} ${ny / l} ${nz / l}`, '  outer loop');
		for (const p of [a, b, c]) out.push(`   vertex ${pos[p]} ${pos[p + 1]} ${pos[p + 2]}`);
		out.push('  endloop', ' endfacet');
	}
	out.push('endsolid hull');
	const blob = new Blob([out.join('\n')], { type: 'model/stl' });
	const a = document.createElement('a');
	a.href = URL.createObjectURL(blob);
	a.download = 'engine-housing.stl';
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
document.getElementById('stl').addEventListener('click', stl);

new ResizeObserver(() => {
	const w = host.clientWidth, h = host.clientHeight;
	renderer.setSize(w, h);
	camera.aspect = w / h;
	camera.updateProjectionMatrix();
}).observe(host);

renderer.setAnimationLoop(() => {
	controls.update();
	renderer.render(scene, camera);
});

rebuild();
busy.style.opacity = 0;

// Keep the page zoom-proof: pinch and ctrl+wheel are swallowed before OrbitControls sees them.
addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
addEventListener('gesturestart', e => e.preventDefault());
