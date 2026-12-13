import { randomBytes, randomUUID, scryptSync } from 'node:crypto';

const adminRole = 'super_admin';
const sellerRole = 'seller';
const legacyProfiles = ['1', '2', '3', '4'];
const profileColumn = `sales_profile_id TEXT CHECK (
  sales_profile_id IS NULL OR (sales_profile_id GLOB '[1-9]*' AND sales_profile_id NOT GLOB '*[^0-9]*')
)`;
const sellerFields = 'id, name, email, role, active, sales_profile_id AS "salesProfileId"';

export class AccountRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const activityPageSize = 50;
const activityActions = new Set([
  'login','logout','created','updated','deactivated','reactivated','profile_linked','profile_unlinked','profile_changed',
  'google_linked','google_unlinked',
]);
const activityDayLength = 86_400_000;
const activityDayFormat = new Intl.DateTimeFormat('en-US', {
  timeZone:'Europe/Zagreb', calendar:'gregory', year:'numeric', month:'numeric', day:'numeric', era:'short',
});

function activityDate(value) {
  if (!value) return null;
  const date = Date.parse(value+'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date) ||
      new Date(date).toISOString().slice(0,10)!==value) {
    throw new AccountRequestError(400,'Unesi valjani datum.');
  }
  return date;
}

function zagrebDayStart(utcDay) {
  const date = new Date(utcDay);
  const target = date.getUTCFullYear()*10000+(date.getUTCMonth()+1)*100+date.getUTCDate();
  let before = utcDay-activityDayLength, after = utcDay+activityDayLength;
  // Find the first instant of the local date even when daylight saving changes its length.
  while (after-before>1) {
    const middle = Math.floor((before+after)/2);
    const parts = Object.fromEntries(activityDayFormat.formatToParts(middle).map(({type,value})=>[type,value]));
    const year = parts.era==='BC'?1-Number(parts.year):Number(parts.year);
    if (year*10000+Number(parts.month)*100+Number(parts.day)<target) before=middle;
    else after=middle;
  }
  return after;
}

function activityCursor(value) {
  if (!value) return null;
  try {
    if (!/^[\w-]{1,320}$/.test(value)) throw new Error();
    const cursor = JSON.parse(Buffer.from(value,'base64url').toString('utf8'));
    if (Array.isArray(cursor) && cursor.length===3 && Number.isSafeInteger(cursor[0]) &&
        [0,1].includes(cursor[1]) && typeof cursor[2]==='string' && /^[\w-]{1,128}$/.test(cursor[2])) return cursor;
  } catch {
    // Malformed cursors use the same response as unrecognized cursor fields.
  }
  throw new AccountRequestError(400,'Poveznica za starije događaje nije valjana.');
}

function transact(db, operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function passwordCredentials(password) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') };
}

function normalizeEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AccountRequestError(400, 'Unesi valjanu adresu e-pošte.');
  }
  return email;
}

function parseSeller(input, create) {
  const allowed = ['name', 'email', 'password', 'salesProfileId'];
  if (!create) allowed.push('active');
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !allowed.includes(key)) || !Object.keys(input).length) {
    throw new AccountRequestError(400, 'Podaci o računu nisu valjani.');
  }

  const values = {};
  if (create || Object.hasOwn(input, 'name')) {
    values.name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!values.name || values.name.length > 100) throw new AccountRequestError(400, 'Ime mora imati od 1 do 100 znakova.');
  }
  if (create || Object.hasOwn(input, 'email')) values.email = normalizeEmail(input.email);
  if (create || Object.hasOwn(input, 'password')) {
    if (typeof input.password !== 'string' || input.password.length < 12 || input.password.length > 128) {
      throw new AccountRequestError(400, 'Lozinka mora imati od 12 do 128 znakova.');
    }
    values.password = input.password;
  }
  if (Object.hasOwn(input, 'active')) {
    if (typeof input.active !== 'boolean') throw new AccountRequestError(400, 'Neispravan status računa.');
    values.active = input.active;
  }
  if (Object.hasOwn(input, 'salesProfileId')) {
    if (input.salesProfileId !== null && input.salesProfileId !== 'new' &&
        (typeof input.salesProfileId !== 'string' || !/^[1-9][0-9]{0,8}$/.test(input.salesProfileId))) {
      throw new AccountRequestError(400, 'Odaberi postojeći prodajni profil.');
    }
    values.salesProfileId = input.salesProfileId;
  }
  return values;
}

function createUsersTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      salt TEXT NOT NULL,
      hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('super_admin', 'seller')),
      active INTEGER NOT NULL CHECK (active IN (0, 1)),
      ${profileColumn}
    )
  `);
}

export function initialAdministrator(adminEmail, adminPassword) {
  const email = normalizeEmail(adminEmail);
  if (adminPassword.length < 12) throw new Error('Postavi ADMIN_PASSWORD (najmanje 12 znakova).');
  return { id: randomUUID(), email, ...passwordCredentials(adminPassword) };
}

export function initializeSqliteAccounts(db, { adminEmail, adminPassword }) {
  transact(db, () => {
    const columns = db.prepare('PRAGMA table_info(users)').all();
    const hasAccountIds = columns.some(column => column.name === 'id');
    if (columns.length && !hasAccountIds) {
      const legacy = db.prepare('SELECT email,salt,hash FROM users').all();
      const administrator = legacy.length === 1 ? legacy[0]
        : legacy.find(user => user.email.toLowerCase() === adminEmail);
      if (legacy.length && !administrator) {
        throw new Error('Za migraciju više postojećih računa postavi ADMIN_EMAIL na adresu postojećeg administratora.');
      }
      db.exec('ALTER TABLE users RENAME TO legacy_users');
      createUsersTable(db);
      const insert = db.prepare('INSERT INTO users (id,email,name,salt,hash,role,active) VALUES (?,?,?,?,?,?,1)');
      for (const user of legacy) {
        const isAdmin = user === administrator;
        insert.run(randomUUID(), user.email, isAdmin ? 'Administrator' : user.email,
          user.salt, user.hash, isAdmin ? adminRole : sellerRole);
      }
      db.exec('DROP TABLE legacy_users');
    }
    createUsersTable(db);
    if (hasAccountIds && !columns.some(column => column.name === 'sales_profile_id')) {
      db.exec(`ALTER TABLE users ADD COLUMN ${profileColumn}`);
    }
    if (!db.prepare('PRAGMA table_info(users)').all().some(column => column.name === 'google_subject')) {
      db.exec('ALTER TABLE users ADD COLUMN google_subject TEXT');
    }
    db.exec('CREATE TABLE IF NOT EXISTS sales_profiles (id INTEGER PRIMARY KEY, active INTEGER NOT NULL CHECK(active IN (0,1)))');
    const schema = db.prepare("SELECT sql FROM sqlite_schema WHERE name='users'").get().sql;
    if (/sales_profile_id\s+IN\s*\(|role\s*=\s*'seller'\s+AND\s+sales_profile_id/i.test(schema)) {
      // Replace the constrained column in place, retaining user IDs and all referencing rows.
      db.exec(`
        DROP INDEX IF EXISTS users_sales_profile_id;
        ALTER TABLE users RENAME COLUMN sales_profile_id TO previous_profile;
        ALTER TABLE users ADD COLUMN ${profileColumn};
        UPDATE users SET sales_profile_id=previous_profile;
        ALTER TABLE users DROP COLUMN previous_profile;
      `);
    }
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_google_subject ON users(google_subject)');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_sales_profile_id ON users(sales_profile_id)');
    db.exec('DELETE FROM sessions WHERE NOT EXISTS (SELECT 1 FROM users WHERE users.email=sessions.email)');

    if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
      const { id, email, salt, hash } = initialAdministrator(adminEmail, adminPassword);
      db.prepare('INSERT INTO users (id,email,name,salt,hash,role,active) VALUES (?,?,?,?,?,?,1)')
        .run(id, email, 'Administrator', salt, hash, adminRole);
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS seller_account_audit (
        id INTEGER PRIMARY KEY,
        actor_id TEXT NOT NULL REFERENCES users(id),
        seller_id TEXT NOT NULL REFERENCES users(id),
        action TEXT NOT NULL,
        occurred_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS seller_account_audit_recent ON seller_account_audit(occurred_at DESC,id DESC);
      CREATE TABLE IF NOT EXISTS account_session_audit (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES users(id),
        action TEXT NOT NULL CHECK (action IN ('login','logout')),
        occurred_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS account_session_audit_recent ON account_session_audit(occurred_at DESC,id DESC)
    `);
  });
}

