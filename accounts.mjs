import { randomBytes, randomUUID, scryptSync } from 'node:crypto';

const adminRole = 'super_admin';
const sellerRole = 'seller';
const salesProfiles = ['1', '2', '3', '4'];
const profileColumn = `sales_profile_id TEXT CHECK (
  sales_profile_id IS NULL OR (role = 'seller' AND sales_profile_id IN (${salesProfiles.map(id => `'${id}'`).join(', ')}))
)`;
const sellerFields = 'id, name, email, role, active, sales_profile_id AS salesProfileId';

export class AccountRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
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
    if (input.salesProfileId !== null && !salesProfiles.includes(input.salesProfileId)) {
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

function initialize(db, adminEmail, adminPassword) {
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
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_sales_profile_id ON users(sales_profile_id)');
    db.exec('DELETE FROM sessions WHERE NOT EXISTS (SELECT 1 FROM users WHERE users.email=sessions.email)');

    if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
      const email = normalizeEmail(adminEmail);
      if (adminPassword.length < 12) throw new Error('Postavi ADMIN_PASSWORD (najmanje 12 znakova).');
      const { salt, hash } = passwordCredentials(adminPassword);
      db.prepare('INSERT INTO users (id,email,name,salt,hash,role,active) VALUES (?,?,?,?,?,?,1)')
        .run(randomUUID(), email, 'Administrator', salt, hash, adminRole);
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS seller_account_audit (
        id INTEGER PRIMARY KEY,
        actor_id TEXT NOT NULL REFERENCES users(id),
        seller_id TEXT NOT NULL REFERENCES users(id),
        action TEXT NOT NULL,
        occurred_at INTEGER NOT NULL
      )
    `);
  });
}

const serialize = row => ({ ...row, active: Boolean(row.active) });

export function createAccounts(db, { adminEmail, adminPassword }) {
  initialize(db, adminEmail, adminPassword);

  const findSeller = db.prepare(`SELECT ${sellerFields} FROM users WHERE id=? AND role=?`);
  const activeLogin = db.prepare('SELECT email,salt,hash FROM users WHERE email=? AND active=1');
  const activeSession = db.prepare(`
    SELECT users.id, users.name, users.role, users.sales_profile_id AS salesProfileId FROM sessions
    JOIN users ON users.email=sessions.email
    WHERE sessions.token=? AND sessions.expires>? AND users.active=1
  `);
  const revokeSessions = db.prepare('DELETE FROM sessions WHERE email COLLATE NOCASE IN (?,?)');
  const audit = db.prepare('INSERT INTO seller_account_audit(actor_id,seller_id,action,occurred_at) VALUES (?,?,?,?)');

  function assertEmailAvailable(email, id) {
    const existing = db.prepare('SELECT id FROM users WHERE email=?').get(email);
    if (existing && existing.id !== id) throw new AccountRequestError(409, 'Adresa e-pošte već se koristi.');
  }

  function assertProfileAvailable(profileId, id) {
    if (profileId === null) return;
    const existing = db.prepare('SELECT id FROM users WHERE sales_profile_id=?').get(profileId);
    if (existing && existing.id !== id) {
      throw new AccountRequestError(409, 'Prodajni profil već je povezan s drugim računom.');
    }
  }

  return {
    forLogin: email => activeLogin.get(email),
    forSession: (tokenHash, now) => activeSession.get(tokenHash, now),
    canManageAccounts: session => session.role === adminRole,
    listSellers() {
      return db.prepare(`SELECT ${sellerFields} FROM users WHERE role=? ORDER BY name, email`).all(sellerRole).map(serialize);
    },
    addSeller(actor, input) {
      const values = parseSeller(input, true);
      return transact(db, () => {
        assertEmailAvailable(values.email);
        const profileId = values.salesProfileId ?? null;
        assertProfileAvailable(profileId);
        const id = randomUUID();
        const { salt, hash } = passwordCredentials(values.password);
        revokeSessions.run(values.email, values.email);
        db.prepare('INSERT INTO users (id,email,name,salt,hash,role,active,sales_profile_id) VALUES (?,?,?,?,?,?,1,?)')
          .run(id, values.email, values.name, salt, hash, sellerRole, profileId);
        const now = Date.now();
        audit.run(actor.id, id, 'created', now);
        if (profileId !== null) audit.run(actor.id, id, 'profile_linked', now);
        return serialize(findSeller.get(id, sellerRole));
      });
    },
    updateSeller(actor, id, input) {
      const values = parseSeller(input, false);
      return transact(db, () => {
        const existing = findSeller.get(id, sellerRole);
        if (!existing) throw new AccountRequestError(404, 'Račun prodavatelja nije pronađen.');
        const email = values.email ?? existing.email;
        const name = values.name ?? existing.name;
        const active = values.active ?? Boolean(existing.active);
        const profileId = values.salesProfileId === undefined ? existing.salesProfileId : values.salesProfileId;
        assertEmailAvailable(email, id);
        const activeChanged = active !== Boolean(existing.active);
        const credentialsChanged = email !== existing.email || values.password !== undefined;
        const profileChanged = profileId !== existing.salesProfileId;
        if (profileChanged) assertProfileAvailable(profileId, id);
        if (!activeChanged && !credentialsChanged && !profileChanged && name === existing.name) return serialize(existing);

        db.prepare('UPDATE users SET email=?,name=?,active=?,sales_profile_id=? WHERE id=? AND role=?')
          .run(email, name, Number(active), profileId, id, sellerRole);
        if (values.password !== undefined) {
          const { salt, hash } = passwordCredentials(values.password);
          db.prepare('UPDATE users SET salt=?,hash=? WHERE id=?').run(salt, hash, id);
        }
        if (activeChanged || credentialsChanged) revokeSessions.run(existing.email, email);
        const now = Date.now();
        if (activeChanged) audit.run(actor.id, id, active ? 'reactivated' : 'deactivated', now);
        if (credentialsChanged || name !== existing.name) audit.run(actor.id, id, 'updated', now);
        if (profileChanged) {
          let action = 'profile_changed';
          if (profileId === null) action = 'profile_unlinked';
          if (existing.salesProfileId === null) action = 'profile_linked';
          audit.run(actor.id, id, action, now);
        }
        return serialize(findSeller.get(id, sellerRole));
      });
    },
  };
}
