/*
 * Firebase Cloud Messaging service worker.
 *
 * Served from `public/`, so it is a plain static file: it cannot read
 * `process.env`, and it must not, because anything baked in here ships to the
 * browser. The Firebase web config is PUBLIC by design and arrives as query
 * parameters on the registration URL (see `lib/firebase/client.ts`), which is
 * the documented way to feed a service worker its config.
 *
 * This is the only service worker in the project — there was no PWA/service
 * worker before push, so there is nothing to merge and no scope conflict.
 *
 * The server sends DATA-ONLY messages (no `notification` field) on purpose:
 * when a payload carries `notification`, the browser displays it itself, and
 * anything this worker then draws is a second, duplicate notification. Owning
 * the render here is what makes the dedupe `tag` below possible.
 */

importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js");

var params = new URL(self.location.href).searchParams;

var config = {
  apiKey: params.get("apiKey") || "",
  authDomain: params.get("authDomain") || "",
  projectId: params.get("projectId") || "",
  storageBucket: params.get("storageBucket") || "",
  messagingSenderId: params.get("messagingSenderId") || "",
  appId: params.get("appId") || "",
};

/** Icon shown on the notification itself. */
var DEFAULT_ICON = "/icon.svg";

/**
 * Where a notification click lands.
 *
 * Only same-origin paths are honoured. A payload is authored by the admin, but
 * `clients.openWindow` will happily follow an absolute URL to another origin, so
 * this refuses anything that is not a path on this site.
 */
function safeUrl(candidate) {
  if (typeof candidate !== "string" || !candidate) return "/";
  if (candidate.charAt(0) !== "/") return "/";
  if (candidate.charAt(1) === "/") return "/";
  return candidate;
}

function showNotification(payload) {
  var data = (payload && payload.data) || {};
  var title = data.title || "COACH";
  var body = data.body || "";
  var url = safeUrl(data.url);

  var options = {
    body: body,
    icon: data.icon || DEFAULT_ICON,
    // No `badge`: Android Chrome renders it as a monochrome mask, and an SVG
    // (the only icon this project ships) comes out blank there.
    // Same tag = same slot: a repeat of the same event replaces the existing
    // notification instead of stacking a second copy of it.
    tag: data.tag || url,
    renotify: Boolean(data.renotify) && data.renotify !== "false",
    data: { url: url, kind: data.kind || "announcement" },
  };

  if (data.image) options.image = data.image;

  return self.registration.showNotification(title, options);
}

if (config.projectId && config.messagingSenderId) {
  firebase.initializeApp(config);
  var messaging = firebase.messaging();

  messaging.onBackgroundMessage(function (payload) {
    // `onBackgroundMessage` gets a MessagePayload: { notification, data, ... }.
    // The server never sets `notification`, but a message composed in the
    // Firebase console does — fold it into `data` so both render identically.
    var merged = { data: Object.assign({}, payload.data || {}) };
    var note = payload.notification || {};
    if (note.title) merged.data.title = note.title;
    if (note.body) merged.data.body = note.body;
    if (note.image) merged.data.image = note.image;

    return showNotification(merged);
  });
} else {
  // No config means the registration URL was assembled wrong. Logging is better
  // than failing silently: the browser looks "subscribed" while nothing arrives.
  console.error("[firebase-messaging-sw] missing Firebase config in registration URL");
}

self.addEventListener("notificationclick", function (event) {
  event.notification.close();

  var target = safeUrl((event.notification.data && event.notification.data.url) || "/");
  var absolute = new URL(target, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (windows) {
      // Focus an existing tab on this origin when there is one, so a click from
      // a background notification does not pile up browser windows.
      for (var i = 0; i < windows.length; i++) {
        var client = windows[i];
        if (new URL(client.url).origin === self.location.origin) {
          if ("navigate" in client) return client.navigate(absolute).then(function () {
            return client.focus();
          });
          return client.focus();
        }
      }
      return self.clients.openWindow(absolute);
    }),
  );
});
