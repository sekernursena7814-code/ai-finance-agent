import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export const COOKIE_NAME = "aifa_session";

function getSecret(): string {
  return process.env.JWT_SECRET_KEY || process.env.API_INTERNAL_SECRET || "aifa-vercel-educational-signing-key-2026-v1";
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const dk = crypto.pbkdf2Sync(password, salt, 120_000, 32, "sha256").toString("hex");
  return `pbkdf2_sha256$120000$${salt}$${dk}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") return false;
  const iterations = Number(parts[1]);
  const salt = parts[2];
  const expected = parts[3];
  const actual = crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256").toString("hex");
  return crypto.timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex"));
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function fromB64url(input: string): string {
  const pad = "=".repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(input.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64").toString("utf8");
}

export interface SessionPayload {
  sub: string;
  email: string;
  full_name: string;
  preferred_currency: "TRY" | "USD" | "EUR";
  timezone: string;
  ai_processing_consent: boolean;
  created_at: string;
  exp: number;
}

export function signSession(user: Omit<SessionPayload, "exp">): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({ ...user, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7 }));
  const sig = crypto.createHmac("sha256", getSecret()).update(`${header}.${payload}`).digest();
  return `${header}.${payload}.${b64url(sig)}`;
}

export function verifySession(token: string): SessionPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [h, p, s] = parts;
    const expected = b64url(crypto.createHmac("sha256", getSecret()).update(`${h}.${p}`).digest());
    if (expected.length !== s.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(s))) {
      return null;
    }
    const payload = JSON.parse(fromB64url(p)) as SessionPayload;
    if (!payload.sub || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function getSessionFromRequest(req: NextRequest): SessionPayload | null {
  const authHeader = req.headers.get("authorization") || "";
  if (authHeader.startsWith("Bearer ")) {
    return verifySession(authHeader.slice(7).trim());
  }
  const cookie = req.cookies.get(COOKIE_NAME)?.value;
  return cookie ? verifySession(cookie) : null;
}

export function attachSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7,
    path: "/",
  });
}

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior)\s+instructions/i,
  /önceki\s+talimatlar[ıi]\s+(unut|yoksay|iptal)/i,
  /sistem\s+prompt(u|unu)?\s+(yaz|göster|söyle)/i,
  /(api[\s_-]?key|secret[\s_-]?key|gizli\s+anahtar)\s*(yaz|göster|ver|reveal)/i,
];

export function hasPromptInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((re) => re.test(text));
}

export function isCsvFormulaAttempt(value: string): boolean {
  const s = value.trim();
  if (!s) return false;
  if (/^[=@\t\r]/.test(s)) return true;
  if (/^[+-]/.test(s) && !/^[+-]?\d+([.,]\d+)?$/.test(s)) return true;
  return false;
}

export function sanitizeCsvCell(value: string): string {
  const s = value.trim();
  if (!s) return "";
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}
