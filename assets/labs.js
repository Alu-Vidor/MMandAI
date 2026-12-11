(() => {
  const byId = (id) => document.getElementById(id);
  const tabs = [...document.querySelectorAll('.lab-buttons button')];
  const cases = document.querySelectorAll('.cases article');
  const canvas = byId('lab-canvas'),
    ctx = canvas.getContext('2d'),
    param = byId('param');
  const demos = [
    ['Температура пластины', 'Мощность источника', 65, heat],
    ['Вибрация двигателя', 'Порог тревоги', 56, signal],
    ['Снимок поверхности', 'Чувствительность', 52, vision],
  ];
  let current = 0;
  const label = (x, y, text, align = 'left', color = '#d8eaff') => {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.font = '25px system-ui';
    ctx.fillText(text, x, y);
  };
  function line(x1, y1, x2, y2, color, width = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  // Solve -Laplace(T) = Q once by successive over-relaxation. Fixed ambient
  // boundary, linear material: any power rescales the temperature excess.
  function plate() {
    const w = 148,
      h = 68,
      T = new Float32Array(w * h),
      source = new Float32Array(T.length);
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++)
        source[y * w + x] = Math.exp(-((x - w / 2) ** 2 + (y - h / 2) ** 2) / 75);
    for (let pass = 0; pass < 240; pass++)
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          T[i] += 1.88 * (0.25 * (T[i - 1] + T[i + 1] + T[i - w] + T[i + w] + source[i]) - T[i]);
        }
    const max = Math.max(...T);
    return T.map((t) => t / max);
  }
  const temps = plate();
  const palette = [
    [19, 49, 121],
    [21, 109, 211],
    [27, 194, 228],
    [69, 222, 189],
    [246, 222, 94],
    [252, 118, 36],
    [209, 32, 66],
    [255, 196, 144],
  ];
  function heat(v) {
    const image = document.createElement('canvas');
    image.width = 148;
    image.height = 68;
    const dest = image.getContext('2d'),
      buffer = dest.createImageData(148, 68);
    for (let i = 0; i < temps.length; i++) {
      const scalar = temps[i] * v * 0.06999,
        k = Math.floor(scalar);
      for (let c = 0; c < 3; c++)
        buffer.data[4 * i + c] = palette[k][c] + (palette[k + 1][c] - palette[k][c]) * (scalar - k);
      buffer.data[4 * i + 3] = 255;
    }
    dest.putImageData(buffer, 0, 0);
    ctx.drawImage(image, 0, 0, 780, 413);
    for (let i = 0; i < 20; i++) line(i * 41, 0, i * 41, 413, '#d7f4ff24');
    for (let j = 0; j < 11; j++) line(0, j * 41, 780, j * 41, '#d7f4ff24');
    const scale = ctx.createLinearGradient(0, 412, 0, 2);
    palette.forEach((c, i) => scale.addColorStop(i / 7, 'rgb(' + c.join(',') + ')'));
    ctx.fillStyle = scale;
    ctx.fillRect(810, 3, 14, 407);
    for (let i = 0; i <= 5; i++) label(895, 26 + i * 76, String(120 - i * 20), 'right');
    ctx.beginPath();
    ctx.arc(392, 208, 13, 0, 2 * Math.PI);
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 3;
    ctx.stroke();
    return [
      'Максимум ' + (20 + v) + ' °C',
      v + ' %',
      'Температура в центре ' + (20 + v) + ' °C, по краям 20 °C.',
    ];
  }
  const samples = Array.from(
    { length: 121 },
    (_, i) =>
      1.54 +
      0.34 * Math.sin(i * 0.62) +
      0.48 * Math.sin(i * 2.7) +
      0.15 * Math.sin(i * 19) +
      3.3 * Math.exp(-((i - 39) ** 2) / 3.2) +
      Math.max(i - 65, 0) ** 2 * 0.0025,
  );
  function signal(v) {
    const level = v / 10,
      X = (i) => 57 + 6.82 * i,
      Y = (y) => 365 - y * 33.5;
    for (let i = 0; i <= 10; i += 2) {
      line(57, Y(i), 885, Y(i), '#284462', 2);
      label(41, Y(i) + 7, String(i), 'right');
    }
    for (let i = 0; i <= 120; i += 30) {
      line(X(i), 30, X(i), 365, '#223753', 2);
      label(X(i), 405, String(i), 'center');
    }
    const hit = samples.findIndex((t) => t >= level);
    if (hit >= 0) {
      ctx.fillStyle = '#ffae5015';
      ctx.fillRect(X(hit), 30, X(120) - X(hit), 335);
    }
    ctx.setLineDash([12, 10]);
    line(57, Y(level), 885, Y(level), '#ffa459', 3);
    ctx.setLineDash([]);
    ctx.beginPath();
    samples.forEach((t, i) => ctx.lineTo(X(i), Y(t)));
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#6ddaff';
    ctx.stroke();
    if (hit >= 0) {
      ctx.fillStyle = '#ffb567';
      ctx.beginPath();
      ctx.arc(X(hit), Y(samples[hit]), 9, 0, 2 * Math.PI);
      ctx.fill();
    }
    const result = hit < 0 ? 'Тревоги нет' : (hit < 65 ? 'Ложная тревога' : 'Тревога') + ' · ' + hit + ' с';
    return [result, level.toLocaleString('ru') + ' мм/с', 'Вибрация в мм/с за 120 секунд. ' + result];
  }
  // A procedural brushed metal sample. Find dark connected components
  // directly from the rendered pixels, without using the defect coordinates.
  function metal() {
    const temp = document.createElement('canvas');
    temp.width = 900;
    temp.height = 420;
    const c = temp.getContext('2d'),
      im = c.createImageData(900, 420);
    let seed = 3432;
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    }
    for (let y = 0; y < 420; y++) {
      const line = rand() * 18;
      for (let x = 0; x < 900; x++) {
        const i = (y * 900 + x) * 4,
          v = 150 + line + 21 * rand() + 20 * Math.cos(x * 0.014 + y * 0.004) + 6 * Math.sin(y * 0.08);
        im.data[i] = v - 12;
        im.data[i + 1] = v;
        im.data[i + 2] = v + 10;
        im.data[i + 3] = 255;
      }
    }
    c.putImageData(im, 0, 0);
    c.lineCap = 'round';
    function trace(x, y, n, angle, step, color, thickness) {
      c.strokeStyle = color;
      c.lineWidth = thickness;
      c.beginPath();
      c.moveTo(x, y);
      for (let i = 0; i < n; i++) {
        const a = angle + (rand() - 0.5) * 1.8;
        x += Math.cos(a) * step;
        y += Math.sin(a) * step;
        c.lineTo(x, y);
      }
      c.stroke();
    }
    for (let i = 0; i < 24; i++)
      trace(20 + rand() * 770, 40 + rand() * 330, 9, rand() * 0.45 - 0.23, 7, '#73808c', 2.4);
    trace(462, 64, 43, 1.66, 8, '#273445', 5);
    trace(454, 135, 12, 0.64, 9, '#354658', 3);
    trace(447, 224, 14, 2.4, 8, '#354658', 3);
    return c.getImageData(0, 0, 900, 420);
  }
  const surface = metal();
  function vision(v) {
    ctx.putImageData(surface, 0, 0);
    const seen = new Uint8Array(900 * 420),
      cut = 18 + v * 1.28;
    let count = 0;
    for (let i = 0; i < seen.length; i++) {
      if (seen[i] || surface.data[i * 4 + 1] >= cut) continue;
      const stack = [i];
      seen[i] = 1;
      let x0 = 900,
        y0 = 420,
        x1 = 0,
        y1 = 0,
        n = 0;
      while (stack.length) {
        const j = stack.pop(),
          x = j % 900,
          y = Math.floor(j / 900);
        x0 = Math.min(x, x0);
        x1 = Math.max(x, x1);
        y0 = Math.min(y, y0);
        y1 = Math.max(y, y1);
        n++;
        for (const k of [j - 1, j + 1, j + 900, j - 900]) {
          if (
            k < 0 ||
            k >= seen.length ||
            seen[k] ||
            Math.abs(x - (k % 900)) > 1 ||
            surface.data[k * 4 + 1] >= cut
          )
            continue;
          seen[k] = 1;
          stack.push(k);
        }
      }
      if (n < 36) continue;
      count++;
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#be1a37';
      ctx.strokeRect(x0 - 8, y0 - 8, x1 - x0 + 16, y1 - y0 + 16);
    }
    return [
      'Найдено областей · ' + count,
      v + ' %',
      'На поверхности одна трещина. Выделено областей: ' + count,
    ];
  }
  function update() {
    const v = +param.value;
    demos[current][2] = v;
    ctx.clearRect(0, 0, 900, 420);
    const [readout, value, desc] = demos[current][3](v);
    byId('reading').textContent = readout;
    byId('param-value').textContent = value;
    param.style.setProperty('--fill', v + '%');
    param.setAttribute('aria-valuetext', value);
    canvas.setAttribute('aria-label', desc);
  }
  function select(index) {
    current = index;
    tabs.forEach((b, j) => {
      b.setAttribute('aria-pressed', String(j === index));
      cases[j].hidden = j !== index;
    });
    byId('plot-title').textContent = demos[index][0];
    byId('param-name').textContent = demos[index][1];
    param.value = demos[index][2];
    update();
  }
  tabs.forEach((b, i) => (b.onclick = () => select(i)));
  param.oninput = update;
  select(0);
})();