const serialize = row => ({ ...row, active: Boolean(row.active) });

export function createAccounts(store) {
  const { emailKey, binaryCollation } = store;
  const findSeller = (db, id) => db.get(`SELECT ${sellerFields} FROM users WHERE id=? AND role=?`, id, sellerRole);
  const activeLogin = `SELECT id,email,salt,hash FROM users WHERE ${emailKey('email')}=${emailKey('?')} AND active=1`;
  const activeSession = `
    SELECT users.id, users.name, users.role, users.sales_profile_id AS "salesProfileId",
      (users.google_subject IS NOT NULL) AS "googleLinked"
    FROM sessions
    JOIN users ON users.email=sessions.email
    WHERE sessions.token=? AND sessions.expires>? AND users.active=1
  `;
  const revokeSessions = (db, previous, current) => db.run(
    `DELETE FROM sessions WHERE ${emailKey('email')} IN (${emailKey('?')},${emailKey('?')})`, previous, current,
  );
  const audit = (db, ...values) => db.run(
    'INSERT INTO seller_account_audit(actor_id,seller_id,action,occurred_at) VALUES (?,?,?,?)', ...values,
  );

  async function assertEmailAvailable(db, email, id) {
    const existing = await db.get(`SELECT id FROM users WHERE ${emailKey('email')}=${emailKey('?')}`, email);
    if (existing && existing.id !== id) throw new AccountRequestError(409, 'Adresa e-pošte već se koristi.');
  }

  async function resolveProfile(db, value) {
    if (value === null || legacyProfiles.includes(value)) return value;
    if (value === 'new') {
      const row = await db.get('SELECT MAX(id) AS last FROM sales_profiles');
      const id = Math.max(4, Number(row.last)) + 1;
      await db.run('INSERT INTO sales_profiles(id,active) VALUES (?,1)', id);
      return String(id);
    }
    if (!await db.get('SELECT id FROM sales_profiles WHERE id=?', Number(value))) {
      throw new AccountRequestError(400, 'Odaberi postojeći prodajni profil.');
    }
    return value;
  }

  async function assertProfileAvailable(db, profileId, id) {
    if (profileId === null) return;
    const existing = await db.get('SELECT id FROM users WHERE sales_profile_id=?', profileId);
    if (existing && existing.id !== id) {
      throw new AccountRequestError(409, 'Prodajni profil već je povezan s drugim računom.');
    }
  }

  return {
    forLogin: (email, db = store) => db.get(activeLogin, email),
    googleAccount: (id, db = store) => db.get(
      'SELECT id,email,salt,hash,google_subject FROM users WHERE id=? AND active=1', id,
    ),
    forGoogleLogin: (subject, email, db) => db.get(
      `SELECT id,email FROM users WHERE google_subject=? AND ${emailKey('email')}=${emailKey('?')} AND active=1`, subject, email,
    ),
    async changeGoogleLink(db, account, subject) {
      if (account.google_subject === subject) return true;
      if (subject !== null && (account.google_subject !== null ||
          await db.get('SELECT id FROM users WHERE google_subject=?', subject))) return false;
      await db.run('UPDATE users SET google_subject=? WHERE id=?', subject, account.id);
      if (subject === null) await revokeSessions(db, account.email, account.email);
      await audit(db, account.id, account.id, subject === null ? 'google_unlinked' : 'google_linked', Date.now());
      return true;
    },
    forSession: (tokenHash, now, db = store) => db.get(activeSession, tokenHash, now),
    canManageAccounts: session => session.role === adminRole,
    recordSession(db, accountId, action, occurredAt) {
      return db.run('INSERT INTO account_session_audit(id,account_id,action,occurred_at) VALUES (?,?,?,?)',
        randomUUID(), accountId, action, occurredAt);
    },
    async listActivity(params) {
      const action=params.get('action')||'';
      if (action && !activityActions.has(action)) throw new AccountRequestError(400,'Vrsta događaja nije valjana.');
      const from=activityDate(params.get('from')),to=activityDate(params.get('to'));
      if (from!==null && to!==null && from>to) throw new AccountRequestError(400,'Datum početka ne smije biti nakon završetka.');
      const filters=[], values=[];
      if (action) { filters.push('action=?'); values.push(action); }
      if (from!==null) { filters.push('occurred_at>=?'); values.push(zagrebDayStart(from)); }
      if (to!==null) { filters.push('occurred_at<?'); values.push(zagrebDayStart(to+activityDayLength)); }
      const before=activityCursor(params.get('cursor'));
      const slice = (source,table,columns,key) => {
        const conditions = [...filters];
        if (before) conditions.push(`(occurred_at,${source},${key} COLLATE ${binaryCollation}) < (?,?,?)`);
        const where = conditions.length?`WHERE ${conditions.join(' AND ')}`:'';
        return `SELECT ${key} AS event_id, ${columns}, ${source} AS source, action, occurred_at
          FROM ${table} ${where} ORDER BY occurred_at DESC,${key} COLLATE ${binaryCollation} DESC LIMIT ${activityPageSize+1}`;
      };
      const args = [...values,...(before||[])];
      const rows = await store.all(`
        WITH management AS (
          ${slice(1,'seller_account_audit','actor_id, seller_id AS account_id','CAST(id AS TEXT)')}
        ), access_events AS (
          ${slice(0,'account_session_audit','account_id AS actor_id, account_id','id')}
        ), recent AS (
          SELECT * FROM management UNION ALL SELECT * FROM access_events
        )
        SELECT actor.name AS "actorName", account.name AS "accountName", recent.action, recent.occurred_at AS "occurredAt",
          recent.source,recent.event_id
        FROM recent JOIN users actor ON actor.id=recent.actor_id JOIN users account ON account.id=recent.account_id
        ORDER BY recent.occurred_at DESC,recent.source DESC,recent.event_id COLLATE ${binaryCollation} DESC LIMIT ${activityPageSize+1}
      `, ...args,...args);
      const page = rows.slice(0,activityPageSize);
      const last = page.at(-1);
      const nextCursor = rows.length>activityPageSize
        ? Buffer.from(JSON.stringify([Number(last.occurredAt),last.source,last.event_id])).toString('base64url')
        : null;
      return {activity:page.map(({actorName,accountName,action,occurredAt}) =>
        ({actorName,accountName,action,occurredAt:Number(occurredAt)})),nextCursor};
    },
    async salesProfiles() {
      const profiles = new Map(legacyProfiles.map(id => [id, {id, active:true}]));
      for (const row of await store.all('SELECT id,active FROM sales_profiles ORDER BY id')) {
        const id = String(row.id);
        profiles.set(id, {id, active:Boolean(row.active)});
      }
      for (const row of await store.all('SELECT sales_profile_id,active FROM users WHERE sales_profile_id IS NOT NULL')) {
        const id = row.sales_profile_id;
        profiles.set(id, {id, active:Boolean(row.active), linked:true});
      }
      return [...profiles.values()];
    },
    addProfile() {
      return store.transaction(db => resolveProfile(db, 'new'));
    },
    setProfileActive(id, active) {
      if (typeof active !== 'boolean') throw new AccountRequestError(400,'Neispravan status računa.');
      return store.transaction(async db => {
        await resolveProfile(db, id);
        await assertProfileAvailable(db, id);
        await db.run('INSERT INTO sales_profiles(id,active) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET active=excluded.active',
          Number(id), Number(active));
      });
    },
    setAdminProfile(actor, input) {
      if (actor.role !== adminRole) throw new AccountRequestError(403, 'Potrebne su administratorske ovlasti.');
      if (!input || !Object.hasOwn(input,'salesProfileId') || Object.keys(input).length !== 1) {
        throw new AccountRequestError(400, 'Odaberi prodajni profil.');
      }
      const { salesProfileId } = parseSeller(input, false);
      return store.transaction(async db => {
        const current = await db.get('SELECT sales_profile_id FROM users WHERE id=? AND role=? AND active=1', actor.id, adminRole);
        if (!current) throw new AccountRequestError(403, 'Potrebne su administratorske ovlasti.');
        const id = await resolveProfile(db, salesProfileId);
        if (id === current.sales_profile_id) return id;
        await assertProfileAvailable(db, id, actor.id);
        if (id && (await db.get('SELECT active FROM sales_profiles WHERE id=?',Number(id)))?.active === 0) {
          throw new AccountRequestError(400, 'Odaberi aktivan prodajni profil.');
        }
        await db.run('UPDATE users SET sales_profile_id=? WHERE id=? AND role=?', id, actor.id, adminRole);
        const action = !id ? 'profile_unlinked' : current.sales_profile_id ? 'profile_changed' : 'profile_linked';
        await audit(db, actor.id, actor.id, action, Date.now());
        return id;
      });
    },
    async listSellerNames() {
      const sellers = await store.all('SELECT sales_profile_id, name FROM users WHERE sales_profile_id IS NOT NULL');
      return Object.fromEntries(sellers.map(seller => [seller.sales_profile_id, seller.name]));
    },
    async listSellers() {
      const sellers = await store.all(`SELECT ${sellerFields} FROM users WHERE role=? ORDER BY name COLLATE ${binaryCollation}, email COLLATE ${binaryCollation}`, sellerRole);
      return sellers.map(serialize);
    },
    addSeller(actor, input) {
      const values = parseSeller(input, true);
      return store.transaction(async db => {
        await assertEmailAvailable(db, values.email);
        const profileId = await resolveProfile(db, values.salesProfileId ?? null);
        await assertProfileAvailable(db, profileId);
        const id = randomUUID();
        const { salt, hash } = passwordCredentials(values.password);
        await revokeSessions(db, values.email, values.email);
        await db.run('INSERT INTO users (id,email,name,salt,hash,role,active,sales_profile_id) VALUES (?,?,?,?,?,?,1,?)',
          id, values.email, values.name, salt, hash, sellerRole, profileId);
        const now = Date.now();
        await audit(db, actor.id, id, 'created', now);
        if (profileId !== null) await audit(db, actor.id, id, 'profile_linked', now);
        return serialize(await findSeller(db, id));
      });
    },
    updateSeller(actor, id, input) {
      const values = parseSeller(input, false);
      return store.transaction(async db => {
        const existing = await findSeller(db, id);
        if (!existing) throw new AccountRequestError(404, 'Račun prodavatelja nije pronađen.');
        const email = values.email ?? existing.email;
        const name = values.name ?? existing.name;
        const active = values.active ?? Boolean(existing.active);
        const profileId = values.salesProfileId === undefined ? existing.salesProfileId : await resolveProfile(db, values.salesProfileId);
        await assertEmailAvailable(db, email, id);
        const activeChanged = active !== Boolean(existing.active);
        const credentialsChanged = email !== existing.email || values.password !== undefined;
        const profileChanged = profileId !== existing.salesProfileId;
        if (profileChanged) await assertProfileAvailable(db, profileId, id);
        if (!activeChanged && !credentialsChanged && !profileChanged && name === existing.name) return serialize(existing);

        if (activeChanged || credentialsChanged) await revokeSessions(db, existing.email, email);
        await db.run('UPDATE users SET email=?,name=?,active=?,sales_profile_id=? WHERE id=? AND role=?',
          email, name, Number(active), profileId, id, sellerRole);
        if (values.password !== undefined) {
          const { salt, hash } = passwordCredentials(values.password);
          await db.run('UPDATE users SET salt=?,hash=? WHERE id=?', salt, hash, id);
        }
        const now = Date.now();
        if (credentialsChanged || (activeChanged && !active)) {
          const unlink = await db.run('UPDATE users SET google_subject=NULL WHERE id=? AND google_subject IS NOT NULL', id);
          if (unlink) await audit(db, actor.id, id, 'google_unlinked', now);
        }
        if (activeChanged) await audit(db, actor.id, id, active ? 'reactivated' : 'deactivated', now);
        if (credentialsChanged || name !== existing.name) await audit(db, actor.id, id, 'updated', now);
        if (profileChanged) {
          let action = 'profile_changed';
          if (profileId === null) action = 'profile_unlinked';
          if (existing.salesProfileId === null) action = 'profile_linked';
          await audit(db, actor.id, id, action, now);
        }
        return serialize(await findSeller(db, id));
      });
    },
  };
}
