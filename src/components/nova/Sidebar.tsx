'use client';

import React, { useState } from 'react';
import { useChatStore } from '@/stores/nova-chat';
import { useAuthStore } from '@/stores/nova-auth';
import {
  MessageSquare,
  Plus,
  Search,
  Trash2,
  Edit3,
  Check,
  X,
  Settings,
  LogOut,
  Moon,
  Sun,
} from 'lucide-react';
import { NovaLogo } from './NovaLogo';

interface SidebarProps {
  onOpenSettings: () => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  onOpenSettings,
  isOpenMobile,
  onCloseMobile,
}) => {
  const {
    conversations,
    currentConversationId,
    selectConversation,
    createConversation,
    renameConversation,
    deleteConversation,
    searchQuery,
    setSearchQuery,
    settings,
    updateSettings,
  } = useChatStore();
  const { user, logout } = useAuthStore();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const handleNewChat = async () => {
    await createConversation();
    if (isOpenMobile) onCloseMobile();
  };

  const handleStartRename = (
    id: string,
    currentTitle: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    setEditingId(id);
    setEditTitle(currentTitle);
  };

  const handleSaveRename = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (editTitle.trim()) {
      await renameConversation(id, editTitle.trim());
    }
    setEditingId(null);
  };

  const handleCancelRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(null);
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm('Delete this conversation?')) {
      await deleteConversation(id);
    }
  };

  const toggleTheme = async () => {
    if (!settings) return;
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    await updateSettings({ theme: nextTheme });
    if (nextTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  const filteredConversations = conversations.filter((c) =>
    c.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#F4F5F7] dark:bg-[#0F1115] border-r border-black/5 dark:border-white/[0.06] text-gray-900 dark:text-zinc-200">
      <div className="flex items-center gap-2.5 px-4 py-4">
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-nova-accent text-white shadow-sm shadow-nova-accent/20">
          <NovaLogo />
        </div>
        <div className="min-w-0">
          <span className="block text-[13px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            NOVA AI
          </span>
          <span className="block text-[10px] text-zinc-500 dark:text-zinc-500">
            Assistant
          </span>
        </div>
      </div>

      <div className="px-3 pb-3 flex flex-col gap-2.5">
        <button
          onClick={handleNewChat}
          className="flex items-center justify-center gap-2 w-full h-9 px-3 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 text-[13px] font-medium border border-zinc-200 dark:border-zinc-700 shadow-sm hover:bg-zinc-200 dark:hover:bg-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 active:scale-[0.98] transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-nova-accent/25 focus:border-nova-accent/40"
        >
          <Plus className="w-4 h-4 text-zinc-900 dark:text-zinc-50" />
          New Chat
        </button>

        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400" />
          <input
            type="text"
            placeholder="Search chats"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-9 pl-8 pr-3 text-[13px] rounded-lg border border-black/5 dark:border-white/[0.07] bg-white/80 dark:bg-white/[0.03] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-nova-accent/25 focus:border-nova-accent/40 transition"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-2 flex flex-col gap-0.5">
        <span className="px-2.5 py-2 text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-400 dark:text-zinc-500">
          Recent
        </span>
        {filteredConversations.length === 0 ? (
          <div className="px-3 py-6 text-[12px] text-center text-zinc-400 dark:text-zinc-500">
            No chats yet
          </div>
        ) : (
          filteredConversations.map((conv) => {
            const isActive = currentConversationId === conv.id;
            const isEditing = editingId === conv.id;

            return (
              <div
                key={conv.id}
                onClick={() => {
                  selectConversation(conv.id);
                  if (isOpenMobile) onCloseMobile();
                }}
                className={`group flex items-center justify-between gap-1 px-2.5 h-9 rounded-lg text-[13px] cursor-pointer transition-colors duration-150 ${
                  isActive
                    ? 'bg-white dark:bg-white/[0.07] text-zinc-900 dark:text-zinc-50 shadow-sm shadow-black/[0.03] ring-1 ring-black/5 dark:ring-white/[0.06]'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <MessageSquare
                    className={`w-3.5 h-3.5 flex-shrink-0 ${
                      isActive
                        ? 'text-nova-accent'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  />
                  {isEditing ? (
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      className="w-full bg-transparent px-1 py-0.5 rounded text-[12px] border border-nova-accent/50 focus:outline-none"
                    />
                  ) : (
                    <span className="truncate font-medium">{conv.title}</span>
                  )}
                </div>

                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                  {isEditing ? (
                    <>
                      <button
                        type="button"
                        onClick={(e) => handleSaveRename(conv.id, e)}
                        className="p-1 text-emerald-500 hover:bg-emerald-500/10 rounded-md"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelRename}
                        className="p-1 text-red-400 hover:bg-red-500/10 rounded-md"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={(e) =>
                          handleStartRename(conv.id, conv.title, e)
                        }
                        className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/5 rounded-md transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDelete(conv.id, e)}
                        className="p-1 text-zinc-400 hover:text-red-500 hover:bg-red-500/10 rounded-md transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="p-3 border-t border-black/5 dark:border-white/[0.06] flex flex-col gap-2">
        <div className="flex items-center justify-between px-0.5">
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition"
            title="Toggle theme"
          >
            {settings?.theme === 'dark' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition"
            title="Open configuration"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white/70 dark:bg-white/[0.04] ring-1 ring-black/5 dark:ring-white/[0.06]">
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium truncate text-zinc-800 dark:text-zinc-100">
              {user?.email?.split('@')[0]}
            </p>
            <p className="text-[10px] text-zinc-500 truncate">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="p-1.5 text-zinc-400 hover:text-red-500 hover:bg-red-500/10 rounded-md transition"
            title="Log out"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="hidden md:block w-[260px] h-full flex-shrink-0">
        {sidebarContent}
      </div>

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <div className="fixed left-0 top-0 h-full w-[82%] max-w-[280px] shadow-2xl animate-in slide-in-from-left duration-200 z-50">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
