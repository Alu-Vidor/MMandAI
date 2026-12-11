(() => {
  const get = (id) => document.getElementById(id);
  const canvas = get('black-hole'),
    shader = get('black-hole-gl');
  const mass = get('bh-mass'),
    tilt = get('bh-tilt'),
    rays = get('bh-rays'),
    pause = get('bh-pause');
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  let running = !media.matches,
    visible = true,
    frame = 0,
    last = 0,
    clock = 0,
    dirty = true;
  let renderer, software;
  function labels() {
    get('mass-value').textContent = mass.value + ' M☉';
    get('horizon-value').textContent = Math.round(2.953 * mass.value) + ' км';
    get('tilt-value').textContent = tilt.value + '°';
    mass.setAttribute('aria-valuetext', mass.value + ' M☉');
    tilt.setAttribute('aria-valuetext', tilt.value + '°');
    pause.setAttribute('aria-pressed', String(!running));
    pause.title = running ? 'Приостановить анимацию' : 'Продолжить анимацию';
    pause.setAttribute('aria-label', pause.title);
    for (const input of [mass, tilt])
      input.style.setProperty('--fill', (100 * (input.value - input.min)) / (input.max - input.min) + '%');
  }
  function tick(stamp) {
    frame = 0;
    if (document.hidden || !renderer) return;
    const elapsed = stamp - last;
    if (dirty || (running && visible && elapsed >= (software ? 63 : 32))) {
      if (running) clock += Math.min(0.075, elapsed / 1000);
      renderer.draw(clock, +mass.value, (+tilt.value * Math.PI) / 180, rays.checked);
      dirty = false;
      last = stamp;
    }
    if (running && visible) schedule();
  }
  function schedule() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function refresh() {
    dirty = true;
    labels();
    schedule();
  }
  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (width && height && renderer) {
      renderer.resize(width, height);
      refresh();
    }
  }
  function init(tryGPU) {
    renderer = null;
    if (tryGPU)
      try {
        renderer = window.createBlackHoleShader(shader);
      } catch (error) {
        console.warn(error);
      }
    software = shader.hidden = !renderer;
    if (software) renderer = window.createDiskFallback(canvas);
    resize();
  }
  shader.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    init(false);
  });
  shader.addEventListener('webglcontextrestored', () => init(true));
  for (const control of [mass, tilt, rays]) control.addEventListener('input', refresh);
  pause.onclick = () => {
    running = !running;
    refresh();
  };
  get('settings-toggle').onclick = (e) => {
    const panel = get('settings');
    panel.hidden = !panel.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
  };
  get('bh-reset').onclick = () => {
    mass.value = mass.defaultValue;
    tilt.value = tilt.defaultValue;
    rays.checked = false;
    refresh();
  };
  const slot = document.querySelector('.model-slot'),
    model = slot.querySelector('.model');
  const viewer = get('viewer'),
    expand = get('bh-expand');
  expand.onclick = () => {
    if (viewer.open) return viewer.close();
    slot.style.minHeight = slot.offsetHeight + 'px';
    viewer.append(model);
    expand.setAttribute('aria-label', 'Свернуть модель');
    viewer.showModal();
    expand.focus();
    resize();
  };
  viewer.onclose = () => {
    slot.prepend(model);
    slot.style.minHeight = '';
    expand.setAttribute('aria-label', 'Развернуть модель');
    expand.focus({ preventScroll: true });
    resize();
  };
  get('explain').onclick = () => get('physics').showModal();
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) refresh();
  }).observe(canvas);
  document.addEventListener('visibilitychange', refresh);
  media.addEventListener('change', (e) => {
    if (e.matches) {
      running = false;
      refresh();
    }
  });
  init(true);
})();
