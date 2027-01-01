// Movie list backend. Paste this whole file into a new project at script.new and
// deploy it as a web app (setup.html has the steps). It makes its own Google Sheet.
// The page also loads this file in practice mode, so both run the same rules.

// Optional. If set, only people who know this code can create a screening.
// Set it in Apps Script only, never in the public repository.
const ORGANISER_CODE = '';

const MOVIE_COLS = ['id', 'key', 'title', 'date', 'time', 'theatre', 'price', 'bizum', 'organiser', 'seats', 'note', 'closed', 'created'];
const PERSON_COLS = ['movie', 'id', 'device', 'name', 'size', 'paid', 'received', 'created'];
const MAX_PARTY = 20;
const MAX_ROWS = 400;
// A name the organiser added, later taken with "That's me". That person can pay
// and change the party size, but not rename or remove it.
const CLAIMED = 'c:';

class Problem extends Error {}

// "size" is how many people come. "paid" is how many tickets the person says
// they paid for, "received" how many the organiser has seen arrive.
function handle(req, store) {
  if (req.action === 'create') return createMovie(req, store);
  const movie = store.movie(String(req.id || ''));
  if (!movie) throw new Problem('This list was not found. Ask the organiser for the link again.');
  const admin = typeof req.key === 'string' && req.key.length > 20 && req.key === movie.key;
  const device = cleanDevice(req.device);
  const people = store.people(movie.id);

  if (req.action !== 'get') {
    const actions = { edit: editMovie, join, update: updatePerson, claim, release, remove: removePerson };
    if (!Object.prototype.hasOwnProperty.call(actions, String(req.action))) throw new Problem('Unknown request.');
    const action = actions[req.action];
    // Stops scripts from flooding a list. The organiser is never held back.
    if (!admin) slowDown('list' + movie.id, 150);
    action({ req, store, movie, admin, device, people });
  }
  return view(movie, store.people(movie.id), admin, device);
}

function createMovie(req, store) {
  if (ORGANISER_CODE) {
    if (!req.code) return { needCode: true, wrong: false };
    slowDown('code', 20);
    if (req.code !== ORGANISER_CODE) return { needCode: true, wrong: true };
  }
  const movie = Object.assign({ id: 'm' + randomId(18), key: 'k' + randomId(24), closed: '', created: new Date().toISOString() }, cleanMovie(req.movie || {}));
  const people = (Array.isArray(req.people) ? req.people : []).slice(0, MAX_ROWS).map(p => {
    const size = cleanSize(p.size);
    return newPerson(movie.id, '', cleanName(p.name), size, p.paid ? size : 0);
  });
  store.addMovie(movie);
  if (people.length) store.addPeople(people);
  return Object.assign(view(movie, people, true, ''), { key: movie.key });
}

function editMovie({ req, store, movie, admin }) {
  needAdmin(admin);
  if (req.movie) Object.assign(movie, cleanMovie(req.movie));
  if ('closed' in req) movie.closed = req.closed ? 'yes' : '';
  store.saveMovie(movie);
}

function join({ req, store, movie, admin, device, people }) {
  if (!device) throw new Problem('Please reload the page and try again.');
  const name = cleanName(req.name), size = cleanSize(req.size);
  // A repeated tap or a retry after a lost reply must not add the person twice.
  if (!admin && people.some(p => isMine(p, device) && p.name.toLowerCase() === name.toLowerCase())) return;
  if (movie.closed && !admin) throw new Problem('This list is closed. Message the organiser.');
  if (people.length >= MAX_ROWS) throw new Problem('This list is full.');
  checkSeats(movie, people, size);
  store.addPeople([newPerson(movie.id, req.forOther ? '' : device, name, size, 0)]);
}

function updatePerson({ req, store, movie, admin, device, people }) {
  const p = findPerson(people, req.person);
  if (!admin && !isMine(p, device)) throw new Problem('Only this person or the organiser can change this.');
  // The organiser confirms what was on their screen. If it changed since, they look again.
  if ('seen' in req && req.seen !== p.size) throw new Problem(p.name + ' just changed this to ' + p.size + '. Check the amount again.');
  if ('name' in req) {
    const name = cleanName(req.name);
    if (name !== p.name && !admin && p.device.startsWith(CLAIMED)) throw new Problem('The organiser added this name. Message them to change it.');
    p.name = name;
  }
  if ('size' in req) {
    const size = cleanSize(req.size);
    if (size !== p.size && !admin) {
      if (movie.closed) throw new Problem('This list is closed. Message the organiser to change it.');
      if (size < p.received) throw new Problem('The organiser already has your money for ' + p.received + '. Message them to bring fewer people.');
    }
    if (size > p.size) checkSeats(movie, people, size - p.size);
    p.size = size;
    p.paid = Math.min(p.paid, size);
    p.received = Math.min(p.received, size);
  }
  if ('paid' in req) p.paid = req.paid ? p.size : p.received;
  if ('received' in req) {
    needAdmin(admin);
    p.received = req.received ? p.size : 0;
    if (req.received) p.paid = p.size;
  }
  store.savePerson(p);
}

