/** @vitest-environment jsdom */
import { describe, it, expect, beforeEach } from 'vitest';
import { loadScript } from './helpers/load-script.js';

describe('linkedin scraper', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
  });

  it('returns canonical URL without query/hash/trailing slash', () => {
    const ctx = loadScript('content/linkedin-scraper.js', {
      window,
      document,
      location: {
        href: 'https://www.linkedin.com/in/jane-doe/?trk=test#about'
      }
    });

    expect(ctx.window.__linkedInScraper.canonicalUrl()).toBe(
      'https://www.linkedin.com/in/jane-doe'
    );
  });

  it('extracts basic person data from title fallback', () => {
    Object.defineProperty(document, 'title', {
      configurable: true,
      value: 'Jane Doe - Founder at Acme | LinkedIn'
    });

    const ctx = loadScript('content/linkedin-scraper.js', {
      window,
      document,
      location: {
        href: 'https://www.linkedin.com/in/jane-doe/'
      }
    });

    const profile = ctx.window.__linkedInScraper.scrapePersonProfile();
    expect(profile.firstName).toBe('Jane');
    expect(profile.lastName).toBe('Doe');
    expect(profile.linkedInUrl).toBe('https://www.linkedin.com/in/jane-doe');
  });

  it('strips linkedin suffix from title-only name fallback', () => {
    Object.defineProperty(document, 'title', {
      configurable: true,
      value: 'Shubham Pahade | LinkedIn'
    });

    const ctx = loadScript('content/linkedin-scraper.js', {
      window,
      document,
      location: {
        href: 'https://www.linkedin.com/in/shubham-pahade/'
      }
    });

    const profile = ctx.window.__linkedInScraper.scrapePersonProfile();
    expect(profile.firstName).toBe('Shubham');
    expect(profile.lastName).toBe('Pahade');
    expect(profile.fullName).toBe('Shubham Pahade');
  });

  it('falls back to og:image when profile image selector misses', () => {
    Object.defineProperty(document, 'title', {
      configurable: true,
      value: 'Jane Doe | LinkedIn'
    });
    document.head.innerHTML = `
      <meta property="og:image" content="https://media.licdn.com/profile-displayphoto-shrink_800_800/sample.jpg" />
    `;

    const ctx = loadScript('content/linkedin-scraper.js', {
      window,
      document,
      location: {
        href: 'https://www.linkedin.com/in/jane-doe/'
      }
    });

    const profile = ctx.window.__linkedInScraper.scrapePersonProfile();
    expect(profile.photoUrl).toBe(
      'https://media.licdn.com/profile-displayphoto-shrink_800_800/sample.jpg'
    );
  });

  it('extracts profile photo from delayed image attributes', () => {
    Object.defineProperty(document, 'title', {
      configurable: true,
      value: 'Jane Doe | LinkedIn'
    });
    document.body.innerHTML = `
      <img class="profile-photo-edit__preview" data-delayed-url="https://media.licdn.com/dms/image/C4E03AQ-test-delayed" />
    `;

    const ctx = loadScript('content/linkedin-scraper.js', {
      window,
      document,
      location: {
        href: 'https://www.linkedin.com/in/jane-doe/'
      }
    });

    const profile = ctx.window.__linkedInScraper.scrapePersonProfile();
    expect(profile.photoUrl).toBe('https://media.licdn.com/dms/image/C4E03AQ-test-delayed');
  });

  it('extracts profile photo from img with aria-label Profile photo', () => {
    Object.defineProperty(document, 'title', {
      configurable: true,
      value: 'Jane Doe | LinkedIn'
    });
    document.body.innerHTML = `
      <img
        aria-label="Profile photo"
        src="https://media.licdn.com/dms/image/v2/aria-labeled-headshot"
        alt="Jane Doe"
      />
    `;

    const ctx = loadScript('content/linkedin-scraper.js', {
      window,
      document,
      location: {
        href: 'https://www.linkedin.com/in/jane-doe/'
      }
    });

    const profile = ctx.window.__linkedInScraper.scrapePersonProfile();
    expect(profile.photoUrl).toBe('https://media.licdn.com/dms/image/v2/aria-labeled-headshot');
  });

  it('extracts profile photo from nested img inside aria-labeled control', () => {
    Object.defineProperty(document, 'title', {
      configurable: true,
      value: 'Jane Doe | LinkedIn'
    });
    document.body.innerHTML = `
      <button type="button" aria-label="Profile photo">
        <img src="https://media.licdn.com/dms/image/v2/nested-in-button" alt="" />
      </button>
    `;

    const ctx = loadScript('content/linkedin-scraper.js', {
      window,
      document,
      location: {
        href: 'https://www.linkedin.com/in/jane-doe/'
      }
    });

    const profile = ctx.window.__linkedInScraper.scrapePersonProfile();
    expect(profile.photoUrl).toBe('https://media.licdn.com/dms/image/v2/nested-in-button');
  });

  it('extracts profile photo from top card image near the name heading', () => {
    Object.defineProperty(document, 'title', {
      configurable: true,
      value: 'Jane Doe | LinkedIn'
    });
    document.body.innerHTML = `
      <main>
        <section data-view-name="profile-top-card">
          <img src="https://media.licdn.com/dms/image/v2/top-card-photo-abc" width="200" height="200" alt="" />
          <h1 class="text-heading-xlarge">Jane Doe</h1>
        </section>
      </main>
    `;

    const ctx = loadScript('content/linkedin-scraper.js', {
      window,
      document,
      location: {
        href: 'https://www.linkedin.com/in/jane-doe/'
      }
    });

    const profile = ctx.window.__linkedInScraper.scrapePersonProfile();
    expect(profile.photoUrl).toBe('https://media.licdn.com/dms/image/v2/top-card-photo-abc');
  });

  it('extracts profile photo from inline background image', () => {
    Object.defineProperty(document, 'title', {
      configurable: true,
      value: 'Jane Doe | LinkedIn'
    });
    document.body.innerHTML = `
      <div class="pv-top-card-profile-picture__container"
           style='background-image: url("https://media.licdn.com/dms/image/C4E03AQ-test-bg");'></div>
    `;

    const ctx = loadScript('content/linkedin-scraper.js', {
      window,
      document,
      location: {
        href: 'https://www.linkedin.com/in/jane-doe/'
      }
    });

    const profile = ctx.window.__linkedInScraper.scrapePersonProfile();
    expect(profile.photoUrl).toBe('https://media.licdn.com/dms/image/C4E03AQ-test-bg');
  });
});
