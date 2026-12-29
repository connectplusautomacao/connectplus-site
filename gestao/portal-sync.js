import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cfg = window.CONNECTPLUS_PORTAL_SYNC || {};
const portalUrl = String(cfg.url || '').replace(/\/$/, '');
const portalKey = cfg.publishableKey || '';
const actionUrl = `${portalUrl}/functions/v1/client-projects`;
const documentBucket = 'client-documents';
const maxDocumentBytes = 15 * 1024 * 1024;
const safeText = (value) => String(value ?? '').trim();
let portalStorageClient = null;
let portalControlsInitialized = false;
let supportControlsInitialized = false;
let supportPollTimer = null;
let supportRequestsCache = [];
let supportUnseenIds = new Set();
let supportSeenStorageKey = '';
let supportFilter = 'open';
let portalRole = null;
let quoteObserver = null;
let documentProjectObserver = null;
let quoteClickHandler = null;

function hasPortalAdminAccess() {
  return portalRole === 'owner' || portalRole === 'admin';
}

function hasTeamSupportAccess() {
  return ['owner', 'admin', 'technician'].includes(portalRole);
}

function removePortalControls() {
  document.getElementById('cpApprovedNotice')?.remove();document.getElementById('cpWaDialog')?.close();
  quoteObserver?.disconnect();
  documentProjectObserver?.disconnect();
  quoteObserver = null;
  documentProjectObserver = null;
  const quotes = document.getElementById('savedQuotes');
  if (quotes && quoteClickHandler) quotes.removeEventListener('click', quoteClickHandler);
  if (quotes) {
    quotes.querySelectorAll('.portal-release').forEach((button) => button.remove());
    delete quotes.dataset.portalBound;
  }
  document.getElementById('publishPortalProgress')?.closest('.portal-progress-controls')?.remove();
  document.getElementById('portalSupportInbox')?.remove();
  document.getElementById('portalDocumentUpload')?.remove();
  delete window.__cpPublishPaymentReceipt;
  delete window.__cpUploadReceiptProof;
  if (supportPollTimer) clearInterval(supportPollTimer);
  supportPollTimer = null;
  supportControlsInitialized = false;
  supportRequestsCache = [];
  supportUnseenIds = new Set();
  supportSeenStorageKey = '';
  const supportBadge = document.getElementById('supportOpenBadge');
  if (supportBadge) { supportBadge.hidden = true; supportBadge.textContent = ''; }
  portalControlsInitialized = false;
}

function setPortalRole(role) {
  portalRole = role;
  if (!hasPortalAdminAccess()) removePortalControls();
  if (!hasTeamSupportAccess()) return;
  const initializeTeamControls = () => {
    initSupportControls();
    bindExecutionDiaryPublisher();
    window.__cpPublishPaymentReceipt = publishPaymentReceipt;
    window.__cpUploadReceiptProof = uploadReceiptProof;
    window.__cpUploadGeneratedReceipt = uploadGeneratedReceipt;
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeTeamControls, { once: true });
  } else {
    initializeTeamControls();
  }
  if (!hasPortalAdminAccess()) return;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
}

window.__cpPortalSetRole = setPortalRole;

function quoteFingerprint(q) {
  return JSON.stringify({
    number: q.number, date: q.date, client: q.client, email: q.email, summary: q.summary,
    payment: q.payment, deadline: q.deadline, validity: q.validity,
    items: (q.items || []).map((item) => ({ name: item.name, qty: item.qty, price: item.price })),
    ...(Number(q.discount) > 0 ? { discount: q.discount, discountType: q.discountType } : {}),
  });
}

function updateStatus(text, error = false) {
  document.querySelectorAll('.portal-sync-status').forEach((el) => {
    el.textContent = text;
    el.classList.toggle('error', error);
  });
}

