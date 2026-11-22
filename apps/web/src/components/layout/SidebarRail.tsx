import React from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  MessageSquare,
  Users,
  Archive,
  Settings,
  LogOut,
  PhoneCall,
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
  const { user, logout } = useAuth();
  const friendCount = user?.friendCount || 0;

  return (
    <aside className="w-18 bg-slate-950 border-r border-slate-800 flex flex-col items-center py-4 justify-between z-20 shrink-0">
      {/* Top Logo & Navigation */}
      <div className="flex flex-col items-center gap-6 w-full">
        <div className="w-11 h-11 rounded-xl bg-yellow-500 flex items-center justify-center shadow-lg shadow-yellow-500/30 text-slate-950 font-black font-bold">
          <MessageSquare className="w-6 h-6" />
        </div>

        <nav className="flex flex-col gap-2 w-full px-2">
          {/* Chats Tab */}
          <button
            onClick={() => setCurrentTab('CHATS')}
            title="Chats"
            className={`w-full py-3 rounded-xl flex flex-col items-center justify-center relative transition-all ${
              currentTab === 'CHATS'
                ? 'bg-slate-800 text-yellow-400 shadow-sm'
                : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            <span className="text-[10px] mt-1 font-medium">Chats</span>
            {unreadCount > 0 && (
              <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-yellow-500" />
            )}
          </button>

          {/* Friends Tab with 100-Limit Badge */}
          <button
            onClick={() => setCurrentTab('FRIENDS')}
            title="Friends"
            className={`w-full py-3 rounded-xl flex flex-col items-center justify-center relative transition-all ${
              currentTab === 'FRIENDS'
                ? 'bg-slate-800 text-yellow-400 shadow-sm'
                : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="text-[10px] mt-1 font-medium">Friends</span>
            <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-slate-800 text-yellow-400 font-bold border border-slate-700">
              {friendCount}/100
            </span>
          </button>

          {/* Archived Tab */}
          <button
            onClick={() => setCurrentTab('ARCHIVED')}
            title="Archived"
            className={`w-full py-3 rounded-xl flex flex-col items-center justify-center transition-all ${
              currentTab === 'ARCHIVED'
                ? 'bg-slate-800 text-yellow-400 shadow-sm'
                : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
            }`}
          >
            <Archive className="w-5 h-5" />
            <span className="text-[10px] mt-1 font-medium">Archive</span>
          </button>
        </nav>
      </div>

      {/* Bottom Actions & User Profile */}
      <div className="flex flex-col items-center gap-3 w-full px-2">
        <button
          onClick={openFriendsModal}
          title="Add Friend & Requests"
          className="w-10 h-10 rounded-xl bg-slate-900 hover:bg-slate-800 text-yellow-400 flex items-center justify-center border border-slate-800 transition-all"
        >
          <UserPlus className="w-5 h-5" />
        </button>

        <button
          onClick={openSettingsModal}
          title="Settings & Privacy"
          className="w-10 h-10 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center border border-slate-800 transition-all"
        >
          <Settings className="w-5 h-5" />
        </button>

        <div
          onClick={openSettingsModal}
          className="cursor-pointer relative group w-10 h-10 rounded-xl overflow-hidden ring-2 ring-yellow-500/30 hover:ring-yellow-500 transition-all mt-2"
          title={`${user?.profile?.displayName} (@${user?.profile?.username})`}
        >
          {user?.profile?.avatarUrl ? (
            <img
              src={user.profile.avatarUrl}
              alt={user.profile.displayName}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-yellow-600 flex items-center justify-center text-white font-bold text-sm">
              {user?.profile?.displayName?.[0] || 'U'}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};

