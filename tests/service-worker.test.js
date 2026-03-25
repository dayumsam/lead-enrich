import { Buffer } from 'node:buffer';
import { describe, it, expect, vi } from 'vitest';
import { loadScript } from './helpers/load-script.js';

/** Minimal FileReader for vm sandbox (Node has no global FileReader). */
class FileReaderPolyfill {
  constructor() {
    this.result = '';
    this.onloadend = null;
  }

  readAsDataURL(blob) {
    queueMicrotask(async () => {
      const buf = await blob.arrayBuffer();
      const b64 = Buffer.from(buf).toString('base64');
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
      if (typeof this.onloadend === 'function') this.onloadend();
    });
  }
}

function buildChromeStub(syncValues = {}) {
  return {
    sidePanel: {
      setPanelBehavior: () => Promise.resolve(),
      setOptions: () => Promise.resolve(),
      open: () => Promise.resolve()
    },
    tabs: {
      onUpdated: { addListener: () => {} },
      onRemoved: { addListener: () => {} },
      query: async () => []
    },
    commands: {
      onCommand: { addListener: () => {} }
    },
    runtime: {
      onMessage: { addListener: () => {} },
      openOptionsPage: () => {}
    },
    storage: {
      sync: {
        get: (_keys, cb) => cb(syncValues)
      }
    }
  };
}

