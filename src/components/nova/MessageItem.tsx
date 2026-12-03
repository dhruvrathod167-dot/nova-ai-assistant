'use client';

import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneLight, oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Message } from '@/types/nova';
import {
  Copy,
  Check,
  Bot,
  User,
  ChevronDown,
  ChevronUp,
  FileText,
} from 'lucide-react';

interface MessageItemProps {
  message: Message;
}

function CodeBlock({
  language,
  children,
}: {
  language: string;
  children: string;
}) {
  const [copied, setCopied] = useState(false);
  const isDark =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark');

  const handleCopy = async () => {
    await navigator.clipboard.writeText(children);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="group my-4 overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-[#17191F]">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-zinc-200 dark:border-zinc-700 bg-zinc-100/50 dark:bg-zinc-900/50">
        <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-100 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-800 transition"
        >
          {copied ? (
            <Check className="w-3 h-3 text-emerald-500" />
          ) : (
            <Copy className="w-3 h-3" />
          )}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <SyntaxHighlighter
        style={isDark ? oneDark : oneLight}
        language={language}
        PreTag="div"
        customStyle={{
          margin: 0,
          padding: '0.875rem 1rem',
          borderRadius: 0,
          fontSize: '0.8125rem',
          lineHeight: 1.55,
          background: 'transparent',
          overflowX: 'auto',
          // Force code text colors for better visibility
          color: isDark ? '#e2e8f0' : '#1e293b',
        }}
      >
        {children}
      </SyntaxHighlighter>
    </div>
  );
}

const markdownComponents = {
  code({ inline, className, children, ...props }: any) {
    const match = /language-(\w+)/.exec(className || '');
    const language = match ? match[1] : '';

    if (!inline && (language || String(children).includes('\n'))) {
      return (
        <CodeBlock language={language || 'text'}>
          {String(children).replace(/\n$/, '')}
        </CodeBlock>
      );
    }

    return (
      <code
        className="px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-white/[0.06] text-[0.85em] font-mono text-zinc-800 dark:text-zinc-200 border border-black/5 dark:border-white/[0.06]"
        {...props}
      >
        {children}
      </code>
    );
  },
  h1: ({ children }: any) => (
    <h1 className="text-xl font-semibold tracking-tight mt-5 mb-2 text-zinc-900 dark:text-zinc-50">
      {children}
    </h1>
  ),
  h2: ({ children }: any) => (
    <h2 className="text-lg font-semibold tracking-tight mt-4 mb-2 text-zinc-900 dark:text-zinc-50">
      {children}
    </h2>
  ),
  h3: ({ children }: any) => (
    <h3 className="text-base font-semibold mt-3 mb-1.5 text-zinc-900 dark:text-zinc-100">
      {children}
    </h3>
  ),
  p: ({ children }: any) => (
    <p className="my-2.5 leading-7 text-[14px] text-zinc-700 dark:text-zinc-200">
      {children}
    </p>
  ),
  ul: ({ children }: any) => (
    <ul className="my-2.5 ml-5 list-disc space-y-1.5 text-[14px] text-zinc-700 dark:text-zinc-200">
      {children}
    </ul>
  ),
  ol: ({ children }: any) => (
    <ol className="my-2.5 ml-5 list-decimal space-y-1.5 text-[14px] text-zinc-700 dark:text-zinc-200">
      {children}
    </ol>
  ),
  li: ({ children }: any) => <li className="leading-7 pl-0.5">{children}</li>,
  a: ({ href, children }: any) => (
    <a
      href={href}
      className="text-nova-accent underline-offset-2 hover:underline"
      target="_blank"
      rel="noreferrer"
    >
      {children}
    </a>
  ),
  blockquote: ({ children }: any) => (
    <blockquote className="my-3 border-l-2 border-nova-accent/40 pl-3 text-zinc-600 dark:text-zinc-400 italic">
      {children}
    </blockquote>
  ),
  pre: ({ children }: any) => <>{children}</>,
};

export const MessageItem: React.FC<MessageItemProps> = ({ message }) => {
  const { sender, content, citations } = message;
  const isAssistant = sender === 'assistant';

  const [copied, setCopied] = useState(false);
  const [activeCitationIndex, setActiveCitationIndex] = useState<number | null>(
    null
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy', err);
    }
  };

  const toggleCitation = (idx: number) => {
    setActiveCitationIndex((prev) => (prev === idx ? null : idx));
  };

  const isThinking =
    isAssistant && (content === 'Thinking...' || content === '');

  return (
    <div
      className={`w-full py-5 sm:py-6 ${
        isAssistant ? 'bg-transparent' : 'bg-transparent'
      }`}
    >
      <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 flex gap-3 sm:gap-3.5 min-w-0">
        <div
          className={`flex-shrink-0 w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center ${
            isAssistant
              ? 'bg-nova-accent/15 text-nova-accent ring-1 ring-nova-accent/20'
              : 'bg-zinc-200/80 dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300 ring-1 ring-black/5 dark:ring-white/[0.06]'
          }`}
        >
          {isAssistant ? (
            <Bot className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          ) : (
            <User className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          )}
        </div>

        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-zinc-800 dark:text-zinc-200">
              {isAssistant ? 'NOVA AI' : 'You'}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition opacity-60 hover:opacity-100"
              title="Copy"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div
            className={`nova-prose max-w-none break-words ${
              isThinking
                ? 'streaming-cursor italic text-zinc-500 text-[14px]'
                : ''
            }`}
          >
            <ReactMarkdown components={markdownComponents}>
              {content || (isAssistant ? 'Thinking...' : '')}
            </ReactMarkdown>
          </div>

          {isAssistant && citations && citations.length > 0 && (
            <div className="mt-3 pt-3 border-t border-black/5 dark:border-white/[0.06] flex flex-col gap-2">
              <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                <FileText className="w-3.5 h-3.5" /> Sources
              </span>
              <div className="flex flex-col gap-1.5">
                {citations.map((cite, idx) => {
                  const isOpen = activeCitationIndex === idx;
                  return (
                    <div
                      key={idx}
                      className="rounded-lg border border-black/5 dark:border-white/[0.07] bg-black/[0.015] dark:bg-white/[0.02] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => toggleCitation(idx)}
                        className="flex items-center justify-between w-full px-3 py-2 text-[12px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition"
                      >
                        <span className="truncate">{cite.filename}</span>
                        {isOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {isOpen && (
                        <div className="px-3 pb-3 pt-1 text-[11px] leading-relaxed font-mono text-zinc-500 whitespace-pre-wrap border-t border-black/5 dark:border-white/[0.06]">
                          {cite.snippet}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
