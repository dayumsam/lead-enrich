// Sidebar state machine

let currentProfile = null;
let crmBaseUrl = '';
let currentPersonId = null;
let updateDraft = null;
const selectedUpdateFields = new Set();
const EDIT_FIELD_KEYS = ['firstName', 'lastName', 'title', 'company', 'linkedInUrl', 'email', 'phone'];
const EDIT_FIELD_LABELS = {
  firstName: 'First Name',
  lastName: 'Last Name',
  title: 'Title',
  company: 'Company',
  linkedInUrl: 'LinkedIn URL',
  email: 'Email',
  phone: 'Phone'
};
const ENRICH_IMPORT_BTN_HTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg> Enrich + Import <span class="enrich-badge">Apollo</span>';

// ── State management ──────────────────────────────────────────────────────────

function showState(id) {
  document.querySelectorAll('.state').forEach(el => el.classList.remove('active'));
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
}

function resetNewLeadImportButtons() {
  const enrichBtn = document.getElementById('enrichImportBtn');
  const importBtn = document.getElementById('importOnlyBtn');
  if (enrichBtn) {
    enrichBtn.disabled = false;
    enrichBtn.innerHTML = ENRICH_IMPORT_BTN_HTML;
  }
  if (importBtn) importBtn.disabled = false;
}

// ── Message bridge (from content script via chrome.runtime) ──────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'PROFILE_UPDATE') {
    // Only update if message came from the currently active tab
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      if (!tab || tab.id === sender.tab?.id) {
        currentProfile = message.profile;
        onProfileChanged();
      }
    });
    sendResponse({});
  }
});

// On side panel open, request profile from active tab's content script
document.addEventListener('DOMContentLoaded', () => {
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (!tab?.id) return;
    chrome.tabs.sendMessage(tab.id, { type: 'REQUEST_PROFILE' }, (response) => {
      if (chrome.runtime.lastError) return; // content script not injected yet
      if (response?.profile) {
        currentProfile = response.profile;
        onProfileChanged();
      }
    });
  });
});

// ── Main flow ─────────────────────────────────────────────────────────────────

async function onProfileChanged() {
  if (!currentProfile) return;

  showState('stateLoading');

  // Check API key
  const settings = await sendToBackground({ type: 'GET_SETTINGS' });
  crmBaseUrl = (settings.crmBaseUrl || '').replace(/\/$/, '');

  if (!settings.twentyApiKey) {
    showState('stateNoConfig');
    return;
  }

  try {
    const result = await sendToBackground({
      type: 'CHECK_CONTACT',
      linkedInUrl: currentProfile.linkedInUrl
    });

    if (result.error) throw new Error(result.error);

    if (result.exists) {
      renderExistingLead(result);
    } else {
      renderNewLead();
    }
  } catch (err) {
    showError(err.message);
  }
}

// ── Render: new lead ──────────────────────────────────────────────────────────

function renderNewLead() {
  currentPersonId = null;
  updateDraft = null;
  selectedUpdateFields.clear();
  resetNewLeadImportButtons();
  renderProfileCard('profileCardNew', currentProfile);
  clearAlert();
  showState('stateNew');
}

// ── Render: existing lead ─────────────────────────────────────────────────────

function renderExistingLead({ person, opportunities, tasks, notes }) {
  currentPersonId = person?.id || null;
  clearUpdateAlert();
  renderProfileCard('profileCardExists', currentProfile);

  // CRM link
  const crmLink = document.getElementById('crmLink');
  crmLink.href = `${crmBaseUrl}/objects/people/${person.id}`;

  // Pipeline stage
  const stageSection = document.getElementById('stageSection');
  if (opportunities?.length > 0) {
    const opp = opportunities[0];
    const stage = opp.stage || opp.pipelineStage?.name || opp.status || 'Unknown';
    document.getElementById('stageContent').innerHTML = `
      <div class="stage-pill">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="6"/></svg>
        ${escHtml(stage)}
      </div>
      ${opp.name ? `<div style="font-size:11.5px;color:#888;margin-top:5px">${escHtml(opp.name)}</div>` : ''}
    `;
    stageSection.style.display = 'block';
  } else {
    stageSection.style.display = 'none';
  }

  // Last note
  const noteSection = document.getElementById('noteSection');
  if (notes?.length > 0) {
    const note = notes[0];
    const body =
      note.body || note.bodyV2?.markdown || note.content || '';
    const time = note.createdAt ? relativeTime(note.createdAt) : '';
    document.getElementById('noteContent').innerHTML = `
      <div class="note-text">${escHtml(truncate(body, 120))}</div>
      ${time ? `<div class="note-meta">${time}</div>` : ''}
    `;
    noteSection.style.display = 'block';
  } else {
    noteSection.style.display = 'none';
  }

  // Tasks
  const tasksContent = document.getElementById('tasksContent');
  if (tasks?.length > 0) {
    tasksContent.innerHTML = tasks.map(task => {
      const due = task.dueAt ? new Date(task.dueAt) : null;
      const isOverdue = due && due < new Date();
      const dueStr = due ? formatDate(due) : '';
      return `
        <div class="task-item">
          <div class="task-check"></div>
          <div>
            <div>${escHtml(task.title || task.name || 'Task')}</div>
            ${dueStr ? `<div class="task-due ${isOverdue ? 'overdue' : ''}">Due ${dueStr}</div>` : ''}
          </div>
        </div>
      `;
    }).join('');
  } else {
    tasksContent.innerHTML = '<span class="empty-tasks">No open tasks</span>';
  }

  showState('stateExists');
  if (currentPersonId) {
    loadUpdateDraft(false);
  }
}

