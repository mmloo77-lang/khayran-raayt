import { openCall, leaveCall } from './calls.js';

const byId = (id) => document.getElementById(id);
const demoPeople = [
  { id: 'tradition', name: 'المفسّر الأول', approach: 'قراءة الرموز في سياق الحلم', available: true },
  { id: 'reflection', name: 'المفسّرة الثانية', approach: 'قراءة تأملية للمشاعر والتفاصيل', available: false },
  { id: 'context', name: 'المفسّر الثالث', approach: 'قراءة تراعي ارتباط الحلم بالحياة اليومية', available: false },
];
let people = demoPeople;
let signedAccount;
const sample = {
  id: 'example', title: 'حلم عن البحر والسفر',
  dream: 'شفت إني أمشي على الشاطئ، والبحر كان هادي. بعدها ركبت قارب صغير وكنت أحس بالراحة.',
  ai: true, people: ['tradition'],
  replies: {
    ai: 'هدوء البحر والقارب قد يرتبطان بطريقة شعورك تجاه بداية جديدة. هل في حياتك خطوة مقبلة تحس تجاهها بالطمأنينة؟',
    tradition: 'في هذا المثال، قد يرمز الانتقال من الشاطئ إلى القارب إلى الانتقال من حال إلى حال. شعورك بالراحة جزء مهم من القراءة.',
  },
};
const storageKey = 'khayran-raayt-design-v1';
const humanReplyPoints = 19;
const callPoints = humanReplyPoints * 2;
const packages = [19, 57, 114];
const number = new Intl.NumberFormat('ar-KW');
const dinars = new Intl.NumberFormat('ar-KW', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const kuwaitMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuwait', year: 'numeric', month: '2-digit' });
const pointsLabel = (points) => number.format(points) + ' نقطة';
const priceLabel = (points) => dinars.format(points / 10) + ' د.ك';

function loadState() {
  const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
  if (Array.isArray(saved)) return { dreams: saved, balance: 0, usedMonth: '', transactions: [] };
  return saved || { dreams: [], balance: 0, usedMonth: '', transactions: [] };
}
let state;
try {
  state = loadState();
} catch {
  state = { dreams: [], balance: 0, usedMonth: '', transactions: [] };
}

async function updateState(change) {
  const update = () => {
    const latest = loadState();
    const changed = change(latest);
    if (changed) localStorage.setItem(storageKey, JSON.stringify(latest));
    state = latest;
    return changed;
  };
  return navigator.locks ? navigator.locks.request(storageKey, update) : update();
}

function hasMonthlyReward(value = state) {
  return value.usedMonth !== kuwaitMonth.format();
}

function transaction(value, kind, points, details = {}) {
  value.transactions.unshift({ kind, points, ...details });
}

const ai = byId('ai');
const human = byId('human');
const form = byId('dream-form');
const error = byId('form-error');
const record = byId('record');
const stopRecord = byId('stop-record');
const removeRecord = byId('remove-record');
const recordPreview = byId('record-preview');
const recordStatus = byId('record-status');
let recording;
let audioData;
let captureVersion = 0;

function resetRecording() {
  captureVersion++;
  if (recording?.state === 'recording') recording.stop();
  recording?.stream.getTracks().forEach((track) => track.stop());
  recording = undefined;
  audioData = undefined;
  recordPreview.removeAttribute('src');
  recordPreview.hidden = true;
  removeRecord.hidden = true;
  stopRecord.hidden = true;
  record.hidden = false;
  record.disabled = false;
  recordStatus.textContent = signedAccount ? 'التسجيل حتى دقيقتين ويُحفظ في حسابك.' : 'التسجيل حتى دقيقتين ويُحفظ في هذا المتصفح.';
}

record.addEventListener('click', async () => {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    recordStatus.textContent = 'التسجيل الصوتي غير متاح في هذا المتصفح.';
    return;
  }
  const version = ++captureVersion;
  record.disabled = true;
  recordStatus.textContent = 'بانتظار إذن الميكروفون…';
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (version !== captureVersion) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
    recording = recorder;
    const chunks = [];
    recorder.addEventListener('dataavailable', ({ data }) => {
      if (data.size) chunks.push(data);
    });
    const timer = setTimeout(() => {
      if (recorder.state === 'recording') recorder.stop();
    }, 120000);
    recorder.addEventListener('stop', () => {
      clearTimeout(timer);
      stream.getTracks().forEach((track) => track.stop());
      if (version !== captureVersion) return;
      stopRecord.hidden = true;
      recordStatus.textContent = 'جاري تجهيز التسجيل…';
      const reader = new FileReader();
      reader.onload = () => {
        if (version !== captureVersion) return;
        recording = undefined;
        audioData = reader.result;
        recordPreview.src = audioData;
        recordPreview.hidden = false;
        removeRecord.hidden = false;
        recordStatus.textContent = 'تقدر تسمع تسجيلك قبل حفظ الحلم.';
      };
      reader.onerror = () => {
        if (version !== captureVersion) return;
        resetRecording();
        recordStatus.textContent = 'تعذّر تجهيز التسجيل. جرّب مرة ثانية.';
      };
      if (chunks.length) reader.readAsDataURL(new Blob(chunks, { type: recorder.mimeType || chunks[0].type }));
      else reader.onerror();
    });
    recorder.start();
    record.hidden = true;
    stopRecord.hidden = false;
    recordStatus.textContent = 'قاعد تسجّل حلمك…';
  } catch {
    stream?.getTracks().forEach((track) => track.stop());
    if (version !== captureVersion) return;
    resetRecording();
    recordStatus.textContent = 'تعذّر تشغيل الميكروفون. تحقّق من الإذن أو اكتب حلمك.';
  }
});
stopRecord.addEventListener('click', () => {
  if (recording?.state === 'recording') recording.stop();
});
removeRecord.addEventListener('click', resetRecording);

