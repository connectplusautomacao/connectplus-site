document.querySelector('.hero-service-strip')?.remove();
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
    img.src = src.replace('.png','-previa.webp');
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
  const demo = cards[1].cloneNode(true);
  demo.querySelector('figcaption').textContent = 'Echo Pop em ação';
  cards.splice(2, 0, demo);
  const player = document.createElement('iframe');
  player.title = 'Echo Pop em ação | Amazon Alexa';
  player.allow = 'fullscreen; encrypted-media; picture-in-picture';
  player.referrerPolicy = 'strict-origin-when-cross-origin';
  player.style.cssText = 'display:block;position:relative;width:100%;height:100%;min-height:220px;border:0;background:#100e0c';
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
    if (!paused && index !== 2 && index <= slides.length && !document.hidden) {
      timer = setTimeout(() => { if (dialog.open) show(index + 1); }, 8000);
    }
  }
  pause.onclick = () => { paused = !paused; schedule(); };
  document.addEventListener('visibilitychange', () => { if (dialog.open) schedule(); });

  const segments = cards.map(() => progress.appendChild(document.createElement('span')));

  function show(selected) {
    index = (selected + cards.length) % cards.length;
    const card = cards[index];
    player.remove();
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
    if (card === demo) {
      photo.hidden = true;
      player.src = 'https://www.youtube-nocookie.com/embed/JTIO7rKxicI?playsinline=1&rel=0';
      photo.after(player);
      const external = action.cloneNode(false);
      external.href = 'https://www.youtube.com/watch?v=JTIO7rKxicI';
      external.textContent = 'Abrir no YouTube';
      position.append(external);
    } else if (index <= slides.length) {
      action.textContent = ['Conhecer a campanha','Consultar condições','Solicitar orçamento'][index > 2 ? index - 1 : index];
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
    player.remove();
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

// Prime solutions
(() => {
  const old = document.getElementById('solucoes');
  if (!old) return;
  const host = document.createElement('section');
  host.id = old.id;
  host.setAttribute('aria-label','Soluções Connect Plus');
  host.attachShadow({mode:'open'}).innerHTML = "<style>\n*{box-sizing:border-box}:host{display:block;scroll-margin-top:90px;text-align:left;line-height:normal;margin:0;background:#090e13;color:#f8f2e9;font-family:Arial,sans-serif}.prime{width:min(90%,1230px);margin:0 auto;padding:clamp(32px,5vw,74px) 0}header{display:flex;align-items:end;justify-content:space-between;gap:18px;margin-bottom:32px;flex-wrap:wrap}\nsmall{display:flex;align-items:center;gap:14px;letter-spacing:.24em;color:#dfbf8b;font-size:11px;font-weight:600}small:before{content:'';width:42px;height:1px;background:#c49e65}.heading,h3{font:normal  clamp(37px,4.2vw,64px)/1.07 Georgia,serif;margin:16px 0 0;letter-spacing:-.038em}em{color:#eaca97}header a{color:#e8ca9d;border-bottom:1px solid #977d53;padding:0 0 8px;font-size:14px;text-decoration:none}\nsection{display:grid;grid-template-columns:repeat(3,1fr);gap:24px 20px}article{position:relative;overflow:hidden;background:#12191e;border-radius:10px;outline:1px solid #d6bb891f}figure{margin:0;aspect-ratio:1.78;overflow:hidden;position:relative}img{height:100%;width:100%;object-fit:cover;transition:transform .65s ease}figure:after{content:'';position:absolute;inset:0;background:linear-gradient(0deg,#12191e66,transparent 42%)}article:hover img,article:focus-within img{transform:scale(1.045)}article div{padding:22px 24px 25px}h3{font-size:clamp(23px,2.05vw,31px);margin:0;letter-spacing:-.025em}article a{color:inherit;text-decoration:none;display:flex;align-items:center;justify-content:space-between;gap:5px}article a:after{content:'';position:absolute;inset:0}article:focus-within{outline:2px solid #eaca97}span{color:#ddbc85;font:normal 22px Arial}p{font-size:15px;line-height:1.52;color:#c3c9cc;margin:12px 0 0;max-width:38ch}article:hover h3{color:#eaca97}\n@media(max-width:990px){section{grid-template-columns:repeat(2,1fr)}}@media(max-width:640px){section{grid-template-columns:1fr;gap:20px}article div{padding:19px 20px 22px}h3{font-size:26px}header{margin-bottom:24px}.heading{max-width:16ch}}@media(prefers-reduced-motion:reduce){article img{transition:none!important;transform:none!important}}\n</style><div class=\"prime\"><header><div><small>CONNECT PLUS &nbsp; / &nbsp; SOLUÇÕES</small><h2 class=\"heading\">Sua casa, <em>no seu ritmo.</em></h2></div><a href=\"https://wa.me/5571993342920\" target=\"_blank\" rel=\"noopener\">Conversar pelo WhatsApp &nbsp; ↗</a></header><section><article><figure><img alt=\"\" src=\"service-iluminacao-premium-2026.webp\"></figure><div><h3><a href=\"https://wa.me/5571993342920?text=Quero%20criar%20cenas%20de%20ilumina%C3%A7%C3%A3o%20para%20minha%20casa.\" aria-label=\"Iluminação — conversar pelo WhatsApp\" target=\"_blank\" rel=\"noopener\">Iluminação<span aria-hidden=\"true\">↗</span></a></h3><p>Do jantar à leitura, ajuste a luz de cada ambiente com um toque.</p></div></article><article><figure><img alt=\"\" src=\"service-sonorizacao-premium-2026.webp\"></figure><div><h3><a href=\"https://wa.me/5571993342920?text=Quero%20planejar%20o%20som%20ambiente%20da%20minha%20casa.\" aria-label=\"Som ambiente — conversar pelo WhatsApp\" target=\"_blank\" rel=\"noopener\">Som ambiente<span aria-hidden=\"true\">↗</span></a></h3><p>Ouça música na varanda sem alterar o volume da sala.</p></div></article><article><figure><img alt=\"\" src=\"service-cortinas-premium-2026.webp\"></figure><div><h3><a href=\"https://wa.me/5571993342920?text=Quero%20automatizar%20cortinas%20e%20persianas.\" aria-label=\"Cortinas e persianas — conversar pelo WhatsApp\" target=\"_blank\" rel=\"noopener\">Cortinas e persianas<span aria-hidden=\"true\">↗</span></a></h3><p>Deixe a luz da manhã entrar no horário que você escolher.</p></div></article><article><figure><img alt=\"\" src=\"service-fechaduras-premium-2026.webp\"></figure><div><h3><a href=\"https://wa.me/5571993342920?text=Quero%20conhecer%20as%20op%C3%A7%C3%B5es%20de%20fechaduras%20digitais.\" aria-label=\"Fechaduras digitais — conversar pelo WhatsApp\" target=\"_blank\" rel=\"noopener\">Fechaduras digitais<span aria-hidden=\"true\">↗</span></a></h3><p>Receba visitas com uma senha temporária, mesmo à distância.</p></div></article><article><figure><img alt=\"\" src=\"service-wifi-premium-2026.webp\"></figure><div><h3><a href=\"https://wa.me/5571993342920?text=Quero%20avaliar%20a%20cobertura%20de%20Wi-Fi%20da%20minha%20casa.\" aria-label=\"Wi-Fi residencial — conversar pelo WhatsApp\" target=\"_blank\" rel=\"noopener\">Wi-Fi residencial<span aria-hidden=\"true\">↗</span></a></h3><p>Planeje a cobertura do escritório à área de lazer.</p></div></article><article><figure><img alt=\"\" src=\"service-voz-alexa-premium-2026.webp\"></figure><div><h3><a href=\"https://wa.me/5571993342920?text=Quero%20integrar%20a%20Alexa%20%C3%A0%20automa%C3%A7%C3%A3o%20da%20minha%20casa.\" aria-label=\"Controle por voz — conversar pelo WhatsApp\" target=\"_blank\" rel=\"noopener\">Controle por voz<span aria-hidden=\"true\">↗</span></a></h3><p>Diga “Alexa, boa noite” para apagar as luzes e fechar as cortinas.</p></div></article></section></div>";
  old.replaceWith(host);
})();
