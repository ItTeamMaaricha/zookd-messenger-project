'use client';

import React, { useEffect, useState } from 'react';
import { ShieldOff, Smartphone } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { adminFetch } from '@/lib/api';

export default function DevicesPage() {
  const { hasPermission } = useAdminAuth();
  const [devices, setDevices] = useState<any[]>([]);
  const [platform, setPlatform] = useState('ALL');
  const [search, setSearch] = useState('');

  const load = async () => {
    const q = new URLSearchParams({ platform, search, limit: '50' }).toString();
    const data = await adminFetch<{ devices: any[] }>(`/devices?${q}`);
    setDevices(data.devices);
  };

  useEffect(() => {
    load();
  }, [platform]);

  const revoke = async (id: string, deviceName: string) => {
    if (!window.confirm(`Revoke E2EE device "${deviceName}"?`)) return;
    await adminFetch(`/devices/${id}/revoke`, { method: 'POST' });
    load();
  };

  return (
    <AdminShell title="E2EE Devices & PreKeys" subtitle="X3DH identity devices, registration IDs & remaining One-Time PreKeys">
      <div className="flex flex-wrap gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load();
          }}
          className="flex flex-1 min-w-[220px] gap-2"
        >
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search device ID, name, or phone..."
            className="flex-1 rounded-lg border border-zookd-border bg-zookd-panel px-3 py-2 text-sm focus:border-zookd-accent focus:outline-none"
          />
          <button type="submit" className="rounded-lg bg-zookd-accent px-4 py-2 text-xs font-semibold text-slate-950">
            Search
          </button>
        </form>
        <select value={platform} onChange={(e) => setPlatform(e.target.value)} className="rounded-lg border border-zookd-border bg-zookd-panel px-3 py-2 text-sm">
          <option value="ALL">All Platforms</option>
          <option value="web">Web</option>
          <option value="android">Android</option>
          <option value="ios">iOS</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-zookd-border bg-zookd-panel">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zookd-border bg-zookd-card text-xs uppercase text-zookd-muted">
            <tr>
              <th className="px-4 py-3">Device</th>
              <th className="px-4 py-3">Owner</th>
              <th className="px-4 py-3">Reg ID / Signed PreKey</th>
              <th className="px-4 py-3">Unused OTPKs</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zookd-border">
            {devices.map((d) => (
              <tr key={d.id} className="hover:bg-zookd-card/50">
                <td className="px-4 py-3 text-xs">
                  <div className="flex items-center gap-1.5 font-medium">
                    <Smartphone className="h-3.5 w-3.5 text-zookd-accent" />
                    {d.deviceName} ({d.platform})
                  </div>
                  <div className="font-mono text-[11px] text-zookd-muted">{d.deviceId}</div>
                </td>
                <td className="px-4 py-3 text-xs">
                  {d.user?.profile?.displayName || 'User'} ({d.user?.phoneNumber})
                </td>
                <td className="px-4 py-3 font-mono text-xs">
                  #{d.registrationId} / SPK #{d.signedPreKeyId}
                </td>
                <td className="px-4 py-3 text-xs">{d._count?.oneTimePreKeys || 0}</td>
                <td className="px-4 py-3 text-xs">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${d.isRevoked ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                    {d.isRevoked ? 'Revoked' : 'Active'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  {!d.isRevoked && hasPermission('devices:revoke') && (
                    <button
                      onClick={() => revoke(d.id, d.deviceName)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/10"
                    >
                      <ShieldOff className="h-3 w-3" /> Revoke
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
