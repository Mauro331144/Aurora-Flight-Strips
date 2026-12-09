const crypto = require('node:crypto');
const { COMMANDS } = require('../aurora/protocol');

// Relay (README "Relay"): the agent on the controller's PC (agent.js) signs in to the broker
// (broker.js) with a secret key it keeps next to its exe. The iPad's address contains only a hash
// of it - the link a controller saves on the Home Screen never reveals the key, so it cannot be
// used to pose as that agent. 128 bit: not guessable.
const sessionIdFor = (key) => crypto.createHash('sha256').update(String(key)).digest('hex').slice(0, 32);
const newAgentKey = () => crypto.randomBytes(32).toString('hex');
const SESSION_ID = /^[0-9a-f]{32}$/;
const AGENT_KEY = /^[0-9a-f]{64}$/;
const PROTOCOL_VERSION = 1;

// The commands this tool sends Aurora (aurora/protocol.js) - the agent passes nothing else on, so
// whoever might take over the relay still cannot do more on a controller's Aurora than the tool does.
const ALLOWED_COMMANDS = new Set(Object.values(COMMANDS));
const MAX_LINE = 4096;

// Broker -> Aurora direction, line by line (CR/LF framed, like AuroraClient writes it). Returns the
// lines to pass on and the command codes that were held back. A line that never ends is dropped.
function createCommandFilter(allowed = ALLOWED_COMMANDS) {
  let buffer = '';
  return (chunk) => {
    buffer += chunk;
    let pass = '';
    const blocked = [];
    let i;
    while ((i = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, i + 1);
      buffer = buffer.slice(i + 1);
      const code = line.replace(/\r?\n$/, '').split(';')[0];
      if (allowed.has(code)) pass += line;
      else blocked.push(code.slice(0, 16));
    }
    if (buffer.length > MAX_LINE) {
      blocked.push('(overlong line)');
      buffer = '';
    }
    return { pass, blocked };
  };
}

module.exports = { sessionIdFor, newAgentKey, createCommandFilter, SESSION_ID, AGENT_KEY, PROTOCOL_VERSION, ALLOWED_COMMANDS };

// `node src/relay/common.js`
if (require.main === module) {
  const assert = require('node:assert/strict');
  const key = newAgentKey();
  assert.match(key, AGENT_KEY);
  assert.match(sessionIdFor(key), SESSION_ID);
  assert.equal(sessionIdFor(key), sessionIdFor(key), 'stable: the saved iPad link keeps working');
  assert.notEqual(sessionIdFor(key), sessionIdFor(newAgentKey()));
  assert.ok(!key.includes(sessionIdFor(key)), 'the link is not a piece of the key');

  const filter = createCommandFilter();
  assert.deepEqual(filter('#TR\r\n#TRPOS;DLH4'), { pass: '#TR\r\n', blocked: [] }, 'a line is passed on once it is complete');
  assert.deepEqual(filter('00\r\n'), { pass: '#TRPOS;DLH400\r\n', blocked: [] });
  assert.deepEqual(filter('#MSGPM;DLH400;hello\r\n#QUIT\r\n#TRAS;X\n'), { pass: '#MSGPM;DLH400;hello\r\n#TRAS;X\n', blocked: ['#QUIT'] });
  assert.deepEqual(filter('garbage\r\n').blocked, ['garbage'], 'no command code, nothing for Aurora');
  assert.deepEqual(filter('#TR;'.padEnd(MAX_LINE + 10, 'x')).blocked, ['(overlong line)']);
  assert.deepEqual(filter('#TR\r\n'), { pass: '#TR\r\n', blocked: [] }, 'and the filter goes on after it');
  for (const code of ['#TR', '#TRPOS', '#FP', '#LBALT', '#LBGTE', '#MSGFR', '#CONN', '#BAY', '#METAR']) assert.ok(ALLOWED_COMMANDS.has(code), code);
  console.log('relay/common: ok');
}
