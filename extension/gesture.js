function swipe(x, y, elapsed, threshold) {
  const ax = Math.abs(x),
    ay = Math.abs(y),
    d = Math.max(ax, ay);
  if (d < Math.max(24, threshold * (elapsed < 210 ? 0.64 : 1)) || d < 1.23 * Math.min(ax, ay))
    return '';
  return ay > ax ? (y < 0 ? 'next' : 'prev') : x < 0 ? 'right' : 'left';
}

// Horizontal scrolling is how some touch displays expose a one-finger pan.
function panDirection(stream, e, now, threshold) {
  const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
  if (
    !stream.time ||
    now - stream.time > 240 ||
    (stream.fired && stream.x * e.deltaX < 0 && now - stream.time > 75)
  )
    Object.assign(stream, { x: 0, y: 0, fired: false });
  stream.time = now;
  stream.x += e.deltaX * scale;
  stream.y += e.deltaY * scale;
  if (Math.abs(stream.x) < Math.abs(stream.y) * 1.15) return null;
  if (stream.fired || Math.abs(stream.x) < threshold) return '';
  stream.fired = true;
  return stream.x > 0 ? 'right' : 'left';
}

function flick(x, y, elapsed, threshold, velocity) {
  const vertical = Math.abs(y) > Math.abs(x);
  const travel = vertical ? y : x;
  if (
    Math.abs(travel) < Math.min(22, threshold * 0.65) ||
    Math.abs(travel) < 1.2 * Math.abs(vertical ? x : y)
  )
    return '';
  if (velocity * travel > 0 && Math.abs(velocity) > 0.48) threshold = Math.min(threshold, 22);
  return (
    swipe(x, y, elapsed, threshold) ||
    (threshold <= 22 && Math.abs(travel) >= 22
      ? vertical
        ? y < 0
          ? 'next'
          : 'prev'
        : x < 0
          ? 'right'
          : 'left'
      : '')
  );
}
function rubber(delta, size) {
  const limit = Math.max(90, size * 0.62);
  return limit * Math.tanh(delta / limit);
}
function pinchAmount(scale, start, dist) {
  return Math.max(1, Math.min(3, (scale * dist) / Math.max(1, start)));
}
