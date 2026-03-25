/** @vitest-environment jsdom */
import { describe, it, expect, beforeEach } from 'vitest';
import { loadScript } from './helpers/load-script.js';

function setupDom() {
  document.body.innerHTML = `
    <div id="alertContainer"></div>
    <div id="updateAlertContainer"></div>
    <button id="settingsBtn"></button>
    <button id="openSettingsBtn"></button>
    <button id="enrichImportBtn"></button>
    <button id="importOnlyBtn"></button>
  `;
}

function buildChromeStub() {
  return {
    runtime: {
      onMessage: {
        addListener: () => {}
      },
      sendMessage: () => {},
      lastError: null
    },
    tabs: {
      query: (_query, cb) => cb([{ id: 1 }]),
      sendMessage: (_tabId, _msg, cb) => cb({ profile: null })
    }
  };
}

describe('sidebar helpers', () => {
  beforeEach(() => {
    setupDom();
  });

  it('exposes sidebar test hooks', () => {
    const ctx = loadScript('sidebar/sidebar.js', {
      document,
      chrome: buildChromeStub()
    });

    expect(ctx.__sidebarTestHooks).toBeDefined();
  });

  it('escapes HTML in profile values', () => {
    const ctx = loadScript('sidebar/sidebar.js', {
      document,
      chrome: buildChromeStub()
    });

    expect(ctx.__sidebarTestHooks.escHtml('<script>alert(1)</script>')).toBe(
      '&lt;script&gt;alert(1)&lt;/script&gt;'
    );
  });

  it('detects changed linkedin URLs regardless of trailing slash', () => {
    const ctx = loadScript('sidebar/sidebar.js', {
      document,
      chrome: buildChromeStub()
    });

    const changes = ctx.__sidebarTestHooks.getChangedFields(
      { linkedInUrl: 'https://www.linkedin.com/in/jane-doe' },
      { linkedInUrl: 'https://www.linkedin.com/in/jane-doe/' }
    );

    expect(changes).toEqual([]);
  });

  it('includes referrer policy on profile photo images for LinkedIn CDN compatibility', () => {
    const ctx = loadScript('sidebar/sidebar.js', {
      document,
      chrome: buildChromeStub()
    });

    const html = ctx.__sidebarTestHooks.buildProfilePhotoMarkup(
      'https://media.licdn.com/dms/image/profile-123.jpg'
    );
    expect(html).toContain('referrerpolicy="no-referrer"');
    expect(html).toContain('class="profile-photo"');
  });

  it('uses placeholder markup when there is no profile photo URL', () => {
    const ctx = loadScript('sidebar/sidebar.js', {
      document,
      chrome: buildChromeStub()
    });

    const html = ctx.__sidebarTestHooks.buildProfilePhotoMarkup('');
    expect(html).toContain('profile-photo-placeholder');
  });

  it('resetNewLeadImportButtons restores Enrich + Import after a loading label', () => {
    const enrichBtn = document.getElementById('enrichImportBtn');
    const importBtn = document.getElementById('importOnlyBtn');
    enrichBtn.disabled = true;
    importBtn.disabled = true;
    enrichBtn.textContent = 'Enriching...';

    const ctx = loadScript('sidebar/sidebar.js', {
      document,
      chrome: buildChromeStub()
    });

    ctx.__sidebarTestHooks.resetNewLeadImportButtons();

    expect(enrichBtn.disabled).toBe(false);
    expect(importBtn.disabled).toBe(false);
    expect(enrichBtn.textContent).toContain('Enrich + Import');
    expect(enrichBtn.querySelector('svg')).toBeTruthy();
  });
});
