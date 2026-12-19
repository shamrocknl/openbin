import { describe, expect, it } from 'vitest';
import { safeReturnPath } from '../LoginPage';

describe('safeReturnPath', () => {
  it('keeps same-app paths', () => {
    expect(safeReturnPath('/b/ABC123')).toBe('/b/ABC123');
    expect(safeReturnPath('/bin/x?tab=notes')).toBe('/bin/x?tab=notes');
  });

  it('falls back to the dashboard for anything else', () => {
    expect(safeReturnPath(undefined)).toBe('/');
    expect(safeReturnPath('https://evil.example.com')).toBe('/');
    expect(safeReturnPath('//evil.example.com')).toBe('/');
    expect(safeReturnPath('/login')).toBe('/');
  });
});