function make(tag, className, content) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content !== undefined) element.textContent = content;
  return element;
}

function contactLink(person) {
  const direct = person.available && !signedAccount;
  const contact = make('a', 'button ' + (direct ? 'purple' : 'outline-dark'),
    direct ? 'اتصل الآن' : 'أرسل طلب اتصال');
  contact.href = direct ? '#call/interpreter/' + person.id : '#request/' + person.id;
  return contact;
}

function renderDirectory() {
  byId('people-select').replaceChildren();
  byId('directory').replaceChildren();
  if (!people.length) {
    const empty = 'لا توجد حسابات مفسّرين مفعّلة حاليًا.';
    byId('people-select').append(make('p', 'empty', empty));
    byId('directory').append(make('p', 'empty', empty));
  }
  for (const person of people) {
    const label = make('label', 'person');
    const option = make('input');
    option.type = 'radio';
    option.name = 'interpreter';
    option.value = person.id;
    option.disabled = true;
    label.append(option, make('span', '', person.name));
    byId('people-select').append(label);

    const card = make('div', 'person');
    const avatar = make('span', 'avatar', '◎');
    avatar.setAttribute('aria-hidden', 'true');
    const info = make('div');
    info.append(make('strong', '', person.name));
    if (person.approach) info.append(make('small', '', person.approach));
    const choose = make('a', 'button purple', 'اختيار');
    choose.href = '#compose/human/' + person.id;
    const actions = make('div', 'contact-actions');
    actions.append(choose, contactLink(person));
    info.append(make('span', 'pill ' + (person.available ? '' : 'offline'), person.available ? 'متاح الآن' : 'غير متاح'));
    card.classList.add('directory-person');
    card.append(avatar, info, actions);
    byId('directory').append(card);
  }
}
renderDirectory();