// ── Render: profile card ──────────────────────────────────────────────────────

function buildProfilePhotoMarkup(photoUrl) {
  if (!photoUrl) {
    return `<div class="profile-photo-placeholder">👤</div>`;
  }
  return `<img class="profile-photo" src="${escHtml(photoUrl)}" alt="" referrerpolicy="no-referrer" loading="eager" />`;
}

function attachProfilePhotoFallback(container, photoUrl) {
  const img = container.querySelector('img.profile-photo');
  if (!img || !photoUrl) return;

  const onError = () => {
    sendToBackground({ type: 'RESOLVE_PROFILE_PHOTO', url: photoUrl }).then((result) => {
      if (result?.dataUrl && img.isConnected) {
        img.src = result.dataUrl;
      }
    });
  };

  img.addEventListener('error', onError, { once: true });
}

function renderProfileCard(containerId, profile) {
  const container = document.getElementById(containerId);
  const photoHtml = buildProfilePhotoMarkup(profile.photoUrl);

  const meta = [profile.title, profile.company].filter(Boolean).join(' · ');

  container.innerHTML = `
    ${photoHtml}
    <div class="profile-info">
      <div class="profile-name">${escHtml(profile.fullName || `${profile.firstName} ${profile.lastName}`)}</div>
      ${meta ? `<div class="profile-meta">${escHtml(meta)}</div>` : ''}
    </div>
  `;

  if (profile.photoUrl) {
    attachProfilePhotoFallback(container, profile.photoUrl);
  }
}

// ── Import actions ────────────────────────────────────────────────────────────

document.getElementById('enrichImportBtn')?.addEventListener('click', () => doImport(true));
document.getElementById('importOnlyBtn')?.addEventListener('click', () => doImport(false));
document.getElementById('enrichDraftBtn')?.addEventListener('click', () => loadUpdateDraft(true));
document.getElementById('toggleDiffBtn')?.addEventListener('click', () => toggleDiffPanel());
document.getElementById('smartUpdateBtn')?.addEventListener('click', () => doSmartUpdate());
for (const fieldId of ['updateFirstName', 'updateLastName', 'updateTitle', 'updateCompany', 'updateLinkedInUrl', 'updateEmail', 'updatePhone']) {
  document.getElementById(fieldId)?.addEventListener('input', () => {
    if (!updateDraft) return;
    renderDiffsFromEditor();
  });
}

async function doImport(enrich) {
  if (!currentProfile) return;

  const linkedInUrlAtStart = currentProfile.linkedInUrl;

  const enrichBtn = document.getElementById('enrichImportBtn');
  const importBtn = document.getElementById('importOnlyBtn');
  enrichBtn.disabled = true;
  importBtn.disabled = true;
  enrichBtn.textContent = enrich ? 'Enriching...' : 'Importing...';

  clearAlert();

  try {
    const result = await sendToBackground({
      type: 'IMPORT_CONTACT',
      profile: currentProfile,
      enrich
    });

    if (currentProfile.linkedInUrl !== linkedInUrlAtStart) return;

    if (result.error) throw new Error(result.error);

    if (result.duplicate) {
      showAlert('warning', `Already in CRM. <a href="${crmBaseUrl}/objects/people/${result.person.id}" target="_blank" style="color:inherit;font-weight:600">Open record →</a>`);
      enrichBtn.disabled = false;
      importBtn.disabled = false;
      enrichBtn.innerHTML = ENRICH_IMPORT_BTN_HTML;
      return;
    }

    // Success — switch to existing lead view
    if (result.success && result.person) {
      const details = await sendToBackground({ type: 'GET_CRM_DETAILS', personId: result.person.id });
      if (currentProfile.linkedInUrl !== linkedInUrlAtStart) return;
      renderExistingLead({ person: result.person, ...details });
    }
  } catch (err) {
    if (currentProfile.linkedInUrl !== linkedInUrlAtStart) return;
    showAlert('error', err.message);
    enrichBtn.disabled = false;
    importBtn.disabled = false;
    enrichBtn.innerHTML = ENRICH_IMPORT_BTN_HTML;
  }
}

