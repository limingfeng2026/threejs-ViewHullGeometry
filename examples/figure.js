/**
 * Silhouettes of a standing mannequin (T-pose-ish, arms out) for the demo's figure preset.
 * Front / side / top share the 256×256 box and the same height, so the three projections agree.
 */
export function drawFigure(cvs, SIZE = 256) {
	for (const c of [cvs.front, cvs.side, cvs.top]) {
		const ctx = c.getContext('2d');
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalCompositeOperation = 'source-over';
		ctx.clearRect(0, 0, SIZE, SIZE);
		ctx.fillStyle = '#000';
	}

	const f = cvs.front.getContext('2d');
	// Head and neck.
	circle(f, 128, 38, 19);
	rect(f, 120, 54, 16, 12);
	// Shoulders, chest, waist, hips: one tapered slab per band.
	poly(f, [[89, 64], [167, 64], [171, 92], [160, 132], [156, 152], [100, 152], [96, 132], [85, 92]]);
	// Arms, kept clear of the torso so the gap survives the intersection.
	poly(f, [[89, 66], [70, 74], [62, 120], [60, 150], [74, 152], [78, 120], [86, 96]]);
	poly(f, [[167, 66], [186, 74], [194, 120], [196, 150], [182, 152], [178, 120], [170, 96]]);
	// Legs with a gap between them.
	poly(f, [[100, 150], [124, 150], [124, 196], [122, 232], [106, 232], [104, 196]]);
	poly(f, [[132, 150], [156, 150], [152, 196], [150, 232], [134, 232], [132, 196]]);
	rect(f, 104, 230, 18, 8);
	rect(f, 134, 230, 18, 8);

	const s = cvs.side.getContext('2d');
	// Facing +Z, which is the horizontal axis of this view.
	circle(s, 124, 38, 19);
	rect(s, 116, 54, 16, 12);
	// Chest in front, back slightly curved.
	poly(s, [[108, 66], [148, 66], [156, 92], [150, 124], [152, 152], [104, 152], [104, 124], [100, 96]]);
	// Arm hanging across the ribcage.
	poly(s, [[118, 68], [140, 68], [142, 150], [118, 150]]);
	// Legs, knee slightly forward, foot pointing forward.
	poly(s, [[106, 150], [148, 150], [144, 196], [140, 232], [108, 232], [106, 196]]);
	poly(s, [[108, 228], [162, 228], [162, 240], [108, 240]]);

	const t = cvs.top.getContext('2d');
	// Looking down: shoulders and the outstretched arms span the widest, the head sits in the middle.
	poly(t, [[89, 106], [167, 106], [171, 128], [167, 150], [89, 150], [85, 128]]);
	rect(t, 62, 116, 27, 16);
	rect(t, 167, 116, 27, 16);
	circle(t, 128, 128, 19);
	// Legs seen from above: two small pads inside the torso outline.
	roundRect(t, 104, 132, 18, 14, 5);
	roundRect(t, 134, 132, 18, 14, 5);
}

function rect(ctx, x, y, w, h) {
	ctx.fillRect(x, y, w, h);
}

function circle(ctx, cx, cy, r) {
	ctx.beginPath();
	ctx.arc(cx, cy, r, 0, Math.PI * 2);
	ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.arcTo(x + w, y, x + w, y + h, r);
	ctx.arcTo(x + w, y + h, x, y + h, r);
	ctx.arcTo(x, y + h, x, y, r);
	ctx.arcTo(x, y, x + w, y, r);
	ctx.closePath();
	ctx.fill();
}

function poly(ctx, pts) {
	ctx.beginPath();
	ctx.moveTo(pts[0][0], pts[0][1]);
	for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
	ctx.closePath();
	ctx.fill();
}