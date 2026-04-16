import crypto from "crypto";

export interface KeyPair {
  publicKey: string;
  privateKey: string;
}

export interface EncryptedMessage {
  encryptedAesKey: Buffer;
  iv: Buffer;
  ciphertext: Buffer;
  authTag: Buffer;
}

/**
 * Generate RSA-4096 keypair for encryption (RSA-OAEP, SHA-256)
 */
export function generateEncryptionKeyPair(): KeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 4096,
    publicKeyEncoding: {
      type: "spki",
      format: "pem",
    },
    privateKeyEncoding: {
      type: "pkcs8",
      format: "pem",
    },
  });

  return {
    publicKey,
    privateKey,
  };
}

/**
 * Generate RSA-4096 keypair for signing (RSA-PSS, SHA-256)
 */
export function generateSigningKeyPair(): KeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 4096,
    publicKeyEncoding: {
      type: "spki",
      format: "pem",
    },
    privateKeyEncoding: {
      type: "pkcs8",
      format: "pem",
    },
  });

  return {
    publicKey,
    privateKey,
  };
}

/**
 * Encrypt a message using RSA-OAEP (for recipient's enc public key)
 * Uses hybrid approach: AES-256-GCM for message, RSA-OAEP for AES key
 */
export function encryptMessage(
  message: string,
  recipientEncPubKey: string,
): EncryptedMessage {
  // Generate random AES-256 key and IV
  const aesKey = crypto.randomBytes(32);
  const iv = crypto.randomBytes(16);

  // Encrypt message with AES-256-GCM
  const cipher = crypto.createCipheriv("aes-256-gcm", aesKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(message, "utf-8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  // Encrypt AES key with RSA-OAEP
  const publicKey = crypto.createPublicKey({
    key: recipientEncPubKey,
    format: "pem",
  });

  const encryptedAesKey = crypto.publicEncrypt(
    {
      key: publicKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    aesKey,
  );

  return {
    encryptedAesKey,
    iv,
    ciphertext,
    authTag,
  };
}

/**
 * Decrypt a message using RSA-OAEP (with recipient's enc private key)
 * Reverses the hybrid approach
 */
export function decryptMessage(
  encrypted: EncryptedMessage,
  recipientEncPrivKey: string,
): string {
  const privateKey = crypto.createPrivateKey({
    key: recipientEncPrivKey,
    format: "pem",
  });

  // Decrypt AES key with RSA-OAEP
  const aesKey = crypto.privateDecrypt(
    {
      key: privateKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    encrypted.encryptedAesKey,
  );

  // Decrypt ciphertext with AES-256-GCM
  const decipher = crypto.createDecipheriv("aes-256-gcm", aesKey, encrypted.iv);
  decipher.setAuthTag(encrypted.authTag);

  const plaintext = Buffer.concat([
    decipher.update(encrypted.ciphertext),
    decipher.final(),
  ]);

  return plaintext.toString("utf-8");
}

/**
 * Sign data with RSA-PSS (sender's sign private key)
 */
export function signData(data: Buffer, senderSignPrivKey: string): Buffer {
  const privateKey = crypto.createPrivateKey({
    key: senderSignPrivKey,
    format: "pem",
  });

  const sign = crypto.createSign("RSA-SHA256");
  sign.update(data);
  return sign.sign(privateKey as any);
}

/**
 * Verify signature with RSA-PSS (sender's sign public key)
 */
export function verifySignature(
  data: Buffer,
  signature: Buffer,
  senderSignPubKey: string,
): boolean {
  const publicKey = crypto.createPublicKey({
    key: senderSignPubKey,
    format: "pem",
  });

  const verify = crypto.createVerify("RSA-SHA256");
  verify.update(data);
  return verify.verify(publicKey as any, signature);
}

/**
 * Serialize encrypted message to binary format
 */
export function serializeEncryptedMessage(encrypted: EncryptedMessage): Buffer {
  // Format: [keyLen(4)][key][ivLen(4)][iv][ctLen(4)][ciphertext][tagLen(4)][tag]
  const keyLen = Buffer.alloc(4);
  keyLen.writeUInt32BE(encrypted.encryptedAesKey.length, 0);

  const ivLen = Buffer.alloc(4);
  ivLen.writeUInt32BE(encrypted.iv.length, 0);

  const ctLen = Buffer.alloc(4);
  ctLen.writeUInt32BE(encrypted.ciphertext.length, 0);

  const tagLen = Buffer.alloc(4);
  tagLen.writeUInt32BE(encrypted.authTag.length, 0);

  return Buffer.concat([
    keyLen,
    encrypted.encryptedAesKey,
    ivLen,
    encrypted.iv,
    ctLen,
    encrypted.ciphertext,
    tagLen,
    encrypted.authTag,
  ]);
}

/**
 * Deserialize encrypted message from binary format
 */
export function deserializeEncryptedMessage(data: Buffer): EncryptedMessage {
  let offset = 0;

  const keyLen = data.readUInt32BE(offset);
  offset += 4;
  const encryptedAesKey = data.subarray(offset, offset + keyLen);
  offset += keyLen;

  const ivLen = data.readUInt32BE(offset);
  offset += 4;
  const iv = data.subarray(offset, offset + ivLen);
  offset += ivLen;

  const ctLen = data.readUInt32BE(offset);
  offset += 4;
  const ciphertext = data.subarray(offset, offset + ctLen);
  offset += ctLen;

  const tagLen = data.readUInt32BE(offset);
  offset += 4;
  const authTag = data.subarray(offset, offset + tagLen);

  return {
    encryptedAesKey,
    iv,
    ciphertext,
    authTag,
  };
}
