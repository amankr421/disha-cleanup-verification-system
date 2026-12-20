import { cloudMode, prepareUpload } from './cloud';
import axios from 'axios';

const api = axios.create({
  baseURL: process.env.REACT_APP_API_URL || '/api',
  timeout: 30000,
});

// Attach JWT on every request
api.interceptors.request.use(async (config) => {
  if (cloudMode) await prepareUpload(api, config);
  const token = localStorage.getItem('disha_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Handle 401 globally
api.interceptors.response.use(
  (response) => {
    if (cloudMode && response.config.url === '/auth/change-password' && response.data.token) {
      localStorage.setItem('disha_token', response.data.token);
    }
    return response;
  },
  (error) => {
    if (error.response?.status === 401 && error.config?.headers?.Authorization && !error.config.url.startsWith('/auth/change-password')) {
      localStorage.removeItem('disha_token');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;
