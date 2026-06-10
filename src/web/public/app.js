/* global Vue, io */
const { createApp, ref, reactive, computed, watch, nextTick, onMounted, onUnmounted } = Vue;

const socket = io();

const app = createApp({
  setup() {
    const sidebarOpen = ref(false);
    const currentPage = ref('dashboard');

    const navItems = [
      { id: 'dashboard', label: 'Dashboard', icon: '🏠' },
      { id: 'agenda', label: 'Agenda', icon: '📅' },
      { id: 'pengumuman', label: 'Pengumuman', icon: '📢' },
      { id: 'anggota', label: 'Anggota', icon: '👥' },
      { id: 'kas', label: 'Kas', icon: '💰' },
      { id: 'log', label: 'Log', icon: '📋' }
    ];

    const currentNav = computed(() =>
      navItems.find((n) => n.id === currentPage.value) || navItems[0]
    );

    function navigate(page) {
      currentPage.value = page;
      sidebarOpen.value = false;
    }

    // --- Connection / Dashboard ---
    const connection = reactive({
      status: 'starting',
      restartAttempt: 0,
      nextRestartAt: null,
      qr: null,
      qrDataUrl: null,
      pairingCode: null,
      phoneNumber: null,
      lastError: null
    });
    const uptimeSec = ref(0);

    const botStatus = computed(() => connection.status || 'starting');
    const statusLabel = computed(() => {
      const s = botStatus.value;
      if (s === 'open') return 'Terhubung';
      if (s === 'connecting') return 'Menunggu login';
      if (s === 'close') return 'Terputus';
      return 'Menyiapkan...';
    });
    const uptime = computed(() => {
      const s = uptimeSec.value;
      if (s < 60) return `${s}s`;
      if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      return `${h}h ${m}m`;
    });

    function applyConnectionState(state) {
      for (const key of Object.keys(state)) {
        if (key in connection) connection[key] = state[key];
      }
    }

    async function refreshStatus() {
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        const data = await res.json();
        uptimeSec.value = data.uptimeSec ?? 0;
        const stRes = await fetch('/api/status', { cache: 'no-store' });
        const stData = await stRes.json();
        applyConnectionState(stData);
      } catch {}
    }

    async function refreshQr() {
      try {
        const res = await fetch('/api/refresh-qr', { method: 'POST', cache: 'no-store' });
        const data = await res.json();
        if (res.ok) applyConnectionState(data);
      } catch {}
    }

    // Pairing
    const pairingPhone = ref('');
    const pairingLoading = ref(false);
    const pairingResult = reactive({ code: '', phone: '' });
    const pairingError = ref('');
    const copyLabel = ref('Salin');

    async function requestPairing() {
      pairingLoading.value = true;
      pairingError.value = '';
      try {
        const res = await fetch('/api/pairing-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phoneNumber: pairingPhone.value })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal');
        pairingResult.code = data.code;
        pairingResult.phone = data.phoneNumber || '';
      } catch (err) {
        pairingError.value = err.message;
      } finally {
        pairingLoading.value = false;
      }
    }

    async function copyPairingCode() {
      try {
        await navigator.clipboard.writeText(pairingResult.code);
        copyLabel.value = 'Tersalin';
      } catch {
        copyLabel.value = 'Gagal';
      }
      setTimeout(() => { copyLabel.value = 'Salin'; }, 1500);
    }

    // --- Shared chatId ---
    const chatIdInput = ref('');

    // --- Agenda ---
    const agenda = reactive({
      loaded: false,
      items: [],
      showForm: false,
      form: { title: '', scheduledAt: '', location: '', note: '' }
    });

    async function loadAgenda() {
      if (!chatIdInput.value) return;
      try {
        const res = await fetch(`/api/agenda?chatId=${encodeURIComponent(chatIdInput.value)}`);
        agenda.items = await res.json();
        agenda.loaded = true;
      } catch {}
    }

    async function submitAgenda() {
      try {
        const res = await fetch('/api/agenda', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId: chatIdInput.value,
            title: agenda.form.title,
            scheduledAt: new Date(agenda.form.scheduledAt).toISOString(),
            location: agenda.form.location || undefined,
            note: agenda.form.note || undefined
          })
        });
        if (res.ok) {
          agenda.form = { title: '', scheduledAt: '', location: '', note: '' };
          agenda.showForm = false;
          await loadAgenda();
        }
      } catch {}
    }

    async function removeAgenda(id) {
      if (!confirm(`Hapus agenda #${id}?`)) return;
      try {
        await fetch(`/api/agenda/${id}?chatId=${encodeURIComponent(chatIdInput.value)}`, { method: 'DELETE' });
        await loadAgenda();
      } catch {}
    }

    // --- Absensi modal ---
    const absensi = reactive({
      visible: false,
      agendaTitle: '',
      items: []
    });

    async function openAbsensi(agendaItem) {
      try {
        const res = await fetch(
          `/api/absensi?chatId=${encodeURIComponent(chatIdInput.value)}&agendaId=${agendaItem.id}`
        );
        absensi.items = await res.json();
        absensi.agendaTitle = agendaItem.title;
        absensi.visible = true;
      } catch {}
    }

    // --- Pengumuman ---
    const pengumuman = reactive({
      loaded: false,
      items: [],
      showForm: false,
      form: { title: '', body: '' }
    });

    async function loadPengumuman() {
      if (!chatIdInput.value) return;
      try {
        const res = await fetch(`/api/pengumuman?chatId=${encodeURIComponent(chatIdInput.value)}`);
        pengumuman.items = await res.json();
        pengumuman.loaded = true;
      } catch {}
    }

    async function submitPengumuman() {
      try {
        const res = await fetch('/api/pengumuman', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId: chatIdInput.value,
            title: pengumuman.form.title,
            body: pengumuman.form.body
          })
        });
        if (res.ok) {
          pengumuman.form = { title: '', body: '' };
          pengumuman.showForm = false;
          await loadPengumuman();
        }
      } catch {}
    }

    async function removePengumuman(id) {
      if (!confirm(`Hapus pengumuman #${id}?`)) return;
      try {
        await fetch(`/api/pengumuman/${id}?chatId=${encodeURIComponent(chatIdInput.value)}`, { method: 'DELETE' });
        await loadPengumuman();
      } catch {}
    }

    // --- Anggota ---
    const anggota = reactive({
      loaded: false,
      items: [],
      showForm: false,
      form: { name: '', phone: '', role: '' }
    });

    async function loadAnggota() {
      if (!chatIdInput.value) return;
      try {
        const res = await fetch(`/api/anggota?chatId=${encodeURIComponent(chatIdInput.value)}`);
        anggota.items = await res.json();
        anggota.loaded = true;
      } catch {}
    }

    async function submitAnggota() {
      try {
        const res = await fetch('/api/anggota', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId: chatIdInput.value,
            name: anggota.form.name,
            phone: anggota.form.phone || undefined,
            role: anggota.form.role || undefined
          })
        });
        if (res.ok) {
          anggota.form = { name: '', phone: '', role: '' };
          anggota.showForm = false;
          await loadAnggota();
        }
      } catch {}
    }

    async function removeAnggota(id) {
      if (!confirm(`Hapus anggota #${id}?`)) return;
      try {
        await fetch(`/api/anggota/${id}?chatId=${encodeURIComponent(chatIdInput.value)}`, { method: 'DELETE' });
        await loadAnggota();
      } catch {}
    }

    // --- Kas ---
    const kas = reactive({
      loaded: false,
      entries: [],
      totalMasuk: 0,
      totalKeluar: 0,
      saldo: 0,
      showForm: false,
      form: { type: 'masuk', amount: '', description: '' }
    });

    async function loadKas() {
      if (!chatIdInput.value) return;
      try {
        const res = await fetch(`/api/kas?chatId=${encodeURIComponent(chatIdInput.value)}`);
        const data = await res.json();
        kas.entries = data.entries || [];
        kas.totalMasuk = data.totalMasuk || 0;
        kas.totalKeluar = data.totalKeluar || 0;
        kas.saldo = data.saldo || 0;
        kas.loaded = true;
      } catch {}
    }

    async function submitKas() {
      try {
        const res = await fetch('/api/kas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId: chatIdInput.value,
            type: kas.form.type,
            amount: Number(kas.form.amount),
            description: kas.form.description
          })
        });
        if (res.ok) {
          kas.form = { type: 'masuk', amount: '', description: '' };
          kas.showForm = false;
          await loadKas();
        }
      } catch {}
    }

    async function removeKas(id) {
      if (!confirm(`Hapus transaksi #${id}?`)) return;
      try {
        await fetch(`/api/kas/${id}?chatId=${encodeURIComponent(chatIdInput.value)}`, { method: 'DELETE' });
        await loadKas();
      } catch {}
    }

    // --- Log ---
    const logEntries = ref([]);
    const logContainer = ref(null);

    function scrollLogs() {
      nextTick(() => {
        if (logContainer.value) {
          logContainer.value.scrollTop = logContainer.value.scrollHeight;
        }
      });
    }

    // --- Formatters ---
    function fmtDate(val) {
      if (!val) return '-';
      return new Date(val).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
    }

    function fmtRupiah(amount) {
      return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
      }).format(amount || 0);
    }

    // --- Socket ---
    let statusInterval;

    onMounted(() => {
      refreshStatus();

      socket.on('connection.update', (state) => {
        applyConnectionState(state);
      });

      socket.on('logs.snapshot', (entries) => {
        logEntries.value = entries;
        scrollLogs();
      });

      socket.on('log.created', (entry) => {
        logEntries.value.push(entry);
        if (logEntries.value.length > 200) {
          logEntries.value = logEntries.value.slice(-200);
        }
        scrollLogs();
      });

      statusInterval = setInterval(() => {
        refreshStatus();
      }, 5000);
    });

    onUnmounted(() => {
      clearInterval(statusInterval);
    });

    return {
      sidebarOpen,
      currentPage,
      navItems,
      currentNav,
      navigate,
      connection,
      botStatus,
      statusLabel,
      uptime,
      refreshStatus,
      refreshQr,
      pairingPhone,
      pairingLoading,
      pairingResult,
      pairingError,
      copyLabel,
      requestPairing,
      copyPairingCode,
      chatIdInput,
      agenda,
      loadAgenda,
      submitAgenda,
      removeAgenda,
      absensi,
      openAbsensi,
      pengumuman,
      loadPengumuman,
      submitPengumuman,
      removePengumuman,
      anggota,
      loadAnggota,
      submitAnggota,
      removeAnggota,
      kas,
      loadKas,
      submitKas,
      removeKas,
      logEntries,
      logContainer,
      fmtDate,
      fmtRupiah
    };
  }
});

app.mount('#app');
