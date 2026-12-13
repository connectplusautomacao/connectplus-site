(() => {
  const form = document.getElementById('budget-form');
  const estimate = document.getElementById('budget-estimate');
  const summary = document.getElementById('budget-summary');
  const whatsapp = document.getElementById('budget-whatsapp');
  const contactUrl = whatsapp.href;
  const money = new Intl.NumberFormat('pt-BR', {
    style: 'currency', currency: 'BRL', maximumFractionDigits: 0
  });

  const items = [
    { name: 'lighting', label: 'Circuitos de iluminação', base: 1000, unit: 900 },
    { name: 'curtains', label: 'Cortinas e persianas motorizadas', base: 450, unit: 1200 },
    { name: 'audio', label: 'Zonas de áudio', base: 1600, unit: 1000 },
    { name: 'security', label: 'Câmeras de segurança', base: 1800, unit: 250 },
    { name: 'wifi', label: 'Pontos de Wi-Fi', base: 1100, unit: 350 }
  ];
  const phaseFactors = { 'Em construção': 1, 'Em reforma': 1.1, 'Imóvel pronto': 1.18 };

  function update() {
    const selected = items.map(item => ({
      ...item, quantity: form.elements[item.name].valueAsNumber
    })).filter(item => item.quantity > 0);
    const valid = form.checkValidity();

    if (!valid || selected.length === 0) {
      estimate.value = '—';
      summary.textContent = valid ? 'Adicione ao menos um item.' : 'Informe quantidades inteiras de 0 a 100.';
      whatsapp.href = contactUrl;
      return;
    }

    const property = form.elements.property.value;
    const phase = form.elements.phase.value;
    const subtotal = selected.reduce((sum, item) => sum + item.base + item.unit * item.quantity, 0);
    const midpoint = subtotal * phaseFactors[phase];
    const lower = Math.floor(midpoint * 0.85 / 100) * 100;
    const upper = Math.ceil(midpoint * 1.2 / 100) * 100;
    const choices = selected.map(item => item.label + ': ' + item.quantity);
    estimate.value = money.format(lower) + ' a ' + money.format(upper);
    summary.textContent = [property, phase, ...choices].join(' · ');

    const message = [
      'Olá! Usei o simulador da Connect Plus e gostaria de solicitar um orçamento.',
      '', 'Imóvel: ' + property, 'Fase: ' + phase, ...choices
    ].join('\n');
    whatsapp.href = contactUrl + '?text=' + encodeURIComponent(message);
  }

  form.addEventListener('input', update);
  form.addEventListener('submit', event => event.preventDefault());
  update();
})();

