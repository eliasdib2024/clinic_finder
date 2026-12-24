import { validationFailed } from '../errors/http-error.js';

// Zod's own wording ("Invalid input: expected boolean, received string", "Unrecognized key: …") is replaced by a
// short fixed sentence, so EVERY message the API sends has a French and Arabic translation on the website
// (keyed by the English text). Messages written in the schemas are kept as they are.
const ZOD_DEFAULT = /^(Invalid|Too (small|big)|Unrecognized key|Expected)/;
function plainMessage(issue) {
  if (!ZOD_DEFAULT.test(issue.message)) return issue.message;
  switch (issue.code) {
    case 'invalid_type': return /received undefined/.test(issue.message) ? 'This field is required.' : 'Enter a valid value.';
    case 'invalid_value': return 'Choose one of the options.';
    case 'unrecognized_keys': return 'This request contains a field that is not allowed.';
    case 'too_small': return issue.origin === 'array' ? 'Add more items.' : issue.origin === 'string' ? 'This text is too short.' : 'This number is too small.';
    case 'too_big': return issue.origin === 'array' ? 'Too many items.' : issue.origin === 'string' ? 'This text is too long.' : 'This number is too large.';
    default: return 'Enter a valid value.';
  }
}
const fieldOf = (issue) => issue.code === 'unrecognized_keys' ? issue.keys.join(', ') : issue.path.join('.') || '(root)';

// validate({ body, params, query }) – each value is a zod schema. Parsed values replace the originals
// (numbers become numbers, strings are trimmed, unknown fields are rejected). All problems are reported at once.
export function validate(schemas) {
  return (req, res, next) => {
    const errors = [];
    for (const [part, schema] of Object.entries(schemas)) {
      const result = schema.safeParse(req[part] ?? {});
      if (result.success) {
        if (part === 'query') req.validatedQuery = result.data;   // req.query is read-only in Express 5
        else req[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          errors.push({ in: part, field: fieldOf(issue), message: plainMessage(issue) });
        }
      }
    }
    if (errors.length) return next(validationFailed(errors));
    next();
  };
}
