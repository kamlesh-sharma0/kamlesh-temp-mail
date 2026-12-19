(async () => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'ktm_box_v1';
  const SMS_KEY = 'ktm_sms_v1';
  const REFRESH_EVERY = 15;

  let box = null;
  let messages = [];
  let seconds = REFRESH_EVERY;
  let busy = false;

  let smsEntry = null;
  let smsCountries = [];
  let smsMessages = [];
  let smsSeconds = REFRESH_EVERY;
  let smsBusy = false;

  const LABELS = {
    tempboxy: 'tempboxy · no-expiry',
    grabmail: 'grabmail · 30 days',
    tempmo: 'tempmo · 24 hours',
    throwaway: 'throwaway · 10 min',
  };

  function toast(text, isError = false) {
    const t = $('toast');
    t.textContent = text;
    t.className = 'toast show' + (isError ? ' err' : '');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => (t.className = 'toast'), 2400);
  }

  async function api(path, payload) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function saveBox(next) {
    box = next;
    if (box) localStorage.setItem(KEY, JSON.stringify(box));
    else localStorage.removeItem(KEY);
    renderBox();
  }

  function renderBox() {
    $('addressText').textContent = box?.address || '—';
    $('providerBadge').textContent = box ? LABELS[box.provider] || box.provider : '—';

    let expiry = '—';
    if (box?.expiresAt) {
      const d = new Date(box.expiresAt);
      expiry = d.getFullYear() >= 2035 ? 'No expiry' : d.toLocaleDateString();
    } else if (box) {
      expiry = LABELS[box.provider] || 'Limited';
    }
    $('expiryBadge').textContent = expiry;
  }

  function setBusy(on) {
    busy = on;
    ['newBtn', 'refreshBtn', 'deleteBtn'].forEach((id) => ($(id).disabled = on));
  }

  function fmtDate(value) {
    if (!value) return '';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
  }

  function renderInbox() {
    const list = $('inbox');
    list.innerHTML = '';
    $('msgCount').textContent = String(messages.length);

    if (!messages.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.innerHTML =
        '<svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="m3 7 9 6 9-6"/></svg>' +
        '<h3>Inbox khali hai</h3><p>Upar wala address kisi website me daalo — verification mail yahin aa jayega.</p>';
      list.appendChild(empty);
      return;
    }

    messages.forEach((m) => {
      const row = document.createElement('div');
      row.className = 'msg';
      row.tabIndex = 0;
      row.setAttribute('role', 'button');

      const dot = document.createElement('span');
      dot.className = 'msg-dot';

      const main = document.createElement('div');
      main.className = 'msg-main';

      const subject = document.createElement('div');
      subject.className = 'msg-subject';
      subject.textContent = m.subject || '(no subject)';

      const from = document.createElement('div');
      from.className = 'msg-from';
      from.textContent = m.from || 'unknown';

      const bottom = document.createElement('div');
      bottom.className = 'msg-bottom';
      if (m.otp) {
        const chip = document.createElement('span');
        chip.className = 'otp-chip';
        chip.textContent = 'OTP ' + m.otp;
        bottom.appendChild(chip);
      }
      if (m.preview) {
        const preview = document.createElement('span');
        preview.className = 'msg-date';
        preview.textContent = String(m.preview).slice(0, 90);
        bottom.appendChild(preview);
      }
      if (m.date) {
        const date = document.createElement('span');
        date.className = 'msg-date';
        date.textContent = fmtDate(m.date);
        bottom.appendChild(date);
      }

      main.append(subject, from, bottom);
      const arrow = document.createElement('span');
      arrow.className = 'msg-arrow';
      arrow.textContent = '›';
      row.append(dot, main, arrow);

      const open = () => openMessage(m.id);
      row.addEventListener('click', open);
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      });
      list.appendChild(row);
    });
  }

  async function refreshInbox(quiet = false) {
    if (!box || busy) return;
    try {
      const data = await api('/api/inbox', { box });
      messages = data.messages || [];
      renderInbox();
    } catch (err) {
      if (!quiet) toast('Inbox refresh fail: ' + err.message, true);
    }
  }

  async function openMessage(id) {
    if (!box) return;
    try {
      const data = await api('/api/read', { box, id });
      const m = data.message || {};
      $('modalSubject').textContent = m.subject || '(no subject)';
      $('modalMeta').textContent = `From: ${m.from || 'unknown'}${m.date ? '  ·  ' + fmtDate(m.date) : ''}`;
      const otpBox = $('modalOtp');
      if (m.otp) {
        otpBox.hidden = false;
        otpBox.textContent = '🔑 OTP / Code: ' + m.otp + (m.link ? '\n🔗 ' + m.link : '');
      } else {
        otpBox.hidden = true;
      }
      $('modalBody').textContent = m.text || m.html || '(khaali message)';
      $('modal').hidden = false;
    } catch (err) {
      toast('Mail nahi khul paaya: ' + err.message, true);
    }
  }

  function closeModal() { $('modal').hidden = true; }

  async function newMail() {
    if (busy) return;
    if (!confirm('Naya address banayein? Purana inbox chala jayega.')) return;
    setBusy(true);
    try {
      const data = await api('/api/new', {});
      saveBox(data.box);
      messages = [];
      renderInbox();
      toast('Naya address ready ✅');
      await refreshInbox(true);
    } catch (err) {
      toast('Naya address nahi bana: ' + err.message, true);
    } finally {
      setBusy(false);
    }
  }

  async function deleteMail() {
    if (!box || busy) return;
    if (!confirm('Ye inbox delete karein?')) return;
    setBusy(true);
    try {
      await api('/api/delete', { box });
      saveBox(null);
      messages = [];
      renderInbox();
      toast('Inbox delete ho gaya');
      await createFirst();
    } catch (err) {
      toast('Delete fail: ' + err.message, true);
    } finally {
      setBusy(false);
    }
  }

  async function copyAddress() {
    if (!box) return;
    const text = box.address;
    try {
      await navigator.clipboard.writeText(text);
      toast('Address copy ho gaya');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      toast('Address copy ho gaya');
    }
  }

  async function createFirst() {
    setBusy(true);
    try {
      const data = await api('/api/new', {});
      saveBox(data.box);
      await refreshInbox(true);
    } catch (err) {
      $('addressText').textContent = 'Server error';
      toast('Address nahi bana: ' + err.message, true);
    } finally {
      setBusy(false);
    }
  }

  // ---------- Temp number (public shared SMS) ----------
  function renderSmsNumber() {
    $('smsNumber').textContent = smsEntry?.number || '—';
    $('smsProvider').textContent = !smsEntry
      ? '—'
      : smsEntry.fresh
        ? 'FRESH · 0 SMS'
        : `${smsEntry.provider} · ${smsEntry.smsTotal ?? '?'} SMS`;
  }

  function renderSmsInbox() {
    const list = $('smsInbox');
    list.innerHTML = '';
    $('smsCount').textContent = String(smsMessages.length);

    if (!smsMessages.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.innerHTML =
        '<svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>' +
        '<h3>Koi SMS nahi</h3><p>Number kisi service pe daalo — code yahin dikh jayega.</p>';
      list.appendChild(empty);
      return;
    }

    smsMessages.forEach((m) => {
      const row = document.createElement('div');
      row.className = 'msg';
      row.style.cursor = 'default';

      const dot = document.createElement('span');
      dot.className = 'msg-dot';

      const main = document.createElement('div');
      main.className = 'msg-main';
      const top = document.createElement('div');
      top.className = 'msg-bottom';
      top.style.marginTop = '0';
      if (m.service) {
        const svc = document.createElement('span');
        svc.className = 'sms-service';
        svc.textContent = m.service;
        top.appendChild(svc);
      }
      if (m.code) {
        const chip = document.createElement('span');
        chip.className = 'otp-chip';
        chip.textContent = 'CODE ' + m.code;
        top.appendChild(chip);
      }
      if (m.date) {
        const date = document.createElement('span');
        date.className = 'msg-date';
        date.textContent = fmtDate(m.date);
        top.appendChild(date);
      }
      const text = document.createElement('div');
      text.className = 'sms-text';
      text.textContent = m.text || '';
      const from = document.createElement('div');
      from.className = 'msg-from';
      from.textContent = m.from ? 'From: ' + m.from : '';
      main.append(top, text, from);
      row.append(dot, main);
      list.appendChild(row);
    });
  }

  async function loadCountries() {
    try {
      const d = await api('/api/sms/countries', {});
      smsCountries = d.countries || [];
      const sel = $('smsCountry');
      sel.innerHTML = '';
      smsCountries.forEach((c) => {
        const o = document.createElement('option');
        o.value = c.slug;
        o.textContent = c.name;
        sel.appendChild(o);
      });
      if (!smsEntry && smsCountries.length) $('smsNewBtn').click();
    } catch (err) {
      toast('Countries load fail: ' + err.message, true);
    }
  }

  async function newSmsNumber() {
    if (smsBusy) return;
    smsBusy = true;
    $('smsNewBtn').disabled = true;
    $('smsRefreshBtn').disabled = true;
    try {
      const d = await api('/api/sms/number', { country: $('smsCountry').value });
      smsEntry = d.number;
      smsMessages = [];
      localStorage.setItem(SMS_KEY, JSON.stringify(smsEntry));
      renderSmsNumber();
      renderSmsInbox();
      const note = smsEntry.fresh
        ? smsEntry.switched ? ` — fresh (${smsEntry.country})` : ' — fresh'
        : ' — pehle se use wala';
      toast('Number: ' + smsEntry.number + note);
      await refreshSms(true);
    } catch (err) {
      toast('Number nahi mila: ' + err.message, true);
    } finally {
      smsBusy = false;
      $('smsNewBtn').disabled = false;
      $('smsRefreshBtn').disabled = false;
    }
  }

  async function refreshSms(quiet = false) {
    if (!smsEntry || smsBusy) return;
    try {
      const d = await api('/api/sms/inbox', { number: smsEntry });
      smsMessages = d.messages || [];
      renderSmsInbox();
    } catch (err) {
      if (!quiet) toast('SMS refresh fail: ' + err.message, true);
    }
  }

  async function copySms() {
    if (!smsEntry) return;
    try {
      await navigator.clipboard.writeText(smsEntry.number);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = smsEntry.number;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    toast('Number copy ho gaya');
  }

  function tick() {
    seconds -= 1;
    if (seconds <= 0) {
      seconds = REFRESH_EVERY;
      refreshInbox(true);
    }
    $('countdown').textContent = seconds + 's';

    smsSeconds -= 1;
    if (smsSeconds <= 0) {
      smsSeconds = REFRESH_EVERY;
      refreshSms(true);
    }
    $('smsCountdown').textContent = smsSeconds + 's';
  }

  $('newBtn').addEventListener('click', newMail);
  $('refreshBtn').addEventListener('click', () => refreshInbox());
  $('deleteBtn').addEventListener('click', deleteMail);
  $('copyBtn').addEventListener('click', copyAddress);
  $('smsNewBtn').addEventListener('click', newSmsNumber);
  $('smsRefreshBtn').addEventListener('click', () => refreshSms());
  $('smsCopyBtn').addEventListener('click', copySms);
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn));
      $('tab-email').hidden = btn.dataset.tab !== 'email';
      $('tab-phone').hidden = btn.dataset.tab !== 'phone';
      if (btn.dataset.tab === 'phone') refreshSms(true);
    });
  });
  $('modal').addEventListener('click', (e) => {
    if (e.target.hasAttribute('data-close')) closeModal();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  $('year').textContent = String(new Date().getFullYear());

  renderBox();
  renderInbox();

  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved?.address && saved?.provider) {
      saveBox(saved);
      refreshInbox(true);
    } else {
      await createFirst();
    }
  } catch {
    await createFirst();
  }

  renderSmsNumber();
  renderSmsInbox();
  try {
    const savedSms = JSON.parse(localStorage.getItem(SMS_KEY) || 'null');
    if (savedSms?.number) {
      smsEntry = savedSms;
      renderSmsNumber();
      refreshSms(true);
    }
  } catch {}
  await loadCountries();

  setInterval(tick, 1000);
})();
