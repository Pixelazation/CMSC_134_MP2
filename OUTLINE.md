# Mailbox: RSA-OAEP Authenticated Encryption CLI — Technical Writeup

## 1. Overview

**Mailbox** is a command-line cryptography application that implements authenticated encryption for secure message exchange among users. It is written in TypeScript and compiled to a single Node.js executable using SEA (Single Executable Application).

The application implements the following cryptographic scheme:

- **RSA-OAEP (Optimal Asymmetric Encryption Padding)** with SHA-256 for key encryption
- **RSA-PSS (Probabilistic Signature Scheme)** with SHA-256 for digital signatures
- **AES-256-GCM** for message encryption
- **Hybrid encryption** combining RSA and AES for efficient encryption of arbitrary-length messages

### Why Hybrid Encryption?

RSA encryption is computationally expensive and limited to messages smaller than the key modulus minus padding. Mailbox uses a two-layer approach:

1. **AES-256-GCM** encodes the plaintext message (up to 140 ASCII characters) into a ciphertext with authenticated encryption
2. **RSA-OAEP** encrypts only the small AES key (32 bytes) with the recipient's public key

This design achieves both efficiency and security: AES provides fast symmetric encryption, while RSA-OAEP ensures only the intended recipient can decrypt the AES key.

---

## 2. Security Design

### Encrypt-Then-Sign Architecture

Mailbox uses the **encrypt-then-sign** pattern:

1. Message is encrypted with recipient's encryption public key → ciphertext
2. Ciphertext (not plaintext) is signed with sender's signing private key → signature
3. Both ciphertext and signature are transmitted to the recipient

**Why sign the ciphertext, not the plaintext?**

Signing the ciphertext provides:

- **Authenticity of the encrypted data**: The recipient can verify the message came from the claimed sender and was not modified in transit
- **Non-repudiation**: The sender cannot deny sending the message because only their private key could have produced the signature
- **Protection against tampering**: Any alteration of the ciphertext will cause signature verification to fail, alerting the recipient to tampering

Signing decrypted plaintext would be weaker because an attacker could intercept the ciphertext, decrypt it (if they had the key), modify it, and pass it along without the signing key being involved.

### Separation of Encryption and Signing Keypairs

Each user has **two independent RSA-4096 keypairs**:

- **Encryption keypair** (`encPrivKey`, `encPubKey`): Used for RSA-OAEP encryption
  - Private key: Decrypts incoming AES keys
  - Public key: Encrypts AES keys for outgoing messages

- **Signing keypair** (`signPrivKey`, `signPubKey`): Used for RSA-PSS signatures
  - Private key: Creates signatures over ciphertexts
  - Public key: Verifies signatures over ciphertexts

**Rationale for separation:**

Modern cryptographic best practices recommend using different keys for different purposes. This **key separation** limits the damage if one key is compromised and simplifies key rotation policies. An encryption key compromise allows decryption of past messages; a signing key compromise affects only future messages and authentication.

### Directory: Trusted Third Party

The system maintains a flat JSON file (`directory/registry.json`) that maps usernames to their public keys:

```json
{
  "alice": {
    "encPubKey": "-----BEGIN PUBLIC KEY-----\n...",
    "signPubKey": "-----BEGIN PUBLIC KEY-----\n..."
  },
  "bob": { ... }
}
```

The directory acts as a **public-key infrastructure (PKI) root** that:

- Associates usernames with their public keys
- Allows any user to look up another user's public keys for encryption and signature verification
- Is assumed to be trusted and cannot be modified by attackers (in a real system, this would require authentication and authorization controls)

In this implementation, the directory is a file-based registry on the same machine. In a real deployment, this would be a signed certificate authority or a blockchain-based registry.

---

## 3. File Structure

The application uses the following directory layout:

```
<working-directory>/
├── directory/
│   └── registry.json          # Public-key registry (username → {encPubKey, signPubKey})
│
├── <username1>/
│   ├── config.json            # Private keys: {encPrivKey, signPrivKey, directoryPath}
│   ├── sent/
│   │   ├── <timestamp>to<recipient1>/
│   │   │   ├── ciphertext.bin # Binary encrypted message
│   │   │   └── plaintext.txt  # Original message (sender keeps copy)
│   │   └── <timestamp>to<recipient2>/
│   │       └── ...
│   │
│   └── received/
│       ├── <timestamp>from<sender1>/
│       │   ├── ciphertext.bin # Binary encrypted message
│       │   ├── signature.bin  # Digital signature over ciphertext
│       │   └── decrypted.txt  # Plaintext (written after successful decrypt)
│       └── <timestamp>from<sender2>/
│           └── ...
│
├── <username2>/
│   ├── config.json
│   ├── sent/ { ... }
│   └── received/ { ... }
│
└── ... (more users)
```