async function callFunction(payload) {
  if (!hasPortalAdminAccess()) throw new Error('Esta ação está disponível somente para administradores.');
  if (!portalUrl || !portalKey) throw new Error('A conexão do portal precisa ser configurada.');
  if (!window.__getInternalAccessToken) throw new Error('Entre novamente na plataforma da equipe.');
  const token = await window.__getInternalAccessToken();
  if (!token) throw new Error('Sua sessão expirou. Entre novamente na plataforma da equipe.');
  const response = await fetch(actionUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: portalKey, Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Não foi possível completar a sincronização.');
  return result;
}

async function callSupportFunction(payload) {
  if (!hasTeamSupportAccess()) throw new Error('Esta área está disponível somente para contas ativas da equipe.');
  if (!['support_list', 'support_update'].includes(payload?.action)) throw new Error('Ação de suporte inválida.');
  if (!portalUrl || !portalKey) throw new Error('A conexão do portal precisa ser configurada.');
  if (!window.__getTeamSupportAccessToken) throw new Error('Entre novamente na plataforma da equipe.');
  const token = await window.__getTeamSupportAccessToken();
  if (!token) throw new Error('Sua sessão expirou. Entre novamente na plataforma da equipe.');
  const response = await fetch(actionUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: portalKey, Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Não foi possível carregar as solicitações de suporte.');
  return result;
}

async function callExecutionUpdateFunction(payload) {
  if (!hasTeamSupportAccess()) throw new Error('Esta ação está disponível somente para contas ativas da equipe.');
  if (payload?.action !== 'publish_execution_update') throw new Error('Ação de atualização técnica inválida.');
  if (!portalUrl || !portalKey) throw new Error('A conexão do portal precisa ser configurada.');
  if (!window.__getTeamSupportAccessToken) throw new Error('Entre novamente na plataforma da equipe.');
  const token = await window.__getTeamSupportAccessToken();
  if (!token) throw new Error('Sua sessão expirou. Entre novamente na plataforma da equipe.');
  const response = await fetch(actionUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: portalKey, Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Não foi possível publicar a atualização técnica.');
  return result;
}

async function callPaymentUpdateFunction(payload) {
  if (!hasTeamSupportAccess()) throw new Error('Esta ação está disponível somente para contas ativas da equipe.');
  if (payload?.action !== 'publish_payment_receipt') throw new Error('Ação de pagamento inválida.');
  if (!portalUrl || !portalKey) throw new Error('A conexão do portal precisa ser configurada.');
  if (!window.__getTeamSupportAccessToken) throw new Error('Entre novamente na plataforma da equipe.');
  const token = await window.__getTeamSupportAccessToken();
  if (!token) throw new Error('Sua sessão expirou. Entre novamente na plataforma da equipe.');
  const response = await fetch(actionUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: portalKey, Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Não foi possível avisar o cliente sobre o pagamento.');
  return result;
}

async function publishPaymentReceipt(receipt) {
  const saved = window.__cpPortalBridge?.getSavedQuotes().find((row) => row.id === receipt?.quoteId);
  if (!saved?.q?.portal?.projectId) throw new Error('Libere primeiro o orçamento no Portal do Cliente.');
  await callPaymentUpdateFunction({
    action: 'publish_payment_receipt', code: saved.id,
    receiptNumber: receipt.number, amount: receipt.amount, date: receipt.date, nature: receipt.nature,
  });
}

async function uploadReceiptProof() {
  const fileInput = document.getElementById('receiptProofFile');
  const receipt = window.__cpPortalBridge?.getReceipt();
  await uploadReceiptFile(fileInput?.files?.[0], receipt, `Comprovante de pagamento · ${receipt?.number || ''}`);
}

async function uploadGeneratedReceipt(blob, fileName, receipt) {
  if (!blob || !fileName) {
    const status = document.getElementById('receiptProofStatus');
    if (status) status.textContent = 'Gere primeiro o PDF oficial em duas vias.';
    return;
  }
  await uploadReceiptFile(new File([blob], fileName, { type: 'application/pdf' }), receipt, `Recibo de pagamento · ${receipt?.number || ''}`);
}

async function uploadReceiptFile(file, receipt, title) {
  const status = document.getElementById('receiptProofStatus');
  const button = document.getElementById('sendReceiptProof');
  const saved = window.__cpPortalBridge?.getSavedQuotes().find((row) => row.id === receipt?.quoteId);
  if (!file) { status.textContent = 'Escolha o arquivo do comprovante.'; status.classList.add('error'); return; }
  if (receipt?.status !== 'Confirmado') { status.textContent = 'Confirme o pagamento antes de disponibilizar o comprovante no portal.'; status.classList.add('error'); return; }
  if (!saved?.q?.portal?.projectId) { status.textContent = 'Libere primeiro o orçamento no Portal do Cliente.'; status.classList.add('error'); return; }
  const contentType = documentMime(file);
  if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(contentType)) {
    status.textContent = 'Envie PDF, JPG, PNG ou WEBP.'; status.classList.add('error'); return;
  }
  if (file.size <= 0 || file.size > maxDocumentBytes) { status.textContent = 'O arquivo deve ter até 15 MB.'; status.classList.add('error'); return; }
  if (!confirm(`Enviar “${file.name}” para o Portal do Cliente de ${saved.q.client || 'este projeto'}? O arquivo ficará visível ao cliente.`)) return;
  button.disabled = true;
  status.classList.remove('error'); status.textContent = 'Preparando o envio privado…';
  try {
    if (!portalStorageClient) portalStorageClient = createClient(portalUrl, portalKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const title = `Comprovante de pagamento · ${receipt.number}`;
    const prepared = await callTechnicalDocumentFunction({ action: 'prepare_technical_document_upload', code: saved.id, title, fileName: file.name, contentType, size: file.size });
    status.textContent = 'Enviando o arquivo…';
    const { error: uploadError } = await portalStorageClient.storage.from(documentBucket)
      .uploadToSignedUrl(prepared.path, prepared.token, file, { contentType });
    if (uploadError) throw uploadError;
    await callTechnicalDocumentFunction({ action: 'complete_technical_document_upload', code: saved.id, title, fileName: file.name, path: prepared.path });
    status.textContent = 'Comprovante liberado no portal do cliente.';
    const fileInput = document.getElementById('receiptProofFile');
    if (fileInput && fileInput.files?.[0] === file) fileInput.value = '';
  } catch (error) {
    status.textContent = error.message || 'Não foi possível enviar o comprovante.';
    status.classList.add('error');
  } finally {
    button.disabled = false;
  }
}

async function callTechnicalDocumentFunction(payload) {
  if (!hasTeamSupportAccess()) throw new Error('Esta ação está disponível somente para contas ativas da equipe.');
  if (!['prepare_technical_document_upload', 'complete_technical_document_upload'].includes(payload?.action)) {
    throw new Error('Ação de documento técnico inválida.');
  }
  if (!portalUrl || !portalKey) throw new Error('A conexão do portal precisa ser configurada.');
  if (!window.__getTeamSupportAccessToken) throw new Error('Entre novamente na plataforma da equipe.');
  const token = await window.__getTeamSupportAccessToken();
  if (!token) throw new Error('Sua sessão expirou. Entre novamente na plataforma da equipe.');
  const response = await fetch(actionUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: portalKey, Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Não foi possível enviar o arquivo técnico.');
  return result;
}

function bindExecutionAttachments() {
  if (!hasTeamSupportAccess()) return;
  const fileInput = document.getElementById('executionAttachmentFile');
  const titleInput = document.getElementById('executionAttachmentTitle');
  const sendButton = document.getElementById('sendExecutionAttachment');
  if (!fileInput || !titleInput || !sendButton || sendButton.dataset.bound) return;
  sendButton.dataset.bound = '1';
  fileInput.addEventListener('change', () => {
    if (!titleInput.value.trim() && fileInput.files?.[0]) {
      titleInput.value = fileInput.files[0].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    }
  });
  sendButton.addEventListener('click', uploadExecutionAttachment);
}

async function uploadExecutionAttachment() {
  const fileInput = document.getElementById('executionAttachmentFile');
  const titleInput = document.getElementById('executionAttachmentTitle');
  const status = document.getElementById('executionAttachmentStatus');
  const button = document.getElementById('sendExecutionAttachment');
  const file = fileInput?.files?.[0];
  const title = safeText(titleInput?.value);
  const execution = window.__cpPortalBridge?.getExecution();
  const saved = window.__cpPortalBridge?.getSavedQuotes().find((row) => row.id === execution?.quoteId);
  if (!file) { status.textContent = 'Escolha uma foto ou documento técnico.'; return; }
  if (!saved?.q?.portal?.projectId) { status.textContent = 'Vincule uma proposta já liberada no portal.'; status.classList.add('error'); return; }
  if (!title || title.length < 2) { status.textContent = 'Informe o nome que o cliente verá no portal.'; status.classList.add('error'); return; }
  const contentType = documentMime(file);
  if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(contentType)) {
    status.textContent = 'Envie PDF, JPG, PNG ou WEBP.'; status.classList.add('error'); return;
  }
  if (file.size <= 0 || file.size > maxDocumentBytes) { status.textContent = 'O arquivo deve ter até 15 MB.'; status.classList.add('error'); return; }
  if (!confirm(`Enviar “${file.name}” e liberar para ${saved.q.client || 'o cliente'} consultar no portal?`)) return;
  button.disabled = true;
  status.classList.remove('error');
  status.textContent = 'Preparando o envio privado…';
  try {
    if (!portalStorageClient) portalStorageClient = createClient(portalUrl, portalKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const prepared = await callTechnicalDocumentFunction({
      action: 'prepare_technical_document_upload', code: saved.id, title,
      fileName: file.name, contentType, size: file.size,
    });
    status.textContent = 'Enviando arquivo…';
    const { error: uploadError } = await portalStorageClient.storage.from(documentBucket)
      .uploadToSignedUrl(prepared.path, prepared.token, file, { contentType });
    if (uploadError) throw uploadError;
    await callTechnicalDocumentFunction({
      action: 'complete_technical_document_upload', code: saved.id,
      title, fileName: file.name, path: prepared.path,
    });
    status.textContent = 'Arquivo enviado. O cliente já pode consultá-lo no portal.';
    fileInput.value = '';
    titleInput.value = '';
  } catch (error) {
    status.textContent = error.message || 'Não foi possível enviar o arquivo.';
    status.classList.add('error');
  } finally {
    button.disabled = false;
  }
}

async function publishExecutionDiaryEntry(entry) {
  const status = document.getElementById('executionLogStatus');
  const execution = window.__cpPortalBridge?.getExecution();
  const saved = window.__cpPortalBridge?.getSavedQuotes().find((row) => row.id === execution?.quoteId);
  if (!saved?.q?.portal?.projectId) {
    if (status) status.textContent = 'Registro salvo. Libere primeiro a proposta aprovada no portal para publicar ao cliente.';
    return;
  }
  if (status) status.textContent = 'Publicando o resumo no portal do cliente…';
  try {
    await callExecutionUpdateFunction({
      action: 'publish_execution_update',
      code: saved.id,
      stage: entry.stage,
      date: entry.date,
      message: entry.customer,
    });
    window.__cpPortalBridge?.updateExecutionDiary(entry.id, { published: true });
    if (status) status.textContent = 'Resumo publicado no portal. As anotações internas continuam visíveis só para a equipe.';
  } catch (error) {
    if (status) status.textContent = error.message || 'Não foi possível publicar. O registro da visita continua salvo.';
  }
}

function bindExecutionDiaryPublisher() {
  if (!hasTeamSupportAccess()) return;
  bindExecutionAttachments();
  window.__cpPublishExecutionDiary = publishExecutionDiaryEntry;
  const list = document.getElementById('executionDiaryList');
  if (list && !list.dataset.publishBound) {
    list.dataset.publishBound = '1';
    list.addEventListener('click', (event) => {
      const button = event.target.closest('[data-republish-execution-log]');
      if (!button) return;
      const entry = window.__cpPortalBridge?.getExecution().diary?.find((row) => row.id === button.dataset.republishExecutionLog);
      if (entry) publishExecutionDiaryEntry(entry);
    });
  }
}

function proposalSnapshot(saved) {
  const q = saved.q;
  const items = (q.items || []).filter((item) => item.name).map((item) => {
    const quantity = Number(item.qty) || 0;
    const unitPrice = Number(item.price) || 0;
    return {
      description: safeText(item.name).slice(0, 180),
      quantity,
      unitPrice,
      total: Number((quantity * unitPrice).toFixed(2)),
    };
  });
  const subtotal = Number(items.reduce((sum, item) => sum + item.total, 0).toFixed(2));
  const discount = quoteDiscount(q, subtotal);
  const total = Number((subtotal - discount).toFixed(2));
  return {
    code: safeText(saved.id),
    date: safeText(q.date),
    client: safeText(q.client).slice(0, 180),
    title: `Automação residencial · ${safeText(q.client || saved.id)}`.slice(0, 180),
    summary: safeText(q.summary).slice(0, 1600),
    items,
    total,
    ...(discount > 0 ? { subtotal, discount, discountLabel: quoteDiscountLabel(q) } : {}),
    payment: safeText(q.payment).slice(0, 240),
    deadline: safeText(q.deadline).slice(0, 240),
    validity: safeText(q.validity).slice(0, 120),
    approvedAt: q.approvedAt,
  };
}

async function releaseProposal(id) {
  const saved = window.__cpPortalBridge?.getSavedQuotes().find((row) => row.id === id);
  if (!saved) return;
  const email = safeText(saved.q.email).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    alert('Informe um e-mail válido no orçamento antes de liberar o portal.');
    document.getElementById('qEmail')?.focus();
    return;
  }
  if(saved.q.prime)return alert('Consulte esta versão na aba Proposta comercial.');if (!saved.q.approvedAt) {
    const accepted = confirm(`Confirme que ${saved.q.client || 'o cliente'} já aprovou a proposta ${saved.id} e que esta versão pode ser compartilhada no portal.`);
    if (!accepted) return;
    saved.q.approvedAt = new Date().toLocaleDateString('pt-BR');
    saved.q.approvedFingerprint = quoteFingerprint(saved.q);
    window.__cpPortalBridge.updateSavedQuote(saved);
  } else if (!confirm(`Enviar/atualizar a proposta aprovada ${saved.id} para ${email} no portal do cliente?`)) {
    return;
  }
  updateStatus('Liberando o acesso individual do cliente…');
  try {
    const result = await callFunction({ action: 'provision', email, code: saved.id, proposal: proposalSnapshot(saved) });
    saved.q.portal = { projectId: result.projectId, email, releasedAt: new Date().toISOString() };
    window.__cpPortalBridge.updateSavedQuote(saved);
    updateStatus(result.inviteSent
      ? `Projeto liberado. O convite de acesso foi enviado para ${email}.`
      : `Projeto associado à conta existente de ${email}.`);
    renderReleaseButtons();
  } catch (error) {
    updateStatus(error.message || 'Falha ao liberar o projeto.', true);
  }
}

function renderReleaseButtons() {
  const container = document.getElementById('savedQuotes');
  if (!container) return;
  container.querySelectorAll('.saved-row').forEach((row) => {
    const open = row.querySelector('.open-saved');
    if (!open) return;
    const id = open.dataset.id;
    const saved = window.__cpPortalBridge?.getSavedQuotes().find((item) => item.id === id);
    if (!saved) return;
    let button = row.querySelector('.portal-release');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'button secondary portal-release';
      button.dataset.id = id;
      row.lastElementChild?.prepend(button, document.createTextNode(' '));
    }
    button.textContent = saved.q.portal?.projectId ? 'Atualizar no portal' : 'Liberar no portal';
  });
}

function mapProgress(execution) {
  const map = {
    Agendada: ['Em planejamento', 5, 'A equipe está organizando as próximas etapas do projeto.'],
    'Em execução': ['Instalação', 55, 'A equipe está executando a instalação.'],
    'Aguardando material': ['Preparação', 35, 'A execução está aguardando a chegada de material.'],
    'Aguardando cliente': ['Preparação', 40, 'A equipe aguarda uma confirmação para continuar.'],
    Concluída: ['Concluído', 100, 'A execução foi concluída.'],
    'Concluída com pendências': ['Concluído com pendências', 100, 'Serviço concluído com sucesso. Eventuais pendências foram registradas para acompanhamento separado e não alteram a conclusão do projeto.'],
  };
  const [status, progress, nextStep] = map[execution.status] || map.Agendada;
  return { status, progress, nextStep };
}

async function publishExecution() {
  const execution = window.__cpPortalBridge?.getExecution();
  if (!execution?.quoteId) return updateStatus('Vincule a ordem de serviço a um orçamento salvo.', true);
  const saved = window.__cpPortalBridge.getSavedQuotes().find((row) => row.id === execution.quoteId);
  if (!saved?.q?.portal?.projectId) return updateStatus('Libere primeiro a proposta aprovada no portal do cliente.', true);
  const mapped = mapProgress(execution);
  if (!confirm(`Publicar no portal de ${saved.q.client || 'seu cliente'}: “${mapped.status}” (${mapped.progress}%). O cliente verá apenas o andamento e esta mensagem.`)) return;
  updateStatus('Atualizando o andamento no portal…');
  try {
    await callFunction({
      action: 'publish_progress',
      code: saved.id,
      ...mapped,
      updateTitle: 'Andamento da execução',
      message: `O status do projeto foi atualizado para “${mapped.status}”. ${mapped.nextStep}`,
    });
    updateStatus('Andamento publicado no portal do cliente.');
    document.querySelectorAll('.portal-sync-status').forEach(el=>cpOffer(el,saved,'Andamento da obra','Projeto '+saved.id+' · '+mapped.status+' ('+mapped.progress+'%). '+mapped.nextStep));
  } catch (error) {
    updateStatus(error.message || 'Falha ao publicar o andamento.', true);
  }
}

function supportPanel() {
  const host = document.getElementById('supportPanelContent');
  if (!host || document.getElementById('portalSupportInbox')) return;
  const section = document.createElement('section');
  section.id = 'portalSupportInbox';
  section.className = 'card support-inbox';
  section.innerHTML = '<div class="support-inbox-head"><div><p class="eyebrow">ATENDIMENTO AO CLIENTE</p><h2>Central de atendimentos</h2><p class="hint">Acompanhe solicitações abertas e atualize o andamento de cada chamado.</p></div><button type="button" class="button secondary" id="refreshPortalSupport">Atualizar lista</button></div><div class="support-stats"><div class="support-stat open"><small>Solicitações em aberto</small><strong id="supportOpenCount">—</strong></div><div class="support-stat new"><small>Novas desde sua última visita</small><strong id="supportNewCount">—</strong></div><div class="support-stat"><small>Concluídas</small><strong id="supportDoneCount">—</strong></div></div><div class="support-filters" role="group" aria-label="Filtrar solicitações"><button type="button" class="support-filter" data-support-filter="all">Todas</button><button type="button" class="support-filter active" data-support-filter="open">Em aberto</button><button type="button" class="support-filter" data-support-filter="done">Concluídas</button></div><div id="portalSupportList" class="support-ticket-list" aria-live="polite">Carregando solicitações…</div>';
  const toast = document.createElement('aside');
  toast.id = 'supportTicketToast';
  toast.className = 'support-ticket-toast';
  toast.hidden = true;
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.innerHTML = '<span aria-hidden="true">✦</span><div><strong>Novo chamado recebido</strong><p id="supportTicketToastText"></p></div><button type="button" id="supportTicketToastButton">Ver chamado</button>';
  host.append(section, toast);
  document.getElementById('refreshPortalSupport').addEventListener('click', () => loadSupportRequests());
  section.querySelectorAll('[data-support-filter]').forEach((button) => button.addEventListener('click', () => {
    supportFilter = button.dataset.supportFilter;
    renderSupportRequests();
  }));
  document.getElementById('supportTicketToastButton').addEventListener('click', () => {
    markSupportRequestsSeen();
    document.getElementById('supportPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

function decodeSupportToken(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload), (char) => char.charCodeAt(0))));
  } catch { return {}; }
}

function supportStatusClass(status) {
  const normalized = String(status || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (normalized === 'concluido') return 'done';
  if (normalized === 'em analise' || normalized === 'em atendimento') return 'progress';
  return 'received';
}

function isSupportRequestOpen(request) {
  const status = String(request.status || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return status !== 'concluido';
}

function markSupportRequestsSeen() {
  if (supportSeenStorageKey) {
    try {
      const saved = localStorage.getItem(supportSeenStorageKey);
      const seen = new Set(saved ? JSON.parse(saved) : []);
      supportRequestsCache.forEach((request) => seen.add(String(request.id)));
      localStorage.setItem(supportSeenStorageKey, JSON.stringify([...seen].slice(-500)));
    } catch { /* The queue remains usable if local storage is blocked. */ }
  }
  supportUnseenIds.clear();
  const toast = document.getElementById('supportTicketToast');
  if (toast) toast.hidden = true;
  renderSupportRequests();
}

window.__cpMarkSupportSeen = markSupportRequestsSeen;

function renderSupportRequests() {
  const list = document.getElementById('portalSupportList');
  if (!list) return;
  list.replaceChildren();
  const requests = [...supportRequestsCache].sort((a, b) => {
    const openDiff = Number(isSupportRequestOpen(b)) - Number(isSupportRequestOpen(a));
    return openDiff || String(b.created_at || '').localeCompare(String(a.created_at || ''));
  });
  const visible = requests.filter((request) => supportFilter === 'all'
    || (supportFilter === 'open' && isSupportRequestOpen(request))
    || (supportFilter === 'done' && !isSupportRequestOpen(request)));
  document.querySelectorAll('[data-support-filter]').forEach((button) => {
    button.classList.toggle('active', button.dataset.supportFilter === supportFilter);
    const count = button.dataset.supportFilter === 'all' ? requests.length
      : button.dataset.supportFilter === 'open' ? requests.filter(isSupportRequestOpen).length
        : requests.filter((request) => !isSupportRequestOpen(request)).length;
    const label = { all: 'Todas', open: 'Em aberto', done: 'Concluídas' }[button.dataset.supportFilter];
    button.textContent = `${label} · ${count}`;
  });
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = supportFilter === 'open' ? 'Nenhuma solicitação em aberto.' : 'Nenhuma solicitação nesta lista.';
    list.append(empty);
    return;
  }
  for (const request of visible) {
    const card = document.createElement('article');
    card.className = `support-admin-row${supportUnseenIds.has(String(request.id)) ? ' is-new' : ''}`;
    const head = document.createElement('div');
    head.className = 'support-admin-row-head';
    const title = document.createElement('strong');
    title.textContent = `${request.projects?.code || 'Projeto'} · ${request.subject || 'Solicitação de suporte'}`;
    const badges = document.createElement('div');
    if (supportUnseenIds.has(String(request.id))) {
      const fresh = document.createElement('span');
      fresh.className = 'support-ticket-state new';
      fresh.textContent = 'Nova';
      badges.append(fresh);
    }
    const state = document.createElement('span');
    state.className = `support-ticket-state ${supportStatusClass(request.status)}`;
    state.textContent = request.status || 'Recebido';
    badges.append(state);
    head.append(title, badges);

    const message = document.createElement('p');
    message.textContent = request.message || 'O cliente não incluiu detalhes adicionais.';
    const contact = document.createElement('div');
    contact.className = 'support-admin-meta';
    const customer = document.createElement('span');
    customer.textContent = `Cliente: ${request.client_email || 'e-mail não disponível'}`;
    const phone = document.createElement('span');
    phone.textContent = request.contact_phone ? `Telefone: ${request.contact_phone}` : 'Telefone não informado';
    const date = document.createElement('span');
    date.textContent = request.created_at ? new Date(request.created_at).toLocaleString('pt-BR') : '';
    contact.append(customer, phone, date);

    const actions = document.createElement('div');
    actions.className = 'support-admin-actions';
    const status = document.createElement('select');
    status.setAttribute('aria-label', 'Situação da solicitação');
    for (const value of ['Recebido', 'Em análise', 'Em atendimento', 'Concluído']) status.add(new Option(value, value));
    status.value = request.status || 'Recebido';
    const note = document.createElement('textarea');
    note.maxLength = 1000;
    note.placeholder = 'Nota interna para a equipe (não aparece ao cliente)';
    note.value = request.staff_note || '';
    const save = document.createElement('button');
    save.type = 'button'; save.className = 'button secondary'; save.textContent = 'Salvar atendimento';
    const feedback = document.createElement('small');
    feedback.setAttribute('role', 'status');
    save.addEventListener('click', async () => {
      save.disabled = true;
      feedback.textContent = 'Salvando…';
      try {
        await callSupportFunction({ action: 'support_update', id: request.id, status: status.value, staffNote: note.value });
        feedback.textContent = 'Atendimento atualizado.';
        await loadSupportRequests({ quiet: true });
      } catch (error) { feedback.textContent = error.message || 'Não foi possível salvar.'; }
      finally { save.disabled = false; }
    });
    actions.append(status, note, save);
    const wa=document.createElement('button');
    wa.type='button';wa.className='button secondary';wa.textContent='WhatsApp';
    wa.onclick=()=>{
      if(status.value!==(request.status||'Recebido'))return alert('Salve a situação antes de preparar a mensagem.');
      const code=request.projects?.code||'Suporte';
      cpMessage({code,phone:request.contact_phone,client:request.client_email,choices:[['Suporte','Seu chamado ('+code+') está com o status “'+status.value+'”. Acompanhe em Suporte > Seus atendimentos.','Escreva a orientação ao cliente. A nota interna fica fora da mensagem.']]});
    };
    actions.append(wa);
    card.append(head, message, contact, actions, feedback);
    list.append(card);
  }
}

function releasedQuotes() {
  return (window.__cpPortalBridge?.getSavedQuotes() || []).filter((row) => row?.q?.portal?.projectId);
}

function refreshDocumentProjectOptions() {
  const select = document.getElementById('portalDocumentProject');
  if (!select) return;
  const selected = select.value;
  select.replaceChildren(new Option('Selecione o projeto', ''));
  for (const row of releasedQuotes()) {
    const option = new Option(`${row.q.client || 'Cliente'} · ${row.id}`, row.id);
    select.append(option);
  }
  if ([...select.options].some((option) => option.value === selected)) select.value = selected;
}

function documentUploadPanel() {
  const panel = document.getElementById('executionPanel');
  if (!panel || document.getElementById('portalDocumentUpload')) return;
  const section = document.createElement('section');
  section.id = 'portalDocumentUpload';
  section.className = 'card portal-document-upload no-print';
  section.innerHTML = `
    <h2>Documentos para o cliente</h2>
    <p class="hint">Envie contrato, fotos ou relatório para o projeto já liberado. O arquivo ficará privado e visível somente para o cliente associado.</p>
    <form id="portalDocumentForm">
      <label>Projeto liberado
        <select id="portalDocumentProject" required><option value="">Selecione o projeto</option></select>
      </label>
      <label>Nome que o cliente verá
        <input id="portalDocumentTitle" type="text" maxlength="120" required placeholder="Ex.: Contrato de prestação de serviços">
      </label>
      <label>Arquivo (PDF, JPG, PNG, WEBP, DOCX, XLSX ou TXT; até 15 MB)
        <input id="portalDocumentFile" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.txt" required>
      </label>
      <button id="portalDocumentSend" class="button primary" type="submit">Enviar e liberar no portal</button>
      <button id="refreshPortalDocumentProjects" class="button secondary" type="button">Atualizar lista de projetos</button>
      <p id="portalDocumentStatus" class="portal-sync-status" role="status" aria-live="polite"></p>
    </form>
    <div class="portal-review-audit">
      <div class="portal-review-audit-heading"><div><h3>Termos de leitura do contrato</h3><p>Consulte quem confirmou a leitura da versão liberada no portal.</p></div><button id="refreshPortalDocumentReviews" class="button secondary" type="button">Consultar confirmações</button></div>
      <div id="portalDocumentReviews" class="portal-review-list" role="status" aria-live="polite">Selecione um projeto e consulte as confirmações registradas.</div>
    </div>`;
  panel.append(section);
  refreshDocumentProjectOptions();
  document.getElementById('refreshPortalDocumentProjects').addEventListener('click', refreshDocumentProjectOptions);
  document.getElementById('refreshPortalDocumentReviews').addEventListener('click', loadDocumentReviewAcknowledgements);
  const fileInput = document.getElementById('portalDocumentFile');
  fileInput.addEventListener('change', () => {
    const title = document.getElementById('portalDocumentTitle');
    if (!title.value.trim() && fileInput.files?.[0]) title.value = fileInput.files[0].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
  });
  document.getElementById('portalDocumentForm').addEventListener('submit', uploadProjectDocument);
}

function renderDocumentReviewAcknowledgements(rows) {
  const list = document.getElementById('portalDocumentReviews');
  if (!list) return;
  list.replaceChildren();
  if (!rows.length) {
    list.textContent = 'Ainda não há termos de leitura confirmados para este projeto.';
    return;
  }
  for (const record of rows) {
    const card = document.createElement('article');
    card.className = 'portal-review-record';
    const title = document.createElement('strong');
    title.textContent = record.document_title || record.document_file_name || 'Contrato';
    const summary = document.createElement('p');
    const date = record.acknowledged_at ? new Date(record.acknowledged_at).toLocaleString('pt-BR') : 'Data indisponível';
    summary.textContent = `${record.account_email || 'Conta do cliente'} · Leitura confirmada em ${date}`;
    const details = document.createElement('details');
    const label = document.createElement('summary');
    label.textContent = 'Ver comprovante do registro';
    const receipt = document.createElement('div');
    receipt.className = 'portal-review-receipt';
    const protocol = document.createElement('p');
    protocol.textContent = `Protocolo: ${record.id}`;
    const file = document.createElement('p');
    file.textContent = `Arquivo: ${record.document_file_name || '—'}`;
    const hash = document.createElement('p');
    hash.textContent = `Integridade da versão (SHA-256): ${record.document_sha256 || '—'}`;
    const statement = document.createElement('p');
    statement.textContent = `Termo confirmado: ${record.acknowledgement_text || '—'}`;
    receipt.append(protocol, file, hash, statement);
    details.append(label, receipt);
    card.append(title, summary, details);
    list.append(card);
  }
}

async function loadDocumentReviewAcknowledgements() {
  const code = document.getElementById('portalDocumentProject')?.value;
  const button = document.getElementById('refreshPortalDocumentReviews');
  const list = document.getElementById('portalDocumentReviews');
  if (!code) { if (list) list.textContent = 'Selecione um projeto antes de consultar.'; return; }
  if (button) { button.disabled = true; button.textContent = 'Consultando…'; }
  if (list) list.textContent = 'Buscando confirmações do cliente…';
  try {
    const result = await callFunction({ action: 'document_review_list', code });
    renderDocumentReviewAcknowledgements(result.acknowledgements || []);
  } catch (error) {
    if (list) list.textContent = error.message || 'Não foi possível consultar as confirmações.';
  } finally {
    if (button) { button.disabled = false; button.textContent = 'Consultar confirmações'; }
  }
}

function documentMime(file) {
  if (file.type) return file.type.toLowerCase();
  const extension = file.name.toLowerCase().split('.').pop();
  return ({ pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', txt: 'text/plain' })[extension] || '';
}

async function uploadProjectDocument(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = document.getElementById('portalDocumentSend');
  const status = document.getElementById('portalDocumentStatus');
  const code = document.getElementById('portalDocumentProject').value;
  const file = document.getElementById('portalDocumentFile').files?.[0];
  const title = safeText(document.getElementById('portalDocumentTitle').value);
  const saved = releasedQuotes().find((row) => row.id === code);
  if (!saved || !file) return;
  const contentType = documentMime(file);
  if (!contentType) { status.textContent = 'Esse formato de arquivo não é aceito.'; status.classList.add('error'); return; }
  if (file.size <= 0 || file.size > maxDocumentBytes) { status.textContent = 'O arquivo deve ter até 15 MB.'; status.classList.add('error'); return; }
  if (!confirm(`Enviar “${file.name}” e liberar para ${saved.q.client || 'o cliente'} consultar no portal?`)) return;
  button.disabled = true;
  status.classList.remove('error');
  status.textContent = 'Preparando o envio privado…';
  try {
    if (!portalStorageClient) portalStorageClient = createClient(portalUrl, portalKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const prepared = await callFunction({ action: 'prepare_document_upload', code, title, fileName: file.name, contentType, size: file.size });
    status.textContent = 'Enviando arquivo…';
    const { error: uploadError } = await portalStorageClient.storage.from(documentBucket)
      .uploadToSignedUrl(prepared.path, prepared.token, file, { contentType });
    if (uploadError) throw uploadError;
    await callFunction({ action: 'complete_document_upload', code, title, fileName: file.name, path: prepared.path });
    status.textContent = 'Documento enviado e liberado para o cliente no portal.';
    cpOffer(status,releasedQuotes().find(r=>r.id===code),'Documento','Um novo documento do projeto '+code+' está disponível na aba Documentos.');
    form.reset();
    refreshDocumentProjectOptions();
  } catch (error) {
    status.textContent = error.message || 'Não foi possível enviar o documento.';
    status.classList.add('error');
  } finally {
    button.disabled = false;
  }
}

async function loadSupportRequests(options = {}) {
  const list = document.getElementById('portalSupportList');
  if (!list) return;
  const refreshButton = document.getElementById('refreshPortalSupport');
  if (!options.quiet) {
    list.textContent = 'Carregando solicitações…';
    if (refreshButton) { refreshButton.disabled = true; refreshButton.textContent = 'Atualizando…'; }
  }
  try {
    const { requests = [] } = await callSupportFunction({ action: 'support_list' });
    const token = await window.__getTeamSupportAccessToken();
    const claims = decodeSupportToken(token);
    supportSeenStorageKey = `connectplus.support.seen.${claims.sub || claims.email || portalRole || 'team'}`;
    let savedSeen = null;
    let seen = new Set();
    try {
      savedSeen = localStorage.getItem(supportSeenStorageKey);
      if (savedSeen) seen = new Set(JSON.parse(savedSeen));
    } catch { savedSeen = null; seen = new Set(); }
    if (savedSeen === null) {
      requests.forEach((request) => seen.add(String(request.id)));
      try { localStorage.setItem(supportSeenStorageKey, JSON.stringify([...seen].slice(-500))); } catch { /* no persistent notification marker */ }
    }
    supportRequestsCache = requests;
    supportUnseenIds = new Set(requests.filter((request) => !seen.has(String(request.id))).map((request) => String(request.id)));
    const openCount = requests.filter(isSupportRequestOpen).length;
    const doneCount = requests.length - openCount;
    const openCounter = document.getElementById('supportOpenCount');
    const newCounter = document.getElementById('supportNewCount');
    const doneCounter = document.getElementById('supportDoneCount');
    if (openCounter) openCounter.textContent = String(openCount);
    if (newCounter) newCounter.textContent = String(supportUnseenIds.size);
    if (doneCounter) doneCounter.textContent = String(doneCount);
    const navBadge = document.getElementById('supportOpenBadge');
    if (navBadge) {
      navBadge.textContent = String(openCount);
      navBadge.hidden = openCount < 1;
      navBadge.setAttribute('aria-label', `${openCount} solicitação(ões) em aberto`);
    }
    const toast = document.getElementById('supportTicketToast');
    if (toast) {
      toast.hidden = supportUnseenIds.size < 1;
      document.getElementById('supportTicketToastText').textContent = supportUnseenIds.size === 1
        ? 'Um cliente enviou uma solicitação de suporte.'
        : `${supportUnseenIds.size} novos chamados aguardam a equipe.`;
    }
    renderSupportRequests();
  } catch (error) {
    if (!supportRequestsCache.length || !options.quiet) list.textContent = error.message || 'Não foi possível carregar as solicitações.';
  } finally {
    if (refreshButton) { refreshButton.disabled = false; refreshButton.textContent = 'Atualizar lista'; }
  }
}

function initSupportControls() {
  if (!hasTeamSupportAccess() || supportControlsInitialized) return;
  supportControlsInitialized = true;
  supportPanel();
  loadSupportRequests();
  if (supportPollTimer) clearInterval(supportPollTimer);
  supportPollTimer = setInterval(() => {
    if (document.visibilityState === 'visible') loadSupportRequests({ quiet: true });
  }, 45_000);
}

function mountExecutionControls() {
  const panel = document.getElementById('executionPanel');
  if (!panel || document.getElementById('publishPortalProgress')) return;
  const firstCard = panel.querySelector('.execution-work > .card');
  if (!firstCard) return;
  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar no-print portal-progress-controls';
  toolbar.innerHTML = '<button id="publishPortalProgress" type="button" class="button primary">Publicar andamento no portal</button><span id="portalProgressStatus" class="save-status portal-sync-status" role="status"></span>';
  firstCard.append(toolbar);
  document.getElementById('publishPortalProgress').addEventListener('click', publishExecution);
  documentUploadPanel();
}

function bindQuoteActions() {
  const quotes = document.getElementById('savedQuotes');
  if (!quotes || quotes.dataset.portalBound) return;
  quotes.dataset.portalBound = '1';
  quoteClickHandler = (event) => {
    const button = event.target.closest('.portal-release');
    if (button) releaseProposal(button.dataset.id);
  };
  quotes.addEventListener('click', quoteClickHandler);
  quoteObserver = new MutationObserver(renderReleaseButtons);
  quoteObserver.observe(quotes, { childList: true });
  renderReleaseButtons();
}

function init() {
  if (portalControlsInitialized || !hasPortalAdminAccess() || !portalUrl || !portalKey) return;
  portalControlsInitialized = true;
  initSupportControls();
  // The portal key is publishable and can only invoke an Edge Function that
  // separately validates the logged-in internal-team JWT.
  bindQuoteActions();
  mountExecutionControls();
  const quotes = document.getElementById('savedQuotes');
  if (quotes) {
    documentProjectObserver = new MutationObserver(refreshDocumentProjectOptions);
    documentProjectObserver.observe(quotes, { childList: true, subtree: true });
  }
}

if (window.__CP_MEMBER_ROLE) setPortalRole(window.__CP_MEMBER_ROLE);
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    if (window.__CP_MEMBER_ROLE) setPortalRole(window.__CP_MEMBER_ROLE);
  }, { once: true });
}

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

;(()=>{
const get=id=>document.getElementById(id),panel=get('commercialPanel')
const status={pending:'Aguardando aprovação',approved:'Aprovada',revision:'Em revisão',declined:'Recusada',draft:'Orçamento',expired:'Vencida',sending:'Envio a conferir'}
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Bahia'})
function state(q){return q.prime?.decision==='pending'&&q.prime.expiresOn<today()?'expired':q.prime?.decision||(q.approvedAt?'approved':'draft')}
const allowed=()=>['owner','admin'].includes(document.body.dataset.role)
const quotes=()=>window.__cpPortalBridge.getSavedQuotes()
const buttons=(txt,fn,where)=>{let b=document.createElement('button');b.className='button ghost';b.textContent=txt;b.onclick=fn;where.append(b);return b}
panel.innerHTML='<div class="cHero"><small>CONNECT PLUS &nbsp; / &nbsp; COMERCIAL</small><h1>Proposta comercial</h1></div><div id="cStats"></div><div class="card"><h2>Histórico de propostas</h2><div class="cTools"><input id="cQuery" placeholder="Cliente ou proposta"><select id="cFilter"><option value="">Todos os status</option></select><button class="button ghost" id="cReload">Atualizar</button></div><p id="cMessage" role="status"></p><div id="cRows"></div></div>'
for(const [k,v] of Object.entries(status))get('cFilter').add(new Option(v,k))
function newForm(row){
 if(!confirm('Abrir um novo orçamento? Salve antes qualquer edição em andamento.'))return
 db.quote=defaultQuote()
 if(row){for(let k of ['client','email','phone','address','document','summary','payment','deadline','validity','items','discount','discountType'])db.quote[k]=structuredClone(row.q[k]??db.quote[k])}
 fillQuoteForm();setTab('quote')
}
buttons('＋ Nova proposta',()=>newForm(),panel.firstChild)
buttons('Importar orçamento',()=>{get('cFilter').value='draft';get('cQuery').value='';draw();get('cMessage').textContent='Escolha um orçamento salvo para conferir e enviar.';get('cQuery').focus()},panel.firstChild)
function draw(){
 if(!allowed())return
 let all=quotes(),amount=r=>financeQuoteSale(r)||0,group=k=>all.filter(r=>state(r.q)===k),sent=all.filter(r=>!['draft','sending'].includes(state(r.q))).length,approved=group('approved').length
 get('cStats').innerHTML=[['Em negociação',money([...group('pending'),...group('revision')].reduce((a,b)=>a+amount(b),0))],['Enviadas',sent],['Aguardando',group('pending').length],['Aprovadas',approved],['Recusadas',group('declined').length],['Conversão',sent?Math.round(100*approved/sent)+'%':'—']].map(([s,v])=>'<div>'+s+'<strong>'+v+'</strong></div>').join('')
 const list=get('cRows');list.replaceChildren()
 for(let row of all){
 let {q,id}=row,k=state(q)
 if((get('cFilter').value&&get('cFilter').value!==k)||!(id+' '+q.client).toLowerCase().includes(get('cQuery').value.trim().toLowerCase()))continue
 const line=document.createElement('div');line.className='cLine';list.append(line)
 for(let v of [id,q.client,money(amount(row)),status[k],q.prime?.expiresOn?'Até '+q.prime.expiresOn.split('-').reverse().join('/'):q.validity]){let n=document.createElement('span');n.textContent=v;line.append(n)}
 const tools=document.createElement('div');line.append(tools)
 if(k==='draft')buttons('Editar',()=>{db.quote=structuredClone(q);fillQuoteForm();setTab('quote')},tools)
 if(['pending','approved'].includes(k)||q.portal&&!q.prime)buttons('Assinatura GOV.BR',()=>staffGov(row),tools); if(q.portal?.projectId)buttons('PDFs devolvidos',()=>returnInbox(row),tools); buttons('Ver proposta',()=>primeBook({...proposalSnapshot(row),decidedAt:q.prime?.decidedAt}),tools)
 if(q.portal?.projectId && !['draft','sending'].includes(k))buttons('WhatsApp',()=>cpMessage({code:id,client:q.client,phone:q.phone,choices:cpChoices(id,state(q))}),tools)
 buttons('Duplicar',()=>newForm(row),tools)
 if(k==='draft'&&!q.portal)buttons('Enviar para análise',async e=>{
 const snap=proposalSnapshot(row),days=/^(\d{1,3})(?:\s*dias?)?$/i.exec(snap.validity.trim()),date=new Date(snap.date+'T12:00:00Z'),email=q.email?.trim().toLowerCase()
 if(!days||!Number(days[1])||!Number.isFinite(+date)||!/^\S+@\S+\.\S+$/.test(email)||!q.client||!(snap.total>0)||snap.items.some(x=>x.quantity<=0||x.unitPrice<0)||Math.abs(amount(row)-snap.total)>0.005)return alert('Confira cliente, e-mail, valores, data e validade em dias.')
 date.setUTCDate(date.getUTCDate()+Number(days[1]));let expiresOn=date.toISOString().slice(0,10)
 if(expiresOn<today())return alert('Validade encerrada. Atualize o orçamento.')
 if(!confirm('Liberar '+id+' • '+money(snap.total)+' para '+email+'? O primeiro acesso pode gerar convite por e-mail.'))return
 let current=db.savedQuotes.find(x=>x.id===id)
 if(!current||current.q.prime||quoteApprovalFingerprint(current.q)!==quoteApprovalFingerprint(q))return alert('Atualize a lista antes de enviar.')
 e.target.disabled=true
 let prime={primeRevision:crypto.randomUUID(),lookupId:crypto.randomUUID(),decision:'sending',expiresOn}
 current.q.prime=prime;persist();draw()
 try{
 const result=await callFunction({action:'provision',email,code:id,proposal:{...snap,...prime,approvedAt:null,decision:'pending'}})
 current.q.portal={projectId:result.projectId,email,releasedAt:new Date().toISOString()}
 prime.decision='pending';persist();renderSaved();draw();get('cMessage').textContent='Proposta enviada para análise.';cpOffer(get('cMessage'),row,...cpChoices(id,'pending')[0])
 }catch{get('cMessage').textContent='Envio sem confirmação. Atualize o status antes de duplicar ou reenviar.'}
 },tools)
 }
 if(!list.children.length)list.textContent='Nenhum orçamento encontrado.'
 get('primeReceivable').textContent='Propostas aprovadas no portal • '+money(group('approved').filter(r=>r.q.prime).reduce((a,r)=>a+amount(r),0))+' em contratos, antes de descontar pagamentos.'
}
async function refresh(){
 if(!allowed())return
 draw();let keys=quotes().filter(r=>['pending','sending'].includes(r.q.prime?.decision)).map(r=>r.q.prime.lookupId)
 if(!keys.length)return
 try{
 const res=await fetch(portalUrl+'/rest/v1/rpc/cp_prime_status',{method:'POST',headers:{apikey:portalKey,'Content-Type':'application/json'},body:JSON.stringify({keys})})
 if(!res.ok)throw Error()
 let results=await res.json(),changed=false
 if(!allowed())return
 for(let {q,id} of db.savedQuotes){
 const p=q.prime,r=p&&results.find(v=>v.revision===p.primeRevision)
 if(!r||r.decision===p.decision||!['pending','sending'].includes(p.decision))continue
 p.decision=r.decision;p.decidedAt=r.decided_at;changed=true
 if(r.decision==='approved'){
 cpNotice(id);
 q.approvedAt=new Date(r.decided_at).toLocaleDateString('pt-BR',{timeZone:'America/Bahia'});q.approvedFingerprint=quoteApprovalFingerprint(q)
 let f=financeRecord(id);if(f.status===financeStatuses[0])f.status='Aprovado'
 }else if(r.decision==='declined'&&financeRecord(id).status===financeStatuses[0])financeRecord(id).status='Perdido'
 }
 if(changed){persist();renderSaved();renderFinance();draw()}
 get('cMessage').textContent='Consulta realizada às '+new Date().toLocaleTimeString('pt-BR')
 }catch{get('cMessage').textContent='Sem sincronização. Exibindo o último status salvo.'}
}
get('navCommercial').onclick=()=>{if(allowed()){setTab('commercial');refresh()}}
get('navFinance').addEventListener('click',refresh)
get('cQuery').oninput=draw;get('cFilter').onchange=draw;get('cReload').onclick=refresh
setInterval(()=>{if(!document.hidden&&allowed())refresh()},60000)
})()

function staffGov(row,receipt){
 if(!hasPortalAdminAccess())return alert('Entre como administrador para gerenciar assinaturas.')
 const code=row?.id,kind=receipt?'Recibo':'Proposta',ref=receipt?.number||code
 const d=document.createElement('dialog')
 d.style.cssText='width:min(600px,94vw);max-height:90vh;overflow:auto;background:#fffcf6;border:1px solid #dbcca9;border-radius:18px;color:#262019;padding:clamp(16px,4vw,32px);line-height:1.55;box-sizing:border-box'
 document.body.append(d);d.onclose=()=>d.remove()
 function add(tag,t,where=d){const n=document.createElement(tag);n.textContent=t;where.append(n);return n}
 function act(t,fn){const b=add('button',t);b.type='button';b.onclick=fn;b.style.cssText='border:0;border-radius:10px;background:#25211d;color:#f3d59a;padding:12px;margin:5px 6px 5px 0;cursor:pointer';return b}
 const close=act('Fechar',()=>d.close());close.style.float='right'
 add('small','CONNECT PLUS   /   ASSINATURAS').style.color='#795419'
 add('h2',kind+' · '+ref)
 add('p',[row.q.client,code,row.q.portal?.email].filter(Boolean).join(' · '))
 add('p','1. Gere o PDF. No GOV.BR, selecione o arquivo e posicione sua assinatura no espaço da Connect Plus. Baixe o original assinado sem imprimir novamente.')
 act('Gerar PDF',()=>{if(receipt){d.close();document.getElementById('downloadReceiptPdf').click()}else primeBook({...proposalSnapshot(row),decidedAt:row.q.prime?.decidedAt})})
 act('Assinar pelo GOV.BR ↗',()=>window.open('https://assinador.iti.br/','_blank','noopener,noreferrer'))
 add('p','2. Verifique o PDF baixado no ITI. Confira o signatário, o cliente, o número e os valores antes de liberar.')
 act('Verificar no ITI ↗',()=>window.open('https://validar.iti.gov.br/','_blank','noopener,noreferrer'))
 if(!row.q.portal?.projectId){add('p','Envie a proposta ao portal antes de importar o PDF.');d.showModal();return}
 add('p','3. Importe a via assinada para este projeto.')
 const input=add('input','');input.type='file';input.accept='application/pdf,.pdf';input.style.cssText='width:100%;padding:10px 0'
 const info=add('p','');info.setAttribute('role','status')
 const label=add('label','');label.style.display='block'
 const check=add('input','',label);check.type='checkbox';check.style.width='auto'
 label.append(' Conferi a validação no ITI e confirmo que este PDF corresponde a '+ref+' e ao cliente indicado.'+(receipt?' Confirmo o recebimento do pagamento.':''))
 let verified=null,previewUrl
 const preview=act('Conferir PDF',()=>window.open(previewUrl,'_blank','noopener,noreferrer'))
 d.addEventListener('close',()=>{if(previewUrl)URL.revokeObjectURL(previewUrl)})
 const send=act('Liberar no portal',async()=>{
 const file=input.files[0],live=releasedQuotes().find(x=>x.id===code)
 if(!file||file!==verified||!check.checked)return
 if(!live||live.q.portal.projectId!==row.q.portal.projectId||live.q.portal.email!==row.q.portal.email||live.q.prime?.primeRevision!==row.q.prime?.primeRevision||JSON.stringify(proposalSnapshot(live))!==JSON.stringify(proposalSnapshot(row)))return info.textContent='O projeto mudou. Feche e confira a versão atual.'
 if(!confirm('Liberar '+file.name+' para '+row.q.client+' · '+code+' ('+(row.q.portal.email||row.q.email||'portal')+')?'))return
 const title=kind+' · '+ref+' · PDF com assinatura',fileName=kind+'-'+ref+'-assinado.pdf',contentType='application/pdf'
 send.disabled=input.disabled=close.disabled=check.disabled=true
 d.oncancel=e=>e.preventDefault()
 try{
 info.textContent='Enviando o original ao portal privado…'
 if(!portalStorageClient)portalStorageClient=createClient(portalUrl,portalKey,{auth:{persistSession:false,autoRefreshToken:false}})
 const prepared=await callFunction({action:'prepare_document_upload',code,title,fileName,contentType,size:file.size})
 const result=await portalStorageClient.storage.from(documentBucket).uploadToSignedUrl(prepared.path,prepared.token,file,{contentType})
 if(result.error)throw result.error
 await callFunction({action:'complete_document_upload',code,title,fileName,path:prepared.path})
 info.textContent='Original disponível em Documentos · '+code+'. O envio não altera a aprovação nem o financeiro.'
 send.hidden=true
 cpOffer(info,row,kind,kind+' '+ref+' disponível na aba Documentos do portal.')
 }catch{info.textContent='Envio não confirmado. Consulte Documentos antes de tentar novamente.';input.disabled=check.disabled=send.disabled=false}
 finally{close.disabled=false;d.oncancel=null}
 })
 function sync(){preview.disabled=!verified;send.disabled=!verified||!check.checked;send.style.opacity=send.disabled?'.5':'1'}
 check.onchange=sync;sync()
 input.onchange=async()=>{
 const file=input.files[0];verified=null;check.checked=false;sync();info.textContent=''
 if(previewUrl)URL.revokeObjectURL(previewUrl)
 if(!file)return
 if(!/\.pdf$/i.test(file.name)||file.size>maxDocumentBytes||!file.size)return info.textContent='Escolha o PDF original de até 15 MB.'
 if((file.name.match(/\b(?:CP|REC)-\d+(?!\d)/ig)||[]).some(x=>![code,ref].includes(x.toUpperCase())))return info.textContent='O número no nome do arquivo não corresponde ao projeto.'
 try{
 const raw=new TextDecoder('latin1').decode(await file.arrayBuffer())
 if(file!==input.files[0]||!d.open)return
 if(!raw.startsWith('%PDF-')||!/\/ByteRange\s*\[\s*0\s+\d+\s+\d+\s+\d+\s*\]/.test(raw)||!/\/Contents\s*<\s*30/i.test(raw))return info.textContent='Não encontrei a estrutura da assinatura. Baixe o PDF assinado diretamente do GOV.BR.'
 verified=file;previewUrl=URL.createObjectURL(file);info.textContent='Estrutura de assinatura detectada. A validade deve ser conferida no ITI.';sync()
 }catch{info.textContent='Não foi possível ler o PDF.'}
 }
 d.showModal()
}
const govReceipt=document.createElement('button')
govReceipt.type='button';govReceipt.className='button secondary';govReceipt.textContent='Assinatura GOV.BR'
document.getElementById('downloadReceiptPdf').after(govReceipt)
govReceipt.onclick=()=>{
 if(!hasPortalAdminAccess())return alert('Acesso exclusivo da administração.')
 const id=document.getElementById('receiptQuote').value
 const row=window.__cpPortalBridge?.getSavedQuotes()?.find(r=>r.id===id)
 const number=document.getElementById('receiptNumber').value.trim()
 if(!row||!number||document.getElementById('receiptClient').value.trim()!==row.q.client.trim())return alert('Selecione a proposta correspondente, confira o cliente e salve o recibo numerado.')
 staffGov(row,{number})
}

function returnInbox(row){
 if(!hasPortalAdminAccess()||!row.q.portal?.projectId)return
 const d=document.createElement('dialog');document.body.append(d)
 d.style.cssText='width:min(540px,94vw);max-height:85vh;overflow:auto;background:#fffcf6;color:#211d18;box-sizing:border-box;border:1px solid #d6be97;border-radius:18px;padding:24px;line-height:1.5'
 const add=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;d.append(n);return n}
 const act=(text,fn)=>{const b=add('button',text);b.type='button';b.onclick=fn;b.style.cssText='padding:12px 16px;background:#29221a;color:#ffda99;border-radius:10px;border:none;cursor:pointer;margin:5px 8px 6px 0';return b}
 act('Fechar',()=>d.close()).style.float='right';d.onclose=()=>d.remove()
 add('small','CONNECT PLUS · '+row.id);add('h2','PDFs devolvidos');add('strong',row.q.client)
 add('p','Confira o conteúdo, o signatário e a validade no ITI. O recebimento não altera a aprovação comercial.')
 act('Verificar no ITI ↗',()=>window.open('https://validar.iti.gov.br/','_blank','noopener,noreferrer'))
 const status=add('p','Consultando documentos…');status.setAttribute('role','status')
 d.showModal()
 async function request(mode,file=''){
 const token=await window.__getInternalAccessToken()
 if(!token||!hasPortalAdminAccess())throw Error()
 const params=new URLSearchParams({mode,id:row.q.portal.projectId,code:row.id,file})
 const res=await fetch(portalUrl+'/functions/v1/proposal-returns?'+params,{method:'POST',headers:{apikey:portalKey,Authorization:'Bearer '+token}})
 if(!res.ok)throw Error()
 return res
 }
 request('list').then(r=>r.json()).then(rows=>{
 status.textContent=rows.length?rows.length+' arquivo(s) recebido(s)':'Nenhum PDF devolvido para esta proposta.'
 rows.forEach((x,i)=>{
 const stamp=new Date(x.at).toLocaleString('pt-BR',{timeZone:'America/Bahia'})
 add('hr','');add('p',stamp+(x.current?'':' · Versão anterior'))
 act('Baixar PDF recebido',async e=>{
 const b=e.currentTarget;b.disabled=true
 try{
 const blob=await (await request('download',x.file)).blob()
 if(!d.open||blob.type!=='application/pdf')throw Error()
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=row.id+'-devolucao-'+(rows.length-i)+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 }catch{status.textContent='Não foi possível baixar o PDF.'}finally{b.disabled=false}
 })
 })
 }).catch(()=>status.textContent='Consulta indisponível. Confira a sessão de administrador e tente novamente.')
}

// Comunicação assistida. Nenhuma chamada externa antes do clique da equipe.
function cpPhone(input) {
  if (!/^[+\d ().-]+$/.test(input)) return '';
  let n=input.replace(/\D/g,'');
  if(n.length>11 && n.startsWith('55')) n=n.slice(2);
  return /^[1-9]\d(?:9\d{8}|[2-5]\d{7})$/.test(n)?'55'+n:'';
}
function cpMessage({code,client,phone,choices}) {
  if(!hasPortalAdminAccess()) return;
  const d=document.createElement('dialog');
  d.id='cpWaDialog';d.setAttribute('aria-label','Revisar mensagem do WhatsApp');
  d.style.cssText='margin:auto;width:min(450px,94vw);max-height:92dvh;overflow:auto;border:1px solid #dbcaa7;border-radius:20px;padding:24px;background:#fffdf8;color:#241e17;box-sizing:border-box';
  function add(tag,text,parent=d){
    const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
  }
  add('small','CONNECT PLUS   /   '+code).style.color='#805b20';
  add('h2','Mensagem pelo WhatsApp').style.font='25px Georgia,serif';
  add('p','Para '+(client||'o cliente')+' · Confira o número e o texto antes de abrir a conversa.');
  function field(label,tag){
    const l=add('label',label);l.style.cssText='display:block;margin-top:14px;font-weight:600';
    const el=add(tag,'',l);el.style.cssText='display:block;width:100%;box-sizing:border-box;padding:10px;margin-top:5px;border:1px solid #cfc5b4;border-radius:8px;background:white;color:#24201b;font:15px/1.45 system-ui';return el;
  }
  const dest=field('WhatsApp com DDD','input');dest.type='tel';dest.value=phone||'';
  const type=field('Assunto','select');
  for(const [key] of choices)type.add(new Option(key,key));
  const body=field('Mensagem editável','textarea');body.rows=7;
  const info=add('p','');info.setAttribute('role','status');
  function fill(){
    const [,text,hint]=choices[type.selectedIndex];
    body.value='Olá! Aqui é a Connect Plus. '+text+'\n\nPortal do Cliente\nhttps://connectplusautomacao.github.io/connectplus-site/portal/';
    info.textContent=hint||'O envio é manual. Confirme o destinatário também no WhatsApp.';
  }
  type.onchange=fill;fill();
  function button(text,fn){
    const b=add('button',text);b.type='button';b.onclick=fn;b.style.cssText='padding:10px;margin:4px;border-radius:9px;background:#201e1b;color:white;border:0;cursor:pointer';return b;
  }
  button('Fechar',()=>d.close());
  button('Copiar',async()=>{try{await navigator.clipboard.writeText(body.value);info.textContent='Texto copiado.'}catch{body.select();info.textContent='Copie o texto selecionado.'}});
  button('Abrir WhatsApp',()=>{
    if(!hasPortalAdminAccess()){d.close();return}
    const number=cpPhone(dest.value);
    if(!number){info.textContent='Confira o telefone brasileiro com DDD.';dest.focus();return}
    if(!body.value.trim()){info.textContent='Escreva a mensagem.';body.focus();return}
    window.open('https://wa.me/'+number+'?text='+encodeURIComponent(body.value.trim()),'_blank','noopener,noreferrer');
    info.textContent='Confirme o envio no WhatsApp. Se a aba não abrir, use Copiar.';
  }).style.background='#16604c';
  d.onclose=()=>d.remove();document.body.append(d);d.showModal();
}
function cpChoices(id,k){
  const result=[];
  if(k==='pending')result.push(['Proposta disponível','A proposta '+id+' está disponível para análise. No portal, confira os itens e valores antes de aprovar ou solicitar ajustes.']);
  if(k==='approved')result.push(['Aprovação','Recebemos a aprovação da proposta '+id+'. Obrigado pela confiança!']);
  result.push(['Andamento da obra','Para acompanhar o projeto '+id+', consulte o andamento e o Diário da obra no portal.','Inclua a etapa realizada e o próximo passo antes de enviar.']);
  result.push(['Recibo','O recibo referente ao projeto '+id+' está disponível na aba Documentos do portal.','Confirme que o recibo já foi liberado para este projeto antes de enviar.']);
  return result;
}
function cpNotice(id){
  let box=document.getElementById('cpApprovedNotice');
  if(!box){
    box=document.createElement('aside');box.id='cpApprovedNotice';box.setAttribute('role','status');
    box.style.cssText='position:fixed;right:16px;bottom:16px;z-index:9999;max-width:min(365px,90vw);max-height:40vh;overflow:auto;padding:16px;border-radius:12px;background:#201e1b;color:#ffdf9f';
    const close=document.createElement('button');close.type='button';close.textContent='Dispensar';close.onclick=()=>box.remove();box.append(close);
    document.body.append(box);
  }
  const line=document.createElement('p');line.textContent='Proposta '+id+' aprovada. Consulte Proposta comercial.';box.append(line);
}

function cpOffer(container,row,topic,message){
  if(!container||!row||!hasPortalAdminAccess())return;
  const b=document.createElement('button');
  b.type='button';b.className='button secondary';b.textContent='Preparar WhatsApp';
  b.onclick=()=>cpMessage({code:row.id,client:row.q.client,phone:row.q.phone,choices:[[topic,message]]});
  container.append(' ',b);
}
