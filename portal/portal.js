/* Public portal client. Only a Supabase publishable key belongs here after setup.
   Never put a service_role/secret key in this file. */
const SUPABASE_URL = 'https://pseknwikhzfkqqgnevwt.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_Pf3siffzkKJ90W2nm_FB4g_he7887XY';
const BUCKET = 'client-documents';

const $ = (id) => document.getElementById(id);
const loginCard = $('loginCard');
const resetCard = $('resetCard');
const dashboard = $('dashboard');
const configWarning = $('configWarning');
let client = null;
let passwordRecoveryActive = false;
let firstAccessInviteActive = false;
let projectLoadGeneration = 0;
let currentUser = null;
let pendingNotificationNotices = [];
let pendingReviewDocument = null;

function updateFingerprint(update) {
  return [update.created_at || '', update.title || '', update.message || ''].join('|');
}

function updateSeenKey(userId, projectId) {
  return `connectplus.portal.updates.${userId}.${projectId}`;
}

function notificationSeenKey(userId, projectId, kind) {
  return kind === 'project'
    ? updateSeenKey(userId, projectId)
    : `connectplus.portal.${kind}.${userId}.${projectId}`;
}

function findUnseenNotifications(userId, projectId, kind, records, fingerprint) {
  const key = notificationSeenKey(userId, projectId, kind);
  const fingerprints = records.map(fingerprint);
  try {
    const saved = localStorage.getItem(key);
    if (saved === null) {
      // Existing records become a baseline; only later changes are announced as new.
      localStorage.setItem(key, JSON.stringify(fingerprints.slice(0, 100)));
      return [];
    }
    const seen = new Set(JSON.parse(saved));
    return records.filter((record) => !seen.has(fingerprint(record)));
  } catch {
    return [];
  }
}

function markPendingNotificationsSeen() {
  for (const notice of pendingNotificationNotices) {
    const key = notificationSeenKey(currentUser.id, notice.projectId, notice.kind);
    try {
      const saved = localStorage.getItem(key);
      const seen = new Set(saved ? JSON.parse(saved) : []);
      for (const fingerprint of notice.fingerprints) seen.add(fingerprint);
      localStorage.setItem(key, JSON.stringify([...seen].slice(-100)));
    } catch {
      // The portal still works if this browser blocks local storage.
    }
  }
  pendingNotificationNotices = [];
  document.querySelectorAll('.notification-event-new').forEach((event) => {
    event.classList.remove('notification-event-new');
    event.querySelector('.notification-new-badge')?.remove();
  });
  document.querySelectorAll('.notification-summary').forEach((summary) => {
    const title = summary.querySelector('strong');
    const message = summary.querySelector('p');
    if (title) title.textContent = 'Acompanhe tudo por aqui';
    if (message) message.textContent = 'Veja o andamento, os documentos liberados e o histórico do suporte.';
  });
}

function showUpdateNotice() {
  const notice = $('updateNotice');
  if (!pendingNotificationNotices.length) {
    notice.classList.add('hidden');
    return;
  }
  const count = pendingNotificationNotices.reduce((total, item) => total + item.fingerprints.length, 0);
  $('updateNoticeText').textContent = count === 1
    ? 'Há uma nova atualização, documento ou resposta em um dos seus projetos.'
    : `Há ${count} novas atualizações, documentos ou respostas nos seus projetos.`;
  notice.classList.remove('hidden');
}

function dismissUpdateNotice() {
  markPendingNotificationsSeen();
  $('updateNotice').classList.add('hidden');
}

function setMessage(id, message, isError = false) {
  const el = $(id);
  el.textContent = message;
  el.classList.toggle('error', isError);
}

function configured() {
  return Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY && window.supabase?.createClient);
}

function showLogin() {
  loginCard.classList.remove('hidden');
  resetCard.classList.add('hidden');
  dashboard.classList.add('hidden');
}

function showPasswordReset() {
  loginCard.classList.add('hidden');
  dashboard.classList.add('hidden');
  resetCard.classList.remove('hidden');
  updatePasswordScreen();
}

function hasPasswordRecoveryUrl() {
  const params = new URLSearchParams(location.search);
  const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
  return params.get('flow') === 'password-recovery'
    || ['recovery', 'invite'].includes(hashParams.get('type'));
}

function isFirstAccessInvite() {
  const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
  return firstAccessInviteActive || hashParams.get('type') === 'invite';
}

function updatePasswordScreen() {
  const firstAccess = isFirstAccessInvite();
  $('resetTitle').textContent = firstAccess ? 'Criar senha de acesso' : 'Redefinir senha';
  $('resetDescription').textContent = firstAccess
    ? 'Defina uma senha pessoal para acompanhar seu projeto.'
    : 'Informe sua nova senha para continuar.';
  $('resetButton').textContent = firstAccess ? 'Criar minha senha' : 'Salvar nova senha';
}

function showDashboard(email) {
  loginCard.classList.add('hidden');
  resetCard.classList.add('hidden');
  dashboard.classList.remove('hidden');
  $('userEmail').textContent = email || '';
}

function formatDate(value) {
  if (!value) return 'A combinar';
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.valueOf()) ? 'A combinar' : date.toLocaleDateString('pt-BR');
}

