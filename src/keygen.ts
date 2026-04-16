import fs from "fs";
import path from "path";
import { generateEncryptionKeyPair, generateSigningKeyPair } from "./crypto.js";

export interface UserConfig {
  encPrivKey: string;
  signPrivKey: string;
  directoryPath: string;
}

/**
 * Register a new user by generating keypairs and saving config
 */
export function registerUser(
  username: string,
  basePath: string,
  directoryPath: string,
): void {
  const userDir = path.join(basePath, username);

  // Check if user already exists
  if (fs.existsSync(path.join(userDir, "config.json"))) {
    throw new Error(`User '${username}' is already registered`);
  }

  // Create user directory structure
  fs.mkdirSync(userDir, { recursive: true });
  fs.mkdirSync(path.join(userDir, "sent"), { recursive: true });
  fs.mkdirSync(path.join(userDir, "received"), { recursive: true });

  // Generate keypairs
  const encKeyPair = generateEncryptionKeyPair();
  const signKeyPair = generateSigningKeyPair();

  // Save config with private keys
  const config: UserConfig = {
    encPrivKey: encKeyPair.privateKey,
    signPrivKey: signKeyPair.privateKey,
    directoryPath,
  };

  fs.writeFileSync(
    path.join(userDir, "config.json"),
    JSON.stringify(config, null, 2),
  );

  // Register public keys in directory
  registerPublicKeys(
    username,
    encKeyPair.publicKey,
    signKeyPair.publicKey,
    directoryPath,
  );

  console.log(`✅ User '${username}' registered successfully`);
}

/**
 * Register public keys in the directory registry
 */
export function registerPublicKeys(
  username: string,
  encPubKey: string,
  signPubKey: string,
  directoryPath: string,
): void {
  // Ensure directory exists
  fs.mkdirSync(directoryPath, { recursive: true });

  const registryPath = path.join(directoryPath, "registry.json");
  let registry: Record<string, any> = {};

  if (fs.existsSync(registryPath)) {
    const content = fs.readFileSync(registryPath, "utf-8");
    registry = JSON.parse(content);
  }

  registry[username] = {
    encPubKey,
    signPubKey,
  };

  fs.writeFileSync(registryPath, JSON.stringify(registry, null, 2));
}

/**
 * Load user config from disk
 */
export function loadUserConfig(username: string, basePath: string): UserConfig {
  const configPath = path.join(basePath, username, "config.json");

  if (!fs.existsSync(configPath)) {
    throw new Error(
      `User '${username}' has no local config — run register first`,
    );
  }

  const content = fs.readFileSync(configPath, "utf-8");
  return JSON.parse(content) as UserConfig;
}

/**
 * Load public keys for a user from directory registry
 */
export function loadPublicKeys(
  username: string,
  directoryPath: string,
): { encPubKey: string; signPubKey: string } {
  const registryPath = path.join(directoryPath, "registry.json");

  if (!fs.existsSync(registryPath)) {
    throw new Error(`User '${username}' is not registered`);
  }

  const content = fs.readFileSync(registryPath, "utf-8");
  const registry = JSON.parse(content) as Record<string, any>;

  if (!registry[username]) {
    throw new Error(`User '${username}' is not registered`);
  }

  return {
    encPubKey: registry[username].encPubKey,
    signPubKey: registry[username].signPubKey,
  };
}