async function loadUpdateDraft(enrich) {
  if (!currentPersonId) return;

  setUpdateStatus(enrich ? 'Enriching and building draft...' : 'Building update draft...');
  setUpdateButtonsDisabled(true);
  clearUpdateAlert();

  try {
    const result = await sendToBackground({
      type: 'BUILD_UPDATE_DRAFT',
      personId: currentPersonId,
      profile: currentProfile,
      enrich: Boolean(enrich)
    });

    if (result?.error) throw new Error(result.error);
    if (!result?.current || !result?.proposed) throw new Error('Could not build update draft');

    updateDraft = result;
    applyEditorValues(result.proposed);
    syncSelectedFieldsFromChanges(result.changedFields || []);
    renderDiffsFromEditor();

    const changedCount = (result.changedFields || []).length;
    if (changedCount === 0) {
      setUpdateStatus('No differences found between CRM and LinkedIn/Apollo.');
    } else {
      const enrichTag = result.enriched ? ' (Apollo enriched)' : '';
      setUpdateStatus(`${changedCount} suggested field update${changedCount === 1 ? '' : 's'} ready${enrichTag}.`);
    }
  } catch (err) {
    showUpdateAlert('error', escHtml(err.message || 'Failed to build update draft'));
    setUpdateStatus('Could not build update draft.');
  } finally {
    setUpdateButtonsDisabled(false);
  }
}

function toggleDiffPanel() {
  const container = document.getElementById('diffContainer');
  const btn = document.getElementById('toggleDiffBtn');
  if (!container || !btn) return;

  const isHidden = container.style.display === 'none' || !container.style.display;
  container.style.display = isHidden ? 'block' : 'none';
  btn.textContent = isHidden ? 'Hide Diffs' : 'Show Diffs';
}

function applyEditorValues(values) {
  document.getElementById('updateFirstName').value = values.firstName || '';
  document.getElementById('updateLastName').value = values.lastName || '';
  document.getElementById('updateTitle').value = values.title || '';
  document.getElementById('updateCompany').value = values.company || '';
  document.getElementById('updateLinkedInUrl').value = values.linkedInUrl || '';
  document.getElementById('updateEmail').value = values.email || '';
  document.getElementById('updatePhone').value = values.phone || '';
}

function readEditorValues() {
  return {
    firstName: (document.getElementById('updateFirstName').value || '').trim(),
    lastName: (document.getElementById('updateLastName').value || '').trim(),
    title: (document.getElementById('updateTitle').value || '').trim(),
    company: (document.getElementById('updateCompany').value || '').trim(),
    linkedInUrl: (document.getElementById('updateLinkedInUrl').value || '').trim(),
    email: (document.getElementById('updateEmail').value || '').trim(),
    phone: (document.getElementById('updatePhone').value || '').trim()
  };
}

function syncSelectedFieldsFromChanges(changedFields) {
  selectedUpdateFields.clear();
  for (const field of changedFields) {
    if (field?.key) selectedUpdateFields.add(field.key);
  }
}

function renderDiffsFromEditor() {
  if (!updateDraft?.current) return;

  const current = updateDraft.current;
  const proposed = readEditorValues();
  const changedFields = getChangedFields(current, proposed);
  const container = document.getElementById('diffContainer');
  if (!container) return;

  // Keep field selection aligned with currently changed fields.
  const changedKeys = new Set(changedFields.map((field) => field.key));
  for (const key of Array.from(selectedUpdateFields)) {
    if (!changedKeys.has(key)) selectedUpdateFields.delete(key);
  }
  for (const field of changedFields) {
    if (!selectedUpdateFields.has(field.key)) {
      selectedUpdateFields.add(field.key);
    }
  }

  if (changedFields.length === 0) {
    container.innerHTML = '<div class="diff-empty">No changed fields to review.</div>';
    return;
  }

  container.innerHTML = changedFields.map((field) => `
    <label class="diff-row">
      <input
        class="diff-check"
        type="checkbox"
        data-field-key="${field.key}"
        ${selectedUpdateFields.has(field.key) ? 'checked' : ''}
      />
      <div>
        <div class="diff-label">${escHtml(EDIT_FIELD_LABELS[field.key] || field.key)}</div>
        <div class="diff-values">
          <span>${escHtml(field.current || '—')}</span>
          <span class="diff-arrow">→</span>
          <span>${escHtml(field.proposed || '—')}</span>
        </div>
      </div>
    </label>
  `).join('');

  container.querySelectorAll('input[type="checkbox"][data-field-key]').forEach((el) => {
    el.addEventListener('change', () => {
      const key = el.getAttribute('data-field-key');
      if (!key) return;
      if (el.checked) selectedUpdateFields.add(key);
      else selectedUpdateFields.delete(key);
    });
  });
}