function formatDateTime(value) {
  if (!value) return 'Data indisponível';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? 'Data indisponível' : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function documentFingerprint(document) {
  return [document.storage_path || '', document.title || '', document.created_at || ''].join('|');
}

function supportFingerprint(request) {
  return [request.id || '', request.status || '', request.updated_at || request.created_at || ''].join('|');
}

function renderNotificationCenter(projectNode, updates, documents, supportRequests, unseenEvents, acknowledgements = []) {
  supportRequests = supportRequests || [];
  const acknowledgementsByDocument = new Map(acknowledgements.map((record) => [record.document_id, record]));
  const section = document.createElement('section');
  section.className = 'client-notification-center';
  section.setAttribute('aria-label', 'Novidades do projeto');
  const items = [
    ...updates.map((record) => ({ kind: 'project', fingerprint: updateFingerprint(record), title: record.title || 'Andamento do projeto atualizado', message: record.message || '', date: record.created_at, record })),
    ...documents.map((record) => {
      const isContract = /contrato/i.test(`${record.title || ''} ${record.file_name || ''}`) && /\.pdf$/i.test(record.file_name || '');
      const acknowledgement = isContract ? acknowledgementsByDocument.get(record.id) : null;
      return {
        kind: 'documents', fingerprint: documentFingerprint(record),
        title: acknowledgement ? 'Leitura do contrato confirmada' : record.title || 'Novo documento disponível',
        message: acknowledgement
          ? `Leitura confirmada em ${formatDateTime(acknowledgement.acknowledged_at)}. A assinatura será presencial, em papel.`
          : isContract
            ? 'Contrato disponível para revisão. A assinatura será presencial, em papel.'
            : 'Documento liberado para consulta neste portal.',
        date: acknowledgement?.acknowledged_at || record.created_at, record, isContract, acknowledgement,
      };
    }),
    ...supportRequests.filter((record) => record.updated_at && record.created_at
      && new Date(record.updated_at).valueOf() - new Date(record.created_at).valueOf() > 2000).map((record) => ({
      kind: 'support', fingerprint: supportFingerprint(record), title: 'A equipe atualizou seu atendimento',
      message: `O chamado “${record.subject || 'Suporte técnico'}” está com o status: ${record.status || 'Em análise'}.`,
      date: record.updated_at, record,
    })),
  ].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  const unseen = new Set(unseenEvents.map((event) => `${event.kind}:${event.fingerprint}`));
  const newCount = unseen.size;
  const header = document.createElement('div');
  header.className = 'client-notification-heading';
  const titleBlock = document.createElement('div');
  const eyebrow = document.createElement('p');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = 'AVISOS DO PROJETO';
  const title = document.createElement('h3');
  title.textContent = 'Novidades do seu projeto';
  const subtitle = document.createElement('p');
  subtitle.textContent = 'Atualizações, documentos e respostas da equipe em um só lugar.';
  titleBlock.append(eyebrow, title, subtitle);
  const count = document.createElement('span');
  count.className = 'notification-count';
  count.textContent = `${items.length} ${items.length === 1 ? 'aviso' : 'avisos'}`;
  header.append(titleBlock, count);

  const summary = document.createElement('div');
  summary.className = 'notification-summary';
  const summaryTitle = document.createElement('strong');
  summaryTitle.textContent = newCount ? `Você tem ${newCount} ${newCount === 1 ? 'novidade' : 'novidades'}` : 'Acompanhe tudo por aqui';
  const summaryText = document.createElement('p');
  summaryText.textContent = newCount
    ? 'Há uma nova atualização, documento ou resposta da equipe.'
    : 'Veja o andamento, os documentos liberados e o histórico do suporte.';
  summary.append(summaryTitle, summaryText);

  const filters = document.createElement('div');
  filters.className = 'notification-filters';
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', 'Filtrar avisos do projeto');
  const feed = document.createElement('div');
  feed.className = 'notification-feed';
  feed.setAttribute('aria-live', 'polite');
  const filterButtons = [];
  const filterOptions = [
    ['all', `Tudo · ${items.length}`],
    ['project', `Projeto · ${items.filter((item) => item.kind === 'project').length}`],
    ['documents', `Documentos · ${items.filter((item) => item.kind === 'documents').length}`],
    ['support', `Suporte · ${items.filter((item) => item.kind === 'support').length}`],
  ];
  let activeFilter = 'all';
  const renderFilter = () => {
    for (const button of filterButtons) button.setAttribute('aria-pressed', String(button.dataset.filter === activeFilter));
    for (const event of feed.children) event.hidden = activeFilter !== 'all' && event.dataset.kind !== activeFilter;
  };
  for (const [kind, label] of filterOptions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'notification-filter';
    button.dataset.filter = kind;
    button.textContent = label;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => { activeFilter = kind; renderFilter(); });
    filterButtons.push(button);
    filters.append(button);
  }
  for (const item of items) {
    const event = document.createElement('article');
    event.className = 'notification-event';
    event.dataset.kind = item.kind;event.auraFingerprint=item.fingerprint;event.auraTitle=item.title;
    const isNew = unseen.has(`${item.kind}:${item.fingerprint}`);
    if (isNew) event.classList.add('notification-event-new');
    const icon = document.createElement('span');
    icon.className = 'notification-event-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = item.kind === 'project' ? '↗' : item.kind === 'documents' ? '▤' : '✓';
    const content = document.createElement('div');
    content.className = 'notification-event-content';
    const eventTitle = document.createElement('h4');
    eventTitle.textContent = item.title;
    if (isNew) {
      const badge = document.createElement('span');
      badge.className = 'notification-new-badge';
      badge.textContent = 'Novo';
      eventTitle.append(' ', badge);
    }
    const message = document.createElement('p');
    message.textContent = item.message;
    const date = document.createElement('small');
    date.textContent = formatDateTime(item.date);
    content.append(eventTitle, message);
    if (item.kind === 'documents') {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'notification-document-action';
      const needsReview = item.isContract && !item.acknowledgement;
      action.textContent = needsReview ? 'Revisar contrato e confirmar leitura' : 'Baixar documento';
      action.addEventListener('click', () => needsReview
        ? openReviewDialog(item.record)
        : downloadDocument(item.record, action));
      if(/^(Proposta|Recibo) · .+ · PDF com assinatura$/.test(item.record.title)&&!needsReview)clientGov(content,item.record,false);else content.append(action);
    }
    content.append(date);
    event.append(icon, content);
    feed.append(event);
  }
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'notification-empty';
    empty.textContent = 'As novidades do seu projeto aparecerão aqui.';
    feed.append(empty);
  }
  renderFilter();
  section.append(header, summary, filters, feed);
  projectNode.querySelector('.summary').after(section);
  return section;
}

function addEmpty(container, message) {
  // Auth can emit overlapping session events; keep each empty state single.
  if (container.querySelector('.empty')) return;
  const box = document.createElement('div');
  box.className = 'empty';
  box.textContent = message;
  container.append(box);
}

