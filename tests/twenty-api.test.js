import { describe, it, expect } from 'vitest';
import { loadScript } from './helpers/load-script.js';

describe('twenty api helpers', () => {
  it('exposes twenty api test hooks', () => {
    const ctx = loadScript('utils/twenty-api.js', {
      chrome: {
        storage: {
          sync: {
            get: (_keys, cb) => cb({})
          }
        }
      }
    });

    expect(ctx.__twentyApiTestHooks).toBeDefined();
  });

  it('extracts linkedin username from person URL', () => {
    const ctx = loadScript('utils/twenty-api.js', {
      chrome: {
        storage: {
          sync: {
            get: (_keys, cb) => cb({})
          }
        }
      }
    });

    expect(
      ctx.__twentyApiTestHooks.extractLinkedInUsername('https://www.linkedin.com/in/jane-doe-123/')
    ).toBe('jane-doe-123');
  });

  it('converts bodyV2 markdown to plain text', () => {
    const ctx = loadScript('utils/twenty-api.js', {
      chrome: {
        storage: {
          sync: {
            get: (_keys, cb) => cb({})
          }
        }
      }
    });

    expect(
      ctx.__twentyApiTestHooks.plainTextFromBodyV2({ markdown: 'hello world' })
    ).toBe('hello world');
  });

  it('normalizes company legal suffixes', () => {
    const ctx = loadScript('utils/twenty-api.js', {
      chrome: {
        storage: {
          sync: {
            get: (_keys, cb) => cb({})
          }
        }
      }
    });

    expect(ctx.__twentyApiTestHooks.normalizeCompanyName('Acme, Inc.')).toBe('Acme');
  });

  it('maps linkedin photo url to avatar on create person', async () => {
    const fetchCalls = [];
    const ctx = loadScript('utils/twenty-api.js', {
      chrome: {
        storage: {
          sync: {
            get: (_keys, cb) => cb({
              twentyApiKey: 'test-key',
              crmBaseUrl: 'https://crm.example'
            })
          }
        }
      },
      fetch: async (_url, init) => {
        fetchCalls.push(init);
        return {
          ok: true,
          json: async () => ({ data: { createPerson: { id: 'p1', name: { firstName: 'Jane', lastName: 'Doe' } } } }),
          text: async () => ''
        };
      }
    });

    await ctx.createPerson({
      firstName: 'Jane',
      lastName: 'Doe',
      linkedInUrl: 'https://www.linkedin.com/in/jane-doe',
      photoUrl: 'https://media.licdn.com/photo.jpg'
    });

    const body = JSON.parse(fetchCalls[0].body);
    expect(body.variables.input.avatarUrl).toBe('https://media.licdn.com/photo.jpg');
  });

  it('maps photo patch to avatar on update person fields', async () => {
    const fetchCalls = [];
    const ctx = loadScript('utils/twenty-api.js', {
      chrome: {
        storage: {
          sync: {
            get: (_keys, cb) => cb({
              twentyApiKey: 'test-key',
              crmBaseUrl: 'https://crm.example'
            })
          }
        }
      },
      fetch: async (_url, init) => {
        fetchCalls.push(init);
        return {
          ok: true,
          json: async () => ({ data: { updatePerson: { id: 'p1' } } }),
          text: async () => ''
        };
      }
    });

    await ctx.updatePersonFields(
      'p1',
      { photoUrl: 'https://media.licdn.com/photo.jpg' },
      {
        firstName: 'Jane',
        lastName: 'Doe',
        phoneCountryCode: '+1'
      }
    );

    const body = JSON.parse(fetchCalls[0].body);
    expect(body.variables.data.avatarUrl).toBe('https://media.licdn.com/photo.jpg');
  });
});
