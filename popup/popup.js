// Settings popup — save/load from chrome.storage.sync

const fields = {
  crmBaseUrl: document.getElementById('crmBaseUrl'),
  twentyApiKey: document.getElementById('twentyApiKey'),
  apolloApiKey: document.getElementById('apolloApiKey')
};

const saveBtn = document.getElementById('saveBtn');
const saveStatus = document.getElementById('saveStatus');
const crmDot = document.getElementById('crmDot');
const crmStatusText = document.getElementById('crmStatusText');
const DEFAULT_CRM_BASE_URL = '';

function normalizeBaseUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (!/^https?:$/.test(parsed.protocol)) return '';
    return `${parsed.origin}${parsed.pathname}`.replace(/\/$/, '');
  } catch {
    return '';
  }
}

function toHostPermissionPattern(baseUrl) {
  try {
    const parsed = new URL(baseUrl);
    return `${parsed.origin}/*`;
  } catch {
    return '';
  }
}

async function ensureCrmPermission(baseUrl) {
  const originPattern = toHostPermissionPattern(baseUrl);
  if (!originPattern) return false;

  const hasPermission = await chrome.permissions.contains({ origins: [originPattern] });
  if (hasPermission) return true;
  return chrome.permissions.request({ origins: [originPattern] });
}

// ── Load saved settings ───────────────────────────────────────────────────────

chrome.storage.sync.get(['crmBaseUrl', 'twentyApiKey', 'apolloApiKey'], (result) => {
  fields.crmBaseUrl.value = result.crmBaseUrl || DEFAULT_CRM_BASE_URL;
  fields.twentyApiKey.value = result.twentyApiKey || '';
  fields.apolloApiKey.value = result.apolloApiKey || '';

  if (result.twentyApiKey && result.crmBaseUrl) testConnection(result.crmBaseUrl, result.twentyApiKey);
});

// ── Save ──────────────────────────────────────────────────────────────────────

saveBtn.addEventListener('click', async () => {
  const normalizedBaseUrl = normalizeBaseUrl(fields.crmBaseUrl.value);
  if (!normalizedBaseUrl) {
    crmDot.className = 'status-dot err';
    crmStatusText.textContent = 'Enter a valid CRM URL (https://...)';
    return;
  }

  const permissionGranted = await ensureCrmPermission(normalizedBaseUrl);
  if (!permissionGranted) {
    crmDot.className = 'status-dot err';
    crmStatusText.textContent = 'CRM site permission is required';
    return;
  }

  const values = {
    crmBaseUrl: normalizedBaseUrl,
    twentyApiKey: fields.twentyApiKey.value.trim(),
    apolloApiKey: fields.apolloApiKey.value.trim()
  };

  chrome.storage.sync.set(values, () => {
    saveStatus.classList.add('visible');
    setTimeout(() => saveStatus.classList.remove('visible'), 2000);

    if (values.twentyApiKey) {
      testConnection(values.crmBaseUrl, values.twentyApiKey);
    }
  });
});

// ── Test CRM connection ───────────────────────────────────────────────────────

async function testConnection(baseUrl, apiKey) {
  crmStatusText.textContent = 'Connecting...';
  crmDot.className = 'status-dot checking';

  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
  if (!normalizedBaseUrl) {
    crmDot.className = 'status-dot err';
    crmStatusText.textContent = 'Missing CRM URL';
    return;
  }

  try {
    const url = `${normalizedBaseUrl}/rest/people?limit=1`;
    const res = await fetch(url, {
      headers: { 'Authorization': `Bearer ${apiKey}` }
    });

    if (res.ok) {
      crmDot.className = 'status-dot ok';
      crmStatusText.textContent = 'Connected to Twenty CRM';
    } else {
      crmDot.className = 'status-dot err';
      crmStatusText.textContent = `Error ${res.status} — check your API key`;
    }
  } catch {
    crmDot.className = 'status-dot err';
    crmStatusText.textContent = 'Could not reach CRM';
  }
}

if (typeof globalThis !== 'undefined') {
  globalThis.__popupTestHooks = {
    normalizeBaseUrl,
    toHostPermissionPattern,
    ensureCrmPermission
  };
}