**Key points:**

- **config.json** contains the user's private encryption key, private signing key, and the path to the directory registry
- Private keys are stored **only locally** and never transmitted or stored in the registry
- **Timestamps** in folder names prevent collisions when sending multiple messages to the same recipient
- The **sender stores plaintext copies** in the `sent/` folder for their own reference
- The **recipient stores only ciphertexts and signatures**, never plaintext, until they decrypt
- **decrypted.txt** is created only after successful signature verification and decryption

---

## 4. Setup & Installation

### Prerequisites

- **Node.js** (v16 or higher)
- **npm** (comes with Node.js)
- **postject** (for injecting the executable bundle, used in compile step)

### Installation Steps

1. **Clone or extract the project** to your working directory

2. **Install dependencies:**

   ```bash
   npm install
   ```

3. **Compile TypeScript to JavaScript:**

   ```bash
   npm run build
   ```

4. **Bundle and create executable** (optional, for standalone distribution):

   ```bash
   npm run compile
   ```

   This creates a single `mailbox.exe` file that does not require Node.js to be installed on the target machine.

### Running the Application

**Option A: Run from source (requires Node.js and npm)**

```bash
npm run dev -- <command> [args]
```

**Option B: Run compiled executable (standalone)**

```bash
./mailbox.exe <command> [args]
```

---

## 5. Command Reference

### 5.1 register

**Syntax:**

```bash
mailbox register <username>
```

**Description:**

Registers a new user by generating an RSA-4096 encryption keypair and RSA-4096 signing keypair, saving the private keys locally in a config file, and publishing the public keys to the directory registry.

**Effects:**

- Creates `<username>/config.json` with private keys
- Creates `<username>/sent/` and `<username>/received/` directories
- Adds public keys to `directory/registry.json`

**Exit Code:**

- 0 on success
- 1 on error (user already exists, I/O error, etc.)

**Example:**

```bash
$ mailbox register alice
✅ User 'alice' registered successfully
```

---

### 5.2 send

**Syntax:**

```bash
mailbox send <from> <to> <message>
```

**Description:**

Sends an encrypted and signed message from sender `<from>` to recipient `<to>`. The message must be ≤140 ASCII characters. The operation:

1. Loads sender's private keys from their config
2. Loads recipient's public keys from the directory
3. Encrypts message with AES-256-GCM and wraps AES key with RSA-OAEP
4. Signs the ciphertext with sender's signing key
5. Stores ciphertext and signature in recipient's `received/` folder
6. Stores ciphertext and plaintext in sender's `sent/` folder

**Exit Code:**

- 0 on success
- 1 on error (message too long, sender/recipient not registered, etc.)

**Example:**

```bash
$ mailbox send alice bob "Hello, Bob! This is a secret message."
✅ Message sent from 'alice' to 'bob'
```

---

### 5.3 verify

**Syntax:**

```bash
mailbox verify <username> <message_folder>
```

**Description:**

Verifies the cryptographic signature of a received message. The operation:

1. Loads the ciphertext and signature from the message folder
2. Extracts the sender name from the folder name
3. Loads the sender's public signing key from the directory
4. Verifies the signature using RSA-PSS

**Exit Code:**

- 0 if signature is valid
- 1 if signature is invalid or message folder does not exist

**Output:**

- "✅ Signature valid" if verification succeeds
- "❌ Signature invalid — message may have been tampered with" if verification fails

**Example:**

```bash
$ mailbox verify bob 1713425600000fromalice
✅ Signature valid
```

---

### 5.4 decrypt

**Syntax:**

```bash
mailbox decrypt <username> <message_folder>
```

**Description:**

Decrypts a received message (automatically verifies signature first). The operation:

