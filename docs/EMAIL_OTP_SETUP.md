# Email OTP setup (Supabase)

The app uses **6-digit email OTP** for signup verification and password reset. Users receive a code by email and enter it in the app (no link to click).

## Required: Update Supabase email templates

In [Supabase Dashboard](https://supabase.com/dashboard) → your project → **Authentication** → **Email Templates**, update these two templates to include the OTP code instead of (or in addition to) the link.

### 1. Confirm signup

- **Template:** Confirm signup
- **Change the body** so the 6-digit code is shown using `{{ .Token }}`.

Example:

```html
<h2>Confirm your signup</h2>
<p>Your verification code is: <strong>{{ .Token }}</strong></p>
<p>Enter this code in the app to verify your email.</p>
```

You can keep a link as fallback by also including the confirmation URL if you want.

### 2. Reset password

- **Template:** Reset password
- **Change the body** so the 6-digit code is shown using `{{ .Token }}`.

Example:

```html
<h2>Reset your password</h2>
<p>Your verification code is: <strong>{{ .Token }}</strong></p>
<p>Enter this code in the app and set a new password.</p>
```

## Flow in the app

- **Signup:** User signs up → receives email with 6-digit code → enters code on “Verify your email” screen → `verifyOtp({ email, token, type: 'signup' })` → signed in.
- **Password reset:** User taps “Forgot password?” and enters email → receives email with 6-digit code → enters code + new password on “Set new password” screen → `verifyOtp({ email, token, type: 'recovery' })` then `updateUser({ password })` → done.

If the templates are not updated and only send a link, the OTP flow will not work until you add `{{ .Token }}` to the templates above.
