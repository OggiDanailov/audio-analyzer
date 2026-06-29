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
    const t = AUDIO_TYPES[audioType];
    dropIcon.textContent  = t.icon;
    dropTitle.textContent = t.title;
    dropHint.innerHTML    = t.hint;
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
    card.innerHTML = `
      <div class="result-header">
        <span class="result-filename">${esc(name)}</span>
        <span class="result-badge result-badge-ok">Analysis complete</span>
      </div>
      <div class="result-stats">${buildStats(data)}</div>
      <div class="result-chart">
        <div class="result-chart-title">Frequency Spectrum</div>
        ${buildSpectrumSVG(data.frequency_spectrum, id)}
      </div>
      ${data.suggestions ? `<div class="result-suggestions">
        <div class="result-suggestions-title">Engineer Notes</div>
        <div class="result-suggestions-body">${esc(data.suggestions)}</div>
      </div>` : ''}`;
  }

  analysisResults.appendChild(card);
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

function buildSpectrumSVG(spectrum, uid) {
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
        <stop offset="0%"   stop-color="var(--green)" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="var(--green)" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${dbGrid}
    ${freqGrid}
    <path d="${area}" fill="url(#${gradId})"/>
    <path d="${line}" fill="none" stroke="var(--green)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>
    <line x1="${PL}" y1="${PT}" x2="${PL}" y2="${PT + H}" stroke="var(--border2)" stroke-width="1"/>
    <line x1="${PL}" y1="${PT + H}" x2="${VW - PR}" y2="${PT + H}" stroke="var(--border2)" stroke-width="1"/>
  </svg>`;
}