1. Calls `verify` internally to confirm the signature is valid
2. Deserializes the ciphertext from binary format
3. Loads the recipient's private encryption key from their config
4. Decrypts the AES key using RSA-OAEP
5. Decrypts the message using AES-256-GCM
6. Writes the plaintext to `decrypted.txt` in the message folder

**Exit Code:**

- 0 on success
- 1 on error (invalid signature, message folder does not exist, message not encrypted for this user, etc.)

**Example:**

```bash
$ mailbox decrypt bob 1713425600000fromalice
✅ Signature valid
✅ Message decrypted successfully
```

---

## 6. Sample Run

This section demonstrates the system in action with three users: **U1**, **U2**, and **U3**.

### Step 1: Register Users

```bash
$ mailbox register U1
✅ User 'U1' registered successfully

$ mailbox register U2
✅ User 'U2' registered successfully

$ mailbox register U3
✅ User 'U3' registered successfully
```

After registration, the directory structure looks like:

```
directory/
└── registry.json         # U1, U2, U3 public keys

U1/
├── config.json           # U1's private keys
├── sent/
└── received/

U2/
├── config.json           # U2's private keys
├── sent/
└── received/

U3/
├── config.json           # U3's private keys
├── sent/
└── received/
```

### Step 2: U2 Sends a Message to U3

```bash
$ mailbox send U2 U3 "U3, this is a secret message from U2!"
✅ Message sent from 'U2' to 'U3'
```

The folder structure updates:

```
U2/sent/
└── <timestamp_A>toU3/
    ├── ciphertext.bin
    └── plaintext.txt         # "U3, this is a secret message from U2!"

U3/received/
└── <timestamp_A>fromU2/
    ├── ciphertext.bin
    └── signature.bin
```

### Step 3: U3 Verifies the Message

```bash
$ mailbox verify U3 <timestamp_A>fromU2
✅ Signature valid
```

This confirms the message came from U2 and has not been tampered with.

### Step 4: U3 Decrypts the Message

```bash
$ mailbox decrypt U3 <timestamp_A>fromU2
✅ Signature valid
✅ Message decrypted successfully
```

The message folder now contains:

```
U3/received/<timestamp_A>fromU2/
├── ciphertext.bin
├── signature.bin
└── decrypted.txt         # "U3, this is a secret message from U2!"
```

---

## 7. Error Reference

This table documents all error conditions and their triggers:

| Error Message                                                | Trigger                                                                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `User '<username>' is already registered`                    | `register` called for a user whose `config.json` already exists                                              |
| `Message too long (max 140 characters)`                      | `send` invoked with message exceeding 140 ASCII characters                                                   |
| `User '<username>' has no local config — run register first` | `send` or `decrypt` called with sender/recipient not registered locally                                      |
| `User '<username>' is not registered`                        | Recipient/sender not in `directory/registry.json`                                                            |
| `Message folder '<path>' does not exist`                     | `verify`/`decrypt` called with a message folder that doesn't exist or lacks `ciphertext.bin`/`signature.bin` |
| `Signature invalid — message may have been tampered with`    | `verify` detects signature mismatch or `decrypt` finds signature invalid and exits with code 1               |
| `This message was not encrypted for '<username>'`            | `decrypt` called by a user who is not the intended recipient (RSA decryption fails)                          |
| `Invalid message folder name: <name>`                        | Message folder name does not match the pattern `<timestamp>from<sender>`                                     |

---

## 8. Cryptographic Libraries Used

**Primary Library:**

- **Node.js built-in `crypto` module** (v16+)
  - `crypto.generateKeyPairSync()` — RSA-4096 key generation
  - `crypto.createCipheriv()` / `crypto.createDecipheriv()` — AES-256-GCM
  - `crypto.publicEncrypt()` / `crypto.privateDecrypt()` — RSA-OAEP
  - `crypto.createSign()` / `crypto.createVerify()` — RSA-PSS signing and verification

**Supporting Libraries:**

- **commander.js** (^12.0.0) — CLI argument parsing and routing (not cryptographic)
- **Node.js built-in `fs` and `path`** — File I/O and directory operations (not cryptographic)

**Third-Party Cryptographic Libraries:**

- **None** — All cryptographic operations use only the Node.js built-in `crypto` module

This design ensures the application has a minimal attack surface and relies on well-audited, industry-standard cryptographic implementations provided by the Node.js runtime.