const requestForm = byId('request-form');
let requestRecipient;
function openRequest(id) {
  requestRecipient = people.find((person) => person.id === id);
  requestForm.reset();
  requestForm.hidden = !requestRecipient;
  byId('request-status').textContent = '';
  byId('request-recipient').textContent = requestRecipient
    ? 'إلى ' + requestRecipient.name + (signedAccount ? '' : ' · يُحفظ الطلب في هذه المعاينة.')
    : 'المفسّر غير موجود.';
}

function renderRequests() {
  const requests = state.callRequests || [];
  byId('request-history').hidden = !requests.length;
  byId('request-list').replaceChildren(...requests.map((request) => {
    const card = make('article', 'reply');
    const recipient = people.find((person) => person.id === request.interpreter);
    card.append(make('strong', '', recipient?.name || 'مفسّر'), make('p', '', request.message || 'طلب اتصال'),
      make('small', '', signedAccount ? 'أُرسل للمفسّر المختار' : 'محفوظ محليًا'));
    return card;
  }));
}

requestForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const recipient = requestRecipient;
  if (!recipient || event.submitter.disabled) return;
  const message = byId('request-message').value.trim();
  event.submitter.disabled = true;
  try {
    if (signedAccount) {
      applyAccount(await accountApi('/call-requests', { interpreter: recipient.id, message }));
      requestForm.reset();
      byId('request-status').textContent = 'وصل طلب الاتصال إلى لوحة المفسّر المختار.';
      return;
    }
    await updateState((value) => {
      value.callRequests ||= [];
      value.callRequests.unshift({ interpreter: recipient.id, message });
      return true;
    });
    if (recipient === requestRecipient) {
      requestForm.reset();
      byId('request-status').textContent = 'تم حفظ الطلب في المعاينة. إرسال الطلب يتطلب ربط حساب المفسّر.';
    }
    renderRequests();
  } catch {
    byId('request-status').textContent = 'تعذّر حفظ طلب الاتصال.';
  } finally {
    event.submitter.disabled = false;
  }
});

const walletForm = byId('wallet-form');
for (const points of packages) {
  const label = make('label');
  const input = make('input');
  input.type = 'radio';
  input.name = 'points';
  input.value = points;
  input.checked = points === packages[0];
  label.append(input, make('span', '', pointsLabel(points)), make('span', '', priceLabel(points)));
  byId('wallet-packages').append(label);
}

const callPayment = {
  canStart: () => loadState().balance >= callPoints,
  async charge(isActive) {
    const paid = await updateState((value) => {
      if (!isActive() || value.balance < callPoints) return false;
      value.balance -= callPoints;
      transaction(value, 'call', callPoints);
      return true;
    });
    renderWallet();
    return paid;
  },
};

function renderWallet() {
  const balance = pointsLabel(state.balance);
  byId('home-points').textContent = balance;
  byId('wallet-points').textContent = balance;
  walletForm.hidden = Boolean(signedAccount);
  byId('account-payments').hidden = !signedAccount;
  byId('reward-status').textContent = hasMonthlyReward()
    ? 'متاح لك هذا الشهر. يُستخدم قبل خصم أي نقاط.'
    : 'استخدمت تفسيرك المجاني. يتجدّد في أول الشهر القادم بتوقيت الكويت.';
  byId('wallet-reply-price').textContent = 'الرد الكتابي أو الصوتي من المفسّر: ' + pointsLabel(humanReplyPoints) + ' للحلم (' + priceLabel(humanReplyPoints) + ').';
  byId('wallet-activity').hidden = state.transactions.length === 0;
  byId('wallet-transactions').replaceChildren(...state.transactions.map(({ kind, points, method, reply }) => {
    const label = kind === 'topup' ? 'تعبئة تجريبية عبر ' + method + ' · +' + pointsLabel(points)
      : kind === 'reward' ? 'استخدام التفسير المجاني الشهري'
      : kind === 'call' ? 'مكالمة مباشرة · خصم ' + pointsLabel(points)
      : kind === 'grant' ? 'إضافة نقاط · +' + pointsLabel(points)
      : (reply === 'written' ? 'تفسير كتابي' : 'تفسير صوتي') + ' · خصم ' + pointsLabel(points);
    return make('li', '', label);
  }));
}

walletForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter;
  if (button.disabled) return;
  const data = new FormData(walletForm);
  const points = Number(data.get('points'));
  const method = data.get('method');
  if (!packages.includes(points) || !['KNET', 'Visa'].includes(method)) return;
  button.disabled = true;
  try {
    await updateState((value) => {
      value.balance += points;
      transaction(value, 'topup', points, { method });
      return true;
    });
    renderWallet();
    syncPeople();
    byId('wallet-status').textContent = 'أُضيفت ' + pointsLabel(points) + ' تجريبيًا. لم يُخصم أي مبلغ.';
  } catch {
    byId('wallet-status').textContent = 'تعذّر حفظ الرصيد التجريبي.';
  } finally {
    button.disabled = false;
  }
});

function syncPrice() {
  const selected = people.find((person) => person.id === form.elements.interpreter.value);
  byId('selection-count').textContent = selected
    ? 'سيصل الطلب إلى ' + selected.name + ' فقط.'
    : 'اختر المفسّر اللي تبي يوصله حلمك.';
  const reward = form.elements.reply.value === 'voice' && hasMonthlyReward();
  byId('reply-options').hidden = !human.checked;
  byId('human-price').hidden = !human.checked;
  byId('human-charge-link').hidden = !human.checked || reward || state.balance >= humanReplyPoints;
  byId('human-price-text').textContent = reward
    ? 'مجاني باستحقاق هذا الشهر'
    : priceLabel(humanReplyPoints) + ' · ' + pointsLabel(humanReplyPoints) + ' للحلم';
}
form.addEventListener('change', syncPrice);

function syncPeople() {
  byId('people-field').hidden = !human.checked;
  for (const input of form.querySelectorAll('[name=interpreter]')) input.disabled = !human.checked;
  syncPrice();
}
human.addEventListener('change', syncPeople);

function renderList(target, entries) {
  target.replaceChildren();
  for (const dream of entries) {
    const entry = make('a', 'entry');
    entry.href = '#detail/' + dream.id;
    entry.append(make('strong', '', dream.title), make('span', 'pill', dream.id === sample.id ? 'حلم تجريبي' : 'عرض التفاصيل ←'));
    target.append(entry);
  }
}

