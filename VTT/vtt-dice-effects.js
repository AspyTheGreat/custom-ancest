// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

(() => {
  "use strict";

  const canvas = document.getElementById("dice-overlay");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const chatPanel = document.getElementById("room-chat");
  const soundToggle = document.getElementById("roll-sound");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const soundPreference = "nat1-vtt-roll-sound";
  const maxDice = 6;
  const tau = 2 * Math.PI;
  const hues = [265, 211, 279, 189, 248, 316];
  const light = [-0.32, 0.49, 0.81];
  const meshes = new Map();
  const pipPositions = [
    [[0.5, 0.5]],
    [[0.27, 0.27], [0.73, 0.73]],
    [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
    [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
    [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
    [[0.27, 0.27], [0.73, 0.27], [0.27, 0.5], [0.73, 0.5], [0.27, 0.73], [0.73, 0.73]],
  ];
  const cubeRestAngles = [
    [0, 0], [0, -Math.PI / 2], [Math.PI / 2, 0],
    [-Math.PI / 2, 0], [0, Math.PI / 2], [0, Math.PI],
  ];
  let audio;
  let volume;
  let enabled = false;
  let active;
  let pending;
  let frame = 0;
  let width = 0;
  let height = 0;
  let landingHeight = 0;

  function enable() {
    enabled = true;
    try {
      soundToggle.checked = localStorage.getItem(soundPreference) !== "off";
    } catch {
      // The control still works for the current page.
    }
  }

  function unlockSound() {
    if (!enabled || !soundToggle.checked) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      if (!audio) {
        audio = new Audio();
        volume = audio.createGain();
        volume.gain.value = 0.24;
        volume.connect(audio.destination);
      }
      if (audio.state !== "running") audio.resume().catch(() => {});
    } catch {
      // Effects can still be animated when audio is unavailable.
    }
  }

  document.addEventListener("pointerup", unlockSound);
  document.addEventListener("keydown", unlockSound);
  soundToggle.addEventListener("change", () => {
    if (volume) volume.gain.value = soundToggle.checked ? 0.24 : 0;
    if (soundToggle.checked) unlockSound();
    try {
      localStorage.setItem(soundPreference, soundToggle.checked ? "on" : "off");
    } catch {
      // The control still works for the current page.
    }
  });

  function clatter(count) {
    if (!soundToggle.checked || audio?.state !== "running" || !volume) return;
    const rate = audio.sampleRate;
    const buffer = audio.createBuffer(1, Math.round(rate * 0.85), rate);
    const samples = buffer.getChannelData(0);
    const taps = Math.min(12, 4 + count * 2);
    for (let tap = 0; tap < taps; tap++) {
      const start = Math.floor(rate * (0.05 + 0.69 * tap / (taps - 1) + Math.random() * 0.025));
      const duration = Math.floor(rate * (0.018 + Math.random() * 0.016));
      const tone = (650 + Math.random() * 1050) * tau / rate;
      const strength = 0.65 - 0.29 * tap / taps;
      for (let i = 0; i < duration; i++) {
        const click = 0.55 * (Math.random() * 2 - 1) + 0.45 * Math.sin(tone * i);
        samples[start + i] += click * strength * Math.exp(-7 * i / duration);
      }
    }
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(volume);
    source.start();
  }

  function dot([x, y, z], [a, b, c]) {
    return x * a + y * b + z * c;
  }

  function mesh(vertices, faces) {
    const surfaces = faces.map((indices, index) => {
      const [a, b, c] = indices.map(i => vertices[i]);
      const [ux, uy, uz] = b.map((value, i) => value - a[i]);
      const [vx, vy, vz] = c.map((value, i) => value - a[i]);
      const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const center = a.map((_, axis) => indices.reduce((sum, i) => sum + vertices[i][axis], 0) / indices.length);
      const direction = dot(normal, center) < 0 ? -1 : 1;
      const length = Math.hypot(...normal);
      return { indices, normal: normal.map(value => value * direction / length), index };
    });
    return { vertices, surfaces };
  }

  function ring(count, radius, y, phase = 0) {
    return Array.from({ length: count }, (_, i) => {
      const angle = tau * (i + phase) / count;
      return [radius * Math.cos(angle), y, radius * Math.sin(angle)];
    });
  }

  function cube() {
    const a = 0.69;
    return mesh([
      [-a, -a, -a], [a, -a, -a], [a, a, -a], [-a, a, -a],
      [-a, -a, a], [a, -a, a], [a, a, a], [-a, a, a],
    ], [[4, 5, 6, 7], [5, 1, 2, 6], [7, 6, 2, 3], [0, 1, 5, 4], [0, 4, 7, 3], [1, 0, 3, 2]]);
  }

  function icosahedron() {
    const y = 1 / Math.sqrt(5);
    const vertices = [[0, 1, 0], ...ring(5, 2 * y, y), ...ring(5, 2 * y, -y, 0.5), [0, -1, 0]];
    const faces = [];
    for (let i = 0; i < 5; i++) {
      const next = (i + 1) % 5;
      faces.push([0, i + 1, next + 1], [i + 1, next + 1, i + 6],
        [i + 6, next + 6, next + 1], [11, next + 6, i + 6]);
    }
    return mesh(vertices, faces);
  }

  function createDieMesh(sides, count) {
    if (sides === 6) return cube();
    if (sides === 20) return icosahedron();
    if (sides === 4) {
      const a = 0.65;
      return mesh([[a, a, a], [-a, -a, a], [-a, a, -a], [a, -a, -a]],
        [[0, 1, 2], [0, 2, 3], [0, 3, 1], [1, 3, 2]]);
    }
    const vertices = [[0, 1.03, 0], ...ring(count, 0.88, 0), [0, -1.03, 0]];
    const faces = [];
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      faces.push([0, i + 1, next + 1], [count + 1, next + 1, i + 1]);
    }
    return mesh(vertices, faces);
  }

  function rotate(ax, ay, az) {
    const [sx, sy, sz] = [Math.sin(ax), Math.sin(ay), Math.sin(az)];
    const [cx, cy, cz] = [Math.cos(ax), Math.cos(ay), Math.cos(az)];
    return ([x, y, z]) => {
      const y1 = y * cx - z * sx;
      const z1 = y * sx + z * cx;
      const x2 = x * cy + z1 * sy;
      return [x2 * cz - y1 * sz, x2 * sz + y1 * cz, -x * sy + z1 * cy];
    };
  }

  function drawPips(corners, index, radius, facing) {
    const [a, b, , d] = corners;
    ctx.fillStyle = "#fff1c6";
    for (const [u, v] of pipPositions[index]) {
      const x = a.x + (b.x - a.x) * u + (d.x - a.x) * v;
      const y = a.y + (b.y - a.y) * u + (d.y - a.y) * v;
      ctx.beginPath();
      ctx.ellipse(x, y, radius * 0.1, radius * (0.035 + facing * 0.065), 0, 0, tau);
      ctx.fill();
    }
  }

  function drawDie(die, x, y, radius, turn, settled) {
    const transformed = die.mesh.vertices.map(turn);
    const points = transformed.map(([vx, vy, vz]) => {
      const scale = radius * 4 / (4 - vz);
      return { x: x + vx * scale, y: y - vy * scale };
    });
    for (const { indices, normal, index } of die.mesh.surfaces) {
      const direction = turn(normal);
      const [px, py, pz] = transformed[indices[0]];
      if (dot(direction, [-px, -py, 4 - pz]) <= 0) continue;

      const corners = indices.map(i => points[i]);
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (let i = 1; i < corners.length; i++) ctx.lineTo(corners[i].x, corners[i].y);
      ctx.closePath();
      const brightness = 29 + 34 * Math.max(0, dot(direction, light));
      ctx.fillStyle = `hsl(${die.hue} 61% ${brightness}%)`;
      ctx.fill();
      ctx.strokeStyle = `hsl(${die.hue} 85% 82% / 0.6)`;
      ctx.lineWidth = die.sides === 6 ? 1.45 : 0.85;
      ctx.stroke();
      if (die.sides === 6) drawPips(corners, index, radius, Math.max(0, direction[2]));
    }

    if (settled && die.sides !== 6) {
      ctx.font = `800 ${Math.round(radius * 0.67)}px Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#201033";
      ctx.fillStyle = "#fff1c6";
      ctx.strokeText(die.value, x, y, radius * 1.45);
      ctx.fillText(die.value, x, y, radius * 1.45);
    }
  }

  function resize() {
    if (!active) return;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    landingHeight = height;
    if (width < 520 && chatPanel.open) {
      const chatTop = chatPanel.getBoundingClientRect().top;
      if (chatTop >= height / 4) landingHeight = chatTop;
    }
    const scale = Math.min(devicePixelRatio || 1, 2, 4096 / Math.max(1, width, height));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    active.settledFrame = false;
  }

  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    active = null;
    canvas.hidden = true;
    canvas.style.opacity = "";
    canvas.width = 0;
    canvas.height = 0;
  }

  function paintDice(elapsed) {
    const { dice, travel } = active;
    const columns = width < 520 ? Math.min(3, dice.length) : dice.length;
    const rows = Math.ceil(dice.length / columns);
    const radius = Math.min(46, width / (columns * 2.85), landingHeight / (rows * 3.4));
    const centerY = Math.min(height * 0.55, landingHeight - radius * (1.2 + (rows - 1) * 1.1) - 8);
    ctx.clearRect(0, 0, width, height);

    for (const [i, die] of dice.entries()) {
      if (elapsed < die.delay) continue;
      const t = Math.min(1, (elapsed - die.delay) / travel);
      const slide = 1 - (1 - t) ** 2.7;
      const row = Math.floor(i / columns);
      const rowCount = Math.min(columns, dice.length - row * columns);
      const landingX = width / 2 + (i % columns - (rowCount - 1) / 2) * radius * 2.48;
      const landingY = centerY + (row - (rows - 1) / 2) * radius * 2.2;
      const launchX = die.fromRight ? width + radius : -radius;
      const x = launchX + (landingX - launchX) * slide;
      const lift = Math.sin(Math.PI * t) * Math.min(height * 0.14, radius * 2.6)
        + Math.abs(Math.sin(t * Math.PI * 3)) * (1 - t) * radius * 0.8;
      const rollProgress = (1 - t) ** 1.6;
      const turn = rotate(...die.rest.map((angle, axis) => angle + rollProgress * die.spin[axis]));

      ctx.globalAlpha = 0.75 - Math.min(0.5, lift / Math.max(1, height));
      ctx.beginPath();
      ctx.ellipse(x, landingY + radius * 0.68, radius * 0.88, radius * 0.23, 0, 0, tau);
      ctx.fillStyle = "#130b24";
      ctx.fill();

      ctx.globalAlpha = 1;
      drawDie(die, x, landingY - lift, radius, turn, t >= 0.94);
    }
  }

  function draw(now) {
    const elapsed = now - active.started;
    if (elapsed > active.end) {
      const next = pending;
      pending = null;
      stop();
      if (next) play(next);
      return;
    }
    if (!active.settledFrame) {
      paintDice(elapsed);
      active.settledFrame = elapsed >= active.settlesAt;
    }
    if (elapsed > active.end - 275) {
      canvas.style.opacity = String((active.end - elapsed) / 275);
    }
    frame = requestAnimationFrame(draw);
  }

  function play(roll) {
    if (!enabled || document.hidden || !Array.isArray(roll?.faces) || !roll.faces.length) return;
    if (reducedMotion.matches || !ctx) {
      clatter(roll.faces.length);
      return;
    }
    if (active) {
      pending = roll;
      return;
    }

    const sides = Number(roll.sides);
    const ringSize = Math.min(20, Math.max(3, Math.ceil(sides / 2)));
    const shape = sides === 4 || sides === 6 || sides === 20 ? sides : `ring-${ringSize}`;
    if (!meshes.has(shape)) meshes.set(shape, createDieMesh(sides, ringSize));
    const dieMesh = meshes.get(shape);
    const dice = roll.faces.slice(0, maxDice).map((value, i) => {
      const [ax, ay] = sides === 6 ? cubeRestAngles[value - 1] : [0.32, 0.38];
      return {
        value, sides, mesh: dieMesh, hue: hues[i],
        delay: i * 62,
        fromRight: i % 2 === 1,
        rest: [ax - 0.26, ay + 0.30, (i % 2 ? 1 : -1) * 0.13],
        spin: [tau * (2 + i % 3), -tau * (2 + i % 2), tau * (1 + i % 2)],
      };
    });
    const travel = 1000;
    const settlesAt = travel + dice.at(-1).delay;
    active = { dice, travel, started: performance.now(), settlesAt, end: settlesAt + 800 };
    canvas.hidden = false;
    resize();
    clatter(roll.faces.length);
    frame = requestAnimationFrame(draw);
  }

  function clear() {
    pending = null;
    stop();
  }

  window.addEventListener("resize", resize);
  reducedMotion.addEventListener("change", () => {
    if (reducedMotion.matches) clear();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clear();
  });
  window.VttDiceEffects = { enable, play, clear };
})();
