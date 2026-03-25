// Twenty CRM API client — REST for mutations, GraphQL for complex queries

async function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(['twentyApiKey', 'crmBaseUrl'], (result) => {
      resolve({
        apiKey: result.twentyApiKey || '',
        baseUrl: (result.crmBaseUrl || '').replace(/\/$/, '')
      });
    });
  });
}

function restHeaders(apiKey) {
  return {
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json'
  };
}

function extractLinkedInUsername(url) {
  const match = url.match(/linkedin\.com\/in\/([^/?#]+)/);
  return match ? match[1].toLowerCase() : null;
}

function extractLinkedInCompanySlug(url) {
  const match = url.match(/linkedin\.com\/company\/([^/?#]+)/i);
  return match ? decodeURIComponent(match[1]).toLowerCase() : null;
}

function normalizeCompanyName(name) {
  if (!name || typeof name !== 'string') return '';
  let s = name.trim().replace(/\s+/g, ' ');
  // Remove legal entity suffixes only when they are trailing.
  s = s.replace(/\s+\b(incorporated|inc|llc|ltd|limited|corp|corporation)\b\.?$/i, '');
  s = s.replace(/[.,]\s*$/, '');
  return s.trim();
}

/** Plain text for UI — Twenty replaced Note.body with bodyV2 (markdown / blocknote JSON). */
function plainTextFromBodyV2(bodyV2) {
  if (!bodyV2) return '';
  const md = bodyV2.markdown;
  if (typeof md === 'string' && md.trim()) return md;
  const bn = bodyV2.blocknote;
  if (!bn || typeof bn !== 'string') return '';
  try {
    const blocks = JSON.parse(bn);
    const parts = [];
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node.content)) {
        for (const c of node.content) {
          if (c?.type === 'text' && c.text) parts.push(c.text);
        }
      }
      if (Array.isArray(node.children)) {
        for (const ch of node.children) walk(ch);
      }
    };
    for (const b of blocks) walk(b);
    return parts.join(' ');
  } catch {
    return '';
  }
}

// ── GraphQL helper (used for queries that REST can't filter) ──────────────────

async function gql(query, variables = {}) {
  const { apiKey, baseUrl } = await getSettings();
  if (!baseUrl) throw new Error('No CRM URL configured');
  const res = await fetch(`${baseUrl}/graphql`, {
    method: 'POST',
    headers: restHeaders(apiKey),
    body: JSON.stringify({ query, variables })
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GraphQL request failed ${res.status}: ${text}`);
  }
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(json.errors[0].message);
  }
  return json.data;
}

// ── Find person by LinkedIn URL (GraphQL — REST can't filter composite fields) ─

async function findPersonByLinkedIn(linkedInUrl) {
  const { apiKey } = await getSettings();
  if (!apiKey) throw new Error('No Twenty API key configured');

  const username = extractLinkedInUsername(linkedInUrl);
  if (!username) throw new Error('Could not extract LinkedIn username');

  const data = await gql(`
    query FindPersonByLinkedIn($url: String!) {
      people(filter: { linkedinLink: { primaryLinkUrl: { like: $url } } }) {
        edges {
          node {
            id
            name { firstName lastName }
            jobTitle
            linkedinLink { primaryLinkUrl primaryLinkLabel }
            emails { primaryEmail }
          }
        }
      }
    }
  `, { url: `%${username}%` });

  const edges = data?.people?.edges || [];
  return edges.length > 0 ? edges[0].node : null;
}

async function findCompanyByLinkedIn(linkedInUrl) {
  const { apiKey } = await getSettings();
  if (!apiKey) throw new Error('No Twenty API key configured');

  const slug = extractLinkedInCompanySlug(linkedInUrl);
  if (!slug) return null;

  const data = await gql(`
    query FindCompanyByLinkedIn($url: String!) {
      companies(filter: { linkedinLink: { primaryLinkUrl: { like: $url } } }) {
        edges {
          node {
            id
            name
            linkedinLink { primaryLinkUrl primaryLinkLabel }
          }
        }
      }
    }
  `, { url: `%/company/${slug}%` });

  const edges = data?.companies?.edges || [];
  return edges.length > 0 ? edges[0].node : null;
}

// ── Find company by name (REST) ───────────────────────────────────────────────

async function findCompanyByName(name) {
  const { apiKey, baseUrl } = await getSettings();
  const tried = new Set();
  const candidates = [name, normalizeCompanyName(name)].filter(Boolean);

  for (const candidate of candidates) {
    if (tried.has(candidate)) continue;
    tried.add(candidate);

    const res = await fetch(
      `${baseUrl}/rest/companies?filter=name[eq]:${encodeURIComponent(candidate)}`,
      { headers: restHeaders(apiKey) }
    );
    if (!res.ok) continue;

    const data = await res.json();
    const payload = data?.data;
    // Current API: { data: { companies: [...] } }; older: { data: [...] }
    const companies = Array.isArray(payload?.companies)
      ? payload.companies
      : Array.isArray(payload)
        ? payload
        : [];
    if (companies.length > 0) return companies[0];
  }

  return null;
}

// ── Create company (GraphQL mutation) ────────────────────────────────────────

async function createCompany(name, linkedInUrl) {
  const data = await gql(`
    mutation CreateCompany($name: String!, $url: String) {
      createCompany(data: {
        name: $name
        linkedinLink: { primaryLinkUrl: $url, primaryLinkLabel: "LinkedIn" }
      }) {
        id
        name
      }
    }
  `, { name, url: linkedInUrl || '' });

  if (!data?.createCompany?.id) throw new Error('Company creation returned no id');
  return data.createCompany;
}

// ── Create person (GraphQL mutation) ─────────────────────────────────────────

async function createPerson(personData) {
  // Build input object directly — avoids conditional variable declaration issues
  const input = {
    name: { firstName: personData.firstName || '', lastName: personData.lastName || '' },
    jobTitle: personData.title || '',
    city: personData.location || '',
    linkedinLink: { primaryLinkUrl: personData.linkedInUrl || '', primaryLinkLabel: 'LinkedIn' }
  };
  if (personData.photoUrl) input.avatarUrl = personData.photoUrl;
  if (personData.email) input.emails = { primaryEmail: personData.email };
  if (personData.phone) input.phones = { primaryPhoneNumber: personData.phone, primaryPhoneCountryCode: '+1' };
  if (personData.companyId) input.companyId = personData.companyId;

  const data = await gql(`
    mutation CreatePerson($input: PersonCreateInput!) {
      createPerson(data: $input) {
        id
        name { firstName lastName }
      }
    }
  `, { input });

  if (!data?.createPerson?.id) throw new Error('Person creation returned no id');
  return data.createPerson;
}

// ── Link person to company (GraphQL mutation) ─────────────────────────────────

async function linkPersonToCompany(personId, companyId) {
  await gql(`
    mutation LinkPersonToCompany($personId: UUID!, $companyId: ID!) {
      updatePerson(id: $personId, data: { companyId: $companyId }) {
        id
      }
    }
  `, { personId, companyId });
}

// ── Get person CRM details — opportunities, tasks, notes (GraphQL) ────────────

async function getPersonDetails(personId) {
  const data = await gql(`
    query GetPersonDetails($id: UUID!) {
      people(filter: { id: { eq: $id } }, first: 1) {
        edges {
          node {
            taskTargets(first: 10) {
              edges {
                node {
                  task { id title status dueAt }
                }
              }
            }
            noteTargets(orderBy: { createdAt: DescNullsLast }, first: 1) {
              edges {
                node {
                  note { id createdAt bodyV2 { markdown blocknote } }
                }
              }
            }
          }
        }
      }
      opportunities(
        filter: { pointOfContactId: { eq: $id } }
        orderBy: { createdAt: DescNullsLast }
        first: 1
      ) {
        edges {
          node { id name stage createdAt }
        }
      }
    }
  `, { id: personId });

  const personNode = data?.people?.edges?.[0]?.node;

  const tasks = (personNode?.taskTargets?.edges || [])
    .map(e => e.node?.task)
    .filter(t => t && t.status !== 'DONE');

  const notes = (personNode?.noteTargets?.edges || [])
    .map((e) => {
      const note = e.node?.note;
      if (!note) return null;
      return { ...note, body: plainTextFromBodyV2(note.bodyV2) };
    })
    .filter(Boolean);

  return {
    opportunities: (data?.opportunities?.edges || []).map(e => e.node),
    tasks,
    notes
  };
}

async function getPersonByIdForEdit(personId) {
  const data = await gql(`
    query GetPersonByIdForEdit($id: UUID!) {
      people(filter: { id: { eq: $id } }, first: 1) {
        edges {
          node {
            id
            name { firstName lastName }
            jobTitle
            linkedinLink { primaryLinkUrl }
            avatarUrl
            emails { primaryEmail }
            phones { primaryPhoneNumber primaryPhoneCountryCode }
            company { id name }
          }
        }
      }
    }
  `, { id: personId });

  const person = data?.people?.edges?.[0]?.node;
  if (!person?.id) throw new Error('Person not found in CRM');

  return {
    id: person.id,
    firstName: person.name?.firstName || '',
    lastName: person.name?.lastName || '',
    title: person.jobTitle || '',
    company: person.company?.name || '',
    companyId: person.company?.id || null,
    linkedInUrl: person.linkedinLink?.primaryLinkUrl || '',
    avatarUrl: person.avatarUrl || '',
    email: person.emails?.primaryEmail || '',
    phone: person.phones?.primaryPhoneNumber || '',
    phoneCountryCode: person.phones?.primaryPhoneCountryCode || '+1'
  };
}

async function updatePersonFields(personId, patch, currentPerson = null) {
  const current = currentPerson || await getPersonByIdForEdit(personId);
  const data = {};

  if (Object.prototype.hasOwnProperty.call(patch, 'firstName') || Object.prototype.hasOwnProperty.call(patch, 'lastName')) {
    data.name = {
      firstName: Object.prototype.hasOwnProperty.call(patch, 'firstName') ? (patch.firstName || '') : (current.firstName || ''),
      lastName: Object.prototype.hasOwnProperty.call(patch, 'lastName') ? (patch.lastName || '') : (current.lastName || '')
    };
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'title')) {
    data.jobTitle = patch.title || '';
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'linkedInUrl')) {
    data.linkedinLink = {
      primaryLinkUrl: patch.linkedInUrl || '',
      primaryLinkLabel: 'LinkedIn'
    };
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'photoUrl')) {
    data.avatarUrl = patch.photoUrl || '';
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'email')) {
    data.emails = {
      primaryEmail: patch.email || ''
    };
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'phone')) {
    data.phones = {
      primaryPhoneNumber: patch.phone || '',
      primaryPhoneCountryCode: current.phoneCountryCode || '+1'
    };
  }

  if (Object.keys(data).length === 0) {
    return { id: personId, updated: false };
  }

  const result = await gql(`
    mutation UpdatePersonFields($id: UUID!, $data: PersonUpdateInput!) {
      updatePerson(id: $id, data: $data) {
        id
      }
    }
  `, { id: personId, data });

  if (!result?.updatePerson?.id) throw new Error('Failed to update person fields');
  return { id: result.updatePerson.id, updated: true };
}

if (typeof globalThis !== 'undefined') {
  globalThis.__twentyApiTestHooks = {
    extractLinkedInUsername,
    extractLinkedInCompanySlug,
    normalizeCompanyName,
    plainTextFromBodyV2
  };
}
