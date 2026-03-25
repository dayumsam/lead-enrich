// Apollo.io enrichment client (free tier)

async function getApolloKey() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(['apolloApiKey'], (result) => {
      const fromSync = (result.apolloApiKey || '').trim();
      const fromLocal =
        typeof globalThis.__APOLLO_LOCAL_API_KEY__ === 'string'
          ? globalThis.__APOLLO_LOCAL_API_KEY__.trim()
          : '';
      resolve(fromSync || fromLocal || '');
    });
  });
}

async function enrichPerson({ firstName, lastName, companyName, linkedInUrl }) {
  const apiKey = await getApolloKey();
  if (!apiKey) {
    console.error('[Apollo] No API key configured — skipping enrichment');
    return null;
  }

  const body = {
    first_name: firstName,
    last_name: lastName,
    organization_name: companyName,
    linkedin_url: linkedInUrl,
    reveal_personal_emails: false
  };

  try {
    const res = await fetch('https://api.apollo.io/api/v1/people/match', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey
      },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      let errorBody = '';
      try { errorBody = await res.text(); } catch { /* ignore */ }
      console.error(`[Apollo] API returned HTTP ${res.status}`, errorBody);
      return null;
    }

    const data = await res.json();
    const person = data.person;
    if (!person) {
      console.error('[Apollo] No person found in response', JSON.stringify(data));
      return null;
    }
    const phoneNumber =
      person.phone_numbers?.[0]?.sanitized_number ||
      person.contact?.phone_numbers?.[0]?.sanitized_number ||
      null;

    return {
      email: person.email || null,
      phone: phoneNumber,
      seniority: person.seniority || null,
      departments: person.departments || []
    };
  } catch (err) {
    console.error('[Apollo] Enrichment request failed', err);
    return null;
  }
}
