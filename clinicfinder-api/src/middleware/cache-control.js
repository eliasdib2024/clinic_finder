// cache-control.js – HTTP caching of API answers (conditional requests, 304 Not Modified).
//
// Every GET answer carries an ETag (Express computes it from the body). The default policy below,
// "private, no-cache", lets the user's own browser keep a copy but makes it ask again each time with
// If-None-Match: when the data has not changed since the last visit, the API answers 304 with no body
// and the browser reuses its copy – faster, and nothing is sent again. When it changed, 200 with the new data.
//
//   private     only the user's browser may store it (never a shared proxy or CDN): it is personal data.
//   no-cache    always revalidate first, so a copy is never shown after the data changed.
//   Vary: Cookie a copy made for one signed-in user is never reused for another user of the same browser.
//
// Public, non-personal answers (reference lists, the doctor directory, nearby clinics) set their own
// Cache-Control in their controllers. Changes (POST/PUT/PATCH/DELETE) and errors are never stored.
export function cacheControl(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') {
    res.set('Cache-Control', 'private, no-cache');
    res.vary('Cookie');
  } else {
    res.set('Cache-Control', 'no-store');
  }
  next();
}
