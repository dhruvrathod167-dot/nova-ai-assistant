import { create } from 'zustand';
import { User } from '@/types/nova';

interface AuthState {
  token: string | null;
  user: User | null;
  isAuthenticated: boolean;
  isInitialized: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<boolean>;
  register: (email: string, password: string, name?: string) => Promise<boolean>;
  logout: () => void;
  initialize: () => Promise<void>;
  clearError: () => void;
  setError: (error: string | null) => void;
}

/**
 * NOVA AI is a single Next.js app: API routes are always same-origin.
 * Never fall back to another Render host (that caused production CORS/network failures).
 */
const getApiUrl = () => '';

const REQUEST_TIMEOUT_MS = 20000;

function authUrl(path: string) {
  const base = getApiUrl();
  return base ? `${base}${path}` : path;
}

async function parseJsonSafe(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {
      detail: text.slice(0, 200) || `Unexpected server response (${response.status})`,
    };
  }
}

function connectionErrorMessage(err: unknown): string {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return 'Server took too long to respond. Please try again.';
  }
  return 'Server connection failed. Please check your connection and try again.';
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: null,
  user: null,
  isAuthenticated: false,
  isInitialized: false,
  error: null,

  clearError: () => set({ error: null }),
  setError: (error) => set({ error }),

  initialize: async () => {
    try {
      const storedToken =
        typeof window !== 'undefined'
          ? localStorage.getItem('nova_auth_token')
          : null;
      const token = storedToken || get().token;

      if (!token) {
        set({
          token: null,
          user: null,
          isAuthenticated: false,
          isInitialized: true,
          error: null,
        });
        return;
      }

      if (storedToken && storedToken !== get().token) {
        set({ token: storedToken });
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      try {
        const response = await fetch(authUrl('/api/auth/me'), {
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });

        if (response.ok) {
          const user = (await parseJsonSafe(response)) as unknown as User;
          set({
            token,
            user,
            isAuthenticated: true,
            isInitialized: true,
            error: null,
          });
        } else {
          if (typeof window !== 'undefined') {
            localStorage.removeItem('nova_auth_token');
          }
          set({
            token: null,
            user: null,
            isAuthenticated: false,
            isInitialized: true,
            error: null,
          });
        }
      } finally {
        clearTimeout(timeoutId);
      }
    } catch (err) {
      console.error('Failed to validate token:', err);
      set({ isInitialized: true, error: null });
    }
  },

  login: async (email, password) => {
    set({ error: null });
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(authUrl('/api/auth/login'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
        signal: controller.signal,
      });

      const data = await parseJsonSafe(response);
      if (!response.ok) {
        set({
          error:
            (typeof data.detail === 'string' && data.detail) ||
            (typeof data.error === 'string' && data.error) ||
            `Sign in failed (${response.status})`,
        });
        return false;
      }

      const accessToken = data.access_token;
      if (typeof accessToken !== 'string' || !accessToken) {
        set({ error: 'Sign in succeeded but no access token was returned.' });
        return false;
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('nova_auth_token', accessToken);
      }
      set({
        token: accessToken,
        user: (data.user as User) || null,
        isAuthenticated: true,
        isInitialized: true,
        error: null,
      });
      return true;
    } catch (err) {
      console.error('Authentication failed:', err);
      set({ error: connectionErrorMessage(err) });
      return false;
    } finally {
      clearTimeout(timeoutId);
    }
  },

  register: async (email, password, name) => {
    set({ error: null });
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const payload: Record<string, string> = {
        email: email.trim().toLowerCase(),
        password,
      };
      if (name?.trim()) {
        payload.name = name.trim();
      }

      const response = await fetch(authUrl('/api/auth/register'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const data = await parseJsonSafe(response);
      if (!response.ok) {
        set({
          error:
            (typeof data.detail === 'string' && data.detail) ||
            (typeof data.error === 'string' && data.error) ||
            `Registration failed (${response.status})`,
        });
        return false;
      }

      const accessToken = data.access_token;
      if (typeof accessToken !== 'string' || !accessToken) {
        set({ error: 'Account created, but no session token was returned. Please sign in.' });
        return false;
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('nova_auth_token', accessToken);
      }
      set({
        token: accessToken,
        user: (data.user as User) || null,
        isAuthenticated: true,
        isInitialized: true,
        error: null,
      });
      return true;
    } catch (err) {
      console.error('Registration failed:', err);
      set({ error: connectionErrorMessage(err) });
      return false;
    } finally {
      clearTimeout(timeoutId);
    }
  },

  logout: () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('nova_auth_token');
      void fetch(authUrl('/api/auth/logout'), {
        method: 'POST',
        credentials: 'include',
      });
    }
    set({ token: null, user: null, isAuthenticated: false, error: null });
  },
}));
