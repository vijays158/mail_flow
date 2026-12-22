# Phase 2: Authentication

## 1. How it works

```
Register / Login form (React Hook Form validates in the browser)
   │  POST /api/auth/register or /login   { name?, email, password }
   ▼
authLimiter (20 tries / 15 min / IP) → express-validator rules → controller
   │  register: check duplicate → User.create() → pre('save') hashes password with bcrypt (cost 12)
   │  login:    find user with +password → bcrypt.compare()
   ▼
setAuthCookie(): jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: 7d })
   → Set-Cookie: mailflow_token=<jwt>; HttpOnly; SameSite=Lax; (Secure in production)
   ▼
Browser stores the cookie and sends it automatically on every /api request.

Protected request:  GET /api/auth/me  (and every future /api/contacts, /api/campaigns, ...)
   requireAuth → read cookie → jwt.verify() → User.findById(sub) → req.user → controller
   Missing / tampered / expired token or deleted user → 401
```

**Persistent login:** on every page load `AuthProvider` calls `GET /api/auth/me`. If the cookie is still valid, the server returns the user and the app is logged in again. While that request runs, `status` is `'loading'` and protected pages show a spinner instead of flashing the login page.

**Logout:** `POST /api/auth/logout` tells the browser to delete the cookie (`Set-Cookie` with an expiry date in 1970).

## 2. Why these decisions

| Decision | Why |
|---|---|
| **JWT in an HTTP-only cookie, not localStorage** | JavaScript cannot read an HTTP-only cookie, so if an XSS bug ever let an attacker run a script, they still could not steal the token. With localStorage they could. |
| **`SameSite=Lax`** | The browser does not send the cookie on cross-site POST requests, which blocks CSRF attacks (another site submitting a form to our API as the user). |
| **`Secure` in production** | Cookie is only sent over HTTPS. `COOKIE_SAME_SITE=none` (needed if frontend and API are on different sites) also forces `Secure`. |
| **Cookie lifetime = token lifetime** | The cookie's `maxAge` is computed from the JWT's own `exp`, so both expire together. |
| **JWT payload is only `{ sub: userId }`** | A JWT is signed, not encrypted: anyone can decode it. Never put secrets or personal data in it. |
| **`requireAuth` loads the user from MongoDB** | A token for a deleted account is rejected, and controllers get the full `req.user`. Every later query is scoped with `userId: req.user._id`, which is how users only see their own data. |
| **bcrypt with cost 12, `select: false` on password** | Hashes are slow to brute-force. The hash is never returned by queries unless explicitly asked for with `.select('+password')`. |
| **Same "Invalid email or password" for both mistakes** | Prevents user enumeration (finding out which emails have accounts). |
| **Duplicate email: check + unique index** | The `User.exists()` check gives a friendly 409. The unique index guarantees no duplicates even if two requests arrive at the same moment (the error handler turns error `11000` into 409 too). Emails are lowercased first, so `Ajay@X.com` and `ajay@x.com` are the same. |
| **Password rules: 8-72 chars, a letter and a number** | 72 bytes is bcrypt's input limit; longer input would be silently cut. |
| **Validation on both sides** | Frontend rules (`utils/validation.js`) give instant feedback; backend rules (`validators/auth.validators.js`) are the real protection, since anyone can call the API directly with Postman. Server field errors are mapped onto the form inputs. |
| **`ProtectedRoute` is UX only** | It hides pages from guests, but the security is in the backend: without a valid cookie every protected API returns 401. |
| **Global 401 handler in Axios** | If the session expires while the tab is open, the next API call returns 401 and the app switches to logged-out instead of showing broken pages. Auth endpoints are excluded because 401 is a normal answer there. |

## 3. Files

### Backend (new or changed)
| File | Purpose |
|---|---|
| `models/User.js` | Schema (name, email unique + lowercase, password `select: false`, timestamps), password hashing hook, `comparePassword`, `toPublicJSON`. |
| `validators/auth.validators.js` | express-validator rules for register and login. |
| `middleware/validate.js` | Turns validation failures into `400 { errors: [{ field, message }] }`. |
| `middleware/auth.js` | `requireAuth`: verifies the cookie and sets `req.user`. |
| `middleware/rateLimiters.js` | General API limiter (moved from `app.js`) and the stricter `authLimiter`. |
| `utils/authCookie.js` | Sign/verify JWT, set/clear the cookie with the right options. |
| `controllers/auth.controller.js` | `register`, `login`, `logout`, `me`. |
| `routes/auth.routes.js` | Wires URLs to limiter → validation → controller. |
| `config/env.js`, `.env.example` | New `COOKIE_SAME_SITE` setting. |
| `tests/auth.test.js`, `tests/helpers/auth.js` | 16 authentication tests; helper that returns a logged-in Supertest agent for future tests. |

