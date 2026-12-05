import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { getDatabase, type DatabaseHandle } from './db.ts';
import { users, type PublicUser, type UserRow } from './schema.ts';

const BCRYPT_ROUNDS = 10;

export class AuthServiceError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'AuthServiceError';
    this.status = status;
  }
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    plan: row.plan,
    creditsBalance: row.creditsBalance,
    createdAt: row.createdAt,
  };
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function validateEmail(email: string): string {
  const normalized = normalizeEmail(email);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new AuthServiceError('Please enter a valid email address.', 400);
  }

  return normalized;
}

/** Register a new CodeSlay account with `plan = 'none'` and `creditsBalance = 0`. */
export async function registerUser(
  input: { email: string; password: string; name?: string },
  handle?: DatabaseHandle,
): Promise<PublicUser> {
  const email = validateEmail(input.email || '');
  const password = input.password || '';
  const name = (input.name || email.split('@')[0] || 'Developer').trim();

  if (password.length < 6) {
    throw new AuthServiceError('Password must be at least 6 characters long.', 400);
  }

  if (!name) {
    throw new AuthServiceError('Name is required.', 400);
  }

  const { db } = handle ?? (await getDatabase());
  const existing = db.select().from(users).where(eq(users.email, email)).get();

  if (existing) {
    throw new AuthServiceError('An account with this email already exists.', 409);
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const now = new Date().toISOString();
  const userId = crypto.randomUUID();

  const newUser: UserRow = {
    id: userId,
    email,
    passwordHash,
    name,
    plan: 'none',
    creditsBalance: 0,
    createdAt: now,
  };

  db.insert(users).values(newUser).run();

  return toPublicUser(newUser);
}

/** Authenticate an existing user by email and password. */
export async function loginUser(
  input: { email: string; password: string },
  handle?: DatabaseHandle,
): Promise<PublicUser> {
  const email = validateEmail(input.email || '');
  const password = input.password || '';

  if (!password) {
    throw new AuthServiceError('Password is required.', 400);
  }

  const { db } = handle ?? (await getDatabase());
  const row = db.select().from(users).where(eq(users.email, email)).get();

  if (!row) {
    throw new AuthServiceError('Invalid email or password.', 401);
  }

  const valid = await bcrypt.compare(password, row.passwordHash);

  if (!valid) {
    throw new AuthServiceError('Invalid email or password.', 401);
  }

  return toPublicUser(row);
}

/** Look up the public user profile for a session user ID. */
export async function getPublicUserById(userId: string, handle?: DatabaseHandle): Promise<PublicUser | null> {
  if (!userId) {
    return null;
  }

  const { db } = handle ?? (await getDatabase());
  const row = db.select().from(users).where(eq(users.id, userId)).get();

  return row ? toPublicUser(row) : null;
}
