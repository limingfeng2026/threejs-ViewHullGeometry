/**
 * Silhouettes of a gearbox-style housing, used by the demo and the node check.
 * Everything is drawn in a 256×256 square so the three views share one scale.
 */
export function drawHousing(cvs, SIZE = 256) {
	for (const c of [cvs.front, cvs.side, cvs.top]) {
		const ctx = c.getContext('2d');
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalCompositeOperation = 'source-over';
		ctx.clearRect(0, 0, SIZE, SIZE);
		ctx.fillStyle = '#000';
	}
	const f = cvs.front.getContext('2d');
	roundRect(f, 26, 44, 204, 172, 28);
	circumference(f, 128, 128, 60);
	circumference(f, 128, 128, 44);
	for (const [x, y] of [[58, 76], [198, 76], [58, 180], [198, 180]]) dot(f, x, y, 11);
	cutCircle(f, 128, 128, 40);
	for (const [x, y] of [[58, 76], [198, 76], [58, 180], [198, 180]]) cutCircle(f, x, y, 8);

	const s = cvs.side.getContext('2d');
	roundRect(s, 40, 44, 168, 172, 24);
	for (let i = 0; i < 6; i++) cutRect(s, 40, 66 + i * 24, 26, 12);
	roundRect(s, 206, 104, 26, 48, 8);
	cutCircle(s, 232, 128, 12);

	const t = cvs.top.getContext('2d');
	roundRect(t, 26, 62, 204, 132, 26);
	dot(t, 128, 128, 44);
	for (let i = 0; i < 4; i++) cutRect(t, 26, 78 + i * 22, 22, 11);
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

function cutRect(ctx, x, y, w, h) {
	ctx.globalCompositeOperation = 'destination-out';
	ctx.fillRect(x, y, w, h);
	ctx.globalCompositeOperation = 'source-over';
}

function dot(ctx, cx, cy, r) {
	ctx.beginPath();
	ctx.arc(cx, cy, r, 0, Math.PI * 2);
	ctx.fill();
}

function cutCircle(ctx, cx, cy, r) {
	ctx.globalCompositeOperation = 'destination-out';
	dot(ctx, cx, cy, r);
	ctx.globalCompositeOperation = 'source-over';
}

function circumference(ctx, cx, cy, r) {
	ctx.fillStyle = '#2a3f57';
	dot(ctx, cx, cy, r);
	ctx.fillStyle = '#000';
}