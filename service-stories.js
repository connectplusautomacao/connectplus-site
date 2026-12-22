(() => {
  const section = document.getElementById('servicos-realizados');
  const dialog = document.getElementById('service-story');
  if (!section || typeof dialog?.showModal !== 'function') return;

  const campaign = document.createElement('div');
  campaign.id = 'campanha-alexa';
  campaign.style.cssText = 'margin:clamp(24px,4vw,52px) auto;width:min(92%,880px);scroll-margin-top:95px';
  campaign.innerHTML = '<h2>Campanha 2027 · Ganhe uma Alexa Echo Pop</h2><p>Na contratação de um projeto de automação residencial participante. Consulte as condições.</p><div class="service-proof-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(5px,1.4vw,18px)"></div>';
  const slides = [
    ['01-Lancamento.png','Lançamento','O futuro da sua casa começa agora.'],
    ['02-Alexa-Echo-Pop.png','Echo Pop','Ganhe uma Alexa Echo Pop na contratação de um projeto de automação residencial participante.'],
    ['03-Orcamento.png','Orçamento','Em 2027, viva o extraordinário. Construindo ou reformando? Solicite seu orçamento.']
  ];
  const grid = campaign.querySelector('.service-proof-grid');
  for (const [src,label,alt] of slides) {
    const tile = document.createElement('figure');
    tile.innerHTML = '<a><img loading="lazy" decoding="async" style="aspect-ratio:9/16;object-fit:contain;background:#100e0c"></a><figcaption style="text-align:center;padding:.7em 0;font-size:clamp(10px,2.6vw,15px)"></figcaption>';
    tile.querySelector('a').href = src;
    const img = tile.querySelector('img');
    img.alt = alt;
    img.src = src;
    tile.querySelector('figcaption').textContent = label;
    grid.append(tile);
  }
  const contact = document.createElement('a');
  contact.href = 'https://wa.me/5571993342920?text=Quero%20conhecer%20a%20campanha%20Alexa%202027';
  contact.target = '_blank';
  contact.rel = 'noopener';
  contact.textContent = 'Consultar condições pelo WhatsApp';
  contact.style.cssText = 'display:block;width:fit-content;margin:1rem auto;padding:12px 18px;border-radius:28px;color:#211609;background:#edcc93;font-weight:600;text-align:center';
  campaign.append(contact);
  const hero = document.querySelector('.hero') || document.querySelector('h1')?.closest('section');
  if (hero) hero.after(campaign);
  else (document.querySelector('.hero-service-strip') || section).before(campaign);
  const cards = [...grid.querySelectorAll('figure'), ...section.querySelectorAll('.service-proof-grid figure')];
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
  const action = contact.cloneNode(true);
  action.style.cssText = 'color:#edcc93;text-decoration:underline;margin-left:10px';
  const pause = document.createElement('button');
  pause.type = 'button';
  pause.style.cssText = 'display:inline-block;width:auto;height:auto;font:inherit;padding:3px;color:inherit;background:none;border:0;cursor:pointer;margin-left:8px;text-decoration:underline';
  let timer;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function schedule() {
    clearTimeout(timer);
    pause.textContent = paused ? 'Continuar' : 'Pausar';
    if (!paused && index < slides.length && !document.hidden) {
      timer = setTimeout(() => { if (dialog.open) show(index + 1); }, 8000);
    }
  }
  pause.onclick = () => { paused = !paused; schedule(); };
  document.addEventListener('visibilitychange', () => { if (dialog.open) schedule(); });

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
    if (index < slides.length) {
      action.textContent = ['Conhecer a campanha','Consultar condições','Solicitar orçamento'][index];
      position.append(pause,action);
    }
    schedule();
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
    clearTimeout(timer);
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