function claim({ req, store, device, people }) {
  const p = findPerson(people, req.person);
  if (!device) throw new Problem('Please reload the page and try again.');
  if (isMine(p, device)) return;
  if (p.device) throw new Problem('Someone already said this is them. Message the organiser.');
  p.device = CLAIMED + device;
  store.savePerson(p);
}

// Undoes "That's me", after a wrong tap or when someone changes phone.
function release({ req, store, admin, people }) {
  needAdmin(admin);
  const p = findPerson(people, req.person);
  p.device = '';
  store.savePerson(p);
}

function removePerson({ req, store, admin, device, people }) {
  const p = people.find(x => x.id === req.person);
  if (!p) return;
  if (!admin && !isMine(p, device)) throw new Problem('Only this person or the organiser can do this.');
  if (!admin && p.device.startsWith(CLAIMED)) throw new Problem('The organiser added this name. Message them to cancel.');
  if (!admin && p.received) throw new Problem('The organiser already has your money. Message them to cancel.');
  store.removePerson(p);
}

// Never send device ids or the organiser key back to the page.
function view(movie, people, admin, device) {
  const m = Object.assign({}, movie, { closed: !!movie.closed });
  delete m.key;
  return {
    movie: m, admin,
    people: people.map(p => ({ id: p.id, name: p.name, size: p.size, paid: p.paid, received: p.received, mine: isMine(p, device), free: !p.device })),
  };
}

