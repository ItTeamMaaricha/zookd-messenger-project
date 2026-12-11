import React from 'react';
import { Badge, type BadgeProps } from '@/components/ui';

type BadgeVariant = NonNullable<BadgeProps['variant']>;

const STATUS_VARIANTS: Record<string, { variant: BadgeVariant; dot?: boolean; pulse?: boolean; label?: string }> = {
  // User & Device statuses
  ACTIVE: { variant: 'success', dot: true },
  ONLINE: { variant: 'success', dot: true, pulse: true, label: 'Online' },
  OFFLINE: { variant: 'secondary', dot: true, label: 'Offline' },
  SUSPENDED: { variant: 'destructive', dot: true, label: 'Suspended' },
  REVOKED: { variant: 'destructive', label: 'Revoked' },

  // Subscriptions
  NONE: { variant: 'secondary', label: 'New (None)' },
  REQUESTED: { variant: 'warning', dot: true, label: 'Requested' },
  EXPIRED: { variant: 'warning', label: 'Expired' },
  DISABLED: { variant: 'destructive', label: 'Disabled' },

  // OTP statuses & purposes
  USED: { variant: 'secondary' },
  SUPERSEDED: { variant: 'outline' },
  AUTH: { variant: 'info', label: 'Sign Up / Auth' },
  RESET_PASSWORD: { variant: 'warning', label: 'Password Reset' },
  ACCOUNT_DELETION: { variant: 'destructive', label: 'Account Deletion' },

  // Calls
  INITIATING: { variant: 'warning', dot: true },
  RINGING: { variant: 'warning', dot: true, pulse: true },
  CONNECTING: { variant: 'info', dot: true },
  CONNECTED: { variant: 'success', dot: true, pulse: true },
  ENDED: { variant: 'secondary' },
  MISSED: { variant: 'warning' },
  REJECTED: { variant: 'destructive' },
  CANCELED: { variant: 'secondary' },
  FAILED: { variant: 'destructive' },

  // Logs
  info: { variant: 'info', label: 'INFO' },
  warn: { variant: 'warning', label: 'WARN' },
  error: { variant: 'destructive', label: 'ERROR' },
  debug: { variant: 'violet', label: 'DEBUG' },

  // Admin RBAC Roles
  SUPER_ADMIN: { variant: 'success' },
  ADMIN: { variant: 'info' },
  MODERATOR: { variant: 'warning' },
  SUPPORT: { variant: 'violet' },
  AUDITOR: { variant: 'destructive' },
};

export function StatusBadge({
  status,
  label,
  size = 'md',
  className,
}: {
  status: string;
  label?: string;
  size?: BadgeProps['size'];
  className?: string;
}) {
  const mapped = STATUS_VARIANTS[status] || { variant: 'default' as BadgeVariant };
  return (
    <Badge
      variant={mapped.variant}
      size={size}
      dot={mapped.dot}
      dotPulse={mapped.pulse}
      className={className}
    >
      {label || mapped.label || status}
    </Badge>
  );
}