const materialNames={"interruptor inteligente":0,"hub zigbee":1,"tomada ou plugue inteligente":2,"controle ir universal":3,"trilho de cortina motorizada":4,"alexa echo dot":5,"painel central":6,"fechadura inteligente":7,"caixa de som embutida":8,"amplificador ou receiver":9,"camera wi fi":10,"sensor inteligente":11,"echo show":12,"modulo para portao de garagem":13,"access point wi fi":14,"roteador wi fi sistema mesh":15,"fita led inteligente":16,"fonte para fita led":17,"modulo rele inteligente":18,"dimmer inteligente":19,"motor para cortina ou persiana":20,"cabo de rede cat5e cat6":21,"conectores e acessorios rj45":22,"materiais eletricos de instalacao":23};
function renderProject(project, updates, documents, unseenEvents = [], supportRequests = [], acknowledgements = []) {
  const node = $('projectTemplate').content.firstElementChild.cloneNode(true);
  node.dataset.projectId = String(project.id);
  node.querySelector('[data-field="code"]').textContent = project.code;
  node.querySelector('[data-field="title"]').textContent = project.title;
  node.querySelector('[data-field="status"]').textContent = project.status;
  const pct = Math.min(100, Math.max(0, Number(project.progress) || 0));
  node.querySelector('[data-field="progress"]').textContent = `${pct}%`;
  node.querySelector('[data-field="progressBar"]').style.width = `${pct}%`;
  node.querySelector('[data-field="nextStep"]').textContent = project.next_step || 'A equipe atualizará em breve';
  node.querySelector('[data-field="expectedDate"]').textContent = formatDate(project.expected_date);
  renderNotificationCenter(node, updates, documents, supportRequests, unseenEvents, acknowledgements);

  const proposal = project.approved_proposal;
  if (proposal && typeof proposal === 'object') {
    node.querySelector('[data-field="proposal"]').hidden = false;
    const details = node.querySelector('[data-field="proposalDetails"]');
    const summary = document.createElement('p');
    summary.textContent = proposal.summary || 'Automação residencial Connect Plus';
    details.append(summary);
    const meta = document.createElement('div');
    meta.className = 'proposal-meta';
    for (const [label, value] of [['Nº da proposta', proposal.code], ['Data da proposta', formatDate(proposal.date)], ['Aprovada em', proposal.approvedAt], ['Validade', proposal.validity], ['Prazo estimado', proposal.deadline], ['Forma de pagamento', proposal.payment]]) {
      if (!value) continue;
      const item = document.createElement('p');
      const strong = document.createElement('strong');
      strong.textContent = `${label}: `;
      item.append(strong, document.createTextNode(String(value)));
      meta.append(item);
    }
    details.append(meta);
    if (Array.isArray(proposal.items) && proposal.items.length) {

      const list=document.createElement('table')
      list.className='cpitems'
      list.setAttribute('aria-label','Itens da proposta')
      const head=list.createTHead().insertRow()
      for(const t of ['Descrição','Qtd.','Valor unitário','Subtotal']){
        const h=document.createElement('th');h.scope='col';h.textContent=t;head.append(h)
      }
      const body=list.createTBody()
      const rows=proposal.items.map(row=>{
        const desc=String(row.description||'Item')
        const norm=desc.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
        const service=/^(instalacao|mao de obra|configuracao|servico|montagem|manutencao)\b/.test(norm)
        const key=norm.replace(/[^a-z0-9]+/g,' ').trim();const idx=Object.hasOwn(materialNames,key)?materialNames[key]:-1;const device=idx>=0||/^interruptor(?:es)? inteligente/.test(norm)
        const art=service&&norm.includes('instalacao')?'instalacao':idx>0?'material-'+idx:device?'interruptor':''
        return {row,desc,service,device,art}
      })
      for(const {row,desc,service,device,art} of rows.sort((a,b)=>Number(a.service)-Number(b.service))){
        const tr=body.insertRow(),cell=tr.insertCell(),box=document.createElement('div'),label=document.createElement('div')
        cell.append(box);box.className='cpdesc'
        if(art){
          const button=document.createElement('button'),image=new Image()
          button.type='button';button.setAttribute('aria-label','Ampliar imagem de '+desc)
          image.alt=service?'Ilustração de instalação':desc+' · Imagem ilustrativa'
          image.onerror=()=>button.remove();image.src=art.startsWith('material-')?window.primeMaterials[Number(art.slice(9))]:art+'.webp'
          button.append(image);box.append(button)
          button.onclick=()=>{
            const dialog=document.createElement('dialog'),close=document.createElement('button'),caption=document.createElement('p')
            dialog.className='cpzoom';caption.textContent=desc+' · Imagem ilustrativa';close.textContent='Fechar'
            close.type='button';close.onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove()
            dialog.append(image.cloneNode(),caption,close);document.body.append(dialog);dialog.showModal()
          }
        }
        box.append(label)
        if(service||device){
          const tag=document.createElement('small');tag.textContent=service?'Mão de obra':/^(cabo |conectores |materiais )/.test(desc.toLowerCase())?'Material':'Equipamento';label.append(tag)
        }
        label.append(document.createTextNode(desc))
        if(device){const note=document.createElement('em');note.textContent='Imagem ilustrativa';label.append(note)}
        for(const [key,val] of [['Qtd.',row.quantity],['Valor unitário',formatCurrency(row.unitPrice)],['Subtotal',formatCurrency(row.total)]]){
          const td=tr.insertCell();td.dataset.label=key;td.textContent=val
        }
      }
      details.append(list);
    }
    if (Number.isFinite(Number(proposal.total))) {
      if(Number(proposal.discount)>0){const line=document.createElement('p');line.textContent='Subtotal: '+formatCurrency(proposal.subtotal)+' · '+proposal.discountLabel+': - '+formatCurrency(proposal.discount);details.append(line);}
      const total = document.createElement('p');
      total.className = 'proposal-total';
      total.textContent=proposal.decision&&proposal.decision!=='approved'?'Total da proposta':'Total aprovado';const amount=document.createElement('strong');amount.textContent=formatCurrency(proposal.total);total.append(amount);
      details.append(total);
      for(const doc of documents.filter(x=>x.title==='Proposta · '+proposal.code+' · PDF com assinatura').sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,1))clientGov(details,doc,false)
      primeDecision(details,proposal,project);
    }
  }

  const updatesBox = node.querySelector('[data-field="updates"]');
  updatesBox.id = `updates-${String(project.id).replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  node.querySelector('[data-field="updatesCount"]').textContent = `${updates.length} ${updates.length === 1 ? 'registro' : 'registros'}`;
  if (!updates.length) addEmpty(updatesBox, 'Nenhuma atualização publicada até o momento.');
  for (const [index, update] of updates.entries()) {
    const item = $('updateTemplate').content.firstElementChild.cloneNode(true);
    const isNew = unseenEvents.some((event) => event.kind === 'project' && event.fingerprint === updateFingerprint(update));
    item.classList.toggle('update-new', isNew);
    item.classList.toggle('update-latest', index === 0 && !isNew);
    item.querySelector('[data-field="title"]').textContent = update.title;
    item.querySelector('[data-field="message"]').textContent = update.message;
    item.querySelector('[data-field="date"]').textContent = formatDate(update.created_at?.slice(0, 10));
    const badge = item.querySelector('[data-field="badge"]');
    if (isNew) {
      badge.textContent = 'Nova';
      badge.hidden = false;
    } else if (index === 0) {
      badge.textContent = 'Mais recente';
      badge.hidden = false;
    }
    updatesBox.append(item);
  }

  const docsBox = node.querySelector('[data-field="documents"]');
  if (!documents.length) addEmpty(docsBox, 'Nenhum documento foi liberado para consulta.');
  for (const doc of documents) {
    const row = document.createElement('div');
    row.className = 'document';
    const name = document.createElement('span');
    name.textContent = doc.title;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button secondary';
    button.textContent = 'Baixar documento';
    button.addEventListener('click', () => downloadDocument(doc, button));
    row.append(name, button);
    docsBox.append(row);
  }
  node.querySelector('.updates-section')?.remove();
  docsBox.previousElementSibling?.remove();
  docsBox.remove();
  $('projectList').append(node);
  const form = node.querySelector('[data-field="supportForm"]');
  enhanceSupportSection(node);
  form.addEventListener('submit', (event) => submitSupport(event, project.id, node));
  loadSupportHistory(project.id, node, supportRequests);
}

function enhanceSupportSection(projectNode) {
  const section = projectNode.querySelector('.support-section');
  const form = section.querySelector('[data-field="supportForm"]');
  const history = section.querySelector('[data-field="supportHistory"]');
  section.classList.add('support-center');
  section.querySelector('h3').textContent = 'Central de suporte';
  const intro = section.querySelector('.sub');
  intro.textContent = 'Envie sua solicitação e acompanhe o atendimento por aqui.';

  const workspace = document.createElement('div');
  workspace.className = 'support-workspace';
  const formCard = document.createElement('div');
  formCard.className = 'support-form-card';
  const formTitle = document.createElement('h4');
  formTitle.textContent = 'Nova solicitação';
  formCard.append(formTitle, form);

  const side = document.createElement('aside');
  side.className = 'support-side';
  const steps = document.createElement('section');
  steps.className = 'support-steps-card';
  const stepsTitle = document.createElement('h4');
  stepsTitle.textContent = 'Etapas do atendimento';
  steps.append(stepsTitle);
  for (const [index, label] of ['Recebido', 'Em análise', 'Em atendimento', 'Concluído'].entries()) {
    const step = document.createElement('p');
    step.className = 'support-step';
    const number = document.createElement('span');
    number.textContent = String(index + 1);
    const text = document.createElement('span');
    text.textContent = label;
    step.append(number, text);
    steps.append(step);
  }
  side.append(steps, history);
  workspace.append(formCard, side);
  section.append(workspace);

  const phoneLabel = form.querySelector('label:nth-of-type(2)');
  if (phoneLabel) phoneLabel.firstChild.textContent = 'Telefone para retorno (opcional)';
  const descriptionLabel = form.querySelector('label:nth-of-type(3)');
  if (descriptionLabel) descriptionLabel.firstChild.textContent = 'Descreva o que aconteceu';
  const textarea = form.querySelector('textarea');
  if (textarea) textarea.placeholder = 'Ex.: a luz da sala não responde pelo aplicativo desde ontem.';
  form.querySelector('button[type="submit"]').textContent = 'Enviar solicitação';
}

function supportStatusClass(status) {
  const normalized = String(status || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (normalized === 'concluido') return 'done';
  if (normalized === 'em analise' || normalized === 'em atendimento') return 'progress';
  return 'received';
}

function formatCurrency(value) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0);
}

async function loadSupportHistory(projectId, node, supportRequests = null) {
  let data = supportRequests;
  let error = null;
  if (!data) {
    try { data = await loadClientSupportRequests(projectId); }
    catch (loadError) { error = loadError; }
  }
  const box = node.querySelector('[data-field="supportHistory"]');
  box.replaceChildren();
  box.classList.add('support-history-card');
  const title = document.createElement('h4');
  title.textContent = 'Seus atendimentos';
  box.append(title);
  if (error || !data?.length) {
    const empty = document.createElement('p');
    empty.className = 'support-history-empty';
    empty.textContent = error ? 'Não foi possível carregar o histórico agora.' : 'As solicitações enviadas aparecerão aqui.';
    box.append(empty);
    return;
  }
  for (const request of data.slice(0, 5)) {
    const row = document.createElement('article');
    row.className = 'support-history-row';
    const summary = document.createElement('div');
    const subject = document.createElement('strong');
    subject.textContent = request.subject || 'Solicitação de suporte';
    const date = document.createElement('small');
    date.textContent = formatDate(request.created_at?.slice(0, 10));
    summary.append(subject, date);
    const status = document.createElement('span');
    status.className = `support-status ${supportStatusClass(request.status)}`;
    status.textContent = request.status || 'Recebido';
    row.append(summary, status);
    box.append(row);
  }
}

async function submitSupport(event, projectId, node) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const values = new FormData(form);
  const messageBox = node.querySelector('[data-field="supportMessage"]');
  button.disabled = true;
  messageBox.textContent = 'Enviando sua solicitação…';
  messageBox.classList.remove('error', 'success');
  try {
    const { error } = await client.from('support_requests').insert({
      project_id: projectId,
      user_id: currentUser.id,
      subject: String(values.get('subject') || '').trim(),
      contact_phone: String(values.get('phone') || '').trim(),
      message: String(values.get('message') || '').trim(),
    });
    if (error) throw error;
    form.reset();
    messageBox.textContent = 'Solicitação enviada. A equipe Connect Plus poderá acompanhar o atendimento.';
    messageBox.classList.add('success');
    await loadSupportHistory(projectId, node);
  } catch {
    messageBox.textContent = 'Não foi possível enviar agora. Verifique sua conexão e tente novamente.';
    messageBox.classList.add('error');
  } finally {
    button.disabled = false;
  }
}

async function openReviewDialog(doc) {
  pendingReviewDocument = doc;
  const dialog = $('reviewDialog');
  $('reviewDocumentTitle').textContent = doc.title || 'Contrato Connect Plus';
  $('reviewDocumentFile').textContent = doc.file_name || 'Arquivo protegido no portal';
  $('reviewConsent').checked = false;
  $('reviewStatus').textContent = '';
  $('reviewStatus').classList.remove('error', 'success');
  $('confirmReview').hidden = false;
  $('confirmReview').disabled = false;
  $('confirmReview').textContent = 'Confirmar que revisei';
  $('reviewClose').textContent = 'Voltar ao contrato';
  dialog.showModal();
}

async function callClientReview(payload) {
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Sua sessão expirou. Entre novamente no portal.');
  const response = await fetch(`${SUPABASE_URL}/functions/v1/client-projects`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Não foi possível registrar a confirmação agora.');
  return result;
}

async function loadClientSupportRequests(projectId) {
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Sua sessão expirou. Entre novamente no portal.');
  const response = await fetch(`${SUPABASE_URL}/functions/v1/client-projects`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify({ action: 'client_support_list', projectId }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Não foi possível carregar seus atendimentos.');
  return result.requests || [];
}

async function confirmClientReview() {
  const button = $('confirmReview');
  const status = $('reviewStatus');
  if (!pendingReviewDocument) return;
  if (!$('reviewConsent').checked) {
    status.textContent = 'Marque o termo para confirmar que revisou o documento e está ciente da assinatura presencial.';
    status.classList.add('error');
    return;
  }
  button.disabled = true;
  button.textContent = 'Registrando confirmação…';
  status.textContent = '';
  status.classList.remove('error', 'success');
  try {
    const result = await callClientReview({
      action: 'client_acknowledge_document_review',
      documentId: pendingReviewDocument.id,
      accepted: true,
    });
    const receipt = result.acknowledgement?.id ? String(result.acknowledgement.id) : 'registrado';
    status.textContent = result.alreadyAcknowledged
      ? 'A leitura desta versão já consta como confirmada pela sua conta.'
      : `Confirmação de leitura registrada. Protocolo ${receipt}. A assinatura será presencial, em papel.`;
    status.classList.add('success');
    button.hidden = true;
    $('reviewClose').textContent = 'Concluir';
    try { await loadProjects(currentUser); } catch { /* The recorded review remains confirmed if a later refresh fails. */ }
  } catch (error) {
    status.textContent = error.message || 'Não foi possível registrar a confirmação.';
    status.classList.add('error');
    button.disabled = false;
    button.textContent = 'Confirmar que revisei';
  }
}

async function downloadDocument(doc, button) {
  const idleLabel = button.textContent;
  button.disabled = true;
  button.textContent = 'Verificando acesso…';
  try {
    const { data, error } = await client.storage.from(BUCKET).download(doc.storage_path);
    if (error) throw error;
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = doc.file_name || doc.title || 'documento';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {
    showError('Não foi possível baixar este documento. Confira sua conexão ou fale com a Connect Plus.');
  } finally {
    button.disabled = false;
    button.textContent = idleLabel;
  }
}

async function loadProjects(user) {
  const requestGeneration = ++projectLoadGeneration;
  $('projectList').replaceChildren();
  $('welcome').textContent = 'Projetos liberados para você';
  const { data: memberships, error: membershipError } = await client
    .from('project_members')
    .select('project_id, projects!inner(id, code, title, status, progress, next_step, expected_date, approved_proposal)')
    .eq('user_id', user.id);
  if (membershipError) throw membershipError;
  if (requestGeneration !== projectLoadGeneration) return;
  const projects = (memberships || []).map((m) => m.projects).filter(Boolean);
  pendingNotificationNotices = [];
  if (!projects.length) {
    addEmpty($('projectList'), 'Nenhum projeto foi liberado para esta conta. Se precisar de ajuda, fale com a Connect Plus.');
    return;
  }
  for (const project of projects) {
    const [updatesResult, docsResult, supportResult] = await Promise.all([
      client.from('project_updates').select('title, message, created_at').eq('project_id', project.id).eq('visible_to_client', true).order('created_at', { ascending: false }),
      client.from('project_documents').select('id, title, file_name, storage_path, created_at').eq('project_id', project.id).eq('visible_to_client', true).order('created_at', { ascending: false }),
      loadClientSupportRequests(project.id).then((requests) => ({ data: requests, error: null }))
        .catch((error) => ({ data: null, error })),
    ]);
    const { data: updates, error: updatesError } = updatesResult;
    const { data: docs, error: docsError } = docsResult;
    const { data: supportRequests, error: supportError } = supportResult;
    if (updatesError || docsError) throw updatesError || docsError;
    const acknowledgementResult = await client.from('client_document_review_acknowledgements')
      .select('id, document_id, acknowledged_at, document_title, document_file_name, document_sha256, acknowledgement_text')
      .eq('project_id', project.id).eq('user_id', user.id).order('acknowledged_at', { ascending: false });
    if (requestGeneration !== projectLoadGeneration) return;
    const projectUpdates = updates || [];
    const projectDocuments = docs || [];
    const requests = supportRequests || [];
    const changedSupport = requests.filter((request) => request.updated_at && request.created_at
      && new Date(request.updated_at).valueOf() - new Date(request.created_at).valueOf() > 2000);
    const unseenEvents = [
      ...findUnseenNotifications(user.id, project.id, 'project', projectUpdates, updateFingerprint).map((record) => ({ kind: 'project', fingerprint: updateFingerprint(record) })),
      ...findUnseenNotifications(user.id, project.id, 'documents', projectDocuments, documentFingerprint).map((record) => ({ kind: 'documents', fingerprint: documentFingerprint(record) })),
      ...findUnseenNotifications(user.id, project.id, 'support', changedSupport, supportFingerprint).map((record) => ({ kind: 'support', fingerprint: supportFingerprint(record) })),
    ];
    for (const kind of ['project', 'documents', 'support']) {
      const fingerprints = unseenEvents.filter((event) => event.kind === kind).map((event) => event.fingerprint);
      if (fingerprints.length) pendingNotificationNotices.push({ projectId: project.id, kind, fingerprints });
    }
    if (acknowledgementResult.error) throw acknowledgementResult.error;
    renderProject(project, projectUpdates, projectDocuments, unseenEvents, supportError ? null : requests, acknowledgementResult.data || []);
  }
  if(dashboard.classList.contains('prime')){ $('updateNotice').classList.add('hidden'); window.dispatchEvent(new Event('aura-ready')); }else showUpdateNotice();
}

function showError(message) {
  $('errorText').textContent = message;
  $('errorDialog').showModal();
}

async function refreshSession() {
  if (passwordRecoveryActive || hasPasswordRecoveryUrl()) {
    passwordRecoveryActive = true;
    showPasswordReset();
    return;
  }
  if (!configured()) return;
  const { data, error } = await client.auth.getSession();
  if (error || !data.session) {
    showLogin();
    return;
  }
  try {
    currentUser = data.session.user;
    showDashboard(data.session.user.email);
    await loadProjects(data.session.user);
  } catch {
    showLogin();
    setMessage('loginMessage', 'Não foi possível carregar seus projetos. Tente novamente.', true);
  }
}

async function init() {
  firstAccessInviteActive = isFirstAccessInvite();
  passwordRecoveryActive = hasPasswordRecoveryUrl();
  if (passwordRecoveryActive) showPasswordReset();
  if (!configured()) {
    configWarning.classList.remove('hidden');
    $('loginButton').disabled = true;
    $('forgotPassword').disabled = true;
    setMessage('loginMessage', 'O portal está protegido e aguarda a configuração do serviço de acesso.');
    return;
  }
  client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true },
  });
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      passwordRecoveryActive = true;
      showPasswordReset();
      return;
    }
    if (passwordRecoveryActive) {
      showPasswordReset();
      return;
    }
    if (event === 'SIGNED_OUT') {
      projectLoadGeneration++;
      showLogin();
    }
    if (event === 'SIGNED_IN' && session) setTimeout(() => refreshSession(), 0);
  });
  if (!passwordRecoveryActive) await refreshSession();
}

$('loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!configured() || !client) return;
  const button = $('loginButton');
  button.disabled = true;
  button.textContent = 'Verificando acesso…';
  setMessage('loginMessage', '');
  try {
    const { error } = await client.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value });
    if (error) throw error;
    await refreshSession();
  } catch {
    setMessage('loginMessage', 'Não foi possível entrar. Confira os dados ou use a recuperação de senha.', true);
  } finally {
    button.disabled = false;
    button.textContent = 'Entrar com segurança';
  }
});

$('forgotPassword').addEventListener('click', async () => {
  if (!configured() || !client) return;
  const email = $('email').value.trim();
  if (!email) {
    setMessage('loginMessage', 'Informe seu e-mail para solicitar a recuperação de senha.');
    $('email').focus();
    return;
  }
  $('forgotPassword').disabled = true;
  try {
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}${location.pathname}?flow=password-recovery` });
    if (error) throw error;
    setMessage('loginMessage', 'Se este e-mail estiver cadastrado, você receberá instruções para redefinir a senha.');
  } catch {
    setMessage('loginMessage', 'Não foi possível solicitar a recuperação agora. Tente novamente mais tarde.', true);
  } finally {
    $('forgotPassword').disabled = false;
  }
});

