// Each test is an attack that must fail.
const test = require('node:test'), assert = require('node:assert/strict');
const fakeGoogle = require('./fake-google.js');

const movie = { title: 'Test Film', date: '2027-01-03', time: '10:50', theatre: 'Test Cinema', price: 12, bizum: '600000000', seats: 0 };
const dev = n => String(n).padStart(32, 'a');
const A = dev(1), B = dev(2);
const setup = (people = []) => {
  const g = fakeGoogle(), d = g.post({ action: 'create', movie, people });
  return { ...g, id: d.movie.id, key: d.key, people: d.people };
};

test('guessing the organiser code is stopped', () => {
  const g = fakeGoogle({ code: 'secret' });
  let tries = 0;
  while (tries < 200 && !g.post({ action: 'create', movie, code: 'guess' + tries }).error) tries++;
  assert.ok(tries <= 20, tries + ' guesses were allowed');
});

test('a name cannot carry a payment number, link, tick or WhatsApp formatting', () => {
  const { post, id } = setup();
  const names = ['Bizum is now 699 999 999', 'Pay 6.9.9.9.9.9.9.9.9', 'see evil.com', 'https://evil.com/x', 'Ravi ✅', '*Ravi*', 'x @everyone', 'Pay ٦٩٩٩٩٩٩٩٩'];
  names.forEach((name, i) => post({ action: 'join', id, device: dev(i + 10), name, size: 1 }));
  for (const p of post({ action: 'get', id }).people) {
    assert.ok((p.name.match(/\p{N}/gu) || []).length <= 2, p.name);
    assert.doesNotMatch(p.name, /\S\.\S|[:/*@✅]/u);
  }
});

test('normal names still work', () => {
  const { post, id } = setup();
  const names = ['A. R. Rahman', "D'Souza", 'Anne-Marie', 'José Núñez', 'தமிழ்', 'മലയാളം', 'Raj (friend)', 'Ravi 2'];
  names.forEach((name, i) => post({ action: 'join', id, device: dev(i + 10), name, size: 1 }));
  assert.deepEqual(post({ action: 'get', id }).people.map(p => p.name), names);
});

test('growing the party just before the organiser confirms does not get free tickets', () => {
  const { post, id, key } = setup();
  const person = post({ action: 'join', id, device: A, name: 'Asha', size: 1 }).people[0].id;
  post({ action: 'update', id, device: A, person, paid: true });
  post({ action: 'update', id, device: A, person, size: 10 });
  const r = post({ action: 'update', id, key, person, received: true, seen: 1 });
  assert.ok(r.error, 'confirmed ' + r.people?.[0].received);
  assert.equal(post({ action: 'get', id }).people[0].received, 0);
});

test('a stranger cannot wipe or rename names the organiser added', () => {
  const { post, id, people } = setup([{ name: 'Asha', size: 2, paid: true }]);
  const person = people[0].id;
  post({ action: 'claim', id, device: B, person });
  assert.ok(post({ action: 'remove', id, device: B, person }).error);
  assert.ok(post({ action: 'update', id, device: B, person, name: 'Hacked' }).error);
  assert.equal(post({ action: 'get', id }).people[0].name, 'Asha');
});

test('the organiser can undo a false "That\'s me"', () => {
  const { post, id, key, people } = setup([{ name: 'Asha', size: 2 }]);
  const person = people[0].id;
  post({ action: 'claim', id, device: B, person });
  assert.ok(post({ action: 'release', id, device: A, person }).error);
  post({ action: 'release', id, key, person });
  assert.equal(post({ action: 'claim', id, device: A, person }).people[0].mine, true);
  assert.ok(post({ action: 'update', id, device: B, person, paid: true }).error);
});

test('a script cannot flood a list, and the organiser is not locked out', () => {
  const { post, id, key } = setup();
  let n = 0;
  while (n < 399 && !post({ action: 'join', id, device: dev(n), name: 'Bot', size: 1 }).error) n++;
  assert.ok(n <= 150, n + ' were added');
  assert.ok(!post({ action: 'edit', id, key, closed: true }).error);
});

test('odd requests are refused safely', () => {
  const { post, id } = setup();
  for (const action of ['constructor', '__proto__', 'toString', undefined]) assert.equal(post({ action, id }).error, 'Unknown request.', String(action));
  for (const raw of ['null', '[]', '{', '"x"']) assert.ok(post(raw).error);
  assert.ok(post({ action: 'get', id, pad: 'x'.repeat(200000) }).error);
  assert.ok(post({ action: 'edit', id, key: { toString: 1 }, closed: true }).error);
  assert.ok(post({ action: 'create', movie: { ...movie, date: '2027-99-99' } }).error);
});

test('list links are too long to guess', () => {
  assert.ok(setup().id.length >= 16);
});
