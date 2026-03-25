/** @vitest-environment jsdom */
import { describe, it, expect, beforeEach } from 'vitest';
import { loadScript } from './helpers/load-script.js';

function setupDom() {
  document.body.innerHTML = `
    <input id="crmBaseUrl" />
    <input id="twentyApiKey" />
    <input id="apolloApiKey" />
    <button id="saveBtn"></button>
    <span id="saveStatus"></span>
    <span id="crmDot"></span>
    <span id="crmStatusText"></span>
  `;
}

function buildChromeStub() {
  return {
    storage: {
      sync: {
        get: (_keys, cb) => cb({}),
        set: (_values, cb) => cb()
      }
    },
    permissions: {
      contains: async () => true,
      request: async () => true
    }
  };
}

describe('popup helpers', () => {
  beforeEach(() => {
    setupDom();
  });

  it('exposes popup test hooks', () => {
    const ctx = loadScript('popup/popup.js', {
      document,
      chrome: buildChromeStub()
    });

    expect(ctx.__popupTestHooks).toBeDefined();
  });

  it('normalizes valid base URL values', () => {
    const ctx = loadScript('popup/popup.js', {
      document,
      chrome: buildChromeStub()
    });

    const normalized = ctx.__popupTestHooks.normalizeBaseUrl('https://example.com/path/');
    expect(normalized).toBe('https://example.com/path');
  });

  it('rejects invalid base URL values', () => {
    const ctx = loadScript('popup/popup.js', {
      document,
      chrome: buildChromeStub()
    });

    expect(ctx.__popupTestHooks.normalizeBaseUrl('not-a-url')).toBe('');
  });

  it('builds host permission pattern from base URL', () => {
    const ctx = loadScript('popup/popup.js', {
      document,
      chrome: buildChromeStub()
    });

    expect(ctx.__popupTestHooks.toHostPermissionPattern('https://acme.example/path')).toBe(
      'https://acme.example/*'
    );
  });
});
