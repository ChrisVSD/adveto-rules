# Vetoly — Free, Open-Source Ad Blocker

**Vetoly** is a lightweight, privacy-first browser extension (Manifest V3) that blocks intrusive ads, trackers, and unwanted pop-ups without accounts, subscriptions, or analytics.

* **Chrome Web Store:** [Install Vetoly for Chrome](https://chromewebstore.google.com/detail/vetoly/naimjafnbndkcmjkmknbkelfophjddkn)
* **Microsoft Edge Add-ons:** *Coming soon (currently in review)*
* **Privacy Policy:** [Read PRIVACY.md](PRIVACY.md)

## Key Features
* **Per-Site Pause:** Toggle protection on or off for the active website with a single click.
* **Automatic Pop-up Closer:** Blocks pop-ups/pop-unders and automatically closes empty spawned tabs without touching user-opened tabs.
* **URL Tracking Removal:** Strips tracking parameters (`utm_*`, `fbclid`, `gclid`, etc.) locally before pages load.
* **Element Zapper:** Hide any distracting element on a page and restore it anytime from the popup.
* **Regional & Public Filter Lists:** Powered by EasyList, EasyPrivacy, Fanboy, and regional lists for 15+ countries/languages.
* **23 Interface Languages:** Automatically adapts to your browser's language.
* **Optional On-Device Image Filter:** Blocks adult domains and optionally analyzes ad images locally using TensorFlow.js / NSFWJS (off by default).

## About This Repository
This repository hosts the automated daily build pipeline (`.github/workflows`) that compiles and updates the static JSON filter feeds (`rules.json`, `cosmetic-rules.json`, etc.) fetched by the extension once every 24 hours.

## License
* The Vetoly extension source code is licensed under **GPL-3.0**.
* The compiled filter lists retain the respective licenses of their upstream sources (EasyList, EasyPrivacy, Fanboy, and regional maintainers).
