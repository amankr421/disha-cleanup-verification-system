import React, { useEffect, useState } from 'react';
import { FiBell, FiLock, FiSave, FiShield } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import Spinner from '../components/Shared/Spinner';
import api from '../utils/api';

export default function Settings() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);

  const [settingsForm, setSettingsForm] = useState({
    notificationPrefs: { email: true, inApp: true, tagAlerts: true, statusAlerts: true },
    privacyPrefs: { showEmailOnProfile: false, showLocationOnProfile: true },
  });

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  useEffect(() => {
    if (!user) return;

    setLoading(true);
    api.get(`/users/${user.username || user._id}/profile`)
      .then((res) => {
        const data = res.data.data || {};
        setSettingsForm({
          notificationPrefs: {
            email: data.notificationPrefs?.email ?? true,
            inApp: data.notificationPrefs?.inApp ?? true,
            tagAlerts: data.notificationPrefs?.tagAlerts ?? true,
            statusAlerts: data.notificationPrefs?.statusAlerts ?? true,
          },
          privacyPrefs: {
            showEmailOnProfile: data.privacyPrefs?.showEmailOnProfile ?? false,
            showLocationOnProfile: data.privacyPrefs?.showLocationOnProfile ?? true,
          },
        });
      })
      .catch(() => {
        toast.error('Failed to load settings');
      })
      .finally(() => setLoading(false));
  }, [user]);

  const handleSaveSettings = async () => {
    setSettingsSaving(true);
    try {
      await api.patch('/users/settings', settingsForm);
      toast.success('Settings updated successfully');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update settings');
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (!passwordForm.currentPassword || !passwordForm.newPassword || !passwordForm.confirmPassword) {
      return toast.error('Please fill all password fields');
    }

    if (passwordForm.newPassword.length < 6) {
      return toast.error('New password must be at least 6 characters');
    }

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      return toast.error('New password and confirm password must match');
    }

    setPasswordSaving(true);
    try {
      const res = await api.patch('/auth/change-password', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      toast.success(res.data.message || 'Password changed successfully');
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to change password');
    } finally {
      setPasswordSaving(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <div style={{ maxWidth: 1040, margin: '0 auto', padding: '32px 20px' }}>
      <div style={{ marginBottom: 18 }}>
        <h1 className="page-title" style={{ marginBottom: 6 }}>Account Settings</h1>
        <p className="page-sub" style={{ marginBottom: 0 }}>Manage your notifications, privacy, and account security from one place.</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 16 }}>
        <div className="card" style={{ padding: 18 }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 800, marginBottom: 12 }}>
            <FiBell size={16} /> Notification Settings
          </h3>
          <div style={{ display: 'grid', gap: 10 }}>
            {[
              ['email', 'Email Notifications'],
              ['inApp', 'In-App Notifications'],
              ['tagAlerts', 'Tagged Community Alerts'],
              ['statusAlerts', 'Issue Status Alerts'],
            ].map(([key, label]) => (
              <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#334155', padding: '8px 10px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10 }}>
                <input
                  type="checkbox"
                  checked={!!settingsForm.notificationPrefs[key]}
                  onChange={(e) => setSettingsForm((prev) => ({
                    ...prev,
                    notificationPrefs: { ...prev.notificationPrefs, [key]: e.target.checked },
                  }))}
                />
                {label}
              </label>
            ))}
          </div>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 800, marginBottom: 12 }}>
            <FiShield size={16} /> Privacy Settings
          </h3>
          <div style={{ display: 'grid', gap: 10 }}>
            {[
              ['showEmailOnProfile', 'Show my email on public profile'],
              ['showLocationOnProfile', 'Show my location on public profile'],
            ].map(([key, label]) => (
              <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#334155', padding: '8px 10px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10 }}>
                <input
                  type="checkbox"
                  checked={!!settingsForm.privacyPrefs[key]}
                  onChange={(e) => setSettingsForm((prev) => ({
                    ...prev,
                    privacyPrefs: { ...prev.privacyPrefs, [key]: e.target.checked },
                  }))}
                />
                {label}
              </label>
            ))}
          </div>

          <button className="btn btn-primary" onClick={handleSaveSettings} disabled={settingsSaving} style={{ marginTop: 14 }}>
            <FiSave size={14} /> {settingsSaving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>

      <div className="card" style={{ padding: 18, marginTop: 16 }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 800, marginBottom: 12 }}>
          <FiLock size={16} /> Change Password
        </h3>
        <div style={{ display: 'grid', gap: 10, maxWidth: 460 }}>
          <input
            className="input"
            type="password"
            placeholder="Current password"
            value={passwordForm.currentPassword}
            onChange={(e) => setPasswordForm((prev) => ({ ...prev, currentPassword: e.target.value }))}
          />
          <input
            className="input"
            type="password"
            placeholder="New password"
            value={passwordForm.newPassword}
            onChange={(e) => setPasswordForm((prev) => ({ ...prev, newPassword: e.target.value }))}
          />
          <input
            className="input"
            type="password"
            placeholder="Confirm new password"
            value={passwordForm.confirmPassword}
            onChange={(e) => setPasswordForm((prev) => ({ ...prev, confirmPassword: e.target.value }))}
          />
          <button className="btn btn-primary" onClick={handleChangePassword} disabled={passwordSaving}>
            <FiSave size={14} /> {passwordSaving ? 'Updating...' : 'Update Password'}
          </button>
        </div>
      </div>
    </div>
  );
}
