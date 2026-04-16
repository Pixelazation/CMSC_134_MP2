import fs from 'fs';
import path from 'path';
import {
  encryptMessage,
  signData,
  serializeEncryptedMessage,
} from './crypto.js';
import { loadUserConfig, loadPublicKeys } from './keygen.js';

export const MAX_MESSAGE_LENGTH = 140;

/**
 * Send an encrypted and signed message to a recipient
 */
export function sendMessage(
  sender: string,
  recipient: string,
  message: string,
  basePath: string
): void {
  // Validate message length
  if (message.length > MAX_MESSAGE_LENGTH) {
    throw new Error(`Message too long (max ${MAX_MESSAGE_LENGTH} characters)`);
  }

  // Load sender's config
  const senderConfig = loadUserConfig(sender, basePath);

  // Load recipient's public keys
  const recipientKeys = loadPublicKeys(recipient, senderConfig.directoryPath);

  // Encrypt message with recipient's enc public key
  const encrypted = encryptMessage(message, recipientKeys.encPubKey);

  // Serialize encrypted message
  const ciphertextBinary = serializeEncryptedMessage(encrypted);

  // Sign the ciphertext with sender's sign private key
  const signature = signData(ciphertextBinary, senderConfig.signPrivKey);

  // Create recipient's received message directory
  const timestamp = Date.now();
  const receivedDir = path.join(
    basePath,
    recipient,
    'received',
    `${timestamp}from${sender}`
  );
  fs.mkdirSync(receivedDir, { recursive: true });

  // Write ciphertext and signature to recipient's folder
  fs.writeFileSync(path.join(receivedDir, 'ciphertext.bin'), ciphertextBinary);
  fs.writeFileSync(path.join(receivedDir, 'signature.bin'), signature);

  // Create sender's sent message directory
  const sentDir = path.join(
    basePath,
    sender,
    'sent',
    `${timestamp}to${recipient}`
  );
  fs.mkdirSync(sentDir, { recursive: true });

  // Write ciphertext and plaintext to sender's folder
  fs.writeFileSync(path.join(sentDir, 'ciphertext.bin'), ciphertextBinary);
  fs.writeFileSync(path.join(sentDir, 'plaintext.txt'), message);

  console.log(
    `✅ Message sent from '${sender}' to '${recipient}'`
  );
}