function renderDetail(id) {
  const dream = (signedAccount ? state.dreams : [sample, ...state.dreams]).find((entry) => entry.id === id);
  const target = byId('dream-detail');
  target.replaceChildren();
  if (!dream) {
    target.append(make('h1', '', 'الحلم غير موجود'));
    return;
  }
  target.append(make('h1', '', dream.title));
  if (dream.audio) {
    const player = make('audio', 'dream-audio');
    player.controls = true;
    player.src = dream.audio;
    player.setAttribute('aria-label', 'تسجيل الحلم');
    target.append(player);
  }
  if (dream.dream) target.append(make('p', 'dream-text', dream.dream));
  if (Number.isInteger(dream.points)) {
    const label = dream.reply === 'voice' ? 'تفسير صوتي' : 'تفسير كتابي';
    target.append(make('p', 'pill', label + ' · ' + (dream.usedReward
      ? 'الاستحقاق الشهري المجاني' : pointsLabel(dream.points))));
  }
  target.append(make('h2', '', 'الردود'));
  const sources = people.filter((person) => dream.people.includes(person.id));
  if (dream.formerInterpreter) sources.push({ id: 'former-interpreter', name: 'المفسّر السابق' });
  if (dream.ai) sources.unshift({ id: 'ai', name: 'الذكاء الاصطناعي' });

  for (const source of sources) {
    const reply = make('article', 'reply');
    const text = dream.replies?.[source.id];
    const audio = source.id !== 'ai' && dream.replyAudio;
    const status = signedAccount
      ? source.id === 'ai' ? 'بانتظار ربط الخدمة' : text || audio ? 'تم الرد' : dream.formerInterpreter ? 'أُلغي الطلب' : 'بانتظار المفسّر'
      : text ? 'رد نموذجي' : 'بانتظار الربط بالخدمة';
    reply.append(make('strong', '', source.name), document.createTextNode(' '), make('span', 'pill', status));
    if (audio) {
      const player = make('audio');
      player.controls = true;
      player.src = audio;
      player.setAttribute('aria-label', 'الرد الصوتي');
      reply.append(player);
    }
    if (text || !audio) reply.append(make('p', '', text || (source.id === 'ai'
      ? 'ستظهر القراءة هنا عند ربط خدمة الذكاء الاصطناعي.'
      : dream.formerInterpreter ? 'أُلغي الطلب بعد حذف حساب المفسّر، وأُعيدت النقاط أو حصة التفسير المجاني عند انطباقها.'
      : signedAccount ? 'أُرسل الحلم إلى المفسّر المختار.' : 'سيظهر رد المفسّر المختار هنا بعد ربط الحسابات الفعلية.')));
    if (source.id !== 'ai' && !dream.formerInterpreter) reply.append(contactLink(source));
    target.append(reply);
  }
}

let currentRoute;
let lastHash = location.hash;
let composeHash;
if (typeof history.state?.khayranBack !== 'boolean') {
  history.replaceState({ ...history.state, khayranBack: false }, '');
}

for (const control of document.querySelectorAll('[data-back]')) {
  control.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (history.state?.khayranBack) {
      history.back();
      return;
    }
    const fallback = control.getAttribute('href');
    if (fallback) {
      history.replaceState({ ...history.state, khayranBack: false }, '', fallback);
      route();
    }
  });
}

