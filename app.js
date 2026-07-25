const dropZone        = document.getElementById('dropZone');
const fileInput       = document.getElementById('fileInput');
const browseBtn       = document.getElementById('browseBtn');
const fileList        = document.getElementById('fileList');
const footerText      = document.getElementById('footerText');
const dropIcon        = document.getElementById('dropIcon');
const dropTitle       = document.getElementById('dropTitle');
const dropHint        = document.getElementById('dropHint');
const analysisResults = document.getElementById('analysisResults');

// ── Audio type toggle ──
const AUDIO_TYPES = {
  single: {
    icon: '🎤',
    title: 'Drop a single audio track',
    hint: 'e.g. <em>vocals</em>, <em>bass</em>, <em>guitar</em> — one instrument',
  },
  stem: {
    icon: '🎛️',
    title: 'Drop a stem file',
    hint: 'e.g. <em>drums</em> + <em>bass</em> — a group of instruments',
  },
  mix: {
    icon: '🎚️',
    title: 'Drop the full mix',
    hint: 'The complete <em>song</em> — all instruments combined',
  },
};

let audioType = 'single';

document.querySelectorAll('.toggle-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    audioType = btn.dataset.type;
    document.documentElement.setAttribute('data-mode', audioType);
    const t = AUDIO_TYPES[audioType];
    dropIcon.textContent  = t.icon;
    dropTitle.textContent = t.title;
    dropHint.innerHTML    = t.hint;
    files.clear();
    fileList.innerHTML      = '';
    analysisResults.innerHTML = '';
    updateFooter();
  });
});

const ACCEPTED_MIME = [
  'audio/mpeg','audio/mp3','audio/wav','audio/x-wav',
  'audio/aiff','audio/x-aiff','audio/flac','audio/x-flac','audio/ogg'
];
const ACCEPTED_EXT = ['.mp3','.wav','.aif','.aiff','.flac','.ogg'];

const files = new Map();
let idCounter = 0;

// ── Drag & drop events ──
dropZone.addEventListener('dragover', e => {
  e.preventDefault();
  dropZone.classList.add('dragover');
});
['dragleave','dragend'].forEach(ev =>
  dropZone.addEventListener(ev, () => dropZone.classList.remove('dragover'))
);
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  handleFiles([...e.dataTransfer.files]);
});

// ── Click to browse ──
browseBtn.addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });
dropZone.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  handleFiles([...fileInput.files]);
  fileInput.value = '';
});

// ── Handle incoming files ──
function handleFiles(incoming) {
  let rejected = 0;

  incoming.forEach(file => {
    const ext = '.' + file.name.split('.').pop().toLowerCase();
    const valid = ACCEPTED_MIME.includes(file.type) || ACCEPTED_EXT.includes(ext);

    if (!valid) { rejected++; return; }

    // Skip exact duplicates (same name + size)
    const isDupe = [...files.values()].some(f => f.name === file.name && f.size === file.size);
    if (isDupe) return;

    const id = ++idCounter;
    files.set(id, { file, name: file.name, size: file.size, ext });
    renderItem(id);
    analyzeFile(id);
  });

  updateFooter();
  if (rejected) showToast(`${rejected} unsupported file${rejected > 1 ? 's' : ''} skipped`);
}

// ── Render a file row ──
function renderItem(id) {
  const { name, size, ext } = files.get(id);
  const label = ext.replace('.', '').toLowerCase();

  const el = document.createElement('div');
  el.className = 'file-item';
  el.dataset.id = id;
  el.innerHTML = `
    <div class="file-item-icon">${iconFor(ext)}</div>
    <div class="file-item-info">
      <div class="file-item-name">${esc(name)}</div>
      <div class="file-item-meta">
        <span>${formatSize(size)}</span>
        <span>${label.toUpperCase()}</span>
      </div>
    </div>
    <div class="tag tag-${label}">${label.toUpperCase()}</div>
    <div class="file-status"></div>
    <button class="remove-btn" title="Remove">✕</button>
  `;
  el.querySelector('.remove-btn').addEventListener('click', e => {
    e.stopPropagation();
    removeItem(id);
  });
  fileList.appendChild(el);
}

