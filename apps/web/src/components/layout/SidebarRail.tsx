import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo, APP_NAME } from '../brand/BrandLogo';
import {
  MessageSquare,
  Users,
  Archive,
  Settings,
  Phone,
  UserPlus,
} from 'lucide-react';

interface SidebarRailProps {
  currentTab: 'CHATS' | 'FRIENDS' | 'ARCHIVED';
  setCurrentTab: (tab: 'CHATS' | 'FRIENDS' | 'ARCHIVED') => void;
  openFriendsModal: () => void;
  openNewGroupModal: () => void;
  openSettingsModal: () => void;
  unreadCount: number;
}

export const SidebarRail: React.FC<SidebarRailProps> = ({
  currentTab,
  setCurrentTab,
  openFriendsModal,
  openNewGroupModal,
  openSettingsModal,
  unreadCount,
}) => {
  const { user, api } = useAuth();
  const friendCount = user?.friendCount || 0;

  return (
    <aside className="w-[68px] bg-wa-bg-header border-r border-wa-border flex flex-col items-center py-4 justify-between z-20 shrink-0 select-none">
      {/* Brand Logo & Primary Navigation */}
      <div className="flex flex-col items-center gap-6 w-full">
        {/* Zookd Messenger Brand Bubble Icon */}
        <div
          title={APP_NAME}
          className="cursor-pointer transition-opacity hover:opacity-90"
        >
          <BrandLogo variant="icon" size={36} />
        </div>

        <nav className="flex flex-col gap-1.5 w-full px-2">
          {/* Chats Tab */}
          <button
            onClick={() => setCurrentTab('CHATS')}
            title="Chats"
            className={`w-full py-2.5 rounded-xl flex flex-col items-center justify-center relative transition-colors ${
              currentTab === 'CHATS'
                ? 'bg-wa-green/15 text-wa-green'
                : 'text-wa-text-secondary hover:bg-wa-bg-active/70 hover:text-wa-text-primary'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            <span className="text-[10px] mt-1 font-medium tracking-tight">Chats</span>
            {unreadCount > 0 && (
              <span className="absolute top-2 right-2.5 w-2 h-2 rounded-full bg-wa-green" />
            )}
          </button>

          {/* Friends Tab */}
          <button
            onClick={() => setCurrentTab('FRIENDS')}
            title="Friends & Contacts"
            className={`w-full py-2.5 rounded-xl flex flex-col items-center justify-center relative transition-colors ${
              currentTab === 'FRIENDS'
                ? 'bg-wa-green/15 text-wa-green'
                : 'text-wa-text-secondary hover:bg-wa-bg-active/70 hover:text-wa-text-primary'
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="text-[10px] mt-1 font-medium tracking-tight">Friends</span>
            <span className="text-[9px] px-1.5 py-0.5 rounded-md bg-wa-bg-panel text-wa-text-secondary font-medium border border-wa-border mt-0.5 leading-none">
              {friendCount}/100
            </span>
          </button>

          {/* Archived Tab */}
          <button
            onClick={() => setCurrentTab('ARCHIVED')}
            title="Archived Chats"
            className={`w-full py-2.5 rounded-xl flex flex-col items-center justify-center transition-colors ${
              currentTab === 'ARCHIVED'
                ? 'bg-wa-green/15 text-wa-green'
                : 'text-wa-text-secondary hover:bg-wa-bg-active/70 hover:text-wa-text-primary'
            }`}
          >
            <Archive className="w-5 h-5" />
            <span className="text-[10px] mt-1 font-medium tracking-tight">Archived</span>
          </button>
        </nav>
      </div>

      {/* Bottom Profile & Settings */}
      <div className="flex flex-col items-center gap-2 w-full px-2">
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
