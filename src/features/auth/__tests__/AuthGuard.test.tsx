import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '@/lib/auth';
import { AuthGuard } from '../AuthGuard';

vi.mock('@/lib/auth', () => ({ useAuth: vi.fn() }));
vi.mock('@/lib/qrConfig', () => ({
  isSelfHostedInstance: () => true,
  useAuthStatusConfig: () => ({
    config: {
      registrationMode: 'open',
      registrationEnabled: true,
      oauthProviders: [],
      demoMode: false,
      tosVersion: null,
      privacyVersion: null,
      marketingOptInVisible: false,
    },
    loaded: true,
  }),
}));

const mockedUseAuth = vi.mocked(useAuth);

function renderWithRouter() {
  return render(
    <MemoryRouter initialEntries={['/protected']}>
      <Routes>
        <Route
          path="/protected"
          element={
            <AuthGuard>
              <div data-testid="child-content">Protected content</div>
            </AuthGuard>
          }
        />
        <Route path="/login" element={<div data-testid="login-page">Login</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function LoginProbe() {
  const state = useLocation().state as { from?: string } | null;
  return <div data-testid="login-from">{state?.from ?? 'none'}</div>;
}

describe('AuthGuard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders spinner while loading', () => {
    mockedUseAuth.mockReturnValue({ user: null, loading: true } as ReturnType<typeof useAuth>);
    renderWithRouter();
    expect(document.querySelector('.animate-spin')).toBeTruthy();
    expect(screen.queryByTestId('child-content')).toBeNull();
  });

  it('navigates to /login when unauthenticated', () => {
    mockedUseAuth.mockReturnValue({ user: null, loading: false } as ReturnType<typeof useAuth>);
    renderWithRouter();
    expect(screen.queryByTestId('child-content')).toBeNull();
    expect(screen.getByTestId('login-page')).toBeTruthy();
  });

  it('renders children when authenticated', () => {
    mockedUseAuth.mockReturnValue({
      user: { id: '1', email: 'test@example.com' },
      loading: false,
    } as ReturnType<typeof useAuth>);
    renderWithRouter();
    expect(screen.getByTestId('child-content')).toBeTruthy();
  });

  it('does not show spinner when authenticated', () => {
    mockedUseAuth.mockReturnValue({
      user: { id: '1', email: 'test@example.com' },
      loading: false,
    } as ReturnType<typeof useAuth>);
    renderWithRouter();
    expect(document.querySelector('.animate-spin')).toBeNull();
  });

  it('remembers where a signed-out user was heading, so a /b/<code> link survives login', () => {
    mockedUseAuth.mockReturnValue({ user: null, loading: false } as ReturnType<typeof useAuth>);
    render(
      <MemoryRouter initialEntries={['/b/ABC123']}>
        <Routes>
          <Route path="/b/:code" element={<AuthGuard><div>Protected</div></AuthGuard>} />
          <Route path="/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('login-from').textContent).toBe('/b/ABC123');
  });
});