function removeItem(id) {
  files.delete(id);
  fileList.querySelector(`[data-id="${id}"]`)?.remove();
  analysisResults.querySelector(`[data-result-id="${id}"]`)?.remove();
  updateFooter();
}

function updateFooter() {
  const n = files.size;
  footerText.innerHTML = n === 0
    ? 'Waiting for files — analysis coming next'
    : `<em>${n}</em> file${n > 1 ? 's' : ''} loaded — ready for analysis`;
}

// ── Utility ──
function formatSize(b) {
  if (b < 1024) return b + ' B';
  if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
  return (b / 1048576).toFixed(2) + ' MB';
}

function iconFor(ext) {
  return { '.mp3':'🎧', '.wav':'🔊', '.aif':'🎼', '.aiff':'🎼', '.flac':'💿', '.ogg':'🎵' }[ext] || '🎵';
}

function esc(s) {
  return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function showToast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = '⚠ ' + msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

// ── Backend analysis ──
async function analyzeFile(id) {
  const { file } = files.get(id);
  const statusEl = fileList.querySelector(`[data-id="${id}"] .file-status`);

  setStatus(statusEl, 'loading');

  const formData = new FormData();
  formData.append('file', file);
  formData.append('audio_type', audioType);

  try {
    const res = await fetch('http://127.0.0.1:5000/analyze', {
      method: 'POST',
      body: formData,
    });

    const data = await res.json();

    if (!res.ok) {
      setStatus(statusEl, 'error');
      renderResult(id, null, data.error || 'Analysis failed');
      return;
    }

    setStatus(statusEl, 'done');
    renderResult(id, data);
  } catch {
    setStatus(statusEl, 'error');
    renderResult(id, null, 'Could not reach backend — is Flask running on port 5000?');
  }
}

function setStatus(el, state) {
  el.dataset.state = state;
  const content = {
    loading: '<span class="spinner"></span><span>Analyzing…</span>',
    done:    '<span class="status-dot status-done">✓</span><span>Done</span>',
    error:   '<span class="status-dot status-error">✕</span><span>Failed</span>',
  }[state];
  if (content) el.innerHTML = content;
}

function renderResult(id, data, errorMsg) {
  analysisResults.querySelector(`[data-result-id="${id}"]`)?.remove();

  const { name } = files.get(id);
  const card = document.createElement('div');
  card.className = 'analysis-result';
  card.dataset.resultId = id;

  if (errorMsg) {
    card.innerHTML = `
      <div class="result-header">
        <span class="result-filename">${esc(name)}</span>
        <span class="result-badge result-badge-error">Error</span>
      </div>
      <div class="result-error">${esc(errorMsg)}</div>`;
  } else {
    const s = data.suggestions;
    card.innerHTML = `
      <div class="result-header">
        <span class="result-filename">${esc(name)}</span>
        ${data.detected_instrument && data.detected_instrument !== 'other' ? `<span class="instrument-tag">${esc(data.detected_instrument)} · ${Math.round((data.detection_confidence || 0) * 100)}%</span>` : ''}
        <span class="result-badge result-badge-ok">Analysis complete</span>
      </div>
      <div class="result-stats">${buildStats(data)}</div>
      <div class="result-chart">
        <div class="result-chart-title">Frequency Spectrum</div>
        ${buildSpectrumSVG(data.frequency_spectrum, id, s && s.eq_moves)}
        ${s && s.eq_moves && s.eq_moves.length ? buildEqLegend() : ''}
      </div>
      ${s && s.compression ? buildCompressionBlock(s.compression) : ''}
      ${s && s.summary ? `<div class="result-suggestions">
        <div class="result-suggestions-title">Engineer Notes</div>
        <div class="result-suggestions-body">${esc(s.summary)}</div>
      </div>` : ''}
      <div class="ref-zone">
        <button class="ref-zone-btn">+ Add Reference Track</button>
        <div class="ref-dropzone" style="display:none">
          Drop reference track here &nbsp;·&nbsp;
          <span class="ref-browse-link">browse</span>
          <input type="file" class="ref-file-input" accept=".mp3,.wav,.aif,.aiff,.flac,.ogg,audio/*" style="display:none">
        </div>
      </div>`;
  }

  analysisResults.appendChild(card);
  if (!errorMsg) attachRefZone(card, id);
}

function buildStats(data) {
  const dur = data.duration;
  const m = Math.floor(dur / 60);
  const sec = dur % 60;
  const secStr = sec < 10 ? `0${sec.toFixed(1)}` : sec.toFixed(1);
  const durStr = `${m}:${secStr}`;

  const lufsVal = isFinite(data.lufs) ? data.lufs.toFixed(1) : '—';
  const rmsVal  = isFinite(data.rms_db) ? data.rms_db.toFixed(1) : '—';

  const items = [
    {
      label: 'Integrated LUFS',
      value: lufsVal,
      unit: 'LUFS',
      tip: 'The overall perceived loudness of your track, measured to broadcast standard (ITU-R BS.1770). Spotify targets −14 LUFS, Apple Music −16 LUFS. If your track is too quiet or too loud, streaming platforms will auto-adjust it.',
    },
    {
      label: 'RMS Level',
      value: rmsVal,
      unit: 'dB',
      tip: "The average energy of your track over time. Reflects how loud the track feels in practice. Ideal ranges: full mix −8 to −16 dB RMS depending on genre; vocals −18 to −22 dB; bass −18 to −22 dB; drums −16 to −20 dB; solo instruments −20 to −25 dB. Closely related to LUFS but not weighted for human hearing.",
    },
    {
      label: 'Stereo Width',
      value: data.stereo_width.toFixed(1),
      unit: '%',
      tip: 'How wide your track sounds in the stereo field. 0% is pure mono, 100% is maximum stereo spread. Too wide can cause phase issues on mono speakers.',
    },
    {
      label: 'Duration',
      value: durStr,
      unit: '',
      tip: 'Total length of the audio file in minutes and seconds.',
    },
    {
      label: 'Sample Rate',
      value: (data.sample_rate / 1000).toFixed(1),
      unit: 'kHz',
      tip: 'How many audio samples per second. 44.1 kHz is CD standard. 48 kHz is video/broadcast standard. Higher is not always better.',
    },
    {
      label: 'Channels',
      value: data.channels === 1 ? 'Mono' : 'Stereo',
      unit: '',
      tip: 'Mono (1 channel) or Stereo (2 channels).',
    },
  ];

  return items.map(({ label, value, unit, tip }) => `
    <div class="stat-card">
      <div class="stat-label">
        ${label}<span class="stat-tip" tabindex="0">ⓘ<span class="stat-tip-text">${esc(tip)}</span></span>
      </div>
      <div class="stat-value-row">
        <span class="stat-value">${value}</span>${unit ? `<span class="stat-unit">${unit}</span>` : ''}
      </div>
    </div>`).join('');
}

function buildSpectrumSVG(spectrum, uid, eqMoves) {
  const PL = 44, PR = 12, PT = 16, PB = 30;
  const VW = 760, VH = 200;
  const W = VW - PL - PR;
  const H = VH - PT - PB;
  const DB_MIN = -80, DB_MAX = 0;
  const LOG_MIN = Math.log10(20);
  const LOG_RANGE = Math.log10(20000) - LOG_MIN;
  const gradId = `sg${uid}`;

  const xOf = f  => PL + (Math.log10(Math.max(f, 20)) - LOG_MIN) / LOG_RANGE * W;
  const yOf = db => PT + (1 - (Math.max(DB_MIN, Math.min(DB_MAX, db)) - DB_MIN) / (DB_MAX - DB_MIN)) * H;

  const pts = spectrum.map(p => `${xOf(p.frequency).toFixed(1)},${yOf(p.magnitude_db).toFixed(1)}`);
  const bY  = (PT + H).toFixed(1);
  const fX  = xOf(spectrum[0].frequency).toFixed(1);
  const lX  = xOf(spectrum[spectrum.length - 1].frequency).toFixed(1);
  const area = `M ${fX},${bY} L ${pts.join(' L ')} L ${lX},${bY} Z`;
  const line = `M ${pts.join(' L ')}`;

  const dbGrid = [0, -20, -40, -60, -80].map(db => {
    const y = yOf(db).toFixed(1);
    const stroke = db === 0 ? 'var(--border2)' : 'var(--border)';
    return `<line x1="${PL}" y1="${y}" x2="${VW - PR}" y2="${y}" stroke="${stroke}" stroke-width="1"/>
            <text x="${PL - 6}" y="${y}" text-anchor="end" dominant-baseline="middle" class="chart-label">${db}</text>`;
  }).join('');

  const freqMarks = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  const freqGrid = freqMarks.map(f => {
    const x   = xOf(f).toFixed(1);
    const lbl = f >= 1000 ? `${f / 1000}k` : `${f}`;
    const gridLine = f > 20
      ? `<line x1="${x}" y1="${PT}" x2="${x}" y2="${PT + H}" stroke="var(--border)" stroke-width="1" stroke-dasharray="2,4"/>`
      : '';
    return `${gridLine}<text x="${x}" y="${PT + H + 16}" text-anchor="middle" class="chart-label">${lbl}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${VW} ${VH}" xmlns="http://www.w3.org/2000/svg" class="spectrum-svg" aria-hidden="true">
    <defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%"   stop-color="var(--accent)" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="var(--accent)" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${dbGrid}
    ${freqGrid}
    <path d="${area}" fill="url(#${gradId})"/>
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${buildEqMarkers(eqMoves, xOf, PT, PT + H)}
    <line x1="${PL}" y1="${PT}" x2="${PL}" y2="${PT + H}" stroke="var(--border2)" stroke-width="1"/>
    <line x1="${PL}" y1="${PT + H}" x2="${VW - PR}" y2="${PT + H}" stroke="var(--border2)" stroke-width="1"/>
  </svg>`;
}

function buildEqMarkers(eqMoves, xOf, PT, bY) {
  if (!eqMoves || !eqMoves.length) return '';
  const COLOR = { subtle: '#eab308', moderate: '#f97316', significant: '#ef4444' };
  const MY = PT + 15;
  const TH = 7, TW = 5;
  return eqMoves.map(move => {
    const x = xOf(move.frequency);
    if (!isFinite(x)) return '';
    const color = COLOR[move.severity] || 'var(--orange)';
    const isBoost = (move.gain_db || 0) >= 0;
    const triPts = isBoost
      ? `${x.toFixed(1)},${(MY - TH).toFixed(1)} ${(x - TW).toFixed(1)},${(MY + TH).toFixed(1)} ${(x + TW).toFixed(1)},${(MY + TH).toFixed(1)}`
      : `${x.toFixed(1)},${(MY + TH).toFixed(1)} ${(x - TW).toFixed(1)},${(MY - TH).toFixed(1)} ${(x + TW).toFixed(1)},${(MY - TH).toFixed(1)}`;
    const lineY1 = (MY + TH + 2).toFixed(1);
    const freqLbl = move.frequency >= 1000
      ? `${move.frequency % 1000 === 0 ? move.frequency / 1000 : (move.frequency / 1000).toFixed(1)}k`
      : `${move.frequency}`;
    const gainLbl = `${(move.gain_db || 0) >= 0 ? '+' : ''}${move.gain_db}dB`;
    const title = `${freqLbl}Hz ${gainLbl} (${move.type || 'bell'}, Q${move.q || 1.4}) — ${move.severity || 'moderate'}\n${move.reason || ''}`;
    return `<g><title>${esc(title)}</title><line x1="${x.toFixed(1)}" y1="${lineY1}" x2="${x.toFixed(1)}" y2="${bY.toFixed(1)}" stroke="${color}" stroke-width="1" stroke-dasharray="3,3" opacity="0.4"/><polygon points="${triPts}" fill="${color}" opacity="0.85"/></g>`;
  }).join('');
}

function buildEqLegend() {
  return `<div class="eq-legend">
    <span class="eq-legend-item"><span class="eq-legend-tri" style="color:#eab308">▲</span>Subtle</span>
    <span class="eq-legend-item"><span class="eq-legend-tri" style="color:#f97316">▲</span>Moderate</span>
    <span class="eq-legend-item"><span class="eq-legend-tri" style="color:#ef4444">▲</span>Significant</span>
    <span class="eq-legend-div"></span>
    <span class="eq-legend-note">▲ = boost &nbsp;·&nbsp; ▼ = cut</span>
  </div>`;
}

function buildCompressionCurve(compression) {
  const VW = 160, VH = 100;
  const PL = 4, PR = 4, PT = 4, PB = 14;
  const W = VW - PL - PR, H = VH - PT - PB;
  const IN_MIN = -60, IN_MAX = 0;
  const xOf = db => PL + (db - IN_MIN) / (IN_MAX - IN_MIN) * W;
  const yOf = db => PT + (1 - (db - IN_MIN) / (IN_MAX - IN_MIN)) * H;
  const thresh = typeof compression.threshold_db === 'number' ? compression.threshold_db : -18;
  const ratioNum = parseFloat((compression.ratio || '4:1').split(':')[0]) || 4;
  const outAtMax = thresh + (IN_MAX - thresh) / ratioNum;
  const p1 = `${xOf(IN_MIN).toFixed(1)},${yOf(IN_MIN).toFixed(1)}`;
  const p2 = `${xOf(thresh).toFixed(1)},${yOf(thresh).toFixed(1)}`;
  const p3 = `${xOf(IN_MAX).toFixed(1)},${yOf(outAtMax).toFixed(1)}`;
  const thX = xOf(thresh).toFixed(1);
  const bY  = (PT + H).toFixed(1);
  const unityPts = `${xOf(IN_MIN).toFixed(1)},${yOf(IN_MIN).toFixed(1)} ${xOf(IN_MAX).toFixed(1)},${yOf(IN_MAX).toFixed(1)}`;
  return `<svg viewBox="0 0 ${VW} ${VH}" class="comp-curve-svg" aria-hidden="true">
    <polyline points="${unityPts}" fill="none" stroke="var(--border2)" stroke-width="0.75" stroke-dasharray="2,3"/>
    <line x1="${thX}" y1="${PT}" x2="${thX}" y2="${bY}" stroke="var(--text3)" stroke-width="0.75" stroke-dasharray="2,2"/>
    <polyline points="${p1} ${p2} ${p3}" fill="none" stroke="var(--green)" stroke-width="1.5" stroke-linejoin="round"/>
    <line x1="${PL}" y1="${PT}" x2="${PL}" y2="${bY}" stroke="var(--border2)" stroke-width="0.75"/>
    <line x1="${PL}" y1="${bY}" x2="${xOf(IN_MAX).toFixed(1)}" y2="${bY}" stroke="var(--border2)" stroke-width="0.75"/>
    <text x="${thX}" y="${parseFloat(bY) + 10}" text-anchor="middle" class="chart-label" font-size="8">${esc(String(thresh))}</text>
  </svg>`;
}

function buildCompressionBlock(compression) {
  if (!compression) return '';
  const sev = compression.severity || 'moderate';
  const sevLabel = sev.charAt(0).toUpperCase() + sev.slice(1);
  const mg = compression.makeup_gain_db;
  const params = [
    { label: 'Ratio',     value: compression.ratio || '—' },
    { label: 'Threshold', value: typeof compression.threshold_db === 'number' ? `${compression.threshold_db} dB` : '—' },
    { label: 'Attack',    value: compression.attack_ms != null ? `${compression.attack_ms} ms` : '—' },
    { label: 'Release',   value: compression.release_ms != null ? `${compression.release_ms} ms` : '—' },
    { label: 'Makeup',    value: mg != null ? `${mg >= 0 ? '+' : ''}${mg} dB` : '—' },
  ];
  const paramsHtml = params.map(p =>
    `<div class="comp-param"><span class="comp-param-label">${esc(p.label)}</span><span class="comp-param-value">${esc(String(p.value))}</span></div>`
  ).join('');
  return `<div class="compression-block">
    <div class="compression-header">
      <span class="result-suggestions-title">Compression</span>
      <span class="severity-badge sev-${esc(sev)}">${esc(sevLabel)}</span>
    </div>
    <div class="compression-body">
      <div class="compression-params">${paramsHtml}</div>
      <div class="compression-curve">${buildCompressionCurve(compression)}</div>
    </div>
    ${compression.reason ? `<div class="compression-reason">${esc(compression.reason)}</div>` : ''}
  </div>`;
}

// ─── REFERENCE TRACK ────────────────────────────────────────────────────────

function attachRefZone(card, id) {
  const btn       = card.querySelector('.ref-zone-btn');
  const zone      = card.querySelector('.ref-dropzone');
  const fileInput = card.querySelector('.ref-file-input');
  if (!btn || !zone || !fileInput) return;

  btn.addEventListener('click', () => {
    btn.style.display = 'none';
    zone.style.display = 'flex';
  });

  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('dragover'); });
  ['dragleave', 'dragend'].forEach(ev => zone.addEventListener(ev, () => zone.classList.remove('dragover')));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('dragover');
    const f = e.dataTransfer.files[0];
    if (f) processReferenceFile(id, f, zone);
  });

  zone.querySelector('.ref-browse-link').addEventListener('click', e => {
    e.stopPropagation();
    fileInput.click();
  });
  fileInput.addEventListener('change', () => {
    const f = fileInput.files[0];
    if (f) processReferenceFile(id, f, zone);
    fileInput.value = '';
  });
}

