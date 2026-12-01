// small reusable pieces shared by Swagger descriptions
const id = { type: 'string', pattern: '^[a-fA-F0-9]{24}$' };
const ref = (name) => ({ $ref: `#/definitions/${name}` });
const response = (description, name) => ({ description, schema: ref(name) });
const idParameter = (name) => ({ name, in: 'path', required: true, ...id });
const bodyParameter = (name) => ({ name: 'body', in: 'body', required: true, schema: ref(name) });

const errors = {
  400: response('Invalid ID or request data', 'Error'),
  401: response('Sign in is required', 'Error'),
  403: response('Not permitted for this trip or activity, or a cross-origin write', 'Error'),
  404: response('Trip or requested item not found', 'Error'),
  500: response('Server or database error', 'Error')
};
const bodyErrors = {
  413: response('Request body is too large', 'Error'),
  415: response('Use application/json for the request body', 'Error')
};

module.exports = { id, ref, response, idParameter, bodyParameter, errors, bodyErrors };
