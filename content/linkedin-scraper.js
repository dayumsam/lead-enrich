// Scrapes LinkedIn profile data from the current page DOM

const LINKEDIN_EMPLOYMENT_TYPES =
  /^(full-time|part-time|contract|freelance|self-employed|internship|apprenticeship|seasonal|temporary|volunteer)$/i;

const LINKEDIN_DURATION_LINE =
  /^(\d+\s+(yrs?|years?|mos?|months?))(?:\s+\d+\s+(mos?|months?))?$/i;
const LINKEDIN_RANGE_LINE =
  /^([A-Za-z]{3,9}\s+\d{4}\s*-\s*(Present|[A-Za-z]{3,9}\s+\d{4}))(?:\s*·\s*)?.*$/i;
const LINKEDIN_LOCATION_LINE =
  /^[A-Za-z .'-]+,\s*[A-Za-z .'-]+(?:,\s*[A-Za-z .'-]+)+$/i;
const LINKEDIN_ROLE_ONLY_LINE =
  /^(?:co-?founder|founder|ceo|cto|cfo|coo|president|vice president|vp|svp|evp|director|manager|engineer|developer|consultant|intern)(?:\s*(?:\/|,|&|and)\s*(?:co-?founder|founder|ceo|cto|cfo|coo|president|vice president|vp|svp|evp|director|manager|engineer|developer|consultant|intern))*$/i;

function cleanCompanyCandidate(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw.trim().split('\n')[0].trim();

  // Convert "Role at Company" into "Company".
  const atMatch = s.match(/\bat\s+(.+)$/i);
  if (atMatch) s = atMatch[1].trim();

  // Remove obvious separators and trailing employment type fragments.
  s = s.replace(/\s*·\s*/g, ' · ');
  s = s.replace(
    /\s*(?:·|\||-|,)?\s*(full-time|part-time|contract|freelance|self-employed|internship|apprenticeship|seasonal|temporary|volunteer)\s*$/i,
    ''
  );

  return s.trim().replace(/[.,]\s*$/, '');
}

function isLikelyCompanyName(value) {
  if (!value) return false;
  const s = value.trim();
  if (!s) return false;
  if (LINKEDIN_EMPLOYMENT_TYPES.test(s)) return false;
  if (LINKEDIN_DURATION_LINE.test(s)) return false;
  if (LINKEDIN_RANGE_LINE.test(s)) return false;
  if (LINKEDIN_LOCATION_LINE.test(s) || /united states|canada|united kingdom|australia/i.test(s)) return false;
  if (LINKEDIN_ROLE_ONLY_LINE.test(s)) return false;
  if (/^present$/i.test(s)) return false;
  if (/^\d+\s*$/i.test(s)) return false;
  if (/[|]/.test(s) && !/\b(inc|llc|ltd|corp)\b/i.test(s)) return false;
  return true;
}

function normalizeLinkedInCompanyUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const u = new URL(rawUrl, location.origin);
    if (!/linkedin\.com$/i.test(u.hostname.replace(/^www\./, ''))) return '';
    const match = u.pathname.match(/\/company\/([^/?#]+)/i);
    if (!match) return '';
    return `https://www.linkedin.com/company/${match[1].toLowerCase()}`;
  } catch {
    return '';
  }
}

function companyNameFromLinkedInCompanyUrl(companyUrl) {
  if (!companyUrl) return '';
  const match = companyUrl.match(/linkedin\.com\/company\/([^/?#]+)/i);
  if (!match) return '';
  const slug = decodeURIComponent(match[1] || '')
    .replace(/[-_]+/g, ' ')
    .trim();
  if (!slug) return '';
  // Simple title casing from slug.
  return slug
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function extractCompanyFromExperienceEntry(entry) {
  if (!entry) return { name: '', linkedInUrl: '' };
  let linkedInUrl = '';

  // Most reliable: explicit company links in experience item.
  const companyAnchors = entry.querySelectorAll('a[href*="/company/"]');
  for (const anchor of companyAnchors) {
    const normalizedUrl = normalizeLinkedInCompanyUrl(anchor?.href || '');
    if (normalizedUrl) linkedInUrl = normalizedUrl;

    // LinkedIn sometimes hides visible text behind nested spans.
    const textCandidates = [
      anchor?.innerText || '',
      ...Array.from(anchor.querySelectorAll('span[aria-hidden="true"]')).map((el) => el?.innerText || '')
    ];
    for (const rawText of textCandidates) {
      const candidate = cleanCompanyCandidate(rawText);
      if (isLikelyCompanyName(candidate)) return { name: candidate, linkedInUrl };
    }

    // URL fallback: derive readable name from /company/<slug>.
    if (normalizedUrl) {
      const fromUrl = companyNameFromLinkedInCompanyUrl(normalizedUrl);
      if (isLikelyCompanyName(fromUrl)) return { name: fromUrl, linkedInUrl: normalizedUrl };
    }
  }

  // Next most reliable: parse line like "Company, Inc. · Full-time".
  const lines = (entry?.innerText || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  for (const line of lines) {
    const m = line.match(
      /^(.+?)\s*·\s*(Full-time|Part-time|Contract|Freelance|Self-employed|Internship|Apprenticeship|Seasonal|Temporary|Volunteer)\b/i
    );
    if (!m) continue;
    const candidate = normalizeLinkedInCompanyName(m[1]);
    if (candidate) return { name: candidate, linkedInUrl };
  }

  // Fallback for grouped role blocks where company line has no employment type.
  for (const line of lines.slice(0, 4)) {
    if (line.length > 64) continue;
    if (line.split(/\s+/).length > 8) continue;
    if (/[.!?]/.test(line)) continue;
    const candidate = normalizeLinkedInCompanyName(line);
    if (!candidate) continue;
    // Avoid selecting bare title line from first row.
    if (LINKEDIN_ROLE_ONLY_LINE.test(candidate)) continue;
    if (candidate.length < 3) continue;
    return { name: candidate, linkedInUrl };
  }

  return { name: '', linkedInUrl };
}

/** First line only, strip trailing employment / tenure fragments. */
function normalizeLinkedInCompanyName(raw) {
  const s = cleanCompanyCandidate(raw);
  if (!isLikelyCompanyName(s)) return '';
  return s;
}

function normalizePersonName(rawName) {
  if (!rawName || typeof rawName !== 'string') return '';
  const cleaned = rawName
    .replace(/\s+[|-]\s+LinkedIn.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned;
}

function parseSrcSet(srcSetValue) {
  if (!srcSetValue || typeof srcSetValue !== 'string') return '';
  const parts = srcSetValue
    .split(',')
    .map((chunk) => chunk.trim().split(/\s+/)[0])
    .filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

function parseBackgroundImageUrl(styleValue) {
  if (!styleValue || typeof styleValue !== 'string') return '';
  const match = styleValue.match(/url\((['"]?)(.*?)\1\)/i);
  return match?.[2]?.trim() || '';
}

function looksLikeRealProfilePhoto(url) {
  const s = String(url || '').trim();
  if (!s) return false;
  if (/^data:/i.test(s)) return false;
  if (/ghost[-_ ]?person|default[-_ ]?avatar|profile[-_ ]?ghost/i.test(s)) return false;
  return /^https?:\/\//i.test(s);
}

/** Prefer URLs that look like a person headshot, not company logos or icons. */
function isLikelyPersonHeadshotUrl(url) {
  const s = String(url || '');
  if (/company-logo|organization|school-logo|group-logo|event-logo/i.test(s)) return false;
  return /dms\/image|profile-displayphoto|displayphoto-shrink/i.test(s);
}

function collectImgUrlCandidates(node) {
  if (!node || node.tagName !== 'IMG') return [];
  return [
    node.currentSrc || '',
    node.src || '',
    node.getAttribute('src') || '',
    node.getAttribute('data-delayed-url') || '',
    node.getAttribute('data-ghost-url') || '',
    parseSrcSet(node.getAttribute('srcset') || '')
  ];
}

/**
 * Newer LinkedIn layouts keep the photo near the name headline in the top card.
 */
/**
 * LinkedIn often marks the headshot with aria-label="Profile photo" (accessible name),
 * sometimes on the img, sometimes on a parent button/link.
 */
function extractProfilePhotoUrlFromAriaLabel() {
  const matchesLabel = (el) => {
    const label = (el?.getAttribute?.('aria-label') || '').trim().toLowerCase();
    return label === 'profile photo' || label === 'profile picture';
  };

  const tryImg = (img) => {
    if (!img || img.tagName !== 'IMG') return '';
    for (const raw of collectImgUrlCandidates(img)) {
      const url = (raw || '').trim();
      if (looksLikeRealProfilePhoto(url)) return url;
    }
    return '';
  };

  for (const img of document.querySelectorAll('img[aria-label]')) {
    if (!matchesLabel(img)) continue;
    const url = tryImg(img);
    if (url) return url;
  }

  for (const el of document.querySelectorAll('[aria-label]')) {
    if (el.tagName === 'IMG') continue;
    if (!matchesLabel(el)) continue;
    const nested = el.querySelector?.('img');
    const fromNested = tryImg(nested);
    if (fromNested) return fromNested;
  }

  return '';
}

function extractProfilePhotoUrlNearNameHeading() {
  const main = document.querySelector('main');
  if (!main) return '';
  const h1 = main.querySelector('h1');
  if (!h1) return '';

  const root =
    h1.closest('[data-view-name="profile-top-card"]') ||
    h1.closest('[data-view-name="profile-card"]') ||
    h1.closest('section') ||
    main;

  const imgs = root.querySelectorAll('img');
  for (const img of imgs) {
    for (const raw of collectImgUrlCandidates(img)) {
      const url = (raw || '').trim();
      if (!looksLikeRealProfilePhoto(url)) continue;
      if (!isLikelyPersonHeadshotUrl(url)) continue;
      return url;
    }
  }

  return '';
}

function extractProfilePhotoUrl() {
  const fromAria = extractProfilePhotoUrlFromAriaLabel();
  if (fromAria) return fromAria;

  const imgCandidates = [];
  const imgSelectors = [
    'img[aria-label="Profile photo"]',
    'img[aria-label="profile photo"]',
    'img.pv-top-card-profile-picture__image--show',
    'img.pv-top-card-profile-picture__image',
    '[data-view-name="profile-top-card"] img',
    '[data-view-name="profile-card"] img',
    'img[data-test-id="profile-photo"]',
    '.profile-photo-edit__preview img',
    'img.profile-photo-edit__preview',
    'img[class*="profile-picture"]',
    'img[class*="profile-photo"]',
    'img[data-delayed-url]',
    'img[data-ghost-url]'
  ];
  for (const selector of imgSelectors) {
    const nodes = document.querySelectorAll(selector);
    for (const node of nodes) {
      imgCandidates.push(...collectImgUrlCandidates(node));
    }
  }

  for (const url of imgCandidates) {
    const trimmed = (url || '').trim();
    if (!looksLikeRealProfilePhoto(trimmed)) continue;
    if (isLikelyPersonHeadshotUrl(trimmed)) return trimmed;
  }

  for (const url of imgCandidates) {
    if (looksLikeRealProfilePhoto(url)) return url.trim();
  }

  const nearName = extractProfilePhotoUrlNearNameHeading();
  if (nearName) return nearName;

  const bgSelectors = [
    '.pv-top-card-profile-picture__container',
    '.pv-top-card-profile-picture',
    '[class*="profile-photo"][style*="background-image"]',
    '[class*="profile-picture"][style*="background-image"]'
  ];
  for (const selector of bgSelectors) {
    const nodes = document.querySelectorAll(selector);
    for (const node of nodes) {
      const fromInline = parseBackgroundImageUrl(node.getAttribute('style') || '');
      if (looksLikeRealProfilePhoto(fromInline)) return fromInline;

      const computed = parseBackgroundImageUrl(globalThis.getComputedStyle?.(node)?.backgroundImage || '');
      if (looksLikeRealProfilePhoto(computed)) return computed;
    }
  }

  const metaCandidates = [
    document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '',
    document.querySelector('meta[name="twitter:image"]')?.getAttribute('content') || ''
  ];
  for (const url of metaCandidates) {
    if (looksLikeRealProfilePhoto(url)) return url.trim();
  }

  return '';
}

window.__linkedInScraper = {
  scrapeProfile() {
    const isPersonProfile = /linkedin\.com\/in\//.test(location.href);
    const isCompanyPage = /linkedin\.com\/company\//.test(location.href);

    if (isPersonProfile) return this.scrapePersonProfile();
    if (isCompanyPage) return this.scrapeCompanyPage();
    return null;
  },

  scrapePersonProfile() {
    const linkedInUrl = this.canonicalUrl();

    // Name — try DOM first, fall back to page title (most reliable)
    const nameEl = document.querySelector(
      'h1.text-heading-xlarge, h1[class*="t-24"], .pv-top-card--list h1, .ph5 h1, main h1'
    );
    let fullName = normalizePersonName(nameEl?.innerText?.trim() || '');

    if (!fullName) {
      // LinkedIn page title is always "Full Name - Title | LinkedIn"
      const fromTitle = document.title.split(' - ')[0].trim();
      fullName = normalizePersonName(fromTitle);
    }

    const nameParts = fullName.trim().split(/\s+/);
    const firstName = nameParts[0] || '';
    const lastName = nameParts.slice(1).join(' ') || '';

    // Headline/title
    const titleEl = document.querySelector(
      '.text-body-medium.break-words, [data-generated-suggestion-target], .pv-text-details__left-panel .text-body-medium'
    );
    const title = titleEl?.innerText?.trim() || '';

    // Location
    const locationEl = document.querySelector(
      '.text-body-small.inline.t-black--light.break-words, .pv-text-details__left-panel .text-body-small'
    );
    const location = locationEl?.innerText?.trim() || '';

    // Company — try multiple strategies
    let company = '';
    let companyLinkedInUrl = '';

    // Strategy 1: first experience entry (most accurate)
    const expSection = document.getElementById('experience');
    if (expSection) {
      const firstEntry = expSection.closest('section')?.querySelector('.pvs-entity') ||
        expSection.parentElement?.querySelector('li');
      if (firstEntry) {
        const extracted = extractCompanyFromExperienceEntry(firstEntry);
        company = extracted.name || '';
        companyLinkedInUrl = extracted.linkedInUrl || '';
      }
    }

    // Strategy 2: parse "Title at Company" from headline
    if (!company && title) {
      const atMatch = title.match(/ at (.+)$/i);
      if (atMatch) company = normalizeLinkedInCompanyName(atMatch[1]);
    }

    // Strategy 3: parse "Title · Company" / "Title · Company · Full-time" from headline
    if (!company && title) {
      const parts = title.split('·').map((p) => p.trim()).filter(Boolean);
      if (parts.length > 1) {
        const last = parts[parts.length - 1];
        const prev = parts[parts.length - 2];
        company = LINKEDIN_EMPLOYMENT_TYPES.test(last) ? prev || '' : last;
        company = normalizeLinkedInCompanyName(company);
      }
    }

    company = normalizeLinkedInCompanyName(company);

    // Profile photo
    const photoUrl = extractProfilePhotoUrl();

    return {
      type: 'person',
      linkedInUrl,
      firstName,
      lastName,
      fullName,
      title,
      company,
      companyLinkedInUrl,
      location,
      photoUrl,
      email: null,
      phone: null
    };
  },

  scrapeCompanyPage() {
    const linkedInUrl = this.canonicalUrl();

    const nameEl = document.querySelector(
      'h1.org-top-card-summary__title, h1[class*="top-card"], .org-top-card h1'
    );
    const name = nameEl?.innerText?.trim() ||
      document.title.split(' | ')[0].replace(/ - LinkedIn$/, '').trim();

    const descEl = document.querySelector('.org-top-card-summary__tagline, p.break-words');
    const description = descEl?.innerText?.trim() || '';

    const industryEl = document.querySelector('.org-top-card-summary-info-list__info-item');
    const industry = industryEl?.innerText?.trim() || '';

    return {
      type: 'company',
      linkedInUrl,
      name,
      description,
      industry
    };
  },

  canonicalUrl() {
    return location.href.split('?')[0].split('#')[0].replace(/\/$/, '');
  }
};