function route() {
  if (location.hash !== lastHash) {
    if (typeof history.state?.khayranBack !== 'boolean') {
      history.replaceState({ ...history.state, khayranBack: true }, '');
    }
    lastHash = location.hash;
  }
  byId('home-back').disabled = !history.state?.khayranBack;
  const [requested, mode, person] = (location.hash.slice(1) || 'home').split('/');
  let page = ['home', 'compose', 'history', 'detail', 'interpreters', 'call', 'wallet', 'request', 'account', 'dashboard'].includes(requested) ? requested : 'home';
  if (page === 'dashboard' && signedAccount?.role !== 'interpreter') page = 'account';
  if (['compose', 'history', 'detail', 'request'].includes(page) && signedAccount?.role === 'interpreter') page = 'dashboard';
  document.body.dataset.page = page;
  for (const view of document.querySelectorAll('.view')) view.hidden = view.id !== page;
  const active = { compose: 'home', detail: 'history' }[page] || page;
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (currentRoute === 'compose' && page !== 'compose' && (page !== 'wallet' || !audioData)) resetRecording();
  if (page === 'compose') {
    byId('compose-title').textContent = mode === 'voice' ? 'سجّل حلمك' : 'أضف حلمك';
    const returningToDraft = currentRoute === 'wallet' && location.hash === composeHash;
    if (!returningToDraft && (mode === 'ai' || mode === 'human' || (currentRoute !== 'compose' && currentRoute !== 'wallet'))) {
      ai.checked = mode !== 'human';
      human.checked = mode === 'human';
      for (const input of form.querySelectorAll('[name=interpreter]')) input.checked = input.value === person;
    }
    composeHash = location.hash;
    error.textContent = '';
    syncPeople();
  }
  if (page === 'wallet') {
    byId('wallet-status').textContent = '';
  }
  renderWallet();
  if (page === 'detail') renderDetail(mode);
  if (page !== 'account' && currentRoute === 'account') {
    deletion.open = false;
    clearDeletion();
  }
  if (page === 'dashboard') renderDashboard();
  if (page === 'interpreters') renderRequests();
  if (page === 'request') openRequest(mode);
  if (page === 'call') {
    const target = mode === 'interpreter' ? people.find((entry) => entry.id === person) : undefined;
    const guest = mode !== 'interpreter' && Boolean(mode && person);
    const recipient = byId('call-recipient');
    recipient.hidden = !target;
    recipient.textContent = target ? 'المكالمة مع ' + target.name + ' · شارك رابط الدعوة معه.' : '';
    byId('call-pricing').hidden = guest;
    byId('call-price').textContent = priceLabel(callPoints) + ' · ' + pointsLabel(callPoints) + ' للمكالمة';
    openCall(guest ? mode : undefined, guest ? person : undefined, callPayment);
    if (signedAccount && !guest) {
      byId('call-start').hidden = true;
      byId('call-status').textContent = 'المكالمات المرتبطة بالحساب قيد الربط. تقدر ترسل طلب اتصال للمفسّر.';
    }
  }
  else if (currentRoute === 'call') leaveCall();
  if (page === 'history') renderList(byId('history-list'), signedAccount ? state.dreams : [...state.dreams, sample]);
  currentRoute = page;
  window.scrollTo(0, 0);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter;
  if (button.disabled) return;
  const data = new FormData(form);
  const dream = data.get('dream').trim();
  const selected = people.find((person) => person.id === data.get('interpreter'));
  if (recording || (record.disabled && !audioData)) {
    error.textContent = 'انتظر انتهاء التسجيل وتجهيزه قبل حفظ الحلم.';
    return;
  }
  if ((!dream && !audioData) || (!ai.checked && !human.checked) || (human.checked && !selected)) {
    error.textContent = !dream && !audioData ? 'سجّل حلمك أو اكتب تفاصيله أولاً.' :
      !ai.checked && !human.checked ? 'اختر طريقة تفسير واحدة على الأقل.' : 'اختر المفسّر الذي تبي ترسل له الحلم.';
    return;
  }

  const item = {
    id: crypto.randomUUID(),
    title: data.get('title').trim() || 'حلم بدون عنوان',
    dream,
    ...(audioData ? { audio: audioData } : {}),
    ai: ai.checked,
    people: human.checked ? [selected.id] : [],
  };
  item.reply = human.checked ? data.get('reply') : undefined;
  button.disabled = true;
  try {
    if (signedAccount) {
      const result = await accountApi('/dreams', { ...item, interpreter: selected?.id });
      applyAccount(result);
      form.reset();
      resetRecording();
      location.hash = '#detail/' + result.id;
      return;
    }
    const saved = await updateState((value) => {
      if (item.reply) {
        const month = kuwaitMonth.format();
        const reward = item.reply === 'voice' && value.usedMonth !== month;
        if (!reward && value.balance < humanReplyPoints) return false;
        item.usedReward = reward;
        item.points = reward ? 0 : humanReplyPoints;
        if (reward) value.usedMonth = month;
        else value.balance -= humanReplyPoints;
        transaction(value, reward ? 'reward' : 'spend', item.points, { reply: item.reply });
      }
      value.dreams.unshift(item);
      return true;
    });
    if (!saved) {
      syncPrice();
      error.textContent = 'رصيدك غير كافٍ للتفسير من المفسّر. عبّئ رصيدك وحاول مرة ثانية.';
      return;
    }
    form.reset();
    resetRecording();
    location.hash = '#detail/' + item.id;
  } catch (failure) {
    error.textContent = failure.message === 'insufficient_points'
      ? 'رصيدك غير كافٍ للتفسير من المفسّر.'
      : 'تعذّر حفظ الحلم. جرّب مرة ثانية.';
  } finally {
    button.disabled = false;
  }
});