### Frontend (new or changed)
| File | Purpose |
|---|---|
| `context/AuthContext.js`, `context/AuthProvider.jsx`, `hooks/useAuth.js` | Global auth state: `user`, `status`, `login`, `register`, `logout`. |
| `context/ToastContext.js`, `context/ToastProvider.jsx`, `hooks/useToast.js` | Success/error notifications. |
| `services/auth.service.js` | API calls for auth. |
| `services/api.js` | Added the global 401 handler. |
| `components/ProtectedRoute.jsx`, `components/GuestRoute.jsx` | Route guards. |
| `components/ui/Button.jsx`, `components/ui/Input.jsx` | Reusable form controls (loading state, labels, accessible error messages). |
| `components/Icon.jsx`, `components/FullPageLoader.jsx` | Inline SVG icons, full-page spinner. |
| `layouts/AuthLayout.jsx`, `layouts/DashboardLayout.jsx`, `layouts/PublicLayout.jsx` | Login/register card; dashboard with sidebar, user menu and mobile drawer; landing nav and footer. |
| `pages/LandingPage.jsx` | Hero, features, how it works, call to action. |
| `pages/LoginPage.jsx`, `pages/RegisterPage.jsx` | Forms with React Hook Form. |
| `pages/DashboardPage.jsx` | Welcome and account details. No statistics yet; real ones come in Phase 8. |
| `utils/validation.js` | Shared form rules and `applyServerErrors`. |
| `App.jsx`, `main.jsx` | Route map and providers. |

## 4. APIs

| Method | Endpoint | Body | Success | Errors |
|---|---|---|---|---|
| POST | `/api/auth/register` | `{ name, email, password }` | `201 { data: { user } }` + cookie | `400` validation, `409` email taken, `429` too many tries |
| POST | `/api/auth/login` | `{ email, password }` | `200 { data: { user } }` + cookie | `400`, `401` invalid credentials, `429` |
| POST | `/api/auth/logout` | none | `200`, cookie cleared | none |
| GET | `/api/auth/me` | none (cookie) | `200 { data: { user } }` | `401` |

`user` = `{ id, name, email, createdAt }`. The password hash is never returned.

## 5. How to test

**Automated:** `npm test` runs 24 tests (16 new): registration, hashed password, HTTP-only cookie, duplicate email in any letter case, field validation, NoSQL operators rejected, login success/wrong password/unknown email, `/me` with and without a cookie, forged token, expired token, deleted account, logout.

**In the browser:**
1. Open http://localhost:5173 and click **Get started**.
2. Submit the empty form, and check that each field shows an error. Try a weak password and mismatched passwords.
3. Register. You land on `/app` with a toast message.
4. Refresh the page. You stay logged in (persistent login).
5. In DevTools → Application → Cookies, check that `mailflow_token` has **HttpOnly** ticked. In the Console, `document.cookie` returns `""`.
6. Log out, then open http://localhost:5173/app. You are redirected to `/login`. After logging in, you return to `/app`.
7. Register again with the same email in capitals. You get "An account with this email already exists".
8. Log in with a wrong password. You get "Invalid email or password".

**Postman:** `POST http://localhost:5000/api/auth/register` with a raw JSON body. Postman stores the cookie, so `GET /api/auth/me` then works. `POST /api/auth/logout` makes `/me` return 401 again.

Verified in this phase: all 24 backend tests pass, frontend lint and build are clean, and a headless Chrome run of steps 1-8 passed.

## 6. Known gaps

- The browser console shows a red `401` for `/api/auth/me` when a guest opens the site. That is the browser logging an expected answer ("not logged in"), not a bug.
- There is no "forgot password" flow (it would need real email delivery, and Ethereal is test-only).
- Tokens cannot be revoked before they expire (a stateless-JWT trade-off). Logout deletes the cookie in the browser; a copied token would still work until it expires. A token denylist or short-lived tokens plus refresh tokens would fix this.

## 7. Interview questions

1. Why store the JWT in an HTTP-only cookie instead of localStorage? What attack does each choice protect against, and what is each one exposed to?
2. What do `HttpOnly`, `Secure` and `SameSite=Lax` each do? When would you need `SameSite=None`?
3. Walk through what happens, step by step, when a logged-in user refreshes the page.
4. What is inside a JWT? Can the user read it? Can they change it? What happens if they do?
5. Why does `requireAuth` look the user up in the database instead of trusting the token alone?
6. How does bcrypt protect passwords? What is a salt, and what does the cost factor 12 mean?
7. Why do wrong email and wrong password return the same message?
8. How is duplicate registration prevented? Why is the `exists()` check alone not enough?
9. Why validate on both the frontend and the backend?
10. Does `ProtectedRoute` make the app secure? What actually protects the data?
11. Why is `password` marked `select: false`, and how does login still read it?
12. What is the weakness of stateless JWTs at logout, and how could you fix it?
13. How does the rate limiter slow down a brute-force attack on the login form?
