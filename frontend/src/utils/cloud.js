import axios from 'axios';

export const cloudMode = process.env.REACT_APP_CLOUDFLARE === 'true';

// Keep the existing page forms. The application token only goes to the DISHA API.
export async function prepareUpload(api, config) {
  const match = /^\/issues(?:\/([a-f0-9]{24})\/after-image)?$/.exec(config.url);
  if (!match || !(config.data instanceof FormData)) return;
  const file = config.data.get('image');
  if (!file || !['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type) ||
      !file.size || file.size > 10 * 1024 * 1024) {
    throw new Error('Choose a JPG, PNG or WebP up to 10 MiB.');
  }
  const { data: { data: intent } } = await api.post('/uploads/sign', {
    type: file.type, bytes: file.size, issue: match[1],
  });
  const form = new FormData();
  Object.entries(intent.params).forEach(([key, value]) => form.append(key, value));
  form.append('file', file);
  if (new URL(intent.endpoint).origin !== 'https://api.cloudinary.com') throw new Error('Unexpected upload host');
  await axios.post(intent.endpoint, form, { timeout: 60000, withCredentials: false });
  const fields = Object.fromEntries(config.data.entries());
  delete fields.image;
  config.data = { ...fields, uploadId: intent.id };
  config.headers['Content-Type'] = 'application/json';
}

// Only invalidation signals travel over this socket. Always reload protected data via JWT.
export function subscribe(refresh) {
  const url = new URL('/ws', new URL(process.env.REACT_APP_API_URL || '/api', window.location.href));
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  let socket, retry, pending, stopped = false, delay = 1000;
  const update = () => {
    if (document.hidden || stopped || pending) return;
    pending = setTimeout(() => { pending = null; if (!stopped) refresh(); }, 600);
  };
  function open() {
    socket = new WebSocket(url);
    socket.onmessage = ({ data }) => { if (data === 'refresh') update(); };
    socket.onopen = () => { delay = 1000; update(); };
    socket.onclose = () => {
      if (stopped) return;
      retry = setTimeout(open, delay + Math.random() * 500);
      delay = Math.min(60000, delay * 2);
    };
  }
  open();
  document.addEventListener('visibilitychange', update);
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', update);
    clearTimeout(retry);
    clearTimeout(pending);
    socket.close();
  };
}
