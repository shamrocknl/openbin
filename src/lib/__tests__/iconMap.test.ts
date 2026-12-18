import { Container, Package, Wrench } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { resolveBinIcon } from '../iconMap';

describe('resolveBinIcon', () => {
  it('uses the type icon when the bin kept the default icon', () => {
    expect(resolveBinIcon({ icon: 'Package', type_icon: 'Container' })).toBe(Container);
  });
  it('prefers the bin icon when it was chosen', () => {
    expect(resolveBinIcon({ icon: 'Wrench', type_icon: 'Container' })).toBe(Wrench);
  });
  it('falls back to the default without a type', () => {
    expect(resolveBinIcon({ icon: '' })).toBe(Package);
  });
});
