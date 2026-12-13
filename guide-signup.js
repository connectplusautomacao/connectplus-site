(() => {
  const form = document.getElementById('guide-signup');
  const channel = form.elements.channel;
  const contact = form.elements.contact;
  const label = document.getElementById('guide-contact-label');
  const status = document.getElementById('guide-signup-status');
  const download = document.getElementById('guide-download');
  const couponCode = document.getElementById('guide-coupon-code');
  const endpoint = 'https://script.google.com/macros/s/AKfycbwyDuCsZNMLtoeGKf4O9E-ZPQ8-I8dcyTPe2la0QlxhucNe1vaRzNqgG6H3bpXydMrgcw/exec?fluxo=guia';
  let requestId = crypto.randomUUID();

  function updateChannel(clear = true) {
    const email = channel.value === 'email';
    contact.type = email ? 'email' : 'tel';
    contact.autocomplete = email ? 'email' : 'tel';
    contact.placeholder = email ? 'voce@exemplo.com' : '(71) 90000-0000';
    label.textContent = email ? 'Seu e-mail' : 'Seu WhatsApp';
    if (clear) contact.value = '';
  }

  channel.addEventListener('change', () => updateChannel());
  form.addEventListener('input', () => {
    contact.setCustomValidity('');
    form.elements.name.setCustomValidity('');
    requestId = crypto.randomUUID();
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const name = form.elements.name.value.trim();
    const value = contact.value.trim();
    if (name.length < 2) form.elements.name.setCustomValidity('Informe seu nome.');
    if (channel.value === 'whatsapp' && (!/^[0-9+(). -]+$/.test(value) || !/^\d{10,15}$/.test(value.replace(/\D/g, '')))) {
      contact.setCustomValidity('Informe um WhatsApp válido com DDD.');
    }
    if (!form.reportValidity()) return;

    const payload = { id: requestId, name, channel: channel.value, contact: value, coupon: form.elements.coupon.checked };
    form.inert = true;
    status.textContent = 'Enviando seu cadastro…';
    try {
      const response = await fetch(endpoint, {
        method: 'POST', credentials: 'omit', body: JSON.stringify(payload), signal: AbortSignal.timeout(25000)
      });
      if (!response.ok || (await response.json()).ok !== true) throw new Error('Cadastro não confirmado');
      form.reset();
      form.hidden = true;
      couponCode.hidden = !payload.coupon;
      download.hidden = false;
      status.textContent = 'Cadastro concluído. Seu guia está pronto para baixar.';
      download.focus();
    } catch {
      status.textContent = 'O cadastro não foi confirmado. Tente novamente em instantes.';
    } finally {
      form.inert = false;
    }
  });

  updateChannel(false);
})();
