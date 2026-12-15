import React, { useMemo, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Trash2,
  X,
  MessageSquare,
  Phone,
  PhoneMissed,
  UserPlus,
  Users,
  ShieldAlert,
  Megaphone,
} from 'lucide-react';
import { NotificationCategory, NotificationRecord, NotificationType } from '@messenger/shared';
import { useNotifications } from '../../context/NotificationContext';
import { useAuth } from '../../context/AuthContext';

interface NotificationCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectConversation: (conversationId: string) => void;
  onOpenFriendsTab: () => void;
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  isOpen,
  onClose,
  onSelectConversation,
  onOpenFriendsTab,
}) => {
  const { api } = useAuth();
  const {
    notifications,
    unreadCount,
    nextCursor,
    markRead,
    markAllRead,
    deleteNotification,
    clearAllNotifications,
    loadMoreNotifications,
  } = useNotifications();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const items = useMemo(
    () => (filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications),
    [notifications, filter]
  );

  if (!isOpen) return null;

  const renderIcon = (category: string) => {
    switch (category) {
      case NotificationCategory.MESSAGES:
        return <MessageSquare className="w-3.5 h-3.5 text-wa-green" />;
      case NotificationCategory.GROUPS:
        return <Users className="w-3.5 h-3.5 text-wa-green" />;
      case NotificationCategory.FRIENDS:
        return <UserPlus className="w-3.5 h-3.5 text-wa-green" />;
      case NotificationCategory.CALLS:
        return <Phone className="w-3.5 h-3.5 text-wa-green" />;
      case NotificationCategory.MISSED_CALLS:
        return <PhoneMissed className="w-3.5 h-3.5 text-amber-400" />;
      case NotificationCategory.SECURITY:
        return <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />;
      case NotificationCategory.SYSTEM:
        return <Megaphone className="w-3.5 h-3.5 text-wa-green" />;
      default:
        return <Bell className="w-3.5 h-3.5 text-wa-green" />;
    }
  };

  const handleOpen = (item: NotificationRecord) => {
    if (!item.isRead) void markRead(item.id);
    const data = (item.data || {}) as Record<string, any>;
    const convId = data.conversationId || item.referenceId;

    if (
      item.type === NotificationType.FRIEND_REQUEST ||
      item.type === NotificationType.FRIEND_ACCEPTED ||
      item.type === NotificationType.FRIEND_REJECTED
    ) {
      onOpenFriendsTab();
      onClose();
      return;
    }

    if (
      typeof convId === 'string' &&
      (item.category === NotificationCategory.MESSAGES ||
        item.category === NotificationCategory.GROUPS ||
        data.conversationId)
    ) {
      onSelectConversation(String(data.conversationId || convId));
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 select-none">
      <div className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[84vh]">
        <div className="p-4 border-b border-wa-border flex items-center justify-between bg-wa-bg-header">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-wa-green" />
            <h2 className="text-lg font-medium text-wa-text-primary">
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-wa-text-secondary hover:text-wa-text-primary rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 py-2.5 border-b border-wa-border bg-wa-bg-panel flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                filter === 'all'
                  ? 'bg-wa-green text-white'
                  : 'bg-wa-bg-header text-wa-text-secondary hover:text-wa-text-primary border border-wa-border'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                filter === 'unread'
                  ? 'bg-wa-green text-white'
                  : 'bg-wa-bg-header text-wa-text-secondary hover:text-wa-text-primary border border-wa-border'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          <div className="flex items-center gap-3">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="text-xs font-medium text-wa-green hover:underline flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={() => void clearAllNotifications()}
                className="text-xs font-medium text-rose-400 hover:underline flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear all
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-wa-border bg-wa-bg-panel">
          {items.length === 0 ? (
            <div className="py-16 px-6 text-center">
              <Bell className="w-10 h-10 text-wa-text-secondary mx-auto mb-3 opacity-60" />
              <p className="text-sm font-medium text-wa-text-primary">
                {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
              </p>
              <p className="text-xs text-wa-text-secondary mt-1">
                Missed calls, replies, mentions, friend requests, and security alerts appear here.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                onClick={() => handleOpen(item)}
                className={`p-3.5 flex items-start gap-3 cursor-pointer hover:bg-wa-bg-active/60 transition-colors ${
                  !item.isRead ? 'bg-wa-bg-active/35' : ''
                }`}
              >
                <div className="relative w-10 h-10 shrink-0">
                  {item.sender?.profile?.avatarUrl ? (
                    <img
                      src={api.resolveMediaUrl(item.sender.profile.avatarUrl)}
                      alt={item.title}
                      className="w-10 h-10 rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-wa-green text-white font-semibold flex items-center justify-center text-sm">
                      {item.sender?.profile?.displayName?.[0]?.toUpperCase() ||
                        item.title[0]?.toUpperCase() ||
                        'Z'}
                    </div>
                  )}
                  <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-wa-bg-header border border-wa-border flex items-center justify-center">
                    {renderIcon(item.category)}
                  </span>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className={`text-sm truncate ${
                        !item.isRead
                          ? 'font-semibold text-wa-text-primary'
                          : 'font-medium text-wa-text-primary'
                      }`}
                    >
                      {item.title}
                    </p>
                    <span className="text-[11px] text-wa-text-secondary shrink-0">
                      {formatRelativeTime(item.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-wa-text-secondary mt-0.5 line-clamp-2">{item.body}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0 pt-1">
                  {!item.isRead && <span className="w-2 h-2 rounded-full bg-wa-green" />}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void deleteNotification(item.id);
                    }}
                    title="Delete notification"
                    className="p-1 text-wa-text-secondary hover:text-rose-400 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}

          {nextCursor && (
            <div className="p-3 text-center">
              <button
                type="button"
                onClick={() => void loadMoreNotifications({ unreadOnly: filter === 'unread' })}
                className="text-xs text-wa-green hover:underline font-medium"
              >
                Load older notifications
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
