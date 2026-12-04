// Server: sender signs a JWT and calls Google; with a fake key and fake Google we check the shape.
import { generateKeyPairSync, createVerify } from "node:crypto";
import http from "node:http";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
console.log(privateKey.startsWith("-----BEGIN PRIVATE KEY-----") ? "key ok" : "key?");
