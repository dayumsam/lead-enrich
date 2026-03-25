// Sends profile data to the side panel via chrome.runtime messaging.
// No DOM injection needed — Chrome's native Side Panel handles the UI.

(function () {
  let lastUrl = '';
  let debounceTimer = null;

  function sendProfile() {
    const profile = window.__linkedInScraper?.scrapeProfile();
    if (!profile) return;

    chrome.runtime.sendMessage({ type: 'PROFILE_UPDATE', profile }).catch(() => {
      // Side panel may not be open yet — that's fine
    });
  }

  function onNavigate() {
    const currentUrl = location.href;
    if (currentUrl === lastUrl) return;
    lastUrl = currentUrl;

    const isLinkedInProfile = /linkedin\.com\/(in|company)\//.test(currentUrl);
    if (!isLinkedInProfile) return;

    // LinkedIn SPA — wait for DOM to settle before scraping
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(sendProfile, 1500);
  }

  // Watch for LinkedIn SPA navigation
  const observer = new MutationObserver(() => {
    if (location.href !== lastUrl) onNavigate();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // Handle message from side panel requesting fresh data
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'REQUEST_PROFILE') {
      const profile = window.__linkedInScraper?.scrapeProfile();
      sendResponse({ profile });
    }
  });

  // Initial run
  onNavigate();
})();