async function accountApi(path = '', data) {
  const response = await fetch('/api/account' + path, data === undefined
    ? { cache: 'no-store' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!response.ok) {
    const body = await response.json();
    throw new Error(body.error || 'server_error');
  }
  return response.json();
}

function applyAccount(result) {
  const accountChanged = signedAccount?.id !== result.account?.id;
  signedAccount = result.account || undefined;
  if (signedAccount) {
    state = result;
    people = result.interpreters;
  } else if (accountChanged) {
    state = loadState();
    people = demoPeople;
  }
  byId('account-guest').hidden = Boolean(signedAccount);
  byId('account-signed').hidden = !signedAccount;
  byId('account-greeting').textContent = signedAccount ? 'أهلًا، ' + signedAccount.name : '';
  byId('account-dashboard-link').hidden = signedAccount?.role !== 'interpreter';
  byId('account-history-link').hidden = signedAccount?.role === 'interpreter';
  byId('account-nav').href = signedAccount?.role === 'interpreter' ? '#dashboard' : '#account';
  byId('record-status').textContent = signedAccount ? 'التسجيل حتى دقيقتين ويُحفظ في حسابك.' : 'التسجيل حتى دقيقتين ويُحفظ في هذا المتصفح.';
  if (accountChanged) {
    deletion.open = false;
    clearDeletion();
    renderDirectory();
    form.reset();
  }
  renderWallet();
}

const accountForm = byId('account-form');
let registering = false;
function accountMode(register) {
  registering = register;
  byId('account-name').disabled = !register;
  byId('account-name').hidden = !register;
  byId('account-name').required = register;
  byId('account-name-label').hidden = !register;
  byId('account-password').autocomplete = register ? 'new-password' : 'current-password';
  byId('account-submit').textContent = register ? 'أنشئ حسابًا' : 'تسجيل الدخول';
  byId('account-status').textContent = '';
}
byId('register-mode').addEventListener('click', () => accountMode(true));
byId('login-mode').addEventListener('click', () => accountMode(false));
accountForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  byId('account-status').textContent = '';
  const fields = Object.fromEntries(new FormData(accountForm));
  try {
    applyAccount(await accountApi(registering ? '/register' : '/login', fields));
    accountForm.reset();
    if (signedAccount.role === 'interpreter') location.hash = '#dashboard';
  } catch (failure) {
    const messages = {
      username_taken: 'اسم المستخدم مستخدم بالفعل.',
      invalid_credentials: 'تحقق من اسم المستخدم وكلمة المرور.',
      invalid_login: 'اسم المستخدم أو كلمة المرور غير صحيحة.',
      too_many_attempts: 'محاولات متكررة. جرّب مرة ثانية لاحقًا.',
    };
    byId('account-status').textContent = messages[failure.message] || 'تعذّر إكمال العملية.';
  } finally {
    byId('account-password').value = '';
    button.disabled = false;
  }
});
byId('account-logout').addEventListener('click', async () => {
  try {
    applyAccount(await accountApi('/logout', {}));
    route();
  } catch {
    byId('account-status').textContent = 'تعذّر تسجيل الخروج.';
  }
});

const deletion = byId('account-delete');
const deletionForm = byId('account-delete-form');
function clearDeletion() {
  deletionForm.reset();
  byId('account-delete-status').textContent = '';
}
byId('account-delete-cancel').addEventListener('click', () => {
  deletion.open = false;
  clearDeletion();
  deletion.querySelector('summary').focus();
});
deletion.addEventListener('toggle', () => {
  if (!deletion.open) clearDeletion();
});
deletionForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!signedAccount || event.submitter.disabled) return;
  const button = event.submitter;
  button.disabled = true;
  const input = byId('account-delete-password');
  try {
    const result = await accountApi('/delete', { password: input.value, confirmed: true });
    deletion.open = false;
    resetRecording();
    requestForm.reset();
    applyAccount(result);
    byId('dream-detail').replaceChildren();
    byId('dashboard-dreams').replaceChildren();
    byId('dashboard-requests').replaceChildren();
    byId('history-list').replaceChildren();
    byId('request-list').replaceChildren();
    route();
    byId('account-status').textContent = 'تم حذف الحساب وتسجيل الخروج من جميع الأجهزة.';
  } catch (error) {
    byId('account-delete-status').textContent = error.message === 'invalid_password'
      ? 'كلمة المرور غير صحيحة. لم يُحذف الحساب.'
      : 'تعذّر حذف الحساب. جرّب مرة ثانية.';
  } finally {
    input.value = '';
    button.disabled = false;
  }
});

