// Seeds a fresh dev homeserver with test users, a space, and rooms with a few
// days of history. Called by dev/serve.mjs.
import http from 'node:http';

const SERVER = 'cinny.test';
const AS_TOKEN = 'cinny-dev-seed';
const REGISTRATION_TOKEN = 'cinny-dev';
const DAY = 24 * 60 * 60 * 1000;

export const PASSWORD = 'cinny-dev';
export const USERS = ['alice', 'bob'];

const mxid = (name) => `@${name}:${SERVER}`;

function request(socketPath, method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(
      {
        socketPath,
        method,
        path,
        headers: {
          Authorization: `Bearer ${AS_TOKEN}`,
          'Content-Type': 'application/json',
        },
      },
      (res) => {
        let text = '';
        res.on('data', (chunk) => {
          text += chunk;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            reject(new Error(`Failed to ${method} ${path}: ${res.statusCode} ${text}`));
            return;
          }
          resolve(JSON.parse(text));
        });
      }
    );
    req.on('error', reject);
    req.end(data);
  });
}

export async function seed(socketPath) {
  let txn = 0;
  // Calls the client API as `user`, backdated to `ts` when given.
  const as = (user, method, path, body, ts) => {
    const query = new URLSearchParams({ user_id: mxid(user) });
    if (ts !== undefined) query.set('ts', String(ts));
    const sep = path.includes('?') ? '&' : '?';
    return request(socketPath, method, `/_matrix/client/v3${path}${sep}${query}`, body);
  };
  const send = async (user, roomId, content, ts) => {
    txn += 1;
    const path = `/rooms/${encodeURIComponent(roomId)}/send/m.room.message/seed${txn}`;
    const { event_id: eventId } = await as(user, 'PUT', path, content, ts);
    return eventId;
  };
  const text = (body) => ({ msgtype: 'm.text', body });

  for (const name of USERS) {
    await request(socketPath, 'POST', '/_matrix/client/v3/register', {
      username: name,
      password: PASSWORD,
      auth: { type: 'm.login.registration_token', token: REGISTRATION_TOKEN },
      inhibit_login: true,
    });
    const displayname = name[0].toUpperCase() + name.slice(1);
    await as(name, 'PUT', `/profile/${encodeURIComponent(mxid(name))}/displayname`, {
      displayname,
    });
  }

  const createRoom = async (options) => {
    const { room_id: roomId } = await as('alice', 'POST', '/createRoom', {
      preset: 'private_chat',
      invite: [mxid('bob')],
      ...options,
    });
    await as('bob', 'POST', `/join/${encodeURIComponent(roomId)}`, {});
    return roomId;
  };

  const spaceId = await createRoom({
    name: 'Test Space',
    creation_content: { type: 'm.space' },
  });
  const general = await createRoom({ name: 'General', topic: 'Test history' });
  const encrypted = await createRoom({
    name: 'Encrypted',
    initial_state: [
      { type: 'm.room.encryption', state_key: '', content: { algorithm: 'm.megolm.v1.aes-sha2' } },
    ],
  });
  for (const roomId of [general, encrypted]) {
    await as(
      'alice',
      'PUT',
      `/rooms/${encodeURIComponent(spaceId)}/state/m.space.child/${encodeURIComponent(roomId)}`,
      {
        via: [SERVER],
      }
    );
  }

  const dm = await createRoom({ is_direct: true });
  await as('alice', 'PUT', `/user/${encodeURIComponent(mxid('alice'))}/account_data/m.direct`, {
    [mxid('bob')]: [dm],
  });
  await as('bob', 'PUT', `/user/${encodeURIComponent(mxid('bob'))}/account_data/m.direct`, {
    [mxid('alice')]: [dm],
  });

  // General: one exchange per day for four days, with room changes on day 2, ending
  // with an edit, a reply, a thread, and messages Alice hasn't read.
  const now = Date.now();
  let ts = now - 4 * DAY;
  const tick = (ms = 60 * 1000) => {
    ts += ms;
    return ts;
  };
  for (let day = 4; day >= 1; day -= 1) {
    ts = now - day * DAY;
    await send('alice', general, text(`Good morning, day ${5 - day}`), tick());
    await send('bob', general, text('Hey Alice.'), tick());
    await send('bob', general, text('Anything new today?'), tick());
    if (day === 3) {
      const state = `/rooms/${encodeURIComponent(general)}/state`;
      await as('alice', 'PUT', `${state}/m.room.topic/`, { topic: 'Seeded test history' }, tick());
      const powerLevels = await as('alice', 'GET', `${state}/m.room.power_levels/`);
      powerLevels.users[mxid('bob')] = 50;
      await as('alice', 'PUT', `${state}/m.room.power_levels/`, powerLevels, tick());
    }
  }
  ts = now - 2 * 60 * 60 * 1000;
  const typo = await send('alice', general, text('Ths has a typo'), tick());
  await send(
    'alice',
    general,
    {
      ...text('* This has a typo, fixed'),
      'm.new_content': text('This has a typo, fixed'),
      'm.relates_to': { rel_type: 'm.replace', event_id: typo },
    },
    tick()
  );
  await send(
    'bob',
    general,
    {
      ...text('Replying to the edited message'),
      'm.relates_to': { 'm.in_reply_to': { event_id: typo } },
    },
    tick()
  );
  const root = await send('alice', general, text('Thread root: replies go in the thread'), tick());
  for (const [user, body] of [
    ['bob', 'First thread reply'],
    ['alice', 'Second thread reply'],
    ['bob', 'Third thread reply'],
  ]) {
    await send(
      user,
      general,
      {
        ...text(body),
        'm.relates_to': {
          rel_type: 'm.thread',
          event_id: root,
          is_falling_back: true,
          'm.in_reply_to': { event_id: root },
        },
      },
      tick()
    );
  }
  const lastRead = await send('alice', general, text('Catching up later'), tick());
  await as(
    'alice',
    'POST',
    `/rooms/${encodeURIComponent(general)}/receipt/m.read/${encodeURIComponent(lastRead)}`,
    {}
  );
  await send('bob', general, text('Unread message one'), tick());
  await send('bob', general, text('Unread message two'), tick());

  ts = now - 60 * 60 * 1000;
  await send('bob', dm, text('Hi, this is a direct message.'), tick());
  await send('alice', dm, text('Hi Bob.'), tick());
}
