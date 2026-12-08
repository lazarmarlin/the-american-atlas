# Google Photos setup

"Add from Google Photos" in the Photos panel lets people pick photos in Google's own picker and add
them to the map. It stays hidden until the two keys below are set.

Google no longer lets apps read a whole Google Photos library, and the photos it hands over have
their location removed. The app places a picked photo from your route when a ghost trail or a
recorded trip was running within 20 minutes of when it was taken. You place the rest yourself.

## 1. Google Cloud

1. In [console.cloud.google.com](https://console.cloud.google.com), pick (or create) a project.
2. **APIs & Services → Library**: search for **Google Photos Picker API** and turn it on.
3. **APIs & Services → OAuth consent screen**:
   - Set the app name, support email and the app's address (https://americanatlas.app).
   - Under **Data access** (or **Scopes**), add
     `https://www.googleapis.com/auth/photospicker.mediaitems.readonly`.
   - While the app is in **Testing**, add each Google account that will try it under
     **Test users** (up to 100). To open it to everyone, publish the app. Google may ask to review
     it first.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized redirect URI: `https://americanatlas.app/auth/google-photos`. Add your Vercel
     preview address too if you want to try it there, for example
     `https://<preview>.vercel.app/auth/google-photos`.
5. Copy the client ID and client secret.

## 2. Vercel

In the project's **Settings → Environment Variables**, add:

| Name | Value |
| --- | --- |
| `GOOGLE_PHOTOS_CLIENT_ID` | the client ID |
| `GOOGLE_PHOTOS_CLIENT_SECRET` | the client secret |

Then redeploy. Env changes only apply to new deployments.

These are separate from `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` on purpose: setting those would
switch sign-in from the broker to your own Google key. You can reuse the same OAuth client for both
later if you want. Its redirect URIs just need to include both callbacks.

Optional: `GOOGLE_PHOTOS_REDIRECT_URL` pins the redirect URI when the app is reached at more than one
address. By default it's `<address the app was opened at>/auth/google-photos`. On the phone, that
is the `API_ORIGIN` the Android build talks to.

## How it works

- **Connect:**
  - Google's sign-in opens in a new tab, or in the system browser on the phone.
  - It asks only for the Photos Picker permission.
  - Google sends you back to `/auth/google-photos`, which keeps the link and returns to the app.
    On the phone it returns through `com.lazarmarlin.americanatlas://auth/google-photos`.
- **Pick:**
  - The app starts a picker session and opens Google's picker.
  - It checks back until you tap Done, then fetches each photo through the server at 1440 px.
  - Up to 40 photos at a time. Videos are skipped.
  - Then they go into the same review as photos chosen from the phone.
- **Placing:**
  - Your trails on the phone (the live one and saved ones) come first, then your recorded trips'
    routes on the server.
  - A photo near one of your places is matched to it. Anywhere else, the app suggests an atlas
    place there, marked New.
- **Disconnect:** in the Photos panel. This forgets the link and tells Google to revoke it.

Tokens are kept in `google_photos_links` (migration 0119). If Google revokes access, the link is
dropped and the app offers to connect again.

## Tests

`tests/browser/gphotos-mock.mjs` stands in for Google, on port 8093.
`tests/browser/google-photos-test.mjs` covers:

- connecting;
- picking;
- placing from a trail and from a trip route;
- placing by hand;
- cleanup;
- refusing non-Google photo addresses.
