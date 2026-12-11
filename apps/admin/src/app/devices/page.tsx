'use client';

import React, { useEffect, useState } from 'react';
import { ShieldOff, Smartphone } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { FilterBar } from '@/components/sections/FilterBar';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button, ConfirmDialog, DataTable, type DataTableColumn, Select } from '@/components/ui';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { adminFetch } from '@/lib/api';

export default function DevicesPage() {
  const { hasPermission } = useAdminAuth();
  const [devices, setDevices] = useState<any[]>([]);
  const [platform, setPlatform] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [revokeTarget, setRevokeTarget] = useState<{ id: string; deviceName: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ platform, search, limit: '50' }).toString();
      const data = await adminFetch<{ devices: any[] }>(`/devices?${q}`);
      setDevices(data.devices);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [platform]);

  const confirmRevoke = async () => {
    if (!revokeTarget) return;
    await adminFetch(`/devices/${revokeTarget.id}/revoke`, { method: 'POST' });
    setRevokeTarget(null);
    load();
  };

  const columns: DataTableColumn<any>[] = [
    {
      key: 'device',
      header: 'Device',
      render: (d) => (
        <div>
          <div className="flex items-center gap-1.5 font-medium text-foreground">
            <Smartphone className="h-3.5 w-3.5 text-primary" />
            {d.deviceName} ({d.platform})
          </div>
          <div className="font-mono text-[11px] text-muted-foreground">{d.deviceId}</div>
        </div>
      ),
    },
    {
      key: 'owner',
      header: 'Owner',
      render: (d) => (
        <span className="text-foreground">
          {d.user?.profile?.displayName || 'User'} ({d.user?.phoneNumber})
        </span>
      ),
    },
    {
      key: 'reg',
      header: 'Reg ID / Signed PreKey',
      render: (d) => (
        <span className="font-mono text-foreground">
          #{d.registrationId} / SPK #{d.signedPreKeyId}
        </span>
      ),
    },
    {
      key: 'otpk',
      header: 'Unused OTPKs',
      render: (d) => <span className="text-foreground">{d._count?.oneTimePreKeys || 0}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (d) => <StatusBadge status={d.isRevoked ? 'REVOKED' : 'ACTIVE'} />,
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (d) =>
        !d.isRevoked && hasPermission('devices:revoke') ? (
          <Button
            variant="destructive"
            size="xs"
            onClick={() => setRevokeTarget({ id: d.id, deviceName: d.deviceName })}
          >
            <ShieldOff className="h-3 w-3" /> Revoke
          </Button>
        ) : null,
    },
  ];

  return (
    <AdminShell
      title="E2EE Devices & PreKeys"
      subtitle="X3DH identity devices, registration IDs & remaining One-Time PreKeys"
    >
      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search device ID, name, or phone..."
        onSubmit={load}
      >
        <Select value={platform} onChange={(e) => setPlatform(e.target.value)} aria-label="Filter by platform">
          <option value="ALL">All Platforms</option>
          <option value="web">Web</option>
          <option value="android">Android</option>
          <option value="ios">iOS</option>
        </Select>
      </FilterBar>

      <DataTable
        columns={columns}
        data={devices}
        rowKey={(d) => d.id}
        loading={loading}
        emptyTitle="No devices found"
        emptyDescription="Registered X3DH identity devices will appear here."
      />

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        onConfirm={confirmRevoke}
        title="Revoke E2EE Device"
        description={`Revoke E2EE device "${revokeTarget?.deviceName}"? Unused one-time prekeys will be wiped immediately.`}
        confirmLabel="Revoke Device"
      />
    </AdminShell>
  );
}
