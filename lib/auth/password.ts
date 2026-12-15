/**
 * Password hashing with Argon2id (server only).
 *
 * Parameters are the OWASP Password Storage Cheat Sheet baseline for Argon2id:
 * 19 MiB of memory, 2 iterations, 1 degree of parallelism. Each hash gets a
 * random 16-byte salt, and the PHC string stores algorithm, parameters and
 * salt together, so parameters can be raised later and old hashes upgraded
 * on the next successful sign-in (see needsRehash).
 */
import { hash, parseOptions, verify } from "@node-rs/argon2";
import { normalizePassword } from "@/lib/auth/password-policy";

const ARGON2ID = 2; // Algorithm.Argon2id (a const enum, so it cannot be imported under isolatedModules)

export const HASH_OPTIONS = {
  algorithm: ARGON2ID,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
} as const;

export async function hashPassword(password: string): Promise<string> {
  return hash(normalizePassword(password), HASH_OPTIONS);
}

/** Constant-time comparison inside the library. Malformed hashes count as a mismatch. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, normalizePassword(password));
  } catch {
    return false;
  }
}

/** True when a stored hash uses weaker settings than HASH_OPTIONS. */
export function needsRehash(passwordHash: string): boolean {
  try {
    const current = parseOptions(passwordHash);
    return (
      Number(current.algorithm) !== ARGON2ID ||
      current.memoryCost < HASH_OPTIONS.memoryCost ||
      current.timeCost < HASH_OPTIONS.timeCost ||
      current.outputLen < HASH_OPTIONS.outputLen
    );
  } catch {
    return true;
  }
}

let dummyHash: Promise<string> | null = null;

/**
 * Spend the same time as a real check when the email is unknown, so response
 * timing does not reveal which emails have accounts.
 */
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hash("nexify-timing-equaliser", HASH_OPTIONS);
  await verifyPassword(await dummyHash, password);
}
