const dropZone   = document.getElementById('dropZone');
const fileInput  = document.getElementById('fileInput');
const browseBtn  = document.getElementById('browseBtn');
const fileList   = document.getElementById('fileList');
const footerText = document.getElementById('footerText');
const dropIcon   = document.getElementById('dropIcon');
const dropTitle  = document.getElementById('dropTitle');
const dropHint   = document.getElementById('dropHint');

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
