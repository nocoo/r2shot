# Privacy Policy — R2Shot

Last updated: December 25, 2026 · Version 2.1.1

## Purpose

R2Shot captures browser pages and uploads the resulting JPEG images directly to a Cloudflare R2 bucket you configure. It is a product of hexly.ai. The publisher receives no screenshots, credentials, analytics, or request logs and operates no upload relay.

## Local configuration

The endpoint (`*.r2.cloudflarestorage.com`), bucket name, access key ID, secret access key, public domain, JPEG quality, full-page limit, and theme are stored in `chrome.storage.local`. R2Shot does not sync them across devices. A theme preference copy is also cached in extension-local `localStorage` so pages open without a theme flash.

You can remove all saved R2 configuration and credentials at any time using **Clear credentials** in Settings, or by uninstalling the extension. Temporary in-progress capture status or an unviewed capture result URL is kept in `chrome.storage.session` so closing the popup during a long capture does not lose your link; it is cleared once displayed, on starting a new capture, or when the browser restarts.

Credentials are stored in plain text within extension-local storage, not an encrypted credential vault. Use R2 credentials scoped to the intended bucket with only the permissions your upload and connection test need.

## Capture and transmission

Capture runs only when you start it from the popup, and can be cancelled while in progress. Visible-area mode captures the current viewport. Full-page mode scrolls the active page, stitches loaded content up to the configured limit, stops if the tab switches or navigates away, and attempts to restore its original scroll position. The popup displays the current page title and host/path (query parameters and URL fragments are omitted). Screenshots can contain any information visible on the page, including personal information.

JPEG data is processed temporarily in browser memory and sent directly to your configured `*.r2.cloudflarestorage.com` endpoint with no cookies and no HTTP referrer. R2Shot does not maintain a local screenshot library or upload history. Uploaded images remain in your bucket until you remove them there. Uninstalling the extension does not delete uploaded objects.

Signed requests include your access key ID and a derived Signature V4 signature. The secret access key is used locally for signing and is not sent as the secret itself. Cloudflare receives the image, object path, signed request metadata, and standard network information such as your IP address; Cloudflare's handling of data is governed by the [Cloudflare Privacy Policy](https://www.cloudflare.com/privacypolicy/). Test Connection checks bucket reachability using the values currently in the settings form; it does not upload a screenshot or validate the public domain.

The configured public domain is used to construct an HTTPS image URL. Clicking Copy URL writes that URL to your clipboard. Copying is not automatic. Anyone able to access a publicly served URL may view its image; public access is controlled by your R2/domain configuration. A connection test alone does not prove public access or upload permissions.

## Permissions

| Permission | Use |
| --- | --- |
| `activeTab` | Capture the active tab after a user gesture and display its title and host/path. |
| `scripting` | Read dimensions and scroll the active page during full-page capture. No persistent content script runs on navigation. |
| `storage` | Save configuration, theme, and temporary session capture status locally. |
| `https://*.r2.cloudflarestorage.com/*` host permission | Send authenticated requests directly to your configured Cloudflare R2 endpoint. |

R2Shot requests no `tabs`, history, bookmarks, cookies, or downloads permission. Runtime code and icons are local. There is no analytics, advertising, account registration, publisher cloud sync, or remote executable code. R2Shot does not sell data or use it for advertising. Links to hexly.ai and GitHub open only when clicked and are governed by those sites' policies.

## Control and contact

Change or clear local configuration in Settings, revoke credentials in Cloudflare, and delete uploaded objects in your bucket as needed. Policy updates are published in this repository.

- Email: lizheng@lizheng.me
- Issues & support: https://github.com/nocoo/r2shot/issues
