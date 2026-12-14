(() => {
  const section = document.getElementById('servicos-realizados');
  const dialog = document.getElementById('service-story');
  if (!section || typeof dialog?.showModal !== 'function') return;

  const cards = [...section.querySelectorAll('.service-proof-grid figure')];
  const photo = dialog.querySelector('.service-story-photo');
  const video = dialog.querySelector('.service-story-video');
  const play = dialog.querySelector('.service-story-play');
  const title = document.getElementById('service-story-title');
  const position = dialog.querySelector('.service-story-position');
  const progress = dialog.querySelector('.service-story-progress');
  const previous = dialog.querySelector('.service-story-prev');
  const next = dialog.querySelector('.service-story-next');
  const close = dialog.querySelector('.service-story-close');
  let index = 0;
  let opener;
  let start;

  const segments = cards.map(() => progress.appendChild(document.createElement('span')));

  function show(selected) {
    index = (selected + cards.length) % cards.length;
    const card = cards[index];
    const link = card.querySelector('a');
    const cover = card.querySelector('img');
    const isVideo = link.hasAttribute('data-story-video');
    video.pause();
    video.hidden = !isVideo;
    play.hidden = !isVideo;
    photo.hidden = isVideo;
    if (isVideo) {
      video.poster = cover.src;
      video.src = link.href;
      video.muted = false;
    } else {
      video.removeAttribute('src');
      video.load();
      photo.alt = cover.alt;
      photo.src = link.href;
    }
    title.textContent = card.querySelector('figcaption').textContent;
    position.textContent = (index + 1) + ' de ' + cards.length;
    segments.forEach((segment, number) => {
      segment.classList.toggle('is-current', number === index);
      segment.classList.toggle('is-viewed', number < index);
    });
  }

  cards.forEach((card, number) => {
    const link = card.querySelector('a');
    link.setAttribute('aria-haspopup', 'dialog');
    link.setAttribute('aria-label', 'Ver destaque: ' + card.querySelector('figcaption').textContent);
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      show(number);
      dialog.showModal();
    });
  });

  previous.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    video.pause();
    opener?.focus();
  });
  play.addEventListener('click', async () => {
    video.muted = false;
    try {
      await video.play();
    } catch {
      if (dialog.open && !video.hidden) video.focus();
    }
  });
  video.addEventListener('playing', () => {
    if (!dialog.open || video.hidden) {
      video.pause();
      return;
    }
    if (document.activeElement === play) video.focus();
    play.hidden = true;
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('keydown', event => {
    if (event.target === video || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    show(index + (event.key === 'ArrowRight' ? 1 : -1));
  });
  photo.addEventListener('touchstart', event => {
    const point = event.changedTouches[0];
    start = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
  }, { passive: true });
  photo.addEventListener('touchcancel', () => { start = null; });
  photo.addEventListener('touchend', event => {
    if (!start) return;
    const point = event.changedTouches[0];
    const dx = point.clientX - start.x;
    const dy = point.clientY - start.y;
    start = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) show(index + (dx < 0 ? 1 : -1));
  }, { passive: true });
})();
