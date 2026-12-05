document.querySelector('.menu')?.addEventListener('click',()=>document.querySelector('.nav').classList.toggle('open'));document.querySelectorAll('.nav a').forEach(a=>a.addEventListener('click',()=>document.querySelector('.nav').classList.remove('open')));
// Looping guest reviews, with manual navigation and pause.
document.querySelectorAll('.review-slider').forEach(slider => {
  const track = slider.querySelector('.review-track');
  const slides = [...track.querySelectorAll('.quote')];
  if (slides.length < 2) return;
  const controls = document.createElement('div');
  controls.className = 'review-controls';
  controls.innerHTML = '<button type="button" aria-label="Previous review">←</button><span class="review-count"></span><button type="button" aria-label="Next review">→</button><button type="button" class="review-pause">Pause</button>';
  slider.append(controls);
  const [prev,next,pause] = controls.querySelectorAll('button');
  const count = controls.querySelector('.review-count');
  let index = 0, timer;
  let playing = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let hovering = false, focused = false;
  function show(i) {
    index = (i + slides.length) % slides.length;
    slides.forEach((slide,n) => { slide.hidden = n !== index; });
    count.textContent = `${index + 1} / ${slides.length}`;
  }
  function schedule() {
    clearInterval(timer);
    pause.textContent = playing ? 'Pause' : 'Play';
    if (playing && !hovering && !focused && !document.hidden) timer = setInterval(() => show(index + 1), 6500);
  }
  prev.addEventListener('click', () => { show(index - 1); schedule(); });
  next.addEventListener('click', () => { show(index + 1); schedule(); });
  pause.addEventListener('click', () => { playing = !playing; schedule(); });
  slider.addEventListener('mouseenter', () => { hovering = true; schedule(); });
  slider.addEventListener('mouseleave', () => { hovering = false; schedule(); });
  slider.addEventListener('focusin', () => { focused = true; schedule(); });
  slider.addEventListener('focusout', e => { if (!slider.contains(e.relatedTarget)) { focused = false; schedule(); } });
  document.addEventListener('visibilitychange', schedule);
  slider.classList.add('is-ready'); show(0); schedule();
});

// Keep the gallery compact until visitors choose to see every photograph.
document.querySelectorAll('#full-gallery').forEach(gallery => {
  const photos = [...gallery.querySelectorAll('figure')];
  const limit = 8;
  if (photos.length <= limit) return;
  const controls = document.createElement('div'); controls.className = 'gallery-controls';
  const button = document.createElement('button'); button.type = 'button'; button.className = 'btn dark';
  button.setAttribute('aria-controls', gallery.id);
  controls.append(button); gallery.after(controls);
  let expanded = false;
  function render() {
    photos.forEach((photo,i) => { photo.hidden = !expanded && i >= limit; });
    button.setAttribute('aria-expanded', String(expanded));
    button.textContent = expanded ? 'Show fewer photos ↑' : `View more photos (${photos.length - limit} more) ↓`;
  }
  button.addEventListener('click', () => { expanded = !expanded; render(); if (!expanded) gallery.scrollIntoView({block:'start'}); });
  render();
});