function audioFile(file) {
  if (!file || file.size > 3_500_000) throw new Error('invalid_audio');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function renderDashboard() {
  byId('dashboard-available').checked = Boolean(signedAccount.available);
  const dreams = state.dreams.map((dream) => {
    const card = make('article', 'reply');
    card.append(make('h3', '', dream.title));
    if (dream.dream) card.append(make('p', 'dream-text', dream.dream));
    if (dream.audio) {
      const recording = make('audio');
      recording.src = dream.audio;
      recording.controls = true;
      card.append(recording);
    }
    if (Object.hasOwn(dream.replies, signedAccount.id)) {
      card.append(make('p', '', 'تم الرد'));
      return card;
    }
    const replyForm = make('form');
    const field = make(dream.reply === 'voice' ? 'input' : 'textarea');
    field.required = true;
    field.setAttribute('aria-label', dream.reply === 'voice' ? 'ملف الرد الصوتي' : 'نص الرد');
    if (dream.reply === 'voice') {
      field.type = 'file';
      field.accept = 'audio/*';
      replyForm.append(make('p', '', 'أرفق تسجيل الرد الصوتي'));
    } else {
      field.rows = 4;
      field.maxLength = 5000;
    }
    const send = make('button', 'button purple', 'أرسل التفسير');
    send.type = 'submit';
    const feedback = make('p', 'error');
    feedback.setAttribute('role', 'status');
    replyForm.append(field, send, feedback);
    card.append(replyForm);
    replyForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      send.disabled = true;
      try {
        const voice = dream.reply === 'voice';
        const audio = voice ? await audioFile(field.files[0]) : undefined;
        applyAccount(await accountApi('/reply', { id: dream.id, text: voice ? '' : field.value, audio }));
        renderDashboard();
      } catch {
        feedback.textContent = 'تعذّر إرسال الرد. تحقّق من النص أو الملف الصوتي.';
      } finally {
        send.disabled = false;
      }
    });
    return card;
  });
  const requests = state.callRequests.map((request) => make('p', 'dream-text', request.message || 'طلب اتصال'));
  byId('dashboard-dreams').replaceChildren(...(dreams.length ? dreams : [make('p', 'empty', 'ما عندك أحلام واردة حاليًا.')]));
  byId('dashboard-requests').replaceChildren(...(requests.length ? requests : [make('p', 'empty', 'ما عندك طلبات اتصال حاليًا.')]));
}

async function refreshDashboard(path, body) {
  try {
    applyAccount(await accountApi(path, body));
    if (signedAccount?.role === 'interpreter') renderDashboard();
    else route();
  } catch {
    byId('dashboard-status').textContent = 'تعذّر تحديث اللوحة.';
  }
}
byId('dashboard-refresh').addEventListener('click', () => refreshDashboard());
byId('dashboard-available').addEventListener('change', (event) => refreshDashboard('/availability', { available: event.target.checked }));

byId('home-record').addEventListener('click', (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  location.hash = 'compose/voice';
  route();
  record.click();
});
window.addEventListener('hashchange', route);
try {
  applyAccount(await accountApi());
} catch {
  // The public demo remains available if account storage is offline.
}
route();