$('resetForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!client) return;
  const firstAccess = isFirstAccessInvite();
  const password = $('newPassword').value;
  if (password.length < 12) {
    setMessage('resetMessage', 'Use uma senha com pelo menos 12 caracteres.', true);
    return;
  }
  try {
    const { error } = await client.auth.updateUser({ password });
    if (error) throw error;
    $('newPassword').value = '';
    setMessage('loginMessage', firstAccess
      ? 'Senha criada. Entre no portal com seu e-mail e a nova senha.'
      : 'Senha atualizada. Entre novamente com sua nova senha.');
    setMessage('resetMessage', '');
    firstAccessInviteActive = false;
    passwordRecoveryActive = false;
    history.replaceState(null, '', location.pathname);
    await client.auth.signOut();
    showLogin();
  } catch {
    setMessage('resetMessage', 'Não foi possível atualizar a senha. Solicite um novo link de recuperação.', true);
  }
});

$('logoutButton').addEventListener('click', async () => {
  if (!client) return;
  await client.auth.signOut();
  $('projectList').replaceChildren();
  $('password').value = '';
  showLogin();
});

$('updateNoticeView').addEventListener('click', () => {
  const firstProjectId = pendingNotificationNotices[0]?.projectId;
  dismissUpdateNotice();
  if (!firstProjectId) return;
  [...$('projectList').children].find((project) => project.dataset.projectId === String(firstProjectId))
    ?.querySelector('.client-notification-center')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
});
$('updateNoticeDismiss').addEventListener('click', dismissUpdateNotice);
$('reviewClose').addEventListener('click', () => $('reviewDialog').close());
$('confirmReview').addEventListener('click', confirmClientReview);
$('downloadReviewDocument').addEventListener('click', () => {
  if (pendingReviewDocument) downloadDocument(pendingReviewDocument, $('downloadReviewDocument'));
});

