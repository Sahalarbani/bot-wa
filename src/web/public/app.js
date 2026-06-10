const socket = io();

const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const statusDetail = document.getElementById('statusDetail');
const qrWrap = document.getElementById('qrWrap');
const qrImage = document.getElementById('qrImage');
const qrEmpty = document.getElementById('qrEmpty');
const pairingForm = document.getElementById('pairingForm');
const phoneNumber = document.getElementById('phoneNumber');
const pairingCode = document.getElementById('pairingCode');
const pairingPhone = document.getElementById('pairingPhone');
const updatedAt = document.getElementById('updatedAt');
const refreshStatus = document.getElementById('refreshStatus');
const refreshQr = document.getElementById('refreshQr');
const copyCode = document.getElementById('copyCode');
const runtimeLogs = document.getElementById('runtimeLogs');
const clearLogs = document.getElementById('clearLogs');
let latestStatus = 'starting';
let logEntries = [];

function statusLabel(status) {
  if (status === 'open') return 'Terhubung';
  if (status === 'connecting') return 'Menunggu login';
  if (status === 'close') return 'Terputus';
  return 'Menyiapkan bot';
}

function renderState(state) {
  latestStatus = state.status;
  statusDot.className = `dot ${state.status ?? ''}`;
  statusText.textContent = statusLabel(state.status);
  const restartInfo = state.nextRestartAt
    ? ` Restart berikutnya: ${new Date(state.nextRestartAt).toLocaleTimeString('id-ID')}.`
    : '';
  statusDetail.textContent = state.lastError
    ? `Realtime aktif, auto-refresh setiap 5 detik. Error terakhir: ${state.lastError}.${restartInfo}`
    : `Realtime aktif, auto-refresh setiap 5 detik.${restartInfo}`;
  updatedAt.textContent = state.updatedAt
    ? new Date(state.updatedAt).toLocaleString('id-ID')
    : '-';

  if (state.qrDataUrl) {
    qrWrap.classList.add('has-qr');
    qrImage.src = state.qrDataUrl;
  } else {
    qrWrap.classList.remove('has-qr');
    qrImage.removeAttribute('src');
    qrEmpty.textContent =
      state.status === 'open'
        ? 'Bot sudah terhubung. QR tidak diperlukan.'
        : 'QR belum tersedia. Tunggu koneksi bot menyiapkan sesi.';
  }

  if (state.pairingCode) {
    pairingCode.textContent = state.pairingCode;
  }

  if (state.phoneNumber) {
    pairingPhone.textContent = `Nomor: ${state.phoneNumber}`;
  }

  refreshQr.disabled = state.status === 'open';
}

function renderLogs() {
  runtimeLogs.innerHTML = '';

  if (logEntries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'runtime-log info';
    empty.innerHTML = '<span class="message">Belum ada log.</span>';
    runtimeLogs.appendChild(empty);
    return;
  }

  for (const entry of logEntries.slice(-120)) {
    const row = document.createElement('div');
    row.className = `runtime-log ${entry.level}`;
    const meta = entry.meta ? ` ${JSON.stringify(entry.meta)}` : '';
    const time = document.createElement('span');
    const level = document.createElement('span');
    const source = document.createElement('span');
    const message = document.createElement('span');

    time.className = 'time';
    level.className = 'level';
    source.className = 'source';
    message.className = 'message';
    time.textContent = new Date(entry.createdAt).toLocaleString('id-ID');
    level.textContent = entry.level;
    source.textContent = entry.source;
    message.textContent = `${entry.message}${meta}`;

    row.append(time, level, source, message);
    runtimeLogs.appendChild(row);
  }

  runtimeLogs.scrollTop = runtimeLogs.scrollHeight;
}

async function loadStatus() {
  const response = await fetch('/api/status', { cache: 'no-store' });
  const state = await response.json();
  renderState(state);
}

async function loadLogs() {
  const response = await fetch('/api/logs', { cache: 'no-store' });
  logEntries = await response.json();
  renderLogs();
}

async function refreshQrCode() {
  refreshQr.disabled = true;
  refreshQr.textContent = 'Refresh...';

  try {
    const response = await fetch('/api/refresh-qr', {
      method: 'POST',
      cache: 'no-store'
    });
    const state = await response.json();

    if (!response.ok) {
      throw new Error(state.error ?? 'Gagal refresh QR.');
    }

    renderState(state);
  } catch (error) {
    qrWrap.classList.remove('has-qr');
    qrEmpty.textContent = error instanceof Error ? error.message : 'Gagal refresh QR.';
  } finally {
    refreshQr.textContent = 'Refresh QR';
    refreshQr.disabled = latestStatus === 'open';
  }
}

function copyTextFallback(text) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();

  if (!copied) {
    throw new Error('Clipboard tidak tersedia.');
  }
}

pairingForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const button = pairingForm.querySelector('button');
  button.disabled = true;
  pairingCode.textContent = 'Meminta...';

  try {
    const response = await fetch('/api/pairing-code', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phoneNumber: phoneNumber.value })
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error ?? 'Gagal meminta kode.');
    }

    pairingCode.textContent = data.code;
    pairingPhone.textContent = data.phoneNumber ? `Nomor: ${data.phoneNumber}` : 'Nomor: -';
  } catch (error) {
    pairingCode.textContent = error instanceof Error ? error.message : 'Gagal.';
  } finally {
    button.disabled = false;
  }
});

refreshStatus.addEventListener('click', () => {
  loadStatus().catch(() => {
    statusText.textContent = 'Gagal refresh status';
  });
});

refreshQr.addEventListener('click', () => {
  refreshQrCode();
});

copyCode.addEventListener('click', async () => {
  const code = pairingCode.textContent?.trim();

  if (!code || code === '-' || code === 'Meminta...') {
    return;
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(code);
    } else {
      copyTextFallback(code);
    }

    copyCode.textContent = 'Tersalin';
    setTimeout(() => {
      copyCode.textContent = 'Salin';
    }, 1500);
  } catch {
    copyCode.textContent = 'Gagal';
    setTimeout(() => {
      copyCode.textContent = 'Salin';
    }, 1500);
  }
});

clearLogs.addEventListener('click', () => {
  logEntries = [];
  renderLogs();
});

socket.on('connection.update', renderState);
socket.on('logs.snapshot', (entries) => {
  logEntries = entries;
  renderLogs();
});
socket.on('log.created', (entry) => {
  logEntries.push(entry);

  if (logEntries.length > 200) {
    logEntries = logEntries.slice(-200);
  }

  renderLogs();
});

loadStatus().catch(() => {
  statusText.textContent = 'Dashboard gagal membaca status bot';
});
loadLogs().catch(() => undefined);

setInterval(() => {
  loadStatus().catch(() => undefined);
}, 5000);
