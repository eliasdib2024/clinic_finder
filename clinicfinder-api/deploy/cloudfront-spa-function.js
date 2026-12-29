// CloudFront Function (runtime cloudfront-js-2.0), viewer request, on the DEFAULT behavior (the S3 website).
//
// The website is a single-page app: /patient/appointments is not a file in S3, it is drawn by React Router
// from index.html. Addresses without a file extension are therefore served index.html; real files
// (/assets/index-abc123.js, /favicon.svg…) are served as they are. /api/* never reaches this function
// (its own behavior goes to EC2), so API answers – 401, 404… – are never replaced by the page.
//
// Unknown addresses (/no-such-page) also get index.html: the website's router shows its 404 screen.
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  var last = uri.substring(uri.lastIndexOf('/') + 1);
  if (last.indexOf('.') === -1) {
    request.uri = '/index.html';
  }
  return request;
}
