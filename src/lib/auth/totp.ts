import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import * as OTPAuth from 'otpauth';

const key = () => createHash('sha256').update(`mfa:${process.env.SESSION_SECRET ?? ''}`).digest();

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}

export function decryptSecret(blob: string): string {
  const [iv, tag, enc] = blob.split('.').map((p) => Buffer.from(p, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

export function newBase32Secret(): string {
  return new OTPAuth.Secret({ size: 20 }).base32;
}

const totp = (base32: string, label = 'user') =>
  new OTPAuth.TOTP({
    issuer: 'Sistem Penilaian',
    label,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(base32),
  });

export function verifyTotp(base32: string, token: string): boolean {
  return totp(base32).validate({ token: token.replace(/\s/g, ''), window: 1 }) !== null;
}

export function otpauthUri(base32: string, label: string): string {
  return totp(base32, label).toString();
}