describe('service worker message routing', () => {
  it('exposes service worker test hooks', () => {
    const ctx = loadScript('background/service-worker.js', {
      chrome: buildChromeStub(),
      importScripts: () => {},
      findPersonByLinkedIn: async () => null,
      getPersonDetails: async () => ({}),
      getPersonByIdForEdit: async () => ({}),
      updatePersonFields: async () => ({}),
      findCompanyByLinkedIn: async () => null,
      findCompanyByName: async () => null,
      createCompany: async () => ({ id: 'c1' }),
      createPerson: async () => ({ id: 'p1' }),
      linkPersonToCompany: async () => {},
      enrichPerson: async () => null
    });

    expect(ctx.__serviceWorkerTestHooks).toBeDefined();
  });

  it('throws for unknown message types', async () => {
    const ctx = loadScript('background/service-worker.js', {
      chrome: buildChromeStub(),
      importScripts: () => {},
      findPersonByLinkedIn: async () => null,
      getPersonDetails: async () => ({}),
      getPersonByIdForEdit: async () => ({}),
      updatePersonFields: async () => ({}),
      findCompanyByLinkedIn: async () => null,
      findCompanyByName: async () => null,
      createCompany: async () => ({ id: 'c1' }),
      createPerson: async () => ({ id: 'p1' }),
      linkPersonToCompany: async () => {},
      enrichPerson: async () => null
    });

    await expect(
      ctx.__serviceWorkerTestHooks.handleMessage({ type: 'UNKNOWN' })
    ).rejects.toThrow('Unknown message type');
  });

  it('resolves profile photo to a data URL when CDN fetch succeeds', async () => {
    const ctx = loadScript('background/service-worker.js', {
      chrome: buildChromeStub(),
      importScripts: () => {},
      fetch: async () => ({
        ok: true,
        blob: async () =>
          new Blob([Uint8Array.from([0x47, 0x49])], { type: 'image/png' })
      }),
      FileReader: FileReaderPolyfill,
      Blob,
      Buffer,
      findPersonByLinkedIn: async () => null,
      getPersonDetails: async () => ({}),
      getPersonByIdForEdit: async () => ({}),
      updatePersonFields: async () => ({}),
      findCompanyByLinkedIn: async () => null,
      findCompanyByName: async () => null,
      createCompany: async () => ({ id: 'c1' }),
      createPerson: async () => ({ id: 'p1' }),
      linkPersonToCompany: async () => {},
      enrichPerson: async () => null
    });

    const result = await ctx.__serviceWorkerTestHooks.resolveProfilePhoto(
      'https://media.licdn.com/dms/image/v2/photo.png'
    );

    expect(result.dataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('returns empty data URL when profile photo fetch fails', async () => {
    const ctx = loadScript('background/service-worker.js', {
      chrome: buildChromeStub(),
      importScripts: () => {},
      fetch: async () => ({ ok: false, status: 403 }),
      FileReader: FileReaderPolyfill,
      Blob,
      Buffer,
      findPersonByLinkedIn: async () => null,
      getPersonDetails: async () => ({}),
      getPersonByIdForEdit: async () => ({}),
      updatePersonFields: async () => ({}),
      findCompanyByLinkedIn: async () => null,
      findCompanyByName: async () => null,
      createCompany: async () => ({ id: 'c1' }),
      createPerson: async () => ({ id: 'p1' }),
      linkPersonToCompany: async () => {},
      enrichPerson: async () => null
    });

    const result = await ctx.__serviceWorkerTestHooks.resolveProfilePhoto(
      'https://media.licdn.com/dms/image/v2/missing.png'
    );

    expect(result.dataUrl).toBe('');
  });

  it('derives readable company name from linkedin company URL', () => {
    const ctx = loadScript('background/service-worker.js', {
      chrome: buildChromeStub(),
      importScripts: () => {},
      findPersonByLinkedIn: async () => null,
      getPersonDetails: async () => ({}),
      getPersonByIdForEdit: async () => ({}),
      updatePersonFields: async () => ({}),
      findCompanyByLinkedIn: async () => null,
      findCompanyByName: async () => null,
      createCompany: async () => ({ id: 'c1' }),
      createPerson: async () => ({ id: 'p1' }),
      linkPersonToCompany: async () => {},
      enrichPerson: async () => null
    });

    expect(
      ctx.__serviceWorkerTestHooks.companyNameFromLinkedInCompanyUrl(
        'https://www.linkedin.com/company/acme-corp/'
      )
    ).toBe('Acme Corp');
  });

  it('adds linkedin photo during smart update when crm photo is empty', async () => {
    const updateCalls = [];
    const ctx = loadScript('background/service-worker.js', {
      chrome: buildChromeStub(),
      importScripts: () => {},
      findPersonByLinkedIn: async () => null,
      getPersonDetails: async () => ({}),
      getPersonByIdForEdit: async () => ({
        id: 'p1',
        firstName: 'Jane',
        lastName: 'Doe',
        avatarUrl: ''
      }),
      updatePersonFields: async (_personId, patch) => {
        updateCalls.push(patch);
      },
      findCompanyByLinkedIn: async () => null,
      findCompanyByName: async () => null,
      createCompany: async () => ({ id: 'c1' }),
      createPerson: async () => ({ id: 'p1' }),
      linkPersonToCompany: async () => {},
      enrichPerson: async () => null
    });

    const result = await ctx.__serviceWorkerTestHooks.handleMessage({
      type: 'SMART_UPDATE_CONTACT',
      personId: 'p1',
      fields: {},
      profilePhotoUrl: 'https://media.licdn.com/photo.jpg'
    });

    expect(result.success).toBe(true);
    expect(updateCalls).toEqual([{ photoUrl: 'https://media.licdn.com/photo.jpg' }]);
    expect(result.updatedFields).toEqual(['photoUrl']);
  });

  it('does not overwrite existing crm photo during smart update', async () => {
    const updateCalls = [];
    const ctx = loadScript('background/service-worker.js', {
      chrome: buildChromeStub(),
      importScripts: () => {},
      findPersonByLinkedIn: async () => null,
      getPersonDetails: async () => ({}),
      getPersonByIdForEdit: async () => ({
        id: 'p1',
        firstName: 'Jane',
        lastName: 'Doe',
        avatarUrl: 'https://crm.example/avatar.jpg'
      }),
      updatePersonFields: async (_personId, patch) => {
        updateCalls.push(patch);
      },
      findCompanyByLinkedIn: async () => null,
      findCompanyByName: async () => null,
      createCompany: async () => ({ id: 'c1' }),
      createPerson: async () => ({ id: 'p1' }),
      linkPersonToCompany: async () => {},
      enrichPerson: async () => null
    });

    const result = await ctx.__serviceWorkerTestHooks.handleMessage({
      type: 'SMART_UPDATE_CONTACT',
      personId: 'p1',
      fields: {},
      profilePhotoUrl: 'https://media.licdn.com/photo.jpg'
    });

    expect(result.success).toBe(true);
    expect(updateCalls).toEqual([]);
    expect(result.updatedFields).toEqual([]);
  });

  it('calls Apollo enrichment during import when enabled and key exists', async () => {
    let enrichCalled = false;
    const ctx = loadScript('background/service-worker.js', {
      chrome: buildChromeStub({ apolloApiKey: 'apollo-key-123' }),
      importScripts: () => {},
      findPersonByLinkedIn: async () => null,
      getPersonDetails: async () => ({}),
      getPersonByIdForEdit: async () => ({}),
      updatePersonFields: async () => ({}),
      findCompanyByLinkedIn: async () => null,
      findCompanyByName: async () => null,
      createCompany: async () => ({ id: 'c1' }),
      createPerson: async () => ({ id: 'p1' }),
      linkPersonToCompany: async () => {},
      enrichPerson: async () => {
        enrichCalled = true;
        return null;
      }
    });

    await ctx.__serviceWorkerTestHooks.handleMessage({
      type: 'IMPORT_CONTACT',
      enrich: true,
      profile: {
        firstName: 'Jane',
        lastName: 'Doe',
        company: 'Acme',
        linkedInUrl: 'https://www.linkedin.com/in/jane-doe'
      }
    });

    expect(enrichCalled).toBe(true);
  });

  it('fails fast when enrichment is requested without Apollo key', async () => {
    const ctx = loadScript('background/service-worker.js', {
      chrome: buildChromeStub({ apolloApiKey: '' }),
      importScripts: () => {},
      findPersonByLinkedIn: async () => null,
      getPersonDetails: async () => ({}),
      getPersonByIdForEdit: async () => ({}),
      updatePersonFields: async () => ({}),
      findCompanyByLinkedIn: async () => null,
      findCompanyByName: async () => null,
      createCompany: async () => ({ id: 'c1' }),
      createPerson: async () => ({ id: 'p1' }),
      linkPersonToCompany: async () => {},
      enrichPerson: async () => null
    });

    await expect(
      ctx.__serviceWorkerTestHooks.handleMessage({
        type: 'IMPORT_CONTACT',
        enrich: true,
        profile: {
          firstName: 'Jane',
          lastName: 'Doe',
          company: 'Acme',
          linkedInUrl: 'https://www.linkedin.com/in/jane-doe'
        }
      })
    ).rejects.toThrow('Apollo API key is not configured');
  });

  it('logs when Apollo enrichment returns no data during import', async () => {
    const errorSpy = vi.fn();
    const ctx = loadScript('background/service-worker.js', {
      chrome: buildChromeStub({ apolloApiKey: 'key-123' }),
      importScripts: () => {},
      console: { ...console, error: errorSpy },
      findPersonByLinkedIn: async () => null,
      getPersonDetails: async () => ({}),
      getPersonByIdForEdit: async () => ({}),
      updatePersonFields: async () => ({}),
      findCompanyByLinkedIn: async () => null,
      findCompanyByName: async () => null,
      createCompany: async () => ({ id: 'c1' }),
      createPerson: async () => ({ id: 'p1' }),
      linkPersonToCompany: async () => {},
      enrichPerson: async () => null
    });

    await ctx.__serviceWorkerTestHooks.handleMessage({
      type: 'IMPORT_CONTACT',
      enrich: true,
      profile: {
        firstName: 'Jane',
        lastName: 'Doe',
        company: 'Acme',
        linkedInUrl: 'https://www.linkedin.com/in/jane-doe'
      }
    });

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Apollo enrichment returned no data'),
      'https://www.linkedin.com/in/jane-doe'
    );
  });

  it('logs when Apollo enrichment returns no data during update draft', async () => {
    const errorSpy = vi.fn();
    const ctx = loadScript('background/service-worker.js', {
      chrome: buildChromeStub({ apolloApiKey: 'key-123' }),
      importScripts: () => {},
      console: { ...console, error: errorSpy },
      findPersonByLinkedIn: async () => null,
      getPersonDetails: async () => ({}),
      getPersonByIdForEdit: async () => ({
        firstName: 'Jane',
        lastName: 'Doe',
        company: 'Acme',
        linkedInUrl: 'https://www.linkedin.com/in/jane-doe'
      }),
      updatePersonFields: async () => ({}),
      findCompanyByLinkedIn: async () => null,
      findCompanyByName: async () => null,
      createCompany: async () => ({ id: 'c1' }),
      createPerson: async () => ({ id: 'p1' }),
      linkPersonToCompany: async () => {},
      enrichPerson: async () => null
    });

    await ctx.__serviceWorkerTestHooks.handleMessage({
      type: 'BUILD_UPDATE_DRAFT',
      personId: 'p1',
      profile: {
        firstName: 'Jane',
        lastName: 'Doe',
        company: 'Acme',
        linkedInUrl: 'https://www.linkedin.com/in/jane-doe'
      },
      enrich: true
    });

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Apollo enrichment returned no data'),
      'https://www.linkedin.com/in/jane-doe'
    );
  });

  it('does not log when Apollo enrichment succeeds during import', async () => {
    const errorSpy = vi.fn();
    const ctx = loadScript('background/service-worker.js', {
      chrome: buildChromeStub({ apolloApiKey: 'key-123' }),
      importScripts: () => {},
      console: { ...console, error: errorSpy },
      findPersonByLinkedIn: async () => null,
      getPersonDetails: async () => ({}),
      getPersonByIdForEdit: async () => ({}),
      updatePersonFields: async () => ({}),
      findCompanyByLinkedIn: async () => null,
      findCompanyByName: async () => null,
      createCompany: async () => ({ id: 'c1' }),
      createPerson: async () => ({ id: 'p1' }),
      linkPersonToCompany: async () => {},
      enrichPerson: async () => ({ email: 'jane@acme.com', phone: null })
    });

    await ctx.__serviceWorkerTestHooks.handleMessage({
      type: 'IMPORT_CONTACT',
      enrich: true,
      profile: {
        firstName: 'Jane',
        lastName: 'Doe',
        company: 'Acme',
        linkedInUrl: 'https://www.linkedin.com/in/jane-doe'
      }
    });

    expect(errorSpy).not.toHaveBeenCalled();
  });
});