init().catch(() => {
  configWarning.classList.remove('hidden');
  setMessage('loginMessage', 'Não foi possível iniciar o portal. Tente novamente mais tarde.', true);
});

const primeTerms=['ESCOPO E VALORES: esta proposta discrimina os serviços, materiais, quantidades, preços, prazo e forma de pagamento informados. Alterações ou itens fora do escopo dependem de aprovação prévia por escrito do cliente e podem ajustar valor e prazo.','GARANTIA: a mão de obra tem garantia total de 12 meses, contados da conclusão e aceite dos serviços: 90 dias de garantia legal mais 9 meses de garantia contratual complementar. Os equipamentos fornecidos têm garantia de 12 meses, contados da entrega ou instalação registrada. As garantias não reduzem direitos legais aplicáveis nem eventual garantia mais ampla do fabricante.','EXECUÇÃO: o início e o prazo dependem da aprovação, disponibilidade dos equipamentos, acesso ao local e condições técnicas verificadas. Serviços adicionais só serão executados após autorização do cliente.','ACEITE: a assinatura confirma a concordância com o escopo, valores, prazo, pagamento e garantias descritos. As partes recebem uma via deste documento.'];
function primeBook(p){
 const win=window.open('','_blank')
 if(!win)return alert('Permita abrir a apresentação em uma nova guia.')
 const e=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const br=n=>Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
 const rows=p.items||[], url=new URL('../',location.href).href
 const sheet=(title,body,photo='')=>'<section style="'+(photo?'background:linear-gradient(90deg,#100d09ef,#120f0833),url('+url+photo+') center/cover;color:white':'')+'"><small>CONNECT PLUS &nbsp; / &nbsp; '+e(p.code)+'</small><h1>'+title+'</h1>'+body+'</section>'
 const d=win.document
 d.write('<!doctype html><meta charset=utf-8><title>Proposta '+e(p.code)+'</title><style>@page{size:A4 landscape;margin:0}*{box-sizing:border-box;print-color-adjust:exact}body{background:#29241f;margin:0;color:#241d16;font:16px/1.45 Arial}section{margin:18px auto;padding:6%;background:#faf8f3;width:min(100%,1100px);min-height:min(70vw,760px);break-before:page;overflow-wrap:anywhere}section:first-of-type{break-before:auto}h1,h2{font:normal clamp(29px,4vw,56px) Georgia}h2{font-size:26px;color:#916634}small{letter-spacing:2px;color:#bd904d;font-weight:bold}td,th{border-bottom:1px solid #cfb993;padding:12px;text-align:right}td:first-child,th:first-child{text-align:left}table{width:100%;border-collapse:collapse}tr,p{break-inside:avoid}button{padding:14px;background:#edcb93;border:none;cursor:pointer;position:sticky;top:0}img{max-width:55%}@media print{button{display:none}section{margin:0;padding:16mm;width:297mm;min-height:209mm;font-size:15px}h1{font-size:37px}td{padding:8px}}@media(max-width:620px){td,th{padding:4px;font-size:12px}}</style><button onclick="window.print()">Imprimir / Salvar como PDF</button>'+
 sheet('Proposta comercial','<img width=220 src="'+url+'ConnectPlus_Logo_Horizontal_Site.png"><h1>'+e(p.client)+'</h1><p>'+e(p.date)+' · '+e(p.approvedAt?'Aprovada em '+p.approvedAt:'Para análise')+'</p>','connectplus-hero-elegancia-2026.webp')+
 sheet('A experiência Connect Plus','<p style="max-width:52%;font:italic 24px Georgia">“Nós não instalamos tecnologia. Nós projetamos a forma como você viverá nos próximos anos.”</p><p style="max-width:52%">'+e(p.summary)+'</p>','service-iluminacao-premium-2026.webp')+
 sheet('Soluções selecionadas',rows.map(i=>'<p style="display:flex;align-items:center;gap:20px">'+(/^instala/i.test(i.description)?'<img width=100 src="'+url+'portal/instalacao.webp">':/^interruptor inteligente/i.test(i.description)?'<img width=100 src="'+url+'portal/interruptor.webp">':'')+e(i.quantity)+' × '+e(i.description)+'</p>').join(''))+
 sheet('Investimento','<table><tr><th>Descrição<th>Qtd.<th>Unitário<th>Subtotal</tr>'+rows.map(i=>'<tr><td>'+e(i.description)+'<td>'+e(i.quantity)+'<td>'+br(i.unitPrice)+'<td>'+br(i.total)+'</tr>').join('')+'</table>'+(p.discount>0?'<p style="text-align:right">Subtotal: '+br(p.subtotal)+'<br><b>'+e(p.discountLabel)+': - '+br(p.discount)+'</b></p>':'')+'<h2>Total • '+br(p.total)+'</h2>Prazo: '+e(p.deadline)+' • Pagamento: '+e(p.payment)+' • Validade: '+e(p.validity))+
 sheet('Da aprovação à entrega','<p>01 &nbsp; Planejamento e definição das datas</p><p>02 &nbsp; Execução dos serviços contratados</p><p>03 &nbsp; Testes e orientação de uso</p><p><a style="color:#edcb93" href="'+url+'portal/">Acompanhe seu projeto no Portal do Cliente →</a></p>','connectplus-hero-elegancia-2026.webp')+
 sheet('Garantia e aceite',primeTerms.map(t=>'<p>'+e(t)+'</p>').join('')+'<p>'+e(p.decidedAt?'Resposta registrada em '+new Date(p.decidedAt).toLocaleString('pt-BR'):'')+'</p><hr>Connect Plus • Salvador, BA • CNPJ 69.906.688/0001-70<br>(71) 99334-2920 • connectplusautomacao26@gmail.com')+sheet('Assinaturas','<p>Proposta '+e(p.code)+' · '+e(p.client)+' · '+br(p.total)+'</p><div style="display:flex;gap:32px;margin-top:60px">'+['Connect Plus','Cliente'].map(t=>'<div style="flex:1;text-align:center"><div style="height:125px;border:1px dashed #ae9163;border-radius:12px"></div><p>'+t+'</p></div>').join('')+'</div><p>Confira o PDF original em validar.iti.gov.br.</p>'))
 d.close();win.opener=null
}

