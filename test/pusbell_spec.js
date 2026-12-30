const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');

// replace node-fetch, so that no test sends a real notification
let fetchMock;
const fetchPath = require.resolve('node-fetch');
require.cache[fetchPath] = {
  id: fetchPath, filename: fetchPath, loaded: true, exports: (...args) => fetchMock(...args),
};

const pushbellNode = require('../pushbell');
const pushbellConfigNode = require('../pushbell-config');

const API_KEY = 'secret-test-key';

function load(nodeModule, config, { credentials, nodes = {} } = {}) {
  let Type;
  let options;
  const RED = {
    nodes: {
      createNode: (node, n) => {
        const emitter = new EventEmitter();
        Object.assign(node, {
          id: n.id,
          credentials,
          statuses: [],
          warnings: [],
          on: emitter.on.bind(emitter),
          status: (status) => node.statuses.push(status),
          warn: (warning) => node.warnings.push(warning),
          input: (msg) => new Promise((resolve) => {
            emitter.emit('input', msg, () => {}, resolve);
          }),
        });
      },
      getNode: (id) => nodes[id],
      registerType: (name, type, opts) => {
        Type = type;
        options = opts;
      },
    },
  };
  nodeModule(RED);
  return { node: new Type(config), options };
}

const loadPushbell = () => load(
  pushbellNode,
  { id: 'n1', name: 'pushbell', config: 'c1' },
  { nodes: { c1: { apiKey: API_KEY } } },
).node;

const payload = { title: 'Title', description: 'Description' };

describe('pushbell node', () => {
  let calls;

  beforeEach(() => {
    calls = [];
    fetchMock = async (url, options) => {
      calls.push({ url, options });
      return { status: 200, text: async () => 'Notification successfully created' };
    };
  });

  it('sends the notification with the API key and a timeout', async () => {
    const node = loadPushbell();
    assert.strictEqual(await node.input({ payload }), undefined);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].url, 'https://www.pushbell.info/api/createNotification');
    assert.strictEqual(calls[0].options.headers.Authorization, API_KEY);
    assert.deepStrictEqual(JSON.parse(calls[0].options.body), payload);
    assert.ok(calls[0].options.timeout > 0);
    assert.deepStrictEqual(node.statuses.at(-1), {
      fill: 'green', shape: 'dot', text: '200 Notification successfully created',
    });
  });

  it('shows an error status of the API', async () => {
    fetchMock = async () => ({ status: 401, text: async () => 'Unauthorized' });
    const node = loadPushbell();
    assert.strictEqual(await node.input({ payload }), undefined);
    assert.deepStrictEqual(node.statuses.at(-1), {
      fill: 'red', shape: 'dot', text: '401 Unauthorized',
    });
  });

  it('reports a failed request instead of crashing Node-RED', async () => {
    fetchMock = async () => { throw new Error('getaddrinfo ENOTFOUND'); };
    const node = loadPushbell();
    const error = await node.input({ payload });
    assert.match(error.message, /ENOTFOUND/);
    assert.strictEqual(node.statuses.at(-1).fill, 'red');
  });

  it('reports a missing payload instead of crashing Node-RED', async () => {
    const node = loadPushbell();
    for (const invalid of [undefined, null, 'text']) {
      // eslint-disable-next-line no-await-in-loop
      assert.match((await node.input({ payload: invalid })).message, /msg\.payload/);
    }
    assert.strictEqual(calls.length, 0);
  });

  it('does not reveal the API key in errors', async () => {
    fetchMock = async () => { throw new TypeError(`${API_KEY} is not a legal HTTP header value`); };
    const node = loadPushbell();
    const error = await node.input({ payload });
    assert.ok(!error.message.includes(API_KEY));
    assert.ok(!JSON.stringify(node.statuses).includes(API_KEY));
  });
});

describe('pushbell-config node', () => {
  it('registers the API key as password credential', () => {
    const { options } = load(pushbellConfigNode, { id: 'c1', name: 'config' });
    assert.strictEqual(options.credentials.apiToken.type, 'password');
  });

  it('prefers the credential', () => {
    const { node } = load(
      pushbellConfigNode,
      { id: 'c1', name: 'config', apiKey: 'legacy' },
      { credentials: { apiToken: API_KEY } },
    );
    assert.strictEqual(node.apiKey, API_KEY);
    assert.strictEqual(node.warnings.length, 0);
  });

  it('still supports the plain text key of existing flows, with a warning', () => {
    const { node } = load(pushbellConfigNode, { id: 'c1', name: 'config', apiKey: 'legacy' });
    assert.strictEqual(node.apiKey, 'legacy');
    assert.strictEqual(node.warnings.length, 1);
    assert.ok(!node.warnings[0].includes('legacy'));
  });
});