async function processReferenceFile(id, refFile, zoneEl) {
  const ext = '.' + refFile.name.split('.').pop().toLowerCase();
  if (!ACCEPTED_EXT.includes(ext)) {
    zoneEl.innerHTML = `<span class="ref-zone-error">Unsupported format: ${esc(ext)}</span>`;
    return;
  }
  const entry = files.get(id);
  if (!entry) return;

  zoneEl.innerHTML = '<span class="ref-zone-loading">Comparing…</span>';

  const formData = new FormData();
  formData.append('file', entry.file);
  formData.append('reference', refFile);
  formData.append('audio_type', audioType);

  try {
    const res  = await fetch('http://127.0.0.1:5000/compare', { method: 'POST', body: formData });
    const data = await res.json();
    if (!res.ok) {
      zoneEl.innerHTML = `<span class="ref-zone-error">${esc(data.error || 'Comparison failed')}</span>`;
      return;
    }
    renderComparison(id, data, refFile.name, zoneEl);
  } catch {
    zoneEl.innerHTML = `<span class="ref-zone-error">Could not reach backend</span>`;
  }
}

function renderComparison(id, data, refName, zoneEl) {
  document.querySelector(`[data-compare-id="${id}"]`)?.remove();

  const s     = data.suggestions;
  const delta = data.delta || {};
  const card  = document.createElement('div');
  card.className = 'comparison-card';
  card.dataset.compareId = id;

  card.innerHTML = `
    <div class="result-header">
      <span class="result-filename">Reference Comparison</span>
      <span class="result-badge result-badge-ok">vs. ${esc(refName)}</span>
    </div>
    <div class="result-stats">${buildDeltaStats(delta)}</div>
    <div class="result-chart">
      <div class="result-chart-title">Spectrum Overlay</div>
      ${buildComparisonSVG(data.user.frequency_spectrum, data.reference.frequency_spectrum, 'cmp' + id, s && s.eq_moves)}
      ${s && s.eq_moves && s.eq_moves.length ? buildEqLegend() : ''}
      <div class="compare-legend">
        <span class="compare-legend-item">
          <span class="compare-legend-line" style="border-color:var(--accent)"></span>Your track
        </span>
        <span class="compare-legend-item">
          <span class="compare-legend-line compare-legend-line--dashed" style="border-color:var(--text3)"></span>Reference
        </span>
      </div>
    </div>
    ${s && s.compression ? buildCompressionBlock(s.compression) : ''}
    ${s && s.summary ? `<div class="result-suggestions">
      <div class="result-suggestions-title">Reference Notes</div>
      <div class="result-suggestions-body">${esc(s.summary)}</div>
    </div>` : ''}`;

  const original = analysisResults.querySelector(`[data-result-id="${id}"]`);
  if (original) {
    original.after(card);
  } else {
    analysisResults.appendChild(card);
  }

  if (zoneEl) {
    zoneEl.closest('.ref-zone').style.display = 'none';
  }
}