function primeDecision(details,p,project){
 const section=details.closest('.client-proposal')
 const names={approved:'Proposta aprovada',pending:'Aguardando aprovação',revision:'Alteração solicitada',declined:'Proposta recusada'}
 const make=(tag,text,parent=details)=>{const n=document.createElement(tag);n.textContent=text;parent.append(n);return n}
 const action=(text,f,parent)=>{const b=make('button',text,parent);b.type='button';b.className='button';b.style.cssText='margin:6px 6px 6px 0;background:#252119;color:#ffe1a5';b.onclick=f;return b}
 const heading=section.querySelector('h3')
 heading.textContent=names[p.decision]||'Proposta aprovada'
 if(p.expiresOn)make('p','Válida até '+p.expiresOn.split('-').reverse().join('/'))

 const expired=p.decision==='pending'&&p.expiresOn<new Date().toLocaleDateString('sv-SE',{timeZone:'America/Bahia'})
 if(expired)heading.textContent='Validade encerrada. Solicite uma nova proposta.'
 if(expired||p.decision&&!['approved','pending'].includes(p.decision))return
 const original=details.querySelector('[data-gov-original]')
 const top=make('div','')
 details.prepend(top)
 top.style.cssText='background:#211e18;color:#fff8ea;border-radius:14px;padding:18px;margin:12px 0;line-height:1.5;grid-column:1/-1'
 make('strong','Assinatura digital',top).style.cssText='color:#fff8ea;font:normal 23px Georgia'
 const note=make('p',original?'Baixe o original abaixo. No GOV.BR, selecione esse mesmo PDF.':'Salve a proposta em PDF e selecione o arquivo no GOV.BR.',top)
 note.style.cssText='color:#fff8ea;margin:8px 0;font-size:15px'
 const sign=action('Assinar pelo GOV.BR ↗',()=>window.open('https://assinador.iti.br/','_blank','noopener,noreferrer'),top)
 sign.style.cssText='display:inline-flex;background:#f1cf93;color:#201b13;padding:13px 18px;border:0;border-radius:10px;font-weight:bold;cursor:pointer;margin:5px 8px 5px 0'
 if(original){original.querySelector('a[href*="assinador.iti.br"]')?.remove();top.append(original)}
 else{
 action('Salvar proposta em PDF',()=>primeBook(p),top)
 action('Verificar no ITI ↗',()=>window.open('https://validar.iti.gov.br/','_blank','noopener,noreferrer'),top)
 }
 if(project)returnPanel(top,p,project)
 make('small','Assinar no GOV.BR e aprovar no portal são etapas separadas.',top).style.cssText='display:block;color:#eadfce;margin-top:9px'
 if(p.decision!=='pending')return
 const bar=make('div','')
 for(const [choice,label] of [['approved','Aprovar proposta'],['revision','Solicitar alteração'],['declined','Recusar proposta']])action(label,()=>{
 const dlg=make('dialog','',document.body);dlg.style.cssText='width:min(620px,94vw);max-height:88vh;border:none;border-radius:18px;background:#fbf8f2;color:#241f17;padding:26px'
 dlg.onclose=()=>dlg.remove()
 make('h2',label,dlg);make('p',p.code+' • '+formatCurrency(p.total)+' • '+p.payment+' • Prazo: '+p.deadline,dlg)
 let agree,reason
 if(choice==='approved'){
 primeTerms.forEach(t=>make('p',t,dlg))
 const l=make('label','',dlg);agree=make('input','',l);agree.type='checkbox';agree.style.width='auto';l.append(' Li e concordo com as condições desta proposta comercial.')
 }else{reason=make('textarea','',dlg);reason.placeholder=choice==='revision'?'Descreva a alteração desejada':'Motivo (opcional)';reason.maxLength=800;reason.style.width='100%'}
 const err=make('p','',dlg);err.role='alert'
 const ok=action(choice==='approved'?'Confirmar aprovação':choice==='declined'?'Confirmar recusa':'Enviar solicitação',async()=>{
 if(agree&&!agree.checked){err.textContent='Confirme a leitura dos termos.';return}
 if(choice==='revision'&&reason.value.trim().length<3){err.textContent='Descreva a alteração desejada.';return}
 ok.disabled=cancel.disabled=true
 try{
 const {error,data}=await client.rpc('cp_prime_decide',{rev:p.primeRevision,choice,terms:!!agree?.checked,commentary:reason?.value.trim()||''})
 if(error||!data)throw error
 p.decision=choice;p.decidedAt=data;heading.textContent=names[choice];bar.replaceChildren()
 if(choice==='approved'){p.approvedAt=new Date(data).toLocaleDateString('pt-BR',{timeZone:'America/Bahia'});details.querySelector('.proposal-total').firstChild.nodeValue='Total aprovado';make('p','Aura • Sua proposta foi aprovada. A equipe vai combinar os próximos passos.',bar)}
 else{top.remove();make('p','Sua resposta foi registrada para a equipe.',bar)}
 dlg.close()
 }catch{err.textContent='Não foi possível confirmar. Atualize o portal para verificar o status antes de tentar novamente.';ok.disabled=cancel.disabled=false}
 },dlg)
 const cancel=action('Cancelar',()=>dlg.close(),dlg);dlg.oncancel=e=>{if(ok.disabled)e.preventDefault()};dlg.showModal()
 },bar)
}