function getChangedFields(current, proposed) {
  const changed = [];
  for (const key of EDIT_FIELD_KEYS) {
    const currentVal = normalizeFieldValue(current[key], key);
    const proposedVal = normalizeFieldValue(proposed[key], key);
    if (currentVal !== proposedVal) {
      changed.push({
        key,
        current: current[key] || '',
        proposed: proposed[key] || ''
      });
    }
  }
  return changed;
}

function normalizeFieldValue(value, key) {
  const v = (value || '').trim();
  if (key === 'linkedInUrl') {
    return v.toLowerCase().replace(/\/$/, '');
  }
  return v;
}

async function doSmartUpdate() {
  if (!currentPersonId || !updateDraft?.current) return;

  clearUpdateAlert();
  setUpdateButtonsDisabled(true);
  setUpdateStatus('Applying smart update...');

  try {
    const current = updateDraft.current;
    const proposed = readEditorValues();
    const changed = getChangedFields(current, proposed);
    const patch = {};
    for (const field of changed) {
      if (!selectedUpdateFields.has(field.key)) continue;
      patch[field.key] = proposed[field.key];
    }

    if (Object.keys(patch).length === 0) {
      setUpdateStatus('Nothing selected to update.');
      showUpdateAlert('warning', 'Select at least one changed field to update.');
      setUpdateButtonsDisabled(false);
      return;
    }

    const result = await sendToBackground({
      type: 'SMART_UPDATE_CONTACT',
      personId: currentPersonId,
      fields: patch,
      companyLinkedInUrl: currentProfile?.companyLinkedInUrl || '',
      profilePhotoUrl: currentProfile?.photoUrl || ''
    });
    if (result?.error) throw new Error(result.error);

    const check = await sendToBackground({
      type: 'CHECK_CONTACT',
      linkedInUrl: currentProfile.linkedInUrl
    });
    if (check?.error) throw new Error(check.error);
    if (check?.exists) {
      renderExistingLead(check);
    }

    const updatedCount = result.updatedFields?.length || 0;
    const message = result.companyWarning
      ? `Updated ${updatedCount} field${updatedCount === 1 ? '' : 's'}. Company could not be linked.`
      : `Updated ${updatedCount} field${updatedCount === 1 ? '' : 's'} successfully.`;
    showUpdateAlert(result.companyWarning ? 'warning' : 'success', escHtml(message));
    setUpdateStatus('Smart update complete.');
  } catch (err) {
    showUpdateAlert('error', escHtml(err.message || 'Smart update failed'));
    setUpdateStatus('Smart update failed.');
  } finally {
    setUpdateButtonsDisabled(false);
  }
}

function setUpdateStatus(text) {
  const status = document.getElementById('updateStatus');
  if (status) status.textContent = text;
}

function setUpdateButtonsDisabled(disabled) {
  const ids = ['enrichDraftBtn', 'toggleDiffBtn', 'smartUpdateBtn'];
  for (const id of ids) {
    const btn = document.getElementById(id);
    if (btn) btn.disabled = disabled;
  }
}

function showUpdateAlert(type, html) {
  const container = document.getElementById('updateAlertContainer');
  if (!container) return;
  container.innerHTML = `<div class="alert alert-${type}">${html}</div>`;
}

function clearUpdateAlert() {
  const container = document.getElementById('updateAlertContainer');
  if (container) container.innerHTML = '';
}

// ── Settings buttons ──────────────────────────────────────────────────────────

document.getElementById('settingsBtn')?.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'OPEN_SETTINGS' });
});

document.getElementById('openSettingsBtn')?.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'OPEN_SETTINGS' });
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function sendToBackground(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, resolve);
  });
}

function showError(msg) {
  document.getElementById('errorMsg').textContent = msg;
  showState('stateError');
}

function showAlert(type, html) {
  const container = document.getElementById('alertContainer');
  if (!container) return;
  container.innerHTML = `<div class="alert alert-${type}">${html}</div>`;
}

function clearAlert() {
  const container = document.getElementById('alertContainer');
  if (container) container.innerHTML = '';
}

function escHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncate(str, max) {
  if (!str) return '';
  return str.length > max ? str.slice(0, max) + '…' : str;
}

function relativeTime(isoStr) {
  const diff = Date.now() - new Date(isoStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function formatDate(date) {
  const today = new Date();
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

if (typeof globalThis !== 'undefined') {
  globalThis.__sidebarTestHooks = {
    escHtml,
    truncate,
    normalizeFieldValue,
    getChangedFields,
    resetNewLeadImportButtons,
    buildProfilePhotoMarkup
  };
}
