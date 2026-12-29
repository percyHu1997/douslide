const holdMs = 800;
const speedPercent = 20;
const wheelTailMs = 230;
const wheelIdleMs = 180;

function swipe(x, y, elapsed, threshold) {
  const ax = Math.abs(x),
    ay = Math.abs(y),
    d = Math.max(ax, ay);
  if (d < Math.max(24, threshold * (elapsed < 210 ? 0.64 : 1)) || d < 1.23 * Math.min(ax, ay))
    return '';
  return ay > ax ? (y < 0 ? 'next' : 'prev') : x < 0 ? 'right' : 'left';
}

// Measure reversals from the last action, not the last inertial packet.
// Releases may be echoed with the opposite sign by touchscreen drivers;
// a new pointerdown/touchstart clears that marker immediately.
function startsBurst(stream, at, total, delta, now) {
  const gap = now - at;
  if (!Number.isFinite(at) || gap > (stream.fired ? wheelTailMs : wheelIdleMs)) return true;
  const size = Math.abs(delta);
  const reverse = total * delta < 0 && size >= 7;
  if (!stream.fired) return reverse;
  const age = now - stream.firedAt;
  if (stream.released && age < wheelTailMs) return false;
  if (reverse && age >= 90) return true;
  if (age < wheelIdleMs) return false;
  return (
    (stream.quiet >= 2 && size >= 16) || (gap >= 85 && size >= 30 && size >= stream.previous * 3)
  );
}
function keepSample(stream, delta, reset) {
  if (reset) Object.assign(stream, { fired: false, released: false, quiet: 0 });
  stream.previous = Math.abs(delta);
  stream.quiet = stream.previous <= 6 ? stream.quiet + 1 : 0;
}
function panUnit(e) {
  return e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
}
function startsPan(stream, e, now) {
  if (stream.mode === 'seek') return now - stream.time > 200;
  return !stream.time || startsBurst(stream, stream.time, stream.x, e.deltaX * panUnit(e), now);
}
function panDirection(stream, e, now, threshold) {
  const scale = panUnit(e);
  const reset = startsPan(stream, e, now);
  if (reset) stream.x = stream.y = 0;
  keepSample(stream, e.deltaX * scale, reset);
  stream.time = now;
  if (stream.fired) return '';
  stream.x += e.deltaX * scale;
  stream.y += e.deltaY * scale;
  if (Math.abs(stream.x) < Math.abs(stream.y) * 1.15) return null;
  if (Math.abs(stream.x) < threshold) return '';
  stream.fired = true;
  stream.firedAt = now;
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

// Smooth scheduling jitter. One delayed event should not set the pace.
function wheelPeriod(period, gap) {
  return (period + Math.min(20, gap)) / 2;
}
// Some touch drivers switch from display-paced inertia to a much faster
// stream on contact, without ever reaching zero. Look for a short break
// followed by sustained, accelerating motion, not just one delayed frame.
function renewedWheel(stream, dy, now, distance) {
  const gap = now - stream.at;
  // Inertia typically arrives at 60 Hz and contact at 120 Hz.
  const splitMs = 12;
  if (gap >= 2 * splitMs) {
    stream.pulse =
      stream.period >= splitMs
        ? { start: now, gap, low: Infinity, count: 0, strong: 0, lifts: 0, travel: 0, total: 0 }
        : null;
  }
  stream.period = wheelPeriod(stream.period, gap);
  const pulse = stream.pulse;
  if (!pulse) return 0;
  const span = now - pulse.start;
  if (span > 90) {
    stream.pulse = null;
    return 0;
  }
  const size = Math.abs(dy);
  pulse.low = Math.min(pulse.low, size);
  if (size >= Math.max(16, pulse.low + 8)) pulse.strong++;
  if (size >= Math.max(8, pulse.low * 1.25, pulse.low + 2)) pulse.lifts++;
  // Cap each contribution so a single coalesced packet cannot substitute
  // for sustained finger motion. A small first sample is normal on contact.
  pulse.travel += Math.min(size, 12);
  pulse.count++;
  pulse.total += dy;
  // A lighter second contact can stay below the strong-sample threshold.
  // Require a longer pause and sustained contact-rate movement in that case.
  const light =
    pulse.gap >= 64 &&
    gap <= splitMs &&
    pulse.count >= 6 &&
    pulse.lifts >= 2 &&
    pulse.travel >= Math.max(48, distance);
  if (
    pulse.count >= 5 &&
    ((span <= 65 && pulse.strong >= 2) || light) &&
    span >= 20 &&
    span <= (pulse.count - 1) * splitMs &&
    Math.abs(pulse.total) >= Math.max(48, distance)
  )
    return pulse.total;
  return 0;
}

// Group wheel samples into physical swipes. Keep timing separate from animation:
// an already consumed burst can outlive its visual rebound.
function verticalStep(stream, dy, now, distance, pixels = true) {
  const dt = now - stream.at;
  let reset = startsBurst(stream, stream.at, stream.dy, dy, now);
  // Several tiny packets at the start of a contact followed by one spike
  // are not independent evidence of a second swipe. Finish sampling it.
  if (
    reset &&
    stream.fired &&
    pixels &&
    stream.pulse?.count >= 3 &&
    stream.quiet >= 3 &&
    dy * stream.dy > 0 &&
    dt <= 12 &&
    now - stream.pulse.start <= 90
  )
    reset = false;
  let carry = 0;
  // A soft new swipe can accelerate through 3, 7, 12, 19… while the
  // previous inertial tail is still arriving. Require a sustained rise
  // from a low point so that an isolated spike can't advance twice.
  if (!reset && stream.fired) {
    const size = Math.abs(dy);
    const sameDirection = dy * stream.dy > 0;
    if (!pixels || !sameDirection) {
      stream.period = 0;
      stream.pulse = null;
    }
    const rising = stream.quiet > 0 || (stream.rising > 0 && size >= stream.previous);
    if (sameDirection && size > 6 && rising) {
      if (!stream.rising) stream.riseStart = size;
      stream.rising++;
      stream.impulse += dy;
    } else {
      stream.rising = stream.impulse = 0;
    }
    const age = now - stream.firedAt;
    const guard = stream.released ? wheelTailMs : 120;
    if (age >= guard) {
      // Equal deltas are a common flat section of a coasting wheel tail.
      const ramp = stream.rising >= 3 && size >= Math.max(12, stream.riseStart + 3);
      const distinct = dt >= 145 && size >= 32 && size >= stream.previous;
      const pulse =
        pixels && sameDirection && age >= wheelIdleMs ? renewedWheel(stream, dy, now, distance) : 0;
      reset = ramp || distinct || !!pulse;
      if (pulse || ramp) carry = (pulse || stream.impulse) - dy;
    }
  }
  if (reset) {
    stream.dy = carry;
    stream.rising = stream.impulse = 0;
    stream.period = 0;
    stream.pulse = null;
  }
  keepSample(stream, dy, reset);
  stream.at = now;
  if (stream.fired) return { reset, tail: true };
  stream.dy += dy;
  const speed = Math.abs(dy) / Math.max(8, Math.min(45, dt));
  const threshold = Math.max(24, distance * (speed > 0.6 ? 0.58 : 1));
  if (Math.abs(stream.dy) < threshold) return { reset };
  stream.fired = true;
  stream.firedAt = now;
  return { reset, complete: true, direction: stream.dy > 0 ? 'next' : 'prev' };
}
