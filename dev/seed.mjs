// Seeds a fresh dev homeserver with test users, a space, and rooms with a few
// days of history. Called by dev/serve.mjs.
import http from 'node:http';

const SERVER = 'cinny.test';
const AS_TOKEN = 'cinny-dev-seed';
const REGISTRATION_TOKEN = 'cinny-dev';
const DAY = 24 * 60 * 60 * 1000;

export const PASSWORD = 'cinny-dev';
export const USERS = ['alice', 'bob', 'carol'];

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

  const createRoom = async (options, members = ['bob']) => {
    const { room_id: roomId } = await as('alice', 'POST', '/createRoom', {
      preset: 'private_chat',
      invite: members.map(mxid),
      ...options,
    });
    for (const member of members) {
      await as(member, 'POST', `/join/${encodeURIComponent(roomId)}`, {});
    }
    return roomId;
  };
  // Marks `eventId` read by `user`, in `threadId` when given.
  const markRead = (user, roomId, eventId, threadId) =>
    as(
      user,
      'POST',
      `/rooms/${encodeURIComponent(roomId)}/receipt/m.read/${encodeURIComponent(eventId)}`,
      threadId ? { thread_id: threadId } : {}
    );

  const spaceId = await createRoom(
    {
      name: 'Test Space',
      creation_content: { type: 'm.space' },
    },
    ['bob', 'carol']
  );
  const general = await createRoom({ name: 'General', topic: 'Test history' }, ['bob', 'carol']);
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
  // with an edit, a reply, two threads, and messages Alice hasn't read. Bob has read
  // everything; Carol has read as far as Alice, and part of the first thread.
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
  const threadReply = (user, threadRoot, body) =>
    send(
      user,
      general,
      {
        ...text(body),
        'm.relates_to': {
          rel_type: 'm.thread',
          event_id: threadRoot,
          is_falling_back: true,
          'm.in_reply_to': { event_id: threadRoot },
        },
      },
      tick()
    );
  const root = await send('alice', general, text('Thread root: replies go in the thread'), tick());
  const otherRoot = await send('carol', general, text('Another thread root'), tick());
  // Replies alternate between the two threads, so the main timeline collapses them.
  const threadReplies = [];
  threadReplies.push(await threadReply('bob', root, 'First thread reply'));
  await threadReply('carol', otherRoot, 'First reply in the other thread');
  threadReplies.push(await threadReply('alice', root, 'Second thread reply'));
  await threadReply('bob', otherRoot, 'Second reply in the other thread');
  await threadReply('carol', otherRoot, 'Third reply in the other thread');
  threadReplies.push(await threadReply('bob', root, 'Third thread reply'));
  const lastRead = await send('alice', general, text('Catching up later'), tick());
  await markRead('alice', general, lastRead);
  await markRead('carol', general, lastRead);
  await markRead('carol', general, threadReplies[0], root);
  await markRead('bob', general, threadReplies[2], root);
  await send('bob', general, text('Unread message one'), tick());
  const latest = await send('bob', general, text('Unread message two'), tick());
  await markRead('bob', general, latest);

  ts = now - 60 * 60 * 1000;
  await send('bob', dm, text('Hi, this is a direct message.'), tick());
  await send('alice', dm, text('Hi Bob.'), tick());
}
