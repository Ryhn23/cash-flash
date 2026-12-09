import React, { useState } from 'react';
import { api } from '../api/client.js';
import { useAppStore } from '../store/useAppStore.js';
import { Button } from '../components/ui/Button.js';
import { Input } from '../components/ui/Input.js';

export const LoginPage: React.FC = () => {
  const { setUser, setCsrfToken } = useAppStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      const res = await api.post<{ success: boolean; user: any; csrfToken: string }>(
        '/api/auth/login',
        { email, password }
      );
      setUser(res.user);
      setCsrfToken(res.csrfToken);
    } catch (err: any) {
      setError(err.message || 'Email atau kata sandi tidak valid');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 no-gradient">
      <div className="sm:mx-auto sm:w-full sm:max-w-sm">
        <div className="bg-white py-7 px-6 border border-[#DFE3E8] rounded-[4px] sm:px-8">
          {/* Brand Header */}
          <div className="flex items-center gap-2.5 pb-5 mb-5 border-b border-[#ECEFF2]">
            <div className="w-8 h-8 rounded-[3px] bg-[#1F2937] text-white flex items-center justify-center shrink-0">
              <i className="fa-solid fa-receipt text-sm" />
            </div>
            <div>
              <h1 className="text-base font-bold text-[#111827] tracking-tight leading-tight">
                Next-Cash
              </h1>
              <p className="text-[11px] text-[#6B7280]">
                Sistem Pembukuan &amp; Manajemen Kas
              </p>
            </div>
          </div>

          <form className="space-y-4" onSubmit={handleLogin}>
            {error && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 text-[#C92A2A] rounded-[3px] text-xs flex items-center gap-2">
                <i className="fa-solid fa-triangle-exclamation" />
                <span>{error}</span>
              </div>
            )}

            <Input
              label="Alamat Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@nextcash.io"
              required
              autoFocus
              icon="fa-regular fa-envelope"
            />

            <Input
              label="Kata Sandi"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              icon="fa-solid fa-lock"
            />

            <Button
              type="submit"
              variant="primary"
              className="w-full mt-2"
              isLoading={isLoading}
              icon="fa-solid fa-arrow-right-to-bracket"
            >
              Masuk ke Sistem
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
};
