export enum AdminRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  MODERATOR = 'MODERATOR',
  SUPPORT = 'SUPPORT',
  AUDITOR = 'AUDITOR',
}

export type AdminPermission =
  | 'overview:read'
  | 'users:read'
  | 'users:suspend'
  | 'users:limit'
  | 'users:sessions'
  | 'users:delete'
  | 'conversations:read'
  | 'conversations:moderate'
  | 'calls:read'
  | 'calls:control'
  | 'media:read'
  | 'media:delete'
  | 'devices:read'
  | 'devices:revoke'
  | 'logs:read'
  | 'logs:clear'
  | 'audit:read'
  | 'admins:read'
  | 'admins:manage'
  | 'subscriptions:read'
  | 'subscriptions:manage'
  | 'otps:read'
  | 'system:read'
  | 'system:seed'
  | 'releases:manage';

export const ADMIN_ROLE_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  [AdminRole.SUPER_ADMIN]: [
    'overview:read',
    'users:read',
    'users:suspend',
    'users:limit',
    'users:sessions',
    'users:delete',
    'conversations:read',
    'conversations:moderate',
    'calls:read',
    'calls:control',
    'media:read',
    'media:delete',
    'devices:read',
    'devices:revoke',
    'logs:read',
    'logs:clear',
    'audit:read',
    'admins:read',
    'admins:manage',
    'subscriptions:read',
    'subscriptions:manage',
    'otps:read',
    'system:read',
    'system:seed',
    'releases:manage',
  ],
  [AdminRole.ADMIN]: [
    'overview:read',
    'users:read',
    'users:suspend',
    'users:limit',
    'users:sessions',
    'users:delete',
    'conversations:read',
    'conversations:moderate',
    'calls:read',
    'calls:control',
    'media:read',
    'media:delete',
    'devices:read',
    'devices:revoke',
    'logs:read',
    'audit:read',
    'admins:read',
    'subscriptions:read',
    'subscriptions:manage',
    'otps:read',
    'system:read',
    'system:seed',
    'releases:manage',
  ],
  [AdminRole.MODERATOR]: [
    'overview:read',
    'users:read',
    'users:suspend',
    'users:limit',
    'users:sessions',
    'conversations:read',
    'conversations:moderate',
    'calls:read',
    'calls:control',
    'media:read',
    'devices:read',
    'logs:read',
    'audit:read',
    'subscriptions:read',
    'subscriptions:manage',
    'otps:read',
  ],
  [AdminRole.SUPPORT]: [
    'overview:read',
    'users:read',
    'users:sessions',
    'conversations:read',
    'calls:read',
    'media:read',
    'devices:read',
    'devices:revoke',
    'logs:read',
    'subscriptions:read',
    'otps:read',
    'system:read',
  ],
  [AdminRole.AUDITOR]: [
    'overview:read',
    'logs:read',
    'audit:read',
    'subscriptions:read',
    'otps:read',
    'system:read',
  ],
};

export function hasAdminPermission(role: string, permission: AdminPermission): boolean {
  const perms = ADMIN_ROLE_PERMISSIONS[role as AdminRole];
  return Array.isArray(perms) ? perms.includes(permission) : false;
}
