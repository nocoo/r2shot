# Chrome Web Store Listing — R2Shot

Authoritative Chrome Web Store submission copy and privacy disclosure reference for **R2Shot v2.1.0**.

## Store Metadata

- **Name:** R2Shot
- **Version:** `2.1.0`
- **Category:** Productivity
- **Minimum Chrome Version:** `123`
- **Listing URL:** https://chromewebstore.google.com/detail/r2shot/chhcpjnlcbomogddjockcpjjpiijogha
- **Support URL:** https://github.com/nocoo/r2shot/issues
- **Privacy Policy URL:** https://github.com/nocoo/r2shot/blob/main/PRIVACY.md
- **Developer Contact Email:** lizheng@lizheng.me
- **Languages:** `en`, `zh_CN`, `zh_TW`, `ja`, `ko`, `fr`, `de`, `es`, `pt_BR`, `ru`

## Short Description (111 / 132 characters)

Capture a tab or full page, upload to your Cloudflare R2 bucket, and copy a public link. A product of hexly.ai.

## Single Purpose Statement

Capture the active browser page, upload the JPEG screenshot directly to a user-configured Cloudflare R2 bucket, and provide a public URL to copy.

## Full Description (English)

R2Shot — From browser. To your bucket.

A screenshot should be easy to share. R2Shot brings page capture, direct Cloudflare R2 upload, and a clean public link into one compact Chrome popup. Your bucket holds the files. Your domain serves them. You keep moving.

WHAT'S NEW IN 2.1

- Refreshed matte interface with clean surface hierarchy, high-contrast controls, full keyboard focus preservation, and high-contrast mode support.
- Cancel long full-page captures anytime, and automatically recover your finished link if the popup closes before an upload completes.
- Clear saved credentials directly from Settings with a confirmation prompt, plus automatic masking when switching away from the Settings tab.
- Sharper full-page captures with zero double JPEG re-encoding, mid-capture navigation protection, and localized error feedback across all 10 languages.

CAPTURE WHAT YOU NEED

Choose Visible area for the current viewport, or Full page to scroll and stitch the loaded page vertically. Set a maximum of 1–100 viewport heights for full-page capture (default: 5). R2Shot restores your original scroll position when finished and stops safely if you switch tabs or the page navigates.

Full-page capture works on regular webpages at the current viewport width. Keep the original tab active while it runs. Dynamic content, sticky elements, and infinite-scroll pages may affect results. Captures are bounded by your configured height limit and up to 32 million pixels (32,767 pixels per side).

STRAIGHT TO YOUR R2 STORAGE

Captures upload as JPEG files directly to the Cloudflare R2 bucket you configure. Each image receives a random UUID filename in a UTC date folder (`YYYY-MM-DD/uuid.jpg`). No third-party relay sits between your browser and your bucket.

After upload succeeds, R2Shot builds an HTTPS image URL from your public domain. Click Copy URL to place it on your clipboard — copying is always an explicit action, never automatic.

CONFIGURE WITH CONFIDENCE

- Paste a Cloudflare R2 API URL to automatically extract the endpoint and bucket name.
- Enter your access key ID, secret access key, and destination bucket.
- Supply your public domain with or without `https://`.
- Test bucket connectivity before saving using the values currently in the form.
- Clear saved credentials locally in one confirmed step whenever needed.
- Adjust JPEG quality from 1 to 100 (default: 90) and choose light, dark, or system theme.

Test Connection checks bucket reachability; it does not upload an image or verify your public domain mapping. Connect your public domain to your bucket in Cloudflare before sharing links.

PRIVATE BY DESIGN

Settings stay in local browser storage with no analytics, advertising, accounts, or cloud sync. Screenshot bytes travel only from your browser to your configured Cloudflare R2 bucket.

R2 credentials are stored locally in plain text within extension storage; use keys scoped to the target bucket. Uploaded files and public access remain under your Cloudflare configuration. Cloudflare usage charges may apply. R2Shot is an independent product and is not affiliated with or endorsed by Cloudflare.

GET STARTED

1. Open R2Shot Settings from the popup.
2. Enter your Cloudflare R2 endpoint, credentials, bucket name, and public domain.
3. Test the connection and save.
4. Open any regular webpage, pick Visible area or Full page, and click Capture & upload.
5. Click Copy URL after upload finishes.

Available in English, Simplified Chinese, Traditional Chinese, Japanese, Korean, French, German, Spanish, Brazilian Portuguese, and Russian. Requires Chrome 123 or later.

A product of hexly.ai.

Support: https://github.com/nocoo/r2shot/issues
Contact: lizheng@lizheng.me
Privacy: https://github.com/nocoo/r2shot/blob/main/PRIVACY.md

## Permission Justifications

- **`activeTab`**: Captures the active tab after a user gesture and displays its title and host/path in the popup.
- **`scripting`**: Measures page dimensions and scrolls the active tab during full-page capture, then restores its original scroll position. No persistent content script runs on navigation.
- **`storage`**: Stores the R2 endpoint, bucket, credentials, image quality, full-page limit, theme, and temporary session capture recovery state locally in the browser.
- **Host permission (`https://*.r2.cloudflarestorage.com/*`)**: Sends direct authenticated requests to the user's configured Cloudflare R2 endpoint to test bucket connectivity and upload JPEG screenshots. The wildcard covers Cloudflare account and regional/jurisdictional R2 endpoints; no other external hosts are requested or permitted.

## Privacy & Data Use Disclosures

- **Publisher data collection**: None. No analytics, telemetry, advertising, accounts, or server relay.
- **Website content**: User-initiated screenshots are processed in memory and uploaded directly to the user's configured Cloudflare R2 bucket.
- **Authentication information**: User-supplied R2 credentials stay in local extension storage and are used locally to sign requests to Cloudflare R2.
- **Third-party processor**: Cloudflare R2 (user's own account), governed by https://www.cloudflare.com/privacypolicy/.
- **Data sale / ads / creditworthiness**: Certified negative for all three.