function buildDeltaStats(delta) {
  const fmt = v => {
    if (v == null || !isFinite(v)) return { text: '—', cls: '' };
    return { text: `${v > 0 ? '+' : ''}${v.toFixed(1)}`, cls: v > 0 ? 'delta-pos' : v < 0 ? 'delta-neg' : '' };
  };
  const items = [
    { label: 'LUFS Δ',  val: delta.lufs_delta,         unit: 'LUFS' },
    { label: 'RMS Δ',   val: delta.rms_delta,           unit: 'dB'   },
    { label: 'Width Δ', val: delta.stereo_width_delta,  unit: '%'    },
  ];
  return items.map(({ label, val, unit }) => {
    const { text, cls } = fmt(val);
    return `<div class="stat-card">
      <div class="stat-label">${label}</div>
      <div class="stat-value-row">
        <span class="stat-value ${cls}">${text}</span>
        ${text !== '—' ? `<span class="stat-unit">${unit}</span>` : ''}
      </div>
    </div>`;
  }).join('');
}

function buildComparisonSVG(userSpectrum, refSpectrum, uid, eqMoves) {
  if (!userSpectrum || !userSpectrum.length || !refSpectrum || !refSpectrum.length) return '';
  const PL = 44, PR = 12, PT = 16, PB = 30;
  const VW = 760, VH = 200;
  const W = VW - PL - PR, H = VH - PT - PB;
  const DB_MIN = -80, DB_MAX = 0;
  const LOG_MIN = Math.log10(20);
  const LOG_RANGE = Math.log10(20000) - LOG_MIN;
  const gradId = `cmpg${uid}`;

  const xOf = f  => PL + (Math.log10(Math.max(f, 20)) - LOG_MIN) / LOG_RANGE * W;
  const yOf = db => PT + (1 - (Math.max(DB_MIN, Math.min(DB_MAX, db)) - DB_MIN) / (DB_MAX - DB_MIN)) * H;

  const userPts = userSpectrum.map(p => `${xOf(p.frequency).toFixed(1)},${yOf(p.magnitude_db).toFixed(1)}`);
  const refPts  = refSpectrum.map(p =>  `${xOf(p.frequency).toFixed(1)},${yOf(p.magnitude_db).toFixed(1)}`);

  const bY      = (PT + H).toFixed(1);
  const gapPath = `M ${userPts.join(' L ')} L ${[...refPts].reverse().join(' L ')} Z`;
  const userLine = `M ${userPts.join(' L ')}`;
  const refLine  = `M ${refPts.join(' L ')}`;

  const dbGrid = [0, -20, -40, -60, -80].map(db => {
    const y = yOf(db).toFixed(1);
    return `<line x1="${PL}" y1="${y}" x2="${VW - PR}" y2="${y}" stroke="var(--border)" stroke-width="1"/>
            <text x="${PL - 6}" y="${y}" text-anchor="end" dominant-baseline="middle" class="chart-label">${db}</text>`;
  }).join('');

  const freqGrid = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].map(f => {
    const x = xOf(f).toFixed(1);
    const lbl = f >= 1000 ? `${f / 1000}k` : `${f}`;
    const gl = f > 20 ? `<line x1="${x}" y1="${PT}" x2="${x}" y2="${PT + H}" stroke="var(--border)" stroke-width="1" stroke-dasharray="2,4"/>` : '';
    return `${gl}<text x="${x}" y="${PT + H + 16}" text-anchor="middle" class="chart-label">${lbl}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${VW} ${VH}" xmlns="http://www.w3.org/2000/svg" class="spectrum-svg" aria-hidden="true">
    <defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%"   stop-color="var(--accent)" stop-opacity="0.07"/>
        <stop offset="100%" stop-color="var(--accent)" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${dbGrid}
    ${freqGrid}
    <path d="${gapPath}" fill="url(#${gradId})" fill-rule="evenodd"/>
    <path d="${refLine}"  fill="none" stroke="var(--text3)" stroke-width="1.2" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="5,3"/>
    <path d="${userLine}" fill="none" stroke="var(--accent)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${buildEqMarkers(eqMoves, xOf, PT, PT + H)}
    <line x1="${PL}" y1="${PT}" x2="${PL}" y2="${bY}" stroke="var(--border2)" stroke-width="1"/>
    <line x1="${PL}" y1="${bY}" x2="${VW - PR}" y2="${bY}" stroke="var(--border2)" stroke-width="1"/>
  </svg>`;
}
