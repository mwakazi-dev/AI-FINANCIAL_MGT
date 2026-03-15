# Fix "Invalid login credentials" (email/password)

Supabase returns "Invalid login credentials" when either the password is wrong **or** the user's email is not confirmed. Follow these steps so login works.

## 1. Confirm the user in Supabase

1. Open **Supabase Dashboard** → your project → **Authentication** → **Users**.
2. Find the user (e.g. `johnsonmwanjila23@gmail.com`) and **click the row** to open user details.
3. If you see **"Confirm user"** or the user is marked as unconfirmed, click **Confirm user** / **Confirm email** so the account is confirmed.
4. Save if needed.

## 2. Turn off "Confirm email" (optional, for new signups)

So future signups can log in without checking email:

1. **Authentication** → **Providers** → **Email**.
2. Turn **OFF** "Confirm email".
3. Save.

Existing users still need to be confirmed once (step 1).

## 3. If you don’t know the password

**Option A – Forgot password in the app**

1. On the login screen, enter your **email** only.
2. Tap **Forgot password?**
3. Check your email (and spam) for the reset link.
4. Open the link and set a **new password** (you may need to open it on a device/browser that can load the reset page).
5. Return to the app and log in with **email + new password**.

**Option B – Send reset from Supabase**

1. **Authentication** → **Users** → open the user.
2. Use the **⋮** menu or **Send password recovery** (if available).
3. Use the email link to set a new password, then log in in the app.

## 4. Check project and URL

The app must use the **same** Supabase project where the user exists.

- In the dashboard URL you see: `project/xmryvjnvnfhsxmqdfuju`
- So the app’s env must be: `EXPO_PUBLIC_SUPABASE_URL=https://xmryvjnvnfhsxmqdfuju.supabase.co`

If the app points to a different project, create the user there or change the app’s env to this project.