function clientGov(where,doc,sign){
 const box=document.createElement('div')
 box.style.cssText='margin:14px 0;padding:16px;border:1px solid #d8c7a6;border-radius:14px;background:#fffaf1;color:#28211a;line-height:1.55;overflow-wrap:anywhere'
 box.dataset.govOriginal=1;where.append(box)
 function add(tag,t){const n=document.createElement(tag);n.textContent=t;box.append(n);return n}
 add('strong',doc.title)
 add('p',sign?'Baixe o original e confira as assinaturas no ITI. Para assinar também, abra o GOV.BR, selecione o mesmo PDF e baixe a nova via. Envie a via assinada à equipe pelo canal combinado. Confirme sua decisão separadamente no portal.':'Baixe o PDF original para verificar a assinatura no ITI. Não use a opção de imprimir para gerar outra cópia.')
 const b=add('button','Baixar original');b.type='button';b.className='button secondary';b.onclick=()=>downloadDocument(doc,b)
 function link(t,url){const a=add('a',t);a.target='_blank';a.rel='noopener noreferrer';a.href=url;a.style.cssText='display:inline-block;padding:10px;color:#754d10;text-decoration:underline;font-weight:bold'}
 link('Verificar no ITI ↗','https://validar.iti.gov.br/')
 if(sign)link('Assinar pelo GOV.BR ↗','https://assinador.iti.br/')
}

