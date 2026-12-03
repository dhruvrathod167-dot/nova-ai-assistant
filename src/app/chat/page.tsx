'use client';

import React, { useEffect, useState, useRef } from 'react';
import { useAuthStore } from '@/stores/nova-auth';
import { useChatStore } from '@/stores/nova-chat';
import { Sidebar } from '@/components/nova/Sidebar';
import { ChatComposer } from '@/components/nova/ChatComposer';
import { MessageItem } from '@/components/nova/MessageItem';
import { SettingsModal } from '@/components/nova/SettingsModal';
import { 
  Lock, Mail, Menu, ArrowRight, Sparkles, User as UserIcon, Loader2,
  HelpCircle, Code, FileText, Compass, AlertCircle
} from 'lucide-react';
import { NovaLogo } from '@/components/nova/NovaLogo';
import Link from 'next/link';

export default function ChatPage() {
  const { isInitialized, isAuthenticated, initialize, login, register, error: authError, clearError, setError } = useAuthStore();
  const { 
    messages, selectConversation, fetchConversations, fetchSettings, 
    fetchModels, currentConversationId, conversations, sendMessage, isGenerating
  } = useChatStore();

  // Auth screen forms state
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Layout modals/menus
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const isUserNearBottom = useRef(true);
  const isAutoScrolling = useRef(false);
  const lastScrollTop = useRef(0);
  const animationFrameRef = useRef<number | undefined>(undefined);
  const streamingScrollTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Initialize Auth & global configurations on load
  useEffect(() => {
    initialize();
  }, []);

  // Fetch initial chat states on login
  useEffect(() => {
    if (isAuthenticated) {
      fetchConversations();
      fetchSettings();
      fetchModels();
    }
  }, [isAuthenticated]);

  // Apply dark chat chrome after settings hydrate (visual only)
  const settingsTheme = useChatStore((s) => s.settings?.theme);
  useEffect(() => {
    if (!isAuthenticated) return;
    if (settingsTheme === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
    }
  }, [isAuthenticated, settingsTheme]);

  // Handle scroll events for user interaction detection
  useEffect(() => {
    const chatContainer = chatContainerRef.current;
    if (!chatContainer) return;

    const handleScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = chatContainer;
      const threshold = 100; // Distance from bottom to consider "near bottom"
      const isNearBottom = scrollHeight - scrollTop - clientHeight <= threshold;
      
      // Store scroll position for comparison
      lastScrollTop.current = scrollTop;
      
      // Update user near bottom state
      isUserNearBottom.current = isNearBottom;
      
      // Clear any pending streaming scroll if user manually scrolls
      if (streamingScrollTimeout.current) {
        clearTimeout(streamingScrollTimeout.current);
        streamingScrollTimeout.current = undefined;
      }
    };

    chatContainer.addEventListener('scroll', handleScroll);
    return () => chatContainer.removeEventListener('scroll', handleScroll);
  }, []);

  // Enhanced streaming scroll behavior
  useEffect(() => {
    if (!isGenerating || !isUserNearBottom.current) return;
    
    // Set up continuous scrolling during streaming
    const performStreamingScroll = () => {
      if (isGenerating && isUserNearBottom.current && chatContainerRef.current) {
        // Instant scroll for streaming
        chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
        // Schedule next scroll
        streamingScrollTimeout.current = setTimeout(performStreamingScroll, 50);
      }
    };
    
    // Start streaming scroll
    streamingScrollTimeout.current = setTimeout(performStreamingScroll, 50);
    
    return () => {
      if (streamingScrollTimeout.current) {
        clearTimeout(streamingScrollTimeout.current);
      }
    };
  }, [isGenerating]);

  // Enhanced scroll function with performance optimization
  const scrollToBottom = (useSmooth = true) => {
    if (messagesEndRef.current && chatContainerRef.current) {
      isAutoScrolling.current = true;
      
      if (useSmooth) {
        messagesEndRef.current.scrollIntoView({ 
          behavior: 'smooth',
          block: 'end',
          inline: 'nearest'
        });
      } else {
        // Instant scroll for performance during streaming
        chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
      }
      
      // Reset auto-scroll flag after animation
      setTimeout(() => {
        isAutoScrolling.current = false;
      }, useSmooth ? 1000 : 50);
    }
  };

  // Scroll to bottom when new messages are added
  useEffect(() => {
    if (!isUserNearBottom.current) return; // Don't scroll if user scrolled away
    
    // Use requestAnimationFrame for better performance
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    
    animationFrameRef.current = requestAnimationFrame(() => {
      // Check if we have new messages (not just existing ones updating)
      const lastMessage = messages[messages.length - 1];
      if (lastMessage && lastMessage.sender === 'user') {
        // User message - always scroll smoothly
        scrollToBottom(true);
      } else if (lastMessage && lastMessage.sender === 'assistant' && isGenerating) {
        // AI streaming - use instant scroll for better performance during streaming
        // Only scroll if we're actively streaming and user hasn't scrolled away
        if (isUserNearBottom.current || isAutoScrolling.current) {
          scrollToBottom(false);
        }
      }
    });
    
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [messages, isGenerating]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authLoading) return;

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (authTab === 'register' && password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setAuthLoading(true);
    clearError();

    try {
      if (authTab === 'login') {
        const success = await login(trimmedEmail, password);
        if (success) {
          setEmail('');
          setPassword('');
          setName('');
        }
      } else {
        const success = await register(trimmedEmail, password, name);
        if (success) {
          setEmail('');
          setPassword('');
          setName('');
        }
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSuggestedPrompt = (prompt: string) => {
    sendMessage(prompt);
  };

  // Scroll to bottom button component
  const ScrollToBottomButton = () => {
    if (!isUserNearBottom.current && messages.length > 0) {
      return (
        <div className="fixed bottom-24 right-4 sm:right-6 z-50">
          <button
            onClick={() => scrollToBottom(true)}
            className="px-3 py-1.5 text-[12px] font-medium bg-zinc-900/90 dark:bg-zinc-100/90 text-white dark:text-zinc-900 rounded-full shadow-lg ring-1 ring-black/10 dark:ring-white/10 transition-all duration-200 active:scale-95 hover:opacity-90"
          >
            ↓ Latest
          </button>
        </div>
      );
    }
    return null;
  };

  // 1. Loading screen
  if (!isInitialized) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-chatbg-light dark:bg-chatbg-dark text-gray-900 dark:text-white">
        <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-nova-accent text-white shadow-xl shadow-indigo-500/20 animate-bounce">
          <Sparkles className="w-6 h-6" />
        </div>
        <h2 className="mt-4 font-bold text-sm tracking-wide animate-pulse">Initializing NOVA AI...</h2>
      </div>
    );
  }

  // 2. Auth view - Require proper authentication
  if (!isAuthenticated) {
    return (
      <div className="relative flex items-center justify-center min-h-[100dvh] bg-chatbg-light dark:bg-chatbg-dark px-3 sm:px-4 py-6 overflow-y-auto">
        {/* Soft glowing ambient spots */}
        <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-nova-accent/15 rounded-full blur-[120px] pointer-events-none" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-indigo-500/10 rounded-full blur-[120px] pointer-events-none" />

        <div className="w-full max-w-md sm:max-w-lg p-5 sm:p-6 bg-white dark:bg-sidebarbg-dark/45 border border-gray-200 dark:border-gray-800 rounded-3xl shadow-2xl z-10 animate-in fade-in zoom-in-95 duration-200">
          <div className="flex flex-col items-center mb-6 sm:mb-8">
            <div className="flex items-center justify-center w-10 sm:w-12 h-10 sm:h-12 rounded-2xl bg-nova-accent shadow-xl shadow-indigo-500/20 mb-2 sm:mb-3">
              <NovaLogo />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">NOVA AI</h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 text-center">ChatGPT-style production chat workspace</p>
          </div>

          {/* Form Tabs */}
          <div className="grid grid-cols-2 p-1 bg-gray-100 dark:bg-gray-900 rounded-xl mb-4 sm:mb-6">
            <button
              type="button"
              disabled={authLoading}
              onClick={() => { setAuthTab('login'); clearError(); }}
              className={`py-2 text-xs font-semibold rounded-lg transition ${authTab === 'login' ? 'bg-white dark:bg-panelbg-dark text-gray-900 dark:text-white shadow' : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'}`}
            >
              Sign In
            </button>
            <button
              type="button"
              disabled={authLoading}
              onClick={() => { setAuthTab('register'); clearError(); }}
              className={`py-2 text-xs font-semibold rounded-lg transition ${authTab === 'register' ? 'bg-white dark:bg-panelbg-dark text-gray-900 dark:text-white shadow' : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'}`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} noValidate className="flex flex-col gap-3 sm:gap-4">
            {authTab === 'register' && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500 mb-1.5">Full Name (Optional)</label>
                <div className="relative">
                  <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text"
                    autoComplete="name"
                    disabled={authLoading}
                    placeholder="Your name"
                    value={name}
                    onChange={(e) => { setName(e.target.value); if (authError) clearError(); }}
                    className="w-full pl-10 pr-4 py-3 text-sm rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1.5 focus:ring-nova-accent/40 disabled:opacity-60"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500 mb-1.5">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  disabled={authLoading}
                  placeholder="name@domain.com"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); if (authError) clearError(); }}
                  className="w-full pl-10 pr-4 py-3 text-sm rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1.5 focus:ring-nova-accent/40 disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500 mb-1.5">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                  disabled={authLoading}
                  placeholder="Min 6 characters"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); if (authError) clearError(); }}
                  className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1.5 focus:ring-nova-accent/40 disabled:opacity-60"
                />
              </div>
            </div>

            {authError && (
              <div role="alert" className="flex items-center gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/20 text-red-500 text-xs border border-red-200 dark:border-red-900/30">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="flex items-center justify-center gap-2 w-full py-3 bg-[#C9A96E] hover:bg-[#B8860B] disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold text-sm rounded-xl shadow-lg shadow-[#C9A96E]/30 transition active:scale-98 border border-[#C9A96E]/20"
            >
              {authLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>{authTab === 'login' ? 'Signing in...' : 'Creating account...'}</span>
                </>
              ) : (
                <>
                  <span>{authTab === 'login' ? 'Sign In' : 'Sign Up'}</span>
                  <ArrowRight className="w-4 h-4 text-white" />
                </>
              )}
            </button>
          </form>

          {/* Switch mode / Home link */}
          <div className="mt-6 text-center">
            <button
              type="button"
              disabled={authLoading}
              onClick={() => {
                setAuthTab(authTab === 'login' ? 'register' : 'login');
                clearError();
              }}
              className="text-xs text-nova-accent hover:text-nova-accent-hover transition font-medium"
            >
              {authTab === 'login'
                ? "Don't have an account? Create one"
                : 'Already have an account? Sign in'}
            </button>
            <div className="mt-3 text-center">
              <Link href="/" className="text-xs text-gray-500 hover:text-nova-accent transition">
                ← Back to NOVA AI Home
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. Authenticated dashboard view
  const currentChatTitle = conversations.find(c => c.id === currentConversationId)?.title || 'New Chat';

  return (
    <div className="flex h-[100dvh] bg-[#F7F8FA] dark:bg-[#0A0B0E] overflow-hidden font-sans text-zinc-900 dark:text-zinc-100">
      
      {/* Sidebar navigation */}
      <Sidebar 
        onOpenSettings={() => setIsSettingsOpen(true)}
        isOpenMobile={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
      />

      {/* Main chat window */}
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#FBFBFC] dark:bg-[#0A0B0E]">
        
        {/* Header bar */}
        <header className="flex items-center justify-between px-3 sm:px-5 h-14 flex-shrink-0 border-b border-black/5 dark:border-white/[0.06] bg-[#FBFBFC]/90 dark:bg-[#0A0B0E]/90 backdrop-blur-sm">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className="p-2 md:hidden text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] rounded-lg transition"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex flex-col min-w-0">
              <span className="text-[13px] sm:text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 truncate max-w-[140px] sm:max-w-[220px] md:max-w-md">
                {currentChatTitle || "New Chat"}
              </span>
              <span className="text-[10px] text-zinc-500">
                NOVA AI workspace
              </span>
            </div>
          </div>
          
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Link
              href="/"
              className="text-[12px] px-2.5 py-1.5 rounded-lg border border-black/5 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] font-medium transition"
            >
              Home
            </Link>
            <button
              onClick={() => selectConversation(null)}
              className="text-[12px] px-2.5 py-1.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-200 hover:bg-black/[0.07] dark:hover:bg-white/[0.09] font-medium transition"
            >
              Reset
            </button>
          </div>
        </header>

        {/* Scrollable message area */}
        <div
          ref={chatContainerRef}
          className="flex-1 overflow-y-auto overflow-x-hidden min-h-0"
          style={{ scrollBehavior: 'smooth', touchAction: 'pan-y' }}
        >
          <div className="pb-4 md:pb-2" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
            {messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center min-h-[70vh] px-6 py-12 text-center max-w-xl mx-auto">
                <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-nova-accent/12 text-nova-accent ring-1 ring-nova-accent/20 mb-6">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 mb-2">Welcome to NOVA AI</h2>
                <p className="text-[13px] leading-6 text-zinc-500 dark:text-zinc-400 mb-8 max-w-sm mx-auto">
                  Ask a question, write code, or upload a document to get started.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-lg mx-auto">
                  <button
                    onClick={() => handleSuggestedPrompt("Explain quantum computing in extremely simple terms")}
                    className="flex items-start gap-2.5 p-3.5 rounded-xl border border-black/5 dark:border-white/[0.07] bg-white/70 dark:bg-white/[0.03] hover:border-nova-accent/30 hover:bg-nova-accent/[0.04] text-left transition active:scale-[0.99]"
                  >
                    <Compass className="w-4 h-4 mt-0.5 text-nova-accent flex-shrink-0" />
                    <span className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300 leading-snug">Explain quantum computing simply</span>
                  </button>
                  <button
                    onClick={() => handleSuggestedPrompt("Write a clean python script to parse a nested JSON block")}
                    className="flex items-start gap-2.5 p-3.5 rounded-xl border border-black/5 dark:border-white/[0.07] bg-white/70 dark:bg-white/[0.03] hover:border-nova-accent/30 hover:bg-nova-accent/[0.04] text-left transition active:scale-[0.99]"
                  >
                    <Code className="w-4 h-4 mt-0.5 text-nova-accent flex-shrink-0" />
                    <span className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300 leading-snug">Write a Python JSON parser</span>
                  </button>
                  <button
                    onClick={() => handleSuggestedPrompt("Summarize key strategies for scaling a fastAPI backend")}
                    className="flex items-start gap-2.5 p-3.5 rounded-xl border border-black/5 dark:border-white/[0.07] bg-white/70 dark:bg-white/[0.03] hover:border-nova-accent/30 hover:bg-nova-accent/[0.04] text-left transition active:scale-[0.99]"
                  >
                    <FileText className="w-4 h-4 mt-0.5 text-nova-accent flex-shrink-0" />
                    <span className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300 leading-snug">Scale a FastAPI backend</span>
                  </button>
                  <button
                    onClick={() => handleSuggestedPrompt("What are the best practices to avoid useEffect memory leaks?")}
                    className="flex items-start gap-2.5 p-3.5 rounded-xl border border-black/5 dark:border-white/[0.07] bg-white/70 dark:bg-white/[0.03] hover:border-nova-accent/30 hover:bg-nova-accent/[0.04] text-left transition active:scale-[0.99]"
                  >
                    <HelpCircle className="w-4 h-4 mt-0.5 text-nova-accent flex-shrink-0" />
                    <span className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300 leading-snug">React useEffect best practices</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-black/[0.03] dark:divide-white/[0.04]">
                {messages.map((msg) => (
                  <MessageItem key={msg.id} message={msg} />
                ))}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>
        </div>

        {/* Fixed composer area */}
        <div className="flex-shrink-0 border-t border-black/5 dark:border-white/[0.06] bg-[#FBFBFC]/95 dark:bg-[#0A0B0E]/95 backdrop-blur-sm">
          <ChatComposer />
        </div>

        {/* Scroll to bottom button */}
        <ScrollToBottomButton />

      </div>

      {/* Settings Dialog Overlay */}
      <SettingsModal 
        isOpen={isSettingsOpen} 
        onClose={() => setIsSettingsOpen(false)} 
      />

    </div>
  );
}
