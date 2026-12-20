import { cloudMode, subscribe } from '../utils/cloud';
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import toast from 'react-hot-toast';
import { useAuth } from './AuthContext';
import api from '../utils/api';

const NotificationContext = createContext(null);

export const NotificationProvider = ({ children }) => {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount]     = useState(0);
  const [socket, setSocket]               = useState(null);

  // Fetch initial notifications
  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.get('/notifications');
      setNotifications(res.data.data);
      setUnreadCount(res.data.unreadCount);
    } catch {}
  }, [user]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // Socket.io connection
  useEffect(() => {
    if (!user) return;
    if (cloudMode) {
      let active = true;
      let latest;
      let points;
      const unsubscribe = subscribe(async () => {
        try {
          const [inbox, me] = await Promise.all([api.get('/notifications'), api.get('/auth/me')]);
          if (!active) return;
          const items = inbox.data.data;
          const next = items[0]?._id || null;
          if (latest !== undefined && next && next !== latest) toast(items[0].message, { icon: '🔔' });
          latest = next;
          const total = me.data.user.stats.totalPoints;
          if (points !== undefined && total > points) toast.success('+' + (total - points) + ' pts');
          points = total;
          setNotifications(items);
          setUnreadCount(inbox.data.unreadCount);
        } catch { /* Reconcile on the next update. */ }
      });
      return () => { active = false; unsubscribe(); };
    }
    const s = io(process.env.REACT_APP_API_URL?.replace('/api', '') || 'http://localhost:5000');
    s.emit('join', user._id);
    s.on('notification', (notif) => {
      setNotifications(prev => [notif, ...prev]);
      setUnreadCount(prev => prev + 1);
      toast(notif.message, { icon: '🔔' });
    });
    s.on('pointsEarned', ({ points, description }) => {
      toast.success(`+${points} pts — ${description}`);
    });
    setSocket(s);
    return () => s.disconnect();
  }, [user]);

  const markRead = async (id) => {
    await api.patch(`/notifications/${id}/read`).catch(() => {});
    setNotifications(prev => prev.map(n => n._id === id ? { ...n, isRead: true } : n));
    setUnreadCount(prev => Math.max(0, prev - 1));
  };

  const markAllRead = async () => {
    await api.patch('/notifications/read-all').catch(() => {});
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    setUnreadCount(0);
  };

  return (
    <NotificationContext.Provider value={{ notifications, unreadCount, markRead, markAllRead, fetchNotifications }}>
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => useContext(NotificationContext);
