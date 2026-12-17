package com.lazarmarlin.americanatlas;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.KeyFactory;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.KeyGenerator;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Encrypted chats in notifications. The app shows message notifications itself, with the app
 * closed too (MessageWatch), and the server only has encrypted messages' locked bodies. So the web
 * code hands this phone's chat keys here (when encryption's set up or opened on this phone,
 * src/lib/e2e-client.ts), and they're kept locked with a key Android makes and holds (the Android
 * Keystore: it never leaves the phone). A notification for an encrypted message opens it here the
 * same way the web code does: ECDH (P-256) with the other key's public half, HKDF-SHA256
 * (salt SHA-256("atlas-e2e|" + both key ids sorted), info "chat-v1"), AES-256-GCM.
 */
final class ChatKeys {
    private static final String PREFS = "atlas.chat-keys";
    private static final String ALIAS = "atlas-chat-keys";

    private ChatKeys() {}

    private static SecretKey wrapKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return ((KeyStore.SecretKeyEntry) ks.getEntry(ALIAS, null)).getSecretKey();
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return gen.generateKey();
    }

    /** Keep these keys ({kid, pkcs8 (base64)}), alongside any kept already. */
    static synchronized void store(Context ctx, JSONArray keys) throws Exception {
        JSONObject all = load(ctx);
        for (int i = 0; i < keys.length(); i++) {
            JSONObject k = keys.getJSONObject(i);
            String kid = k.optString("kid", "");
            String pkcs8 = k.optString("pkcs8", "");
            if (!kid.isEmpty() && !pkcs8.isEmpty()) all.put(kid, pkcs8);
        }
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, wrapKey());
        byte[] ct = c.doFinal(all.toString().getBytes(StandardCharsets.UTF_8));
        prefs(ctx).edit()
            .putString("iv", Base64.encodeToString(c.getIV(), Base64.NO_WRAP))
            .putString("ct", Base64.encodeToString(ct, Base64.NO_WRAP))
            .apply();
    }

    static synchronized void clear(Context ctx) {
        prefs(ctx).edit().clear().apply();
    }

    static synchronized List<String> kids(Context ctx) {
        List<String> out = new ArrayList<>();
        try {
            Iterator<String> it = load(ctx).keys();
            while (it.hasNext()) out.add(it.next());
        } catch (Exception ignored) {
            // None.
        }
        return out;
    }

    private static JSONObject load(Context ctx) throws Exception {
        SharedPreferences p = prefs(ctx);
        String iv = p.getString("iv", "");
        String ct = p.getString("ct", "");
        if (iv.isEmpty() || ct.isEmpty()) return new JSONObject();
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, wrapKey(), new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
        return new JSONObject(new String(c.doFinal(Base64.decode(ct, Base64.NO_WRAP)), StandardCharsets.UTF_8));
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The key two chat keys share (as the web code makes it): ECDH, then HKDF-SHA256. */
    private static byte[] pairKey(String myPkcs8, String myKid, String theirKid, String theirPub) throws Exception {
        PrivateKey priv = KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(Base64.decode(myPkcs8, Base64.NO_WRAP)));
        PublicKey pub = rawPublic(Base64.decode(theirPub, Base64.NO_WRAP));
        KeyAgreement ka = KeyAgreement.getInstance("ECDH");
        ka.init(priv);
        ka.doPhase(pub, true);
        byte[] secret = ka.generateSecret();
        List<String> both = new ArrayList<>(Arrays.asList(myKid, theirKid));
        Collections.sort(both);
        byte[] salt = MessageDigest.getInstance("SHA-256").digest(("atlas-e2e|" + both.get(0) + "|" + both.get(1)).getBytes(StandardCharsets.UTF_8));
        return hkdf(secret, salt, "chat-v1".getBytes(StandardCharsets.UTF_8), 32);
    }

    /** The key an encrypted message ({body, keys}) was locked with, from this phone's side; null if it can't. */
    private static byte[] keyOf(Context ctx, JSONObject sealed) throws Exception {
        JSONObject env = new JSONObject(sealed.optString("body", ""));
        String s = env.optString("s", "");
        String r = env.optString("r", "");
        JSONObject mine = load(ctx);
        String myKid;
        String theirKid;
        if (mine.has(s)) {
            myKid = s;
            theirKid = r;
        } else if (mine.has(r)) {
            myKid = r;
            theirKid = s;
        } else return null;
        String theirPub = sealed.optJSONObject("keys") != null ? sealed.optJSONObject("keys").optString(theirKid, "") : "";
        if (theirPub.isEmpty()) return null;
        return pairKey(mine.getString(myKid), myKid, theirKid, theirPub);
    }

    private static byte[] unlock(byte[] key, byte[] d) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, d, 0, 12));
        return c.doFinal(d, 12, d.length - 12);
    }

    /**
     * What an encrypted message says, as the notification's text ({body: the locked envelope,
     * kind, keys: {kid: public key (base64, raw)}}), or null when this phone can't open it.
     */
    static String open(Context ctx, JSONObject sealed) {
        try {
            byte[] key = keyOf(ctx, sealed);
            if (key == null) return null;
            JSONObject env = new JSONObject(sealed.optString("body", ""));
            byte[] plain = unlock(key, Base64.decode(env.getString("d"), Base64.NO_WRAP));
            String t = new JSONObject(new String(plain, StandardCharsets.UTF_8)).optString("t", "").trim();
            String kind = sealed.optString("kind", "text");
            String label = "photo".equals(kind) ? "Photo" : "voice".equals(kind) ? "Voice note" : "video".equals(kind) ? "Video" : "file".equals(kind) ? "File" : "";
            if (!label.isEmpty()) return t.isEmpty() ? label : label + ": " + t;
            return t;
        } catch (Exception e) {
            return null;
        }
    }

    /** An encrypted photo's preview (the locked bytes: iv, then the picture), opened; null if it can't be. */
    static byte[] openBytes(Context ctx, JSONObject sealed, byte[] locked) {
        try {
            byte[] key = keyOf(ctx, sealed);
            return key == null ? null : unlock(key, locked);
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * A reply, locked for an encrypted chat the way the web code locks a text: the envelope
     * {"e":1,"s":mine,"r":theirs,"d":iv+ciphertext of {"t":text}}, or null when this phone
     * doesn't hold the key it needs.
     */
    static String seal(Context ctx, String myKid, String theirKid, String theirPub, String text) {
        try {
            JSONObject mine = load(ctx);
            if (!mine.has(myKid)) return null;
            byte[] key = pairKey(mine.getString(myKid), myKid, theirKid, theirPub);
            byte[] iv = new byte[12];
            new java.security.SecureRandom().nextBytes(iv);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
            byte[] ct = c.doFinal(new JSONObject().put("t", text).toString().getBytes(StandardCharsets.UTF_8));
            byte[] d = new byte[12 + ct.length];
            System.arraycopy(iv, 0, d, 0, 12);
            System.arraycopy(ct, 0, d, 12, ct.length);
            // Written out by hand: the server checks this exact shape (and org.json would write "/" as "\\/").
            return "{\"e\":1,\"s\":\"" + myKid + "\",\"r\":\"" + theirKid + "\",\"d\":\"" + Base64.encodeToString(d, Base64.NO_WRAP) + "\"}";
        } catch (Exception e) {
            return null;
        }
    }

    /** A P-256 public key from its raw form (0x04, x, y). */
    private static PublicKey rawPublic(byte[] raw) throws Exception {
        if (raw.length != 65 || raw[0] != 4) throw new IllegalArgumentException("not a raw P-256 key");
        AlgorithmParameters params = AlgorithmParameters.getInstance("EC");
        params.init(new ECGenParameterSpec("secp256r1"));
        ECParameterSpec spec = params.getParameterSpec(ECParameterSpec.class);
        ECPoint point = new ECPoint(new BigInteger(1, Arrays.copyOfRange(raw, 1, 33)), new BigInteger(1, Arrays.copyOfRange(raw, 33, 65)));
        return KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(point, spec));
    }

    private static byte[] hkdf(byte[] ikm, byte[] salt, byte[] info, int length) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(salt, "HmacSHA256"));
        byte[] prk = mac.doFinal(ikm);
        mac.init(new SecretKeySpec(prk, "HmacSHA256"));
        byte[] out = new byte[length];
        byte[] t = new byte[0];
        int at = 0;
        for (int i = 1; at < length; i++) {
            mac.update(t);
            mac.update(info);
            mac.update((byte) i);
            t = mac.doFinal();
            int n = Math.min(t.length, length - at);
            System.arraycopy(t, 0, out, at, n);
            at += n;
        }
        return out;
    }
}