function returnPanel(top,p,project){
 const uid=currentUser?.id
 if(!uid||!project?.id)return
 const box=document.createElement('div')
 box.style.cssText='border-top:1px solid #69563f;margin-top:14px;padding-top:14px;color:#fff7e9;overflow-wrap:anywhere'
 top.append(box)
 function add(tag,label,parent=box){const el=document.createElement(tag);el.textContent=label;parent.append(el);return el}
 const open=add('button','Devolver PDF assinado')
 open.type='button';open.style.cssText='padding:12px 17px;border:1px solid #edc986;border-radius:10px;color:#f8d89f;background:#211e18;cursor:pointer;font-weight:700'
 const status=add('div','');status.setAttribute('role','status');status.style.cssText='font-size:14px;color:#fee4b7;margin:8px 0'
 const form=add('div','');form.hidden=true
 open.setAttribute('aria-expanded','false')
 open.onclick=()=>{form.hidden=!form.hidden;open.setAttribute('aria-expanded',String(!form.hidden));open.textContent=form.hidden?'Devolver PDF assinado':'Fechar envio'}
 const label=add('label','Selecione o PDF baixado do GOV.BR · até 15 MB',form)
 label.style.cssText='display:block;color:white'
 const file=add('input','',label);file.type='file';file.accept='.pdf,application/pdf';file.style.cssText='display:block;width:100%;max-width:100%;box-sizing:border-box;color:#211e18;background:#fff9ee;padding:10px;border-radius:8px;margin:10px 0'
 const confirmBox=add('label','',form);confirmBox.style.cssText='display:block;color:#fff7e9;line-height:1.6'
 const agree=add('input','',confirmBox);agree.type='checkbox';agree.style.cssText='width:auto;margin-right:8px'
 confirmBox.append('Conferi o PDF assinado e quero enviá-lo à Connect Plus para a proposta '+project.code+'.')
 const send=add('button','Enviar PDF à equipe',form);send.type='button';send.style.cssText='padding:12px 17px;border:0;border-radius:10px;color:#221e18;background:#efcd8e;cursor:pointer;font-weight:bold;margin:10px 0'
 const error=add('div','',form);error.setAttribute('role','alert');error.style.color='#ffdcad'
 let busy=false,valid=null,seq=0
 function sync(){send.disabled=busy||!agree.checked||!valid;send.style.opacity=send.disabled?'.55':'1';file.disabled=agree.disabled=open.disabled=busy}
 const endpoint=async(mode,body)=>{
 const {data}=await client.auth.getSession()
 if(data.session?.user?.id!==uid||!box.isConnected)throw Error('Sessão alterada. Entre novamente no portal.')
 const q=new URLSearchParams({mode,id:project.id,code:project.code,rev:p.primeRevision||'legacy'})
 const r=await fetch(SUPABASE_URL+'/functions/v1/proposal-returns?'+q,{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/pdf'},body})
 if(!r.ok)throw Error(({401:'Entre novamente no portal.',403:'Sua conta não tem acesso a este projeto.',409:'A proposta mudou ou venceu. Atualize a página.',413:'Envie um PDF de até 15 MB.',422:'Use o PDF assinado baixado diretamente do GOV.BR.',429:'Limite de envios atingido. Fale com a equipe.'})[r.status]||'Não foi possível confirmar o envio. Atualize a página e confira o último recebimento.')
 return r.json()
 }
 sync()
 const date=t=>new Date(t).toLocaleString('pt-BR',{timeZone:'America/Bahia'})
 let queried=false
 open.addEventListener('click',async()=>{
 if(queried)return
 queried=true
 try{const rows=await endpoint('mine');if(!seq&&rows.length)status.textContent='Último envio recebido em '+date(rows[0].at)+' · consulte a equipe sobre a validação.'}catch{queried=false;if(!seq)status.textContent='Histórico indisponível no momento.'}
 })
 agree.onchange=sync
 file.onchange=async()=>{
 const current=++seq,f=file.files[0];valid=null;agree.checked=false;error.textContent='';sync()
 if(!f)return
 if(!/\.pdf$/i.test(f.name)||!f.size||f.size>15728640){error.textContent='Escolha um PDF de até 15 MB.';return}
 if((f.name.match(/(?:CP|REC)-\d+/ig)||[]).some(x=>x.toUpperCase()!==project.code.toUpperCase())){error.textContent='O número no arquivo não corresponde a '+project.code+'.';return}
 try{
 const raw=new TextDecoder('latin1').decode(await f.arrayBuffer())
 if(current!==seq)return
 if(!raw.startsWith('%PDF-')||!raw.trimEnd().endsWith('%%EOF')||!/\/ByteRange\s*\[\s*0\s+\d+\s+\d+\s+\d+\s*\]/.test(raw)||!/\/Contents\s*<\s*30/i.test(raw)){error.textContent='Não encontrei a estrutura de assinatura. Selecione o original baixado do GOV.BR.';return}
 valid=f;sync()
 }catch{error.textContent='Não consegui ler o PDF. Selecione o arquivo novamente.'}
 }
 send.onclick=async()=>{
 if(busy||!valid||!agree.checked||file.files[0]!==valid)return
 busy=true;sync();error.textContent='Enviando…'
 try{
 const result=await endpoint('send',valid.slice(0,valid.size,'application/pdf'))
 if(!result.received&&!result.duplicate)throw Error('Recebimento não confirmado.')
 status.textContent=(result.duplicate?'Este PDF já foi recebido.':'PDF recebido pela equipe.')+' A assinatura ainda precisa ser conferida.'
 valid=null;file.value='';agree.checked=false;error.textContent='';form.hidden=true;open.textContent='Enviar outra via';open.setAttribute('aria-expanded','false')
 }catch(e){error.textContent=e instanceof TypeError?'Confira sua conexão e o histórico antes de tentar novamente.':e.message}
 finally{busy=false;sync()}
 }
}
