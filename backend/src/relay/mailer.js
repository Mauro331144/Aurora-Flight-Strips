// The owner's mail (README "Airport library"): a change that needs his decision arrives as one mail - what is
// different and a link to the review page (libraryRoutes.js). Sent through Gmail with an app password; without
// SMTP_USER, SMTP_PASS and PUBLIC_URL nothing is sent and the changes wait on the server (the broker says so at start).
// The link comes from PUBLIC_URL only - never from a request header: whoever publishes must not be able to steer where
// the owner's review link points.

// transport: anything with sendMail(options) - the tests; otherwise nodemailer is loaded when it is needed
function createNotifier({ user, pass, host = 'smtp.gmail.com', port = 465, to, publicUrl, transport }) {
  const base = String(publicUrl || '').replace(/\/+$/, '');
  const mail = transport || (user && pass && base ? require('nodemailer').createTransport({ host, port, secure: port === 465, auth: { user, pass } }) : null);
  return {
    enabled: Boolean(mail),
    // the statistics (relay/stats.js): { subject, text }
    report: ({ subject, text }) => mail.sendMail({ from: `Aurora-Relay <${user}>`, to: to || user, subject, text }),
    // { token, icao, name, contributor, reasons[], changes[] } - the entry of the waiting change
    proposal: ({ token, icao, name, contributor, reasons, changes }) =>
      mail.sendMail({
        from: `Aurora-Bibliothek <${user}>`,
        to: to || user,
        subject: `Aurora-Bibliothek: Änderung an ${icao} wartet auf Freigabe`,
        text: [
          `Für ${icao} (${name}) wartet eine Änderung auf deine Freigabe.`,
          `Von: ${contributor || 'ohne Namen'}`,
          '',
          'Warum sie deine Freigabe braucht:',
          ...reasons.map((r) => `- ${r}`),
          ...(changes.length ? ['', 'Außerdem geändert:', ...changes.slice(0, 15).map((c) => `- ${c}`), ...(changes.length > 15 ? [`- ... und ${changes.length - 15} weitere`] : [])] : []),
          '',
          'Prüfen und entscheiden (Freigeben oder Ablehnen):',
          `${base}/library/review/${token}`,
          '',
          'Bis du entscheidest, sehen alle anderen weiter die bisherige Fassung. Wer die Änderung gemacht hat, arbeitet mit seiner eigenen Fassung weiter.',
        ].join('\n'),
      }),
  };
}

module.exports = { createNotifier };

// `node src/relay/mailer.js --send-test` (on the server: docker compose exec relay node src/relay/mailer.js --send-test)
// sends one test mail with the SMTP_* settings of the environment: to see that Gmail takes them before a real change waits.
if (require.main === module && process.argv.includes('--send-test')) {
  const notifier = createNotifier({
    user: process.env.SMTP_USER, pass: process.env.SMTP_PASS, host: process.env.SMTP_HOST || undefined,
    port: parseInt(process.env.SMTP_PORT || '465', 10), to: process.env.NOTIFY_TO, publicUrl: process.env.PUBLIC_URL,
  });
  if (!notifier.enabled) {
    console.log('Keine Mail eingerichtet: SMTP_USER, SMTP_PASS und PUBLIC_URL müssen in der .env stehen (und der Dienst danach neu gestartet sein).');
    process.exit(1);
  }
  notifier
    .proposal({ token: '0'.repeat(32), icao: 'TEST', name: 'Testmail', contributor: 'Aurora-Relay', reasons: ['Das ist nur eine Testmail - es wartet nichts auf dich.'], changes: [] })
    .then(() => console.log(`Testmail an ${process.env.NOTIFY_TO || process.env.SMTP_USER} gesendet - Posteingang und Spam-Ordner ansehen.`))
    .catch((err) => {
      console.log(`Das Senden hat nicht geklappt: ${err.message}`);
      process.exit(1);
    });
}

// `node src/relay/mailer.js` - the text of the mail, and one real nodemailer session against a small SMTP server of its own.
if (require.main === module && !process.argv.includes('--send-test')) {
  const assert = require('node:assert/strict');
  const net = require('node:net');
  const entry = { token: 'ab'.repeat(16), icao: 'EDDM', name: 'Munich', contributor: 'Max', reasons: ['taxi.outStands: 1 deleted (A2)'], changes: ['transitionAltitudeFt: 5000 -> 6000'] };

  (async () => {
    assert.equal(createNotifier({ publicUrl: 'https://relay.example' }).enabled, false, 'no credentials, no mail');
    assert.equal(createNotifier({ user: 'o@example.com', pass: 'x' }).enabled, false, 'no PUBLIC_URL, no link, no mail');

    const sent = [];
    await createNotifier({ user: 'owner@example.com', publicUrl: 'https://relay.example/', transport: { sendMail: async (m) => sent.push(m) } }).proposal(entry);
    assert.equal(sent[0].to, 'owner@example.com');
    assert.match(sent[0].subject, /EDDM/);
    assert.ok(sent[0].text.includes(`https://relay.example/library/review/${entry.token}`), 'the review link');
    assert.ok(sent[0].text.includes('- taxi.outStands: 1 deleted (A2)') && sent[0].text.includes('- transitionAltitudeFt: 5000 -> 6000'));
    await createNotifier({ user: 'owner@example.com', publicUrl: 'https://relay.example', transport: { sendMail: async (m) => sent.push(m) } }).report({ subject: 'S', text: 'T' });
    assert.deepEqual([sent[1].to, sent[1].subject, sent[1].text], ['owner@example.com', 'S', 'T'], 'the statistics mail goes to the owner');

    // a real SMTP session: greeting, EHLO, AUTH PLAIN, MAIL/RCPT, DATA, QUIT
    const seen = [];
    let data = '';
    const server = net.createServer((socket) => {
      let inData = false;
      let buffer = '';
      socket.write('220 test ESMTP\r\n');
      socket.on('data', (chunk) => {
        buffer += chunk;
        for (let end = buffer.indexOf('\r\n'); end >= 0; end = buffer.indexOf('\r\n')) {
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          if (inData) {
            if (line === '.') {
              inData = false;
              socket.write('250 queued\r\n');
            } else data += `${line}\r\n`;
            continue;
          }
          seen.push(line);
          if (line.startsWith('EHLO')) socket.write('250-test\r\n250 AUTH PLAIN\r\n');
          else if (line.startsWith('AUTH PLAIN')) socket.write('235 ok\r\n');
          else if (line === 'DATA') {
            inData = true;
            socket.write('354 go\r\n');
          } else if (line === 'QUIT') socket.end('221 bye\r\n');
          else socket.write('250 ok\r\n');
        }
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const notifier = createNotifier({ user: 'owner@example.com', pass: 'secret', host: '127.0.0.1', port: server.address().port, publicUrl: 'https://relay.example', to: 'me@example.com' });
      assert.equal(notifier.enabled, true);
      await notifier.proposal(entry);
    } finally {
      server.close();
    }
    assert.ok(seen.includes('MAIL FROM:<owner@example.com>') && seen.includes('RCPT TO:<me@example.com>'), seen.join(' | '));
    const text = data.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    assert.ok(text.includes(`https://relay.example/library/review/${entry.token}`), 'the link survives the mail encoding');
    assert.ok(text.includes('taxi.outStands: 1 deleted (A2)'));
    console.log('relay/mailer: ok');
  })().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
