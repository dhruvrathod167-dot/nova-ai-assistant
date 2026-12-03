'use client';

import React, { useRef, useState, useEffect } from 'react';
import { useChatStore } from '@/stores/nova-chat';
import {
  Paperclip,
  X,
  AlertCircle,
  Sparkles,
  StopCircle,
  ArrowUp,
} from 'lucide-react';

export const ChatComposer: React.FC = () => {
  const {
    sendMessage,
    stopGeneration,
    isGenerating,
    isUploading,
    uploadedFiles,
    uploadFile,
    removeUploadedFile,
    settings,
    updateSettings,
    models,
    defaultModel,
  } = useChatStore();

  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedModelId =
    settings?.model || defaultModel || models[0]?.id || '';

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  }, [input]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGenerating) {
      stopGeneration();
      return;
    }

    if (!input.trim() && uploadedFiles.length === 0) return;

    const messageContent = input.trim();
    setInput('');
    setError(null);

    try {
      await sendMessage(messageContent);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to send message';
      setError(message);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend(e);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setError(null);
    const file = files[0];
    const success = await uploadFile(file);
    if (!success) {
      setError(
        `Failed to upload ${file.name}. Size limit: 15MB. Formats: PDF, DOCX, TXT, MD`
      );
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleModelChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const model = e.target.value;
    await updateSettings({ model });
  };

  const selectedModelName =
    models.find((m) => m.id === selectedModelId)?.name || selectedModelId;

  const canSend = Boolean(input.trim() || uploadedFiles.length > 0);

  return (
    <div className="w-full mx-auto max-w-3xl flex flex-col gap-2.5 px-3 sm:px-6 pt-3 pb-3 sm:pb-4">
      {uploadedFiles.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {uploadedFiles.map((file) => (
            <div
              key={file.id}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-white/[0.05] text-[12px] border border-black/5 dark:border-white/[0.07]"
            >
              <span className="font-medium text-zinc-700 dark:text-zinc-200 truncate max-w-[160px]">
                {file.filename}
              </span>
              <button
                type="button"
                onClick={() => removeUploadedFile(file.id)}
                className="p-0.5 text-zinc-400 hover:text-red-500 rounded transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/30 text-red-500 text-[12px] border border-red-200/70 dark:border-red-900/40">
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-400 hover:text-red-600"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      <form
        onSubmit={handleSend}
        className="relative flex flex-col w-full rounded-2xl border border-black/8 dark:border-white/[0.09] bg-white dark:bg-[#12151B] shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_rgba(0,0,0,0.04)] dark:shadow-[0_1px_0_rgba(255,255,255,0.04)_inset,0_8px_28px_rgba(0,0,0,0.35)] focus-within:border-nova-accent/45 focus-within:ring-2 focus-within:ring-nova-accent/15 transition-all duration-200"
      >
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Message NOVA AI..."
          rows={1}
          className="w-full pl-3.5 sm:pl-4 pr-12 sm:pr-14 pt-3.5 pb-12 bg-transparent text-[14px] leading-6 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none resize-none min-h-[52px] max-h-40"
        />

        <div className="absolute left-2.5 sm:left-3 bottom-2.5 right-2.5 sm:right-3 flex items-center justify-between pointer-events-none">
          <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto min-w-0">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              className="hidden"
              accept=".pdf,.docx,.txt,.md,.markdown"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className={`p-2 rounded-lg text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition ${
                isUploading ? 'opacity-50' : ''
              }`}
              title="Attach Document (PDF, TXT, DOCX, MD)"
            >
              <Paperclip
                className={`w-4 h-4 ${isUploading ? 'animate-pulse' : ''}`}
              />
            </button>

            {models.length > 0 ? (
              <div className="flex items-center gap-1.5 min-w-0 max-w-[190px] sm:max-w-[240px] h-8 px-2 rounded-lg bg-zinc-50 dark:bg-white/[0.04] border border-black/5 dark:border-white/[0.07] text-[12px] text-zinc-600 dark:text-zinc-300">
                <Sparkles className="w-3 h-3 text-nova-accent flex-shrink-0" />
                <span className="hidden sm:inline text-[10px] uppercase tracking-wide text-zinc-400 flex-shrink-0">
                  Model
                </span>
                <select
                  value={selectedModelId}
                  onChange={handleModelChange}
                  aria-label={`Model: ${selectedModelName}`}
                  className="bg-transparent focus:outline-none cursor-pointer font-medium truncate min-w-0 flex-1 pr-0.5 text-zinc-700 dark:text-zinc-200"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex items-center gap-1 h-8 px-2 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 text-[11px] text-zinc-400">
                <Sparkles className="w-3 h-3" />
                Loading models...
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex-shrink-0">
            {isGenerating ? (
              <button
                type="button"
                onClick={stopGeneration}
                className="flex items-center justify-center w-8 h-8 rounded-lg bg-zinc-800 hover:bg-zinc-700 dark:bg-zinc-200 dark:hover:bg-white text-white dark:text-zinc-900 active:scale-95 transition-all duration-150"
                title="Stop generation"
              >
                <StopCircle className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                className="flex items-center justify-center w-8 h-8 rounded-lg bg-nova-accent hover:bg-nova-accent-hover text-white shadow-sm shadow-nova-accent/25 active:scale-95 disabled:opacity-35 disabled:hover:bg-nova-accent disabled:shadow-none disabled:active:scale-100 transition-all duration-150"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </form>

      <div className="text-center text-[10px] text-zinc-400 dark:text-zinc-500 px-2">
        NOVA AI can make mistakes. Verify important information.
      </div>
    </div>
  );
};
