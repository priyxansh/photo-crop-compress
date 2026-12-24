const RATIO = 4 / 6;            // 4:6 portrait, width over height
const LIMIT = 2 * 1024 * 1024;
const MAX_EDGE = 2400;

const fileInput = document.getElementById('file');
const drop = document.getElementById('drop');
const statusEl = document.getElementById('status');
const result = document.getElementById('result');
const beforeImg = document.getElementById('beforeImg');
const afterImg = document.getElementById('afterImg');
const beforeSize = document.getElementById('beforeSize');
const afterSize = document.getElementById('afterSize');
const beforeDims = document.getElementById('beforeDims');
const afterDims = document.getElementById('afterDims');
const download = document.getElementById('download');
const note = document.getElementById('note');

let objectUrls = [];

fileInput.addEventListener('change', () => {
  if (fileInput.files[0]) run(fileInput.files[0]);
});

['dragenter', 'dragover'].forEach((name) => {
  drop.addEventListener(name, (e) => {
    e.preventDefault();
    drop.classList.add('over');
  });
});

['dragleave', 'drop'].forEach((name) => {
  drop.addEventListener(name, (e) => {
    e.preventDefault();
    drop.classList.remove('over');
  });
});

drop.addEventListener('drop', (e) => {
  const file = e.dataTransfer.files[0];
  if (file) run(file);
});

async function run(file) {
  clearUrls();
  result.hidden = true;

  if (file.size > 50 * 1024 * 1024) {
    setStatus('That file is over 50 MB. Pick a smaller one.', true);
    return;
  }

  if (!file.type.startsWith('image/') && !isHeic(file)) {
    setStatus('That file is not an image. Try a JPG, PNG, WebP or HEIC.', true);
    return;
  }

  setStatus('Working on it…');
  await pause(16);

  try {
    const source = await decode(file);
    const width = source.width || source.naturalWidth;
    const height = source.height || source.naturalHeight;
    const crop = centreCrop(width, height);
    const out = await compress(source, crop);

    const preview = await beforePreview(file, source, width, height);
    const after = keepUrl(out.blob);

    beforeImg.dataset.fallback = '';
    beforeImg.onerror = async () => {
      if (beforeImg.dataset.fallback === '1') return;
      beforeImg.dataset.fallback = '1';
      beforeImg.src = keepUrl(await renderPreview(source, width, height));
      beforeDims.textContent = width + ' × ' + height + ' · converted for preview';
    };

    beforeImg.src = preview.url;
    afterImg.src = after;
    beforeSize.textContent = formatBytes(file.size);
    afterSize.textContent = formatBytes(out.blob.size);
    beforeDims.textContent = width + ' × ' + height + (preview.converted ? ' · converted for preview' : '');
    afterDims.textContent = out.width + ' × ' + out.height + ' · 4:6';

    download.href = after;
    download.download = baseName(file.name) + '-4x6.jpg';

    const saved = 1 - out.blob.size / file.size;
    note.textContent = 'JPEG at quality ' + out.quality.toFixed(2) +
      (saved > 0 ? ' · ' + Math.round(saved * 100) + '% smaller' : '');

    setStatus('');
    result.hidden = false;
  } catch (err) {
    setStatus(err.message || 'Something went wrong with that file.', true);
  }
}

async function beforePreview(file, source, width, height) {
  if (!isHeic(file)) return { url: keepUrl(file), converted: false };
  return { url: keepUrl(await renderPreview(source, width, height)), converted: true };
}

async function renderPreview(source, width, height) {
  const scale = Math.min(1, 1200 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  return toJpeg(canvas, 0.9);
}

async function decode(file) {
  if (isHeic(file)) {
    if (typeof heic2any !== 'function') {
      throw new Error('The HEIC decoder did not load. Reload the page and try again.');
    }
    setStatus('Decoding HEIC…');
    await pause(16);

    let converted;
    try {
      converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.95 });
    } catch (err) {
      throw new Error('That HEIC file could not be converted. Export it as a JPG from your phone and try again.');
    }
    const blob = Array.isArray(converted) ? converted[0] : converted;
    return createImageBitmap(blob, { imageOrientation: 'from-image' });
  }

  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (err) {
    return await decodeWithImg(file);
  }
}

function decodeWithImg(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That file could not be opened as an image.'));
    img.src = keepUrl(file);
  });
}

function isHeic(file) {
  return /image\/hei[cf]/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
}

function centreCrop(width, height) {
  if (width / height > RATIO) {
    const w = Math.round(height * RATIO);
    return { x: Math.round((width - w) / 2), y: 0, w, h: height };
  }
  const h = Math.round(width / RATIO);
  return { x: 0, y: Math.round((height - h) / 2), w: width, h };
}

async function compress(source, crop) {
  let scale = Math.min(1, MAX_EDGE / Math.max(crop.w, crop.h));

  for (let attempt = 0; attempt < 6; attempt++) {
    const canvas = drawCrop(source, crop, scale);

    for (let step = 0; step < 6; step++) {
      const quality = 0.92 - step * 0.1;
      const blob = await toJpeg(canvas, quality);
      if (blob.size <= LIMIT) {
        return { blob, width: canvas.width, height: canvas.height, quality };
      }
    }

    scale *= 0.8;
  }

  throw new Error('Could not get that image under 2 MB.');
}

function drawCrop(source, crop, scale) {
  let height = Math.max(3, Math.round(crop.h * scale));
  height -= height % 3;
  const width = (height * 2) / 3;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, width, height);

  return canvas;
}

function toJpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('The browser could not encode that image.'));
    }, 'image/jpeg', quality);
  });
}

function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function setStatus(text, isError) {
  statusEl.textContent = text;
  statusEl.hidden = !text;
  statusEl.classList.toggle('error', Boolean(isError));
}

function keepUrl(blob) {
  const url = URL.createObjectURL(blob);
  objectUrls.push(url);
  return url;
}

function clearUrls() {
  objectUrls.forEach((url) => URL.revokeObjectURL(url));
  objectUrls = [];
}

function baseName(name) {
  return name.replace(/\.[^.]+$/, '');
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}
