import fs from 'fs';
import path from 'path';
import {
  decryptMessage,
  verifySignature,
  deserializeEncryptedMessage,
} from './crypto.js';
import { loadUserConfig, loadPublicKeys } from './keygen.js';

/**
 * Extract sender name from message folder name
 */
function extractSenderFromFolder(folderName: string): string {
  // Format: <timestamp>from<sender>
  const match = folderName.match(/^.*from(.+)$/);
  if (!match) {
    throw new Error(`Invalid message folder name: ${folderName}`);
  }
  return match[1];
}

/**
 * Verify the signature of a message
 */
export function verifyMessage(
  username: string,
  messageFolderPath: string,
  basePath: string
): boolean {
  if (!fs.existsSync(messageFolderPath)) {
    throw new Error(`Message folder '${messageFolderPath}' does not exist`);
  }

  const ciphertextPath = path.join(messageFolderPath, 'ciphertext.bin');
  const signaturePath = path.join(messageFolderPath, 'signature.bin');

  if (!fs.existsSync(ciphertextPath) || !fs.existsSync(signaturePath)) {
    throw new Error(`Message folder '${messageFolderPath}' does not exist`);
  }

  // Load message data
  const ciphertext = fs.readFileSync(ciphertextPath);
  const signature = fs.readFileSync(signaturePath);

  // Extract sender from folder name
  const folderName = path.basename(messageFolderPath);
  const sender = extractSenderFromFolder(folderName);

  // Load sender's public signing key
  const userConfig = loadUserConfig(username, basePath);
  const senderKeys = loadPublicKeys(sender, userConfig.directoryPath);

  // Verify signature
  const isValid = verifySignature(ciphertext, signature, senderKeys.signPubKey);

  if (isValid) {
    console.log('✅ Signature valid');
  } else {
    console.log('❌ Signature invalid — message may have been tampered with');
  }

  return isValid;
}

/**
 * Decrypt a message (must verify first)
 */
export function decryptMessageFile(
  username: string,
  messageFolderPath: string,
  basePath: string
): void {
  if (!fs.existsSync(messageFolderPath)) {
    throw new Error(`Message folder '${messageFolderPath}' does not exist`);
  }

  const ciphertextPath = path.join(messageFolderPath, 'ciphertext.bin');

  if (!fs.existsSync(ciphertextPath)) {
    throw new Error(`Message folder '${messageFolderPath}' does not exist`);
  }

  // Verify first
  const isValid = verifyMessage(username, messageFolderPath, basePath);

  if (!isValid) {
    throw new Error(
      'Signature invalid — message may have been tampered with'
    );
  }

  // Load encrypted message
  const ciphertextBinary = fs.readFileSync(ciphertextPath);
  const encrypted = deserializeEncryptedMessage(ciphertextBinary);

  // Load user config
  const userConfig = loadUserConfig(username, basePath);

  // Check that this message was encrypted for the current user
  // by attempting decryption (will fail if wrong key)
  let plaintext: string;
  try {
    plaintext = decryptMessage(encrypted, userConfig.encPrivKey);
  } catch (err) {
    throw new Error(`This message was not encrypted for '${username}'`);
  }

  // Write decrypted message
  fs.writeFileSync(path.join(messageFolderPath, 'decrypted.txt'), plaintext);

  console.log('✅ Message decrypted successfully');
}
