// keep API contract aligned with the implemented routes
const fs = require('node:fs');
const path = require('node:path');
const document = require('../docs');
const generated = require('../swagger-generated.json');
const methods = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

// Match the mounts in routes/index.js. Include a new router here when adding one
const routers = [
  ['', require('../routes')],
  ['/auth', require('../routes/auth')],
  ['', require('../routes/activities')],
  ['', require('../routes/expenses')],
  ['/users', require('../routes/users')],
  ['', require('../routes/trips')]
];


test('every implemented API operation has documentation, with no invented endpoints', () => {
  const normalizePath = (url) =>
    url.replace(/\/+$/, '') || '/';

  const actual = routers.flatMap(([prefix, router]) => router.stack
    .filter(layer => layer.route)
    .flatMap(({ route }) => Object.keys(route.methods)
      .filter(method => route.methods[method])
      .map(method =>
        `${method.toUpperCase()} ${normalizePath(
          (prefix + route.path).replace(/:([A-Za-z0-9_]+)/g, '{$1}')
        )}`
      ))).sort();

  const documented = Object.entries(document.paths).flatMap(([url, operations]) =>
    Object.keys(operations)
      .filter(method => methods.includes(method))
      .map(method => `${method.toUpperCase()} ${normalizePath(url)}`)
  ).sort();

  expect(documented).toEqual(actual);
});


test('generated JSON matches the source; run npm run swagger after documentation changes', () => {
  expect(generated).toEqual(document);
  expect(fs.readFileSync(path.join(__dirname, '../swagger-generated.json'), 'utf8')).toBe(JSON.stringify(document, null, 2) + '\n');
});

test('all schema references resolve inside this document', () => {
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (value.$ref) {
      expect(value.$ref).toMatch(/^#\/definitions\//);
      expect(document.definitions[value.$ref.slice('#/definitions/'.length)]).toBeDefined();
    }
    Object.values(value).forEach(visit);
  }
  visit(document);
});

test('path inputs are required and match each endpoint template', () => {
  for (const [url, operations] of Object.entries(document.paths)) {
    const names = [...url.matchAll(/\{([^}]+)\}/g)].map(match => match[1]).sort();
    for (const operation of Object.values(operations)) {
      const inputs = (operation.parameters || []).filter(parameter => parameter.in === 'path');
      expect(inputs.map(input => input.name).sort()).toEqual(names);
      for (const input of inputs) expect(input.required).toBe(true);
    }
  }
});

test('successful response bodies match current controller contracts', () => {
  const activity = document.paths['/trips/{tripId}/activities/{activityId}'];
  expect(activity.delete.responses['204'].schema).toBeUndefined();
  expect(activity.put.responses['200'].schema.$ref).toBe('#/definitions/Message');
  expect(document.paths['/expenses/{id}'].delete.responses['200'].schema.$ref).toBe('#/definitions/Message');
  expect(document.paths['/auth/me'].get.responses['200'].schema.$ref).toBe('#/definitions/SignedInUser');
  expect(document.paths['/trips/{tripId}/activities'].get.responses['200'].schema.type).toBe('array');
});

test('Expenses validation errors do not incorrectly require a message', () => {
  const res = document.paths['/trips/{tripId}/expenses'].post.responses['400'];
  expect(res.schema.$ref).toBe('#/definitions/ExpenseError');
  expect(document.definitions.ExpenseError.required || []).not.toContain('message');
  expect(document.definitions.ExpenseError.properties.errors.type).toBe('array');
});

test('Swagger 2 numeric boundaries use a boolean exclusiveMinimum', () => {
  const percent = document.definitions.ExpenseInput.properties.splits.items.properties.percent;
  expect(percent).toMatchObject({ minimum: 0, exclusiveMinimum: true, maximum: 100 });
});

test('Try it out follows the documentation host on localhost and Render', () => {
  expect(document.swagger).toBe('2.0');
  expect(document.basePath).toBe('/');
  expect(document.host).toBeUndefined();
  expect(document.schemes).toBeUndefined();
});

test('every trip, activity and expense operation documents 400, 401, 403, 404 and 500', () => {
  const protectedPaths = Object.entries(document.paths)
    .filter(([url]) => /^\/(trips|activities|expenses|users)/.test(url));
  expect(protectedPaths.length).toBeGreaterThan(0);
  for (const [url, operations] of protectedPaths) {
    for (const [method, operation] of Object.entries(operations)) {
      for (const code of ['400', '401', '403', '404', '500']) {
        if (!operation.responses[code]) throw new Error(`${method.toUpperCase()} ${url} is missing a ${code} response`);
      }
    }
  }
});

test('every operation that takes a JSON body documents 413 and 415', () => {
  for (const [url, operations] of Object.entries(document.paths)) {
    for (const [method, operation] of Object.entries(operations)) {
      const hasBody = (operation.parameters || []).some((parameter) => parameter.in === 'body');
      if (!hasBody) continue;
      for (const code of ['413', '415']) {
        if (!operation.responses[code]) throw new Error(`${method.toUpperCase()} ${url} is missing a ${code} response`);
      }
    }
  }
});