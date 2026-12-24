# Vetoly Privacy Policy

Last updated: 2026-12-24

Vetoly is a browser content blocker published by ChrisVSD. Questions or privacy requests can be sent through the [project issue tracker](https://github.com/ChrisVSD/adveto-rules/issues).

## Data Vetoly handles

Vetoly stores protection preferences (including the list of sites you paused and the tracking-parameter switch), the elements you chose to hide with the element zapper (as a CSS selector for each site), cached filter rules, the last successful update time, and the page-counter reset time in Chrome local extension storage. This information stays on the device and is removed when the extension's local data is cleared or the extension is uninstalled. Vetoly does not create accounts, sell data, run analytics, or send browsing history, page contents, or blocked URLs to its developer.

When the user opens the popup, Vetoly may use Chrome's temporary `activeTab` access to count block-rule matches for the current tab from the last five minutes when Chrome exposes its matched-rule feedback API. The match records are processed locally; Vetoly does not read or store the page URL from this API, and the count is not sent to Vetoly. Chrome's native action badge separately shows the live per-tab count of network actions blocked or redirected by Vetoly. The Reset button starts a new local counting window when detailed matched-rule feedback is available.

The image classifier is off by default and requires an explicit opt-in in the extension popup. If enabled, it checks only large third-party images linked to a different site when they approach the viewport. The extension requests those images from their existing hosts without cookies and classifies them locally. Image bytes and classification results are not sent to Vetoly; temporary results are kept only in memory for the current page.

## What Vetoly does on web pages

Vetoly hides page elements and removes ad data using rules that run entirely in your browser. On YouTube it empties the ad lists YouTube sends with each video, skips video ads that still play, and hides promotional banners; none of this information leaves your device. When enabled, the tracking-parameter option removes parameters such as `utm_*`, `fbclid` and `gclid` from the addresses of pages you open before the request is sent.

## Network requests and third parties

Vetoly periodically downloads public filter-rule JSON from GitHub. GitHub may process standard connection information, such as the request IP address and time, under its own privacy policy. When the optional image classifier is enabled, an image host receives the ordinary request needed to serve that image; Vetoly does not send that host the page URL or the classification result.

## User controls

Protection can be paused for each website, the tracking-parameter option and the image classifier can be switched off, and hidden elements can be restored, all from the popup. The blocked-request count can be reset there. Uninstalling Vetoly removes its local extension storage.

## Changes

This policy will be updated if Vetoly's data handling changes. The Chrome Web Store listing should link to this policy.
