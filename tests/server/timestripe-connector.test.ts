import { describe, expect, it } from 'vitest';
import { resolveTimestripeNextUrl } from '@/server/connectors/timestripe';

describe('Timestripe v3 Pagination SSRF Guard (resolveTimestripeNextUrl)', () => {
  const current = 'https://timestripe.com/api/v3/goals/?space_id=sp_1&checked=true&limit=100';

  it('resolves query-relative and path-relative cursors and upgrades http to https', () => {
    expect(resolveTimestripeNextUrl('?space_id=sp_1&checked=true&page=2', current)).toBe(
      'https://timestripe.com/api/v3/goals/?space_id=sp_1&checked=true&page=2'
    );
    expect(resolveTimestripeNextUrl('/api/v3/goals/?cursor=abc123', current)).toBe(
      'https://timestripe.com/api/v3/goals/?cursor=abc123'
    );
    expect(resolveTimestripeNextUrl('http://timestripe.com/api/v3/goals/?page=3', current)).toBe(
      'https://timestripe.com/api/v3/goals/?page=3'
    );
  });

  it('rejects foreign hosts, custom ports, userinfo, non-v3 paths, and invalid schemes', () => {
    expect(resolveTimestripeNextUrl('https://evil.com/api/v3/goals/?page=2', current)).toBeNull();
    expect(resolveTimestripeNextUrl('https://timestripe.com.evil.com/api/v3/goals/', current)).toBeNull();
    expect(resolveTimestripeNextUrl('https://user:pass@timestripe.com/api/v3/goals/', current)).toBeNull();
    expect(resolveTimestripeNextUrl('https://timestripe.com:8443/api/v3/goals/', current)).toBeNull();
    expect(resolveTimestripeNextUrl('https://timestripe.com/admin/secret', current)).toBeNull();
    expect(resolveTimestripeNextUrl('javascript:alert(1)', current)).toBeNull();
    expect(resolveTimestripeNextUrl('', current)).toBeNull();
    expect(resolveTimestripeNextUrl(null, current)).toBeNull();
  });
});
