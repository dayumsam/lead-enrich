// Service worker — handles API calls and side panel lifecycle

try {
  importScripts('../utils/apollo-config.local.js');
} catch {
  // Optional local Apollo key; see utils/apollo-config.local.example.js
}
importScripts('../utils/twenty-api.js', '../utils/apollo-api.js');
const tabPanelToggleState = new Map();

// ── Side panel setup ──────────────────────────────────────────────────────────

// Open side panel when extension icon is clicked on any tab
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

// Enable side panel only on LinkedIn profile/company pages
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete' || !tab.url) return;

  const isLinkedIn = /linkedin\.com\/(in|company)\//.test(tab.url);
  tabPanelToggleState.set(tabId, isLinkedIn);
  chrome.sidePanel.setOptions({
    tabId,
    path: 'sidebar/sidebar.html',
    enabled: isLinkedIn
  }).catch(() => {});
});

chrome.tabs.onRemoved.addListener((tabId) => {
  tabPanelToggleState.delete(tabId);
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-side-panel') return;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url) return;

  const isLinkedIn = /linkedin\.com\/(in|company)\//.test(tab.url);
  if (!isLinkedIn) return;

  const currentlyEnabled = tabPanelToggleState.has(tab.id) ? tabPanelToggleState.get(tab.id) : true;
  const nextEnabled = !currentlyEnabled;
  tabPanelToggleState.set(tab.id, nextEnabled);

  await chrome.sidePanel.setOptions({
    tabId: tab.id,
    path: 'sidebar/sidebar.html',
    enabled: nextEnabled
  }).catch(() => {});

  if (nextEnabled) {
    await chrome.sidePanel.open({ tabId: tab.id }).catch(() => {});
  }
});

// ── Message handling ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Relay profile updates from content script → side panel
  // (side panel listens directly via chrome.runtime.onMessage)
  if (message.type === 'PROFILE_UPDATE') {
    // No action needed here — side panel receives this directly
    sendResponse({});
    return;
  }

  if (message.type === 'OPEN_SETTINGS') {
    chrome.runtime.openOptionsPage();
    sendResponse({});
    return;
  }

  handleMessage(message).then(sendResponse).catch((err) => {
    sendResponse({ error: err.message });
  });
  return true; // keep channel open for async response
});

async function handleMessage(message) {
  switch (message.type) {
    case 'CHECK_CONTACT':
      return checkContact(message.linkedInUrl);

    case 'GET_CRM_DETAILS':
      return getCRMDetails(message.personId);

    case 'IMPORT_CONTACT':
      return importContact(message.profile, message.enrich);

    case 'BUILD_UPDATE_DRAFT':
      return buildUpdateDraft(message.personId, message.profile, message.enrich);

    case 'SMART_UPDATE_CONTACT':
      return smartUpdateContact(message.personId, message.fields, message.companyLinkedInUrl, message.profilePhotoUrl);

    case 'GET_SETTINGS':
      return getStoredSettings();

    case 'RESOLVE_PROFILE_PHOTO':
      return resolveProfilePhoto(message.url);

    default:
      throw new Error(`Unknown message type: ${message.type}`);
  }
}

const MAX_PROFILE_PHOTO_BYTES = 2_500_000;

/**
 * LinkedIn CDN images often fail to load in extension pages (referrer / hotlink rules).
 * Fetch with a LinkedIn Referer and return a data URL for the side panel img.
 */
async function resolveProfilePhoto(rawUrl) {
  const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!url || !/^https?:\/\//i.test(url)) {
    return { dataUrl: '' };
  }

  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit',
      headers: {
        Accept: 'image/*,*/*;q=0.8',
        Referer: 'https://www.linkedin.com/'
      }
    });

    if (!res.ok) return { dataUrl: '' };

    const blob = await res.blob();
    if (!blob || !blob.size || blob.size > MAX_PROFILE_PHOTO_BYTES) return { dataUrl: '' };

    const dataUrl = await blobToDataUrl(blob);
    return { dataUrl: dataUrl || '' };
  } catch {
    return { dataUrl: '' };
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('read failed'));
    reader.readAsDataURL(blob);
  });
}

async function checkContact(linkedInUrl) {
  const person = await findPersonByLinkedIn(linkedInUrl);
  if (!person) return { exists: false };

  const details = await getPersonDetails(person.id);
  return { exists: true, person, ...details };
}

async function getCRMDetails(personId) {
  return getPersonDetails(personId);
}

function companyNameFromLinkedInCompanyUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const match = url.match(/linkedin\.com\/company\/([^/?#]+)/i);
  if (!match) return '';
  const slug = decodeURIComponent(match[1] || '')
    .replace(/[-_]+/g, ' ')
    .trim();
  if (!slug) return '';
  return slug
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

async function importContact(profile, enrich) {
  const existing = await findPersonByLinkedIn(profile.linkedInUrl);
  if (existing) {
    return { duplicate: true, person: existing };
  }

  let enriched = {};
  if (enrich) {
    await ensureApolloKeyConfigured();
    const apolloData = await enrichPerson({
      firstName: profile.firstName,
      lastName: profile.lastName,
      companyName: profile.company,
      linkedInUrl: profile.linkedInUrl
    });
    if (apolloData) {
      enriched = apolloData;
    } else {
      console.error('[Import] Apollo enrichment returned no data for', profile.linkedInUrl);
    }
  }

  let companyId = null;
  if (profile.company || profile.companyLinkedInUrl) {
    let company = null;
    if (profile.companyLinkedInUrl) {
      company = await findCompanyByLinkedIn(profile.companyLinkedInUrl);
    }
    if (!company && profile.company) {
      company = await findCompanyByName(profile.company);
    }
    if (!company) {
      const companyName = profile.company || companyNameFromLinkedInCompanyUrl(profile.companyLinkedInUrl);
      if (companyName) {
        company = await createCompany(companyName, profile.companyLinkedInUrl || null);
      }
    }
    companyId = company?.id || null;
  }

  const person = await createPerson({
    ...profile,
    ...enriched,
    ...(companyId ? { companyId } : {})
  });

  // Ensure company link (some workspaces only persist via update)
  if (person?.id && companyId) {
    await linkPersonToCompany(person.id, companyId);
  }

  return { success: true, person, enriched };
}

async function buildUpdateDraft(personId, profile, enrich) {
  const current = await getPersonByIdForEdit(personId);

  let apolloData = null;
  if (enrich) {
    await ensureApolloKeyConfigured();
    apolloData = await enrichPerson({
      firstName: profile?.firstName || current.firstName,
      lastName: profile?.lastName || current.lastName,
      companyName: profile?.company || current.company,
      linkedInUrl: profile?.linkedInUrl || current.linkedInUrl
    });
    if (!apolloData) {
      console.error('[UpdateDraft] Apollo enrichment returned no data for', profile?.linkedInUrl || current.linkedInUrl);
    }
  }

  const proposed = {
    firstName: profile?.firstName || current.firstName || '',
    lastName: profile?.lastName || current.lastName || '',
    title: profile?.title || current.title || '',
    company: profile?.company || current.company || '',
    linkedInUrl: profile?.linkedInUrl || current.linkedInUrl || '',
    email: (apolloData?.email || current.email || '').trim(),
    phone: (apolloData?.phone || current.phone || '').trim()
  };

  return {
    current,
    proposed,
    changedFields: getChangedFields(current, proposed),
    enriched: Boolean(apolloData)
  };
}

async function smartUpdateContact(personId, fields, companyLinkedInUrl, profilePhotoUrl) {
  const current = await getPersonByIdForEdit(personId);
  const cleanedFields = sanitizeFields(fields || {});

  const personPatch = { ...cleanedFields };
  delete personPatch.company;
  const normalizedProfilePhotoUrl = typeof profilePhotoUrl === 'string' ? profilePhotoUrl.trim() : '';
  const currentAvatar = typeof current.avatarUrl === 'string' ? current.avatarUrl.trim() : '';
  if (!currentAvatar && normalizedProfilePhotoUrl) {
    personPatch.photoUrl = normalizedProfilePhotoUrl;
  }

  const updatedFields = [];
  if (Object.keys(personPatch).length > 0) {
    await updatePersonFields(personId, personPatch, current);
    updatedFields.push(...Object.keys(personPatch));
  }

  let companyWarning = false;
  if (Object.prototype.hasOwnProperty.call(cleanedFields, 'company')) {
    const changedCompany = !sameFieldValue(cleanedFields.company, current.company, 'company');
    if (changedCompany && cleanedFields.company) {
      try {
        const companyId = await resolveCompanyId(cleanedFields.company, companyLinkedInUrl);
        if (companyId && companyId !== current.companyId) {
          await linkPersonToCompany(personId, companyId);
          updatedFields.push('company');
        }
      } catch {
        companyWarning = true;
      }
    }
  }

  return { success: true, updatedFields, companyWarning };
}

async function resolveCompanyId(companyName, linkedInUrl) {
  let company = null;
  if (linkedInUrl) {
    company = await findCompanyByLinkedIn(linkedInUrl);
  }
  if (!company && companyName) {
    company = await findCompanyByName(companyName);
  }
  if (!company && companyName) {
    company = await createCompany(companyName, linkedInUrl || null);
  }
  return company?.id || null;
}

function sanitizeFields(fields) {
  const result = {};
  for (const [key, value] of Object.entries(fields)) {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (trimmed) {
      result[key] = trimmed;
    }
  }
  return result;
}

function getChangedFields(current, proposed) {
  const keys = ['firstName', 'lastName', 'title', 'company', 'linkedInUrl', 'email', 'phone'];
  const changed = [];
  for (const key of keys) {
    if (!sameFieldValue(current[key], proposed[key], key)) {
      changed.push({
        key,
        current: current[key] || '',
        proposed: proposed[key] || ''
      });
    }
  }
  return changed;
}

function sameFieldValue(a, b, key) {
  const left = normalizeForComparison(a, key);
  const right = normalizeForComparison(b, key);
  return left === right;
}

function normalizeForComparison(value, key) {
  const v = String(value || '').trim();
  if (key === 'linkedInUrl') return v.toLowerCase().replace(/\/$/, '');
  return v;
}

async function ensureApolloKeyConfigured() {
  const settings = await getStoredSettings();
  const hasStoredKey = Boolean(String(settings?.apolloApiKey || '').trim());
  const hasLocalKey = Boolean(
    typeof globalThis.__APOLLO_LOCAL_API_KEY__ === 'string' &&
      globalThis.__APOLLO_LOCAL_API_KEY__.trim()
  );
  if (!hasStoredKey && !hasLocalKey) {
    throw new Error('Apollo API key is not configured');
  }
}

async function getStoredSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(['twentyApiKey', 'apolloApiKey', 'crmBaseUrl'], resolve);
  });
}

if (typeof globalThis !== 'undefined') {
  globalThis.__serviceWorkerTestHooks = {
    handleMessage,
    companyNameFromLinkedInCompanyUrl,
    sanitizeFields,
    normalizeForComparison,
    resolveProfilePhoto
  };
}
