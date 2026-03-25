import { describe, it, expect, vi } from 'vitest';
import { loadScript } from './helpers/load-script.js';

const defaultInput = {
  firstName: 'Jane',
  lastName: 'Doe',
  companyName: 'Acme',
  linkedInUrl: 'https://www.linkedin.com/in/jane-doe'
};

function buildChromeStub(apolloApiKey = 'apollo-key-123') {
  return {
    storage: {
      sync: {
        get: (_keys, cb) => cb({ apolloApiKey })
      }
    }
  };
}

describe('apollo api helper', () => {
  it('calls Apollo match endpoint with bearer auth header', async () => {
    let fetchCall = null;
    const ctx = loadScript('utils/apollo-api.js', {
      chrome: buildChromeStub(),
      fetch: async (url, options) => {
        fetchCall = { url, options };
        return {
          ok: true,
          json: async () => ({ person: null })
        };
      }
    });

    await ctx.enrichPerson(defaultInput);

    expect(fetchCall.url).toBe('https://api.apollo.io/api/v1/people/match');
    expect(fetchCall.options.headers['x-api-key']).toBe('apollo-key-123');
    expect(fetchCall.options.headers['Content-Type']).toBe('application/json');
    expect(fetchCall.options.headers).not.toHaveProperty('Authorization');
    expect(JSON.parse(fetchCall.options.body)).not.toHaveProperty('api_key');
  });

  it('maps Apollo response values into enrich payload', async () => {
    const ctx = loadScript('utils/apollo-api.js', {
      chrome: buildChromeStub(),
      fetch: async () => ({
        ok: true,
        json: async () => ({
          person: {
            email: 'jane@acme.com',
            phone_numbers: [{ sanitized_number: '+15551234567' }],
            seniority: 'manager',
            departments: ['marketing']
          }
        })
      })
    });

    const enriched = await ctx.enrichPerson(defaultInput);

    expect(enriched).toEqual({
      email: 'jane@acme.com',
      phone: '+15551234567',
      seniority: 'manager',
      departments: ['marketing']
    });
  });

  it('logs error when API key is missing', async () => {
    const errorSpy = vi.fn();
    const ctx = loadScript('utils/apollo-api.js', {
      chrome: buildChromeStub(''),
      console: { ...console, error: errorSpy }
    });

    const result = await ctx.enrichPerson(defaultInput);

    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('No API key configured')
    );
  });

  it('logs error when Apollo API returns non-OK status', async () => {
    const errorSpy = vi.fn();
    const ctx = loadScript('utils/apollo-api.js', {
      chrome: buildChromeStub(),
      console: { ...console, error: errorSpy },
      fetch: async () => ({
        ok: false,
        status: 401,
        text: async () => '{"error":"Unauthorized"}'
      })
    });

    const result = await ctx.enrichPerson(defaultInput);

    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('HTTP 401'),
      expect.any(String)
    );
  });

  it('logs error when fetch throws a network error', async () => {
    const errorSpy = vi.fn();
    const ctx = loadScript('utils/apollo-api.js', {
      chrome: buildChromeStub(),
      console: { ...console, error: errorSpy },
      fetch: async () => { throw new Error('NetworkError'); }
    });

    const result = await ctx.enrichPerson(defaultInput);

    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Enrichment request failed'),
      expect.objectContaining({ message: 'NetworkError' })
    );
  });

  it('logs error when Apollo returns no person in response', async () => {
    const errorSpy = vi.fn();
    const ctx = loadScript('utils/apollo-api.js', {
      chrome: buildChromeStub(),
      console: { ...console, error: errorSpy },
      fetch: async () => ({
        ok: true,
        json: async () => ({ person: null })
      })
    });

    const result = await ctx.enrichPerson(defaultInput);

    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('No person found'),
      expect.any(String)
    );
  });
});
