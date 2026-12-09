const ui = Object.fromEntries(
  ['intro', 'start', 'end', 'mute', 'invite-box', 'invite', 'copy', 'status', 'topup']
    .map((name) => [name, document.getElementById('call-' + name)]),
);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sampleRate = 16000;
let active;
let invitation;
let payment;

async function signal(data, keepalive = false) {
  const response = await fetch('/api/call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    keepalive,
    signal: keepalive ? undefined : AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Call request failed');
  return response.json();
}

function closeRoom(room) {
  if (room) void signal({ ...room, action: 'end' }, true).catch(() => {});
}

export function leaveCall(message = '') {
  const call = active;
  active = undefined;
  call?.stream?.getTracks().forEach((track) => track.stop());
  if (call && call.context.state !== 'closed') void call.context.close().catch(() => {});
  closeRoom(call?.room);
  ui['invite-box'].hidden = true;
  ui.invite.value = '';
  ui.mute.hidden = true;
  ui.mute.textContent = 'اكتم الميكروفون';
  ui.end.hidden = true;
  ui.start.hidden = false;
  ui.topup.hidden = true;
  ui.status.textContent = message;
}

export function openCall(id, key, wallet) {
  leaveCall();
  payment = wallet;
  invitation = id && key ? { id, key } : undefined;
  ui.start.textContent = invitation ? 'انضم للمكالمة' : 'أنشئ رابط المكالمة';
  ui.intro.textContent = invitation
    ? 'عندك دعوة لمكالمة صوتية. اسمح باستخدام الميكروفون عند الانضمام.'
    : 'أنشئ رابط دعوة وشاركه مع الشخص اللي تبي تكلمه.';
}

function playPackets(call, packets) {
  for (const packet of packets) {
    const bytes = Uint8Array.from(atob(packet), (value) => value.charCodeAt(0));
    if (bytes.length !== 3200) continue;
    const pcm = new Int16Array(bytes.buffer);
    const buffer = call.context.createBuffer(1, pcm.length, sampleRate);
    const audio = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) audio[i] = pcm[i] / 32768;
    const source = call.context.createBufferSource();
    source.buffer = buffer;
    source.connect(call.context.destination);
    const now = call.context.currentTime;
    if (call.playAt < now || call.playAt > now + .65) call.playAt = now + .06;
    source.start(call.playAt);
    call.playAt += buffer.duration;
  }
}

async function connect() {
  const guest = invitation;
  try {
    if (!guest && !payment.canStart()) {
      ui.topup.hidden = false;
      ui.status.textContent = 'رصيدك غير كافٍ لبدء المكالمة.';
      return;
    }
  } catch {
    ui.status.textContent = 'تعذّر قراءة رصيد النقاط.';
    return;
  }
  ui.topup.hidden = true;
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) {
    ui.status.textContent = 'المكالمة الصوتية غير متاحة في هذا المتصفح.';
    return;
  }
  let context;
  try {
    context = new AudioContext({ sampleRate });
  } catch {
    ui.status.textContent = 'المكالمة الصوتية غير متاحة في هذا المتصفح.';
    return;
  }
  const call = { context, playAt: 0, packets: [], joined: false };
  active = call;
  ui.start.hidden = true;
  ui.end.hidden = false;
  ui.status.textContent = 'بانتظار إذن الميكروفون…';
  try {
    const resume = context.resume();
    const getStream = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .then((stream) => {
        if (active === call) call.stream = stream;
        else stream.getTracks().forEach((track) => track.stop());
      });
    await Promise.all([resume, getStream]);
    if (active !== call) return;
    await context.audioWorklet.addModule('./call-audio.js');
    if (active !== call) return;

    const capture = new AudioWorkletNode(context, 'voice-capture', { numberOfOutputs: 0 });
    context.createMediaStreamSource(call.stream).connect(capture);
    capture.port.onmessage = ({ data }) => {
      if (!call.joined) return;
      call.packets.push(btoa(String.fromCharCode(...new Uint8Array(data.buffer))));
      if (call.packets.length > 4) call.packets.shift();
    };
    ui.mute.hidden = false;
    if (guest) {
      await signal({ ...guest, action: 'join' });
      call.room = guest;
    } else {
      const { id, host, guest: guestKey } = await signal({ action: 'create' });
      call.room = { id, key: host };
      if (active === call) {
        const link = new URL(location.href);
        link.hash = 'call/' + id + '/' + guestKey;
        ui.invite.value = link.href;
        ui['invite-box'].hidden = false;
        ui.status.textContent = 'بانتظار انضمام الطرف الثاني…';
      }
    }
    if (active !== call) {
      closeRoom(call.room);
      return;
    }

    while (active === call) {
      const { joined, packets } = await signal({
        ...call.room, action: 'audio', packets: call.packets.splice(0),
      });
      if (active !== call) return;
      if (joined && !call.joined) {
        const paid = guest || await payment.charge(() => active === call);
        if (active !== call) return;
        if (!paid) {
          leaveCall('رصيدك غير كافٍ لإكمال المكالمة.');
          ui.topup.hidden = false;
          return;
        }
        call.joined = true;
        ui.status.textContent = 'المكالمة متصلة.';
        ui['invite-box'].hidden = true;
      }
      playPackets(call, packets);
      await wait(joined ? 100 : 650);
    }
  } catch {
    if (active === call) {
      leaveCall(call.joined ? 'انتهت المكالمة أو انقطع الاتصال.' : 'تعذّر الاتصال. تحقّق من الميكروفون أو جرّب رابط دعوة جديدًا.');
    }
  }
}

ui.start.addEventListener('click', connect);
ui.end.addEventListener('click', () => leaveCall('انتهت المكالمة.'));
ui.mute.addEventListener('click', () => {
  const [track] = active.stream.getAudioTracks();
  track.enabled = !track.enabled;
  ui.mute.textContent = track.enabled ? 'اكتم الميكروفون' : 'شغّل الميكروفون';
});
ui.copy.addEventListener('click', async () => {
  const link = ui.invite.value;
  try {
    await navigator.clipboard.writeText(link);
    if (ui.invite.value === link) ui.status.textContent = 'تم نسخ الرابط. بانتظار الطرف الثاني…';
  } catch {
    ui.invite.select();
  }
});
window.addEventListener('pagehide', () => leaveCall());