function newPerson(movie, device, name, size, paid) {
  return { movie, id: 'p' + randomId(9), device, name, size, paid, received: 0, created: new Date().toISOString() };
}
function findPerson(people, id) {
  const p = people.find(x => x.id === id);
  if (!p) throw new Problem('That name is no longer on the list.');
  return p;
}
function isMine(p, device) {
  return !!device && (p.device === device || p.device === CLAIMED + device);
}
// Counts requests in 10-minute blocks. Practice mode has no cache and needs no limit.
function slowDown(name, max) {
  if (typeof CacheService === 'undefined') return;
  const cache = CacheService.getScriptCache(), slot = name + '-' + Math.floor(Date.now() / 600000);
  const n = Number(cache.get(slot)) || 0;
  if (n >= max) throw new Problem('Too many tries. Please wait 10 minutes.');
  cache.put(slot, String(n + 1), 900);
}
function needAdmin(admin) {
  if (!admin) throw new Problem('Only the organiser can do this.');
}
function checkSeats(movie, people, extra) {
  if (!movie.seats) return;
  const left = movie.seats - people.reduce((n, p) => n + p.size, 0);
  if (extra > left) throw new Problem(left > 0 ? 'Only ' + left + (left === 1 ? ' seat is' : ' seats are') + ' left.' : 'All seats are taken. Message the organiser.');
}
function cleanText(v, max) {
  // A leading = + - or @ would turn into a formula in the sheet.
  return Array.from(String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s=+\-@']+/, '')).slice(0, max).join('').trim();
}
function cleanName(v) {
  // Names are copied into the WhatsApp group, so they must not be able to carry
  // a phone number, a link, a fake tick or formatting.
  let name = cleanText(v, 80).replace(/[^\p{L}\p{M}\p{N} .'’()&-]/gu, ' ').replace(/(\p{M}{4})\p{M}+/gu, '$1').replace(/\.(?=\S)/g, '. ');
  if ((name.match(/\p{N}/gu) || []).length > 2) name = name.replace(/\p{N}/gu, ' ');
  name = cleanText(name, 40);
  if (!/\p{L}/u.test(name)) throw new Problem('Please write a name, using letters.');
  return name;
}
function cleanSize(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > MAX_PARTY) throw new Problem('Choose between 1 and ' + MAX_PARTY + ' people.');
  return n;
}
function cleanDevice(v) {
  return /^[a-z0-9]{16,40}$/.test(v || '') ? v : '';
}
function cleanMovie(m) {
  const out = {
    title: cleanText(m.title, 80), date: String(m.date || ''), time: String(m.time || ''), theatre: cleanText(m.theatre, 80),
    price: Math.round(Number(m.price) * 100) / 100, bizum: String(m.bizum || '').replace(/\D/g, '').replace(/^(00)?34(?=\d{9}$)/, ''),
    organiser: cleanText(m.organiser, 40), seats: Number(m.seats) || 0, note: cleanText(m.note, 300),
  };
  if (!out.title) throw new Problem('Please write the movie name.');
  if (!/^\d{4}-\d\d-\d\d$/.test(out.date) || isNaN(new Date(out.date + 'T12:00:00'))) throw new Problem('Please choose the date.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(out.time)) throw new Problem('Please choose the time.');
  if (!out.theatre) throw new Problem('Please write the theatre.');
  if (!(out.price >= 0 && out.price <= 500)) throw new Problem('Please check the ticket price.');
  if (!/^\d{9}$/.test(out.bizum)) throw new Problem('The Bizum number needs 9 digits.');
  if (!Number.isInteger(out.seats) || out.seats < 0 || out.seats > 5000) throw new Problem('Please check the number of seats.');
  return out;
}
function randomId(n) {
  let s = '';
  if (typeof Utilities !== 'undefined') while (s.length < n) s += Utilities.getUuid().replace(/-/g, '');
  else while (s.length < n) s += crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Math.random().toString(16).slice(2);
  return s.slice(0, n);
}

// ---- Google Sheet storage ----

function doGet() {
  return reply({ ok: true, message: 'The movie list backend is running.' });
}

function doPost(e) {
  let lock;
  try {
    const body = e.postData.contents;
    if (body.length > 100000) throw new Problem('That is too much text.');
    const req = JSON.parse(body);
    if (!req || typeof req !== 'object') throw new Problem('Unknown request.');
    if (req.action !== 'get') {
      lock = LockService.getScriptLock();
      if (!lock.tryLock(20000)) throw new Problem('Lots of people are saving right now. Please try again.');
    }
    const result = handle(req, sheetStore());
    SpreadsheetApp.flush();
    return reply(result);
  } catch (err) {
    if (!(err instanceof Problem)) console.error(err);
    return reply({ error: err instanceof Problem ? err.message : 'Something went wrong. Please try again.' });
  } finally {
    if (lock) lock.releaseLock();
  }
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function sheetStore() {
  // Uses the sheet the script was opened from, or the one it made earlier.
  const props = PropertiesService.getScriptProperties(), saved = props.getProperty('SHEET_ID');
  let book = SpreadsheetApp.getActiveSpreadsheet() || (saved ? SpreadsheetApp.openById(saved) : null);
  const table = (name, cols, numbers) => {
    const open = () => {
      if (!book) {
        book = SpreadsheetApp.create('Movie List data');
        props.setProperty('SHEET_ID', book.getId());
      }
      let sheet = book.getSheetByName(name);
      if (!sheet) {
        sheet = book.insertSheet(name);
        sheet.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
        sheet.setFrozenRows(1);
      }
      return sheet;
    };
    // Everything is stored as plain text, so the sheet cannot reformat dates or phone numbers.
    const write = (sheet, row, items) => sheet.getRange(row, 1, items.length, cols.length).setNumberFormat('@').setValues(items.map(o => cols.map(c => String(o[c]))));
    return {
      all() {
        const sheet = book && book.getSheetByName(name);
        if (!sheet || sheet.getLastRow() < 2) return [];
        return sheet.getRange(2, 1, sheet.getLastRow() - 1, cols.length).getDisplayValues().map((r, i) => {
          const o = {};
          cols.forEach((c, j) => { o[c] = numbers.includes(c) ? Number(r[j]) || 0 : r[j]; });
          Object.defineProperty(o, 'row', { value: i + 2 });
          return o;
        });
      },
      add(items) {
        const sheet = open(), start = sheet.getLastRow() + 1, missing = start + items.length - 1 - sheet.getMaxRows();
        if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missing);
        write(sheet, start, items);
      },
      save(o) { write(open(), o.row, [o]); },
      remove(o) { open().deleteRow(o.row); },
    };
  };
  const movies = table('Movies', MOVIE_COLS, ['price', 'seats']);
  const people = table('People', PERSON_COLS, ['size', 'paid', 'received']);
  return {
    movie: id => movies.all().find(m => m.id && m.id === id),
    addMovie: m => movies.add([m]),
    saveMovie: m => movies.save(m),
    people: id => people.all().filter(p => p.movie === id),
    addPeople: list => people.add(list),
    savePerson: p => people.save(p),
    removePerson: p => people.remove(p),
  };
}
