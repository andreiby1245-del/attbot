/* Bmax 2.0 v3.1.0 — Barra Studio dentro de .content (corrige overflow da v3.0),
 * ações rápidas de atualização (GitHub) e relógio/uptime ao vivo no topbar. */
(function initBmaxStudio() {
  const fmtMs = ms => {
    const n = Number(ms || 0);
    if (!n) return '—';
    return n >= 1000 ? (n / 1000).toFixed(2).replace('.', ',') + ' s' : Math.round(n) + ' ms';
  };
  const fmtUp = s => {
    s = Math.max(0, Math.floor(Number(s) || 0));
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return [d ? d + 'd' : '', h ? h + 'h' : '', m + 'm'].filter(Boolean).join(' ');
  };

  function mount() {
    const content = document.querySelector('.content');
    if (!content) return null;
    let strip = document.getElementById('v3-strip');
    if (!strip) {
      strip = document.createElement('div');
      strip.id = 'v3-strip';
      strip.className = 'v3-strip';
      content.prepend(strip);
    }
    // Remove barra antiga da v3.0 se ainda existir em algum lugar.
    document.querySelectorAll('.v3-telemetry-bar, #v3-telemetry-bar').forEach(el => el.remove());
    return strip;
  }

  function mountClock() {
    const topbar = document.querySelector('.topbar');
    if (!topbar || document.getElementById('v3-clock')) return;
    const clock = document.createElement('span');
    clock.id = 'v3-clock';
    clock.className = 'v3-clock';
    topbar.appendChild(clock);
  }

  async function action(btn, payload, okMsg) {
    btn.disabled = true;
    const old = btn.textContent;
    btn.textContent = '…';
    try {
      const res = await fetch('/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'HTTP ' + res.status);
      if (typeof toast === 'function') toast(okMsg(json));
      setTimeout(refresh, 1200);
    } catch (err) {
      if (typeof toast === 'function') toast(String(err.message || err), true);
    } finally {
      btn.disabled = false;
      btn.textContent = old;
    }
  }

  async function refresh() {
    const strip = mount();
    if (!strip) return;
    mountClock();
    try {
      const res = await fetch('/v3/telemetry', { cache: 'no-store' });
      if (!res.ok) return;
      const d = await res.json();
      const rows = Array.isArray(d.timings) ? d.timings : [];
      const total = rows.reduce((a, r) => a + (r.count || 0), 0);
      const weighted = total ? Math.round(rows.reduce((a, r) => a + (r.avg || 0) * (r.count || 0), 0) / total) : 0;
      const boot = d.startup || {};
      const okSteps = (boot.steps || []).filter(s => s.status === 'ok').length;
      const totalSteps = (boot.steps || []).filter(s => s.status !== 'skipped').length;
      const clock = document.getElementById('v3-clock');
      if (clock) clock.textContent = 'up ' + fmtUp(d.uptimeSec) + ' · ' + new Date().toLocaleTimeString('pt-BR', { hour12: false });

      strip.innerHTML = [
        '<div class="v3-card"><div class="v3-label">Versão &amp; origem</div><div class="v3-value">v' + (d.version || '3.1.0') + '</div><div class="v3-sub">' + (d.repo || 'andreiby1245-del/attbot') + '@' + (d.branch || 'main') + '</div></div>',
        '<div class="v3-card"><div class="v3-label">Tempo médio · figurinha</div><div class="v3-value"><em>' + fmtMs(weighted) + '</em></div><div class="v3-sub"><b>' + total + '</b> gerada(s) · 512×512 ' + (d.stickerFit || 'contain') + '</div></div>',
        '<div class="v3-card"><div class="v3-label">Rotinas de boot</div><div class="v3-value">' + okSteps + '/' + (totalSteps || 5) + ' OK</div><div class="v3-sub">boot em ' + fmtMs(boot.totalMs || 0) + ' · ' + (d.commandsActive || 0) + ' comandos</div></div>',
        '<div class="v3-card"><div class="v3-label">Sessão &amp; avisos</div><div class="v3-value">Protegida</div><div class="v3-sub">auto-import <b>' + (d.autoUpdate ? 'on' : 'off') + '</b> · @todos <b>' + (d.mentionAll ? 'sim' : 'não') + '</b></div></div>',
        '<div class="v3-actions">' +
          '<button class="v3-btn" id="v3-check" type="button">Verificar agora</button>' +
          '<button class="v3-btn v3-go" id="v3-apply" type="button">Importar atualização</button>' +
          '<button class="v3-btn" id="v3-rollback" type="button">Desfazer última</button>' +
        '</div>',
        d.changelogTitle
          ? '<div class="v3-ribbon">🆕 <b>v' + (d.changelogVersion || d.version) + '</b><span>' + String(d.changelogTitle).replace(/</g, '&lt;') + '</span></div>'
          : '',
      ].join('');

      const bind = (id, payload, msg) => {
        const btn = document.getElementById(id);
        if (btn) btn.addEventListener('click', () => action(btn, payload, msg));
      };
      bind('v3-check', { action: 'check' }, () => 'Verificação concluída.');
      bind('v3-apply', { action: 'apply' }, j => 'Atualização importada' + (j.version ? ' · v' + j.version : '') + '.');
      bind('v3-rollback', { action: 'rollback' }, () => 'Última atualização desfeita.');
    } catch {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(refresh, 250));
  } else {
    setTimeout(refresh, 250);
  }
  setInterval(refresh, 20000);
})();
