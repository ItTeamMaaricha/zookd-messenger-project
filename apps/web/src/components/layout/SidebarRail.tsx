import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { BrandLogo, APP_NAME } from '../brand/BrandLogo';
import {
  MessageSquare,
  Users,
  Archive,
  Settings,
  Phone,
  UserPlus,
  Bell,
} from 'lucide-react';

interface SidebarRailProps {
  currentTab: 'CHATS' | 'FRIENDS' | 'ARCHIVED' | 'CALLS';
  setCurrentTab: (tab: 'CHATS' | 'FRIENDS' | 'ARCHIVED' | 'CALLS') => void;
  openFriendsModal: () => void;
  openNewGroupModal: () => void;
  openSettingsModal: () => void;
  openNotificationsModal: () => void;
  unreadCount: number;
}

export const SidebarRail: React.FC<SidebarRailProps> = ({
  currentTab,
  setCurrentTab,
  openFriendsModal,
  openNewGroupModal,
  openSettingsModal,
  openNotificationsModal,
  unreadCount,
}) => {
  const { user, api } = useAuth();
  const { unreadCount: notifUnreadCount } = useNotifications();
  const friendCount = user?.friendCount || 0;

  return (
    <aside className="w-[76px] bg-wa-bg-header border-r border-wa-border flex flex-col items-center py-4 justify-between z-20 shrink-0 select-none">
      {/* Brand Logo & Primary Navigation */}
      <div className="flex flex-col items-center gap-6 w-full">
        {/* Zookd Messenger Brand Bubble Icon */}
        <div
          title={APP_NAME}
          className="cursor-pointer transition-opacity hover:opacity-90"
        >
          <BrandLogo variant="icon" size={36} />
        </div>

        <nav className="flex flex-col gap-2 w-full px-2">
          {/* Chats Tab - Material You Pill Indicator */}
          <button
            onClick={() => setCurrentTab('CHATS')}
            title="Chats"
            className="w-full py-1.5 rounded-2xl flex flex-col items-center justify-center relative group transition-colors"
          >
            <span
              className={`w-12 h-8 rounded-full flex items-center justify-center transition-all duration-200 ${
                currentTab === 'CHATS'
                  ? 'bg-wa-green/20 text-wa-green scale-100'
                  : 'text-wa-text-secondary group-hover:bg-wa-bg-active/70 group-hover:text-wa-text-primary'
              }`}
            >
              <MessageSquare className="w-[19px] h-[19px]" strokeWidth={currentTab === 'CHATS' ? 2.4 : 1.9} />
            </span>
            <span
              className={`text-[11px] mt-1 tracking-tight ${
                currentTab === 'CHATS' ? 'text-wa-text-primary font-semibold' : 'text-wa-text-secondary font-medium'
              }`}
            >
              Chats
            </span>
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-3.5 w-2 h-2 rounded-full bg-wa-green ring-2 ring-wa-bg-header" />
            )}
          </button>

          {/* Friends Tab */}
          <button
            onClick={() => setCurrentTab('FRIENDS')}
            title="Friends & Contacts"
            className="w-full py-1.5 rounded-2xl flex flex-col items-center justify-center relative group transition-colors"
          >
            <span
              className={`w-12 h-8 rounded-full flex items-center justify-center transition-all duration-200 ${
                currentTab === 'FRIENDS'
                  ? 'bg-wa-green/20 text-wa-green'
                  : 'text-wa-text-secondary group-hover:bg-wa-bg-active/70 group-hover:text-wa-text-primary'
              }`}
            >
              <Users className="w-[19px] h-[19px]" strokeWidth={currentTab === 'FRIENDS' ? 2.4 : 1.9} />
            </span>
            <span
              className={`text-[11px] mt-1 tracking-tight ${
                currentTab === 'FRIENDS' ? 'text-wa-text-primary font-semibold' : 'text-wa-text-secondary font-medium'
              }`}
            >
              Friends
            </span>
            <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-wa-bg-panel text-wa-text-secondary font-semibold border border-wa-border mt-0.5 leading-none">
              {friendCount}/100
            </span>
          </button>

          {/* Archived Tab */}
          <button
            onClick={() => setCurrentTab('ARCHIVED')}
            title="Archived Chats"
            className="w-full py-1.5 rounded-2xl flex flex-col items-center justify-center group transition-colors"
          >
            <span
              className={`w-12 h-8 rounded-full flex items-center justify-center transition-all duration-200 ${
                currentTab === 'ARCHIVED'
                  ? 'bg-wa-green/20 text-wa-green'
                  : 'text-wa-text-secondary group-hover:bg-wa-bg-active/70 group-hover:text-wa-text-primary'
              }`}
            >
              <Archive className="w-[19px] h-[19px]" strokeWidth={currentTab === 'ARCHIVED' ? 2.4 : 1.9} />
            </span>
            <span
              className={`text-[11px] mt-1 tracking-tight ${
                currentTab === 'ARCHIVED' ? 'text-wa-text-primary font-semibold' : 'text-wa-text-secondary font-medium'
              }`}
            >
              Archived
            </span>
          </button>
          <button
            onClick={() => setCurrentTab('CALLS')}
            title="Call history"
            className="w-full py-1.5 rounded-2xl flex flex-col items-center justify-center group transition-colors"
          >
            <span
              className={`w-12 h-8 rounded-full flex items-center justify-center transition-all duration-200 ${
                currentTab === 'CALLS'
                  ? 'bg-wa-green/20 text-wa-green'
                  : 'text-wa-text-secondary group-hover:bg-wa-bg-active/70 group-hover:text-wa-text-primary'
              }`}
            >
              <Phone className="w-[19px] h-[19px]" strokeWidth={currentTab === 'CALLS' ? 2.4 : 1.9} />
            </span>
            <span
              className={`text-[11px] mt-1 tracking-tight ${
                currentTab === 'CALLS' ? 'text-wa-text-primary font-semibold' : 'text-wa-text-secondary font-medium'
              }`}
            >
              Calls
            </span>
          </button>
        </nav>
      </div>

      {/* Bottom Profile & Settings */}
      <div className="flex flex-col items-center gap-2 w-full px-2">
        <button
          onClick={openNotificationsModal}
          title="Notifications"
          className="relative w-10 h-10 rounded-xl text-wa-text-secondary hover:bg-wa-bg-active/70 hover:text-wa-green flex items-center justify-center transition-colors"
        >
          <Bell className="w-5 h-5" />
          {notifUnreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-wa-green text-white text-[10px] font-bold flex items-center justify-center leading-none">
              {notifUnreadCount > 99 ? '99+' : notifUnreadCount}
            </span>
          )}
        </button>

        <button
          onClick={openFriendsModal}
          title="Add Friend & Requests"
          className="w-10 h-10 rounded-xl text-wa-text-secondary hover:bg-wa-bg-active/70 hover:text-wa-green flex items-center justify-center transition-colors"
        >
          <UserPlus className="w-5 h-5" />
        </button>

        <button
          onClick={openSettingsModal}
          title="Settings"
          className="w-10 h-10 rounded-xl text-wa-text-secondary hover:bg-wa-bg-active/70 hover:text-wa-text-primary flex items-center justify-center transition-colors"
        >
          <Settings className="w-5 h-5" />
        </button>

        <div
          onClick={openSettingsModal}
          className="cursor-pointer relative group w-9 h-9 rounded-full overflow-hidden border border-wa-border hover:border-wa-green transition-colors mt-1"
          title={`${user?.profile?.displayName} (@${user?.profile?.username})`}
        >
          {user?.profile?.avatarUrl ? (
            <img
              src={api.resolveMediaUrl(user.profile.avatarUrl)}
              alt={user.profile.displayName}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-[#6b7c85] flex items-center justify-center text-white font-medium text-sm">
              {user?.profile?.displayName?.[0]?.toUpperCase() || 'U'}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
